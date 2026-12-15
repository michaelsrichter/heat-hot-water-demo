import csv
import json
import os
import re
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from io import StringIO
from pathlib import Path
from time import perf_counter
from typing import Protocol

import httpx
from azure.core.exceptions import AzureError
from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobClient

from .assistant_config import AssistantConfigStore
from .models import (
    AssistantToolCall,
    BenchmarkTable,
    DataPathCatalog,
    DataPathQuestion,
    DataPathRaceRun,
    DataPathRun,
    LiveStrategyBenchmark,
)

DataPathProgressEmitter = Callable[[dict[str, object]], None]


class DataPathRunner(Protocol):
    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> DataPathRun:
        raise NotImplementedError


class StrategyDataPathRunner(Protocol):
    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> LiveStrategyBenchmark:
        raise NotImplementedError


@dataclass
class DataPathRaceRunner:
    adls: DataPathRunner
    strategy: StrategyDataPathRunner

    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> DataPathRaceRun:
        started_at = datetime.now(UTC).isoformat()
        started = perf_counter()

        def emit(
            lane: str,
            stage: str,
            label: str,
            status: str,
            tool: str | None = None,
        ) -> None:
            if progress is None:
                return
            progress(
                {
                    "type": "progress",
                    "lane": lane,
                    "stage": stage,
                    "label": label,
                    "status": status,
                    "tool": tool,
                    "elapsed_ms": round((perf_counter() - started) * 1000, 1),
                }
            )

        def emit_internal(event: dict[str, object]) -> None:
            if progress is None:
                return
            progress(
                event
                | {
                    "elapsed_ms": round(
                        (perf_counter() - started) * 1000,
                        1,
                    )
                }
            )

        def run_adls() -> DataPathRun:
            emit(
                "adls",
                "adls.started",
                "Reading the approved ADLS control table.",
                "started",
            )
            try:
                result = self.adls.run(
                    question,
                    emit_internal if progress is not None else None,
                )
            except RuntimeError:
                emit(
                    "adls",
                    "adls.failed",
                    "The ADLS control query failed.",
                    "failed",
                )
                raise
            emit(
                "adls",
                "adls.completed",
                "The ADLS control answer is ready.",
                "completed",
            )
            return result

        def run_strategy() -> LiveStrategyBenchmark:
            emit(
                "mosaic",
                "mosaic.started",
                "Starting the read-only Strategy Mosaic agent.",
                "started",
            )
            try:
                result = self.strategy.run(
                    question,
                    emit_internal if progress is not None else None,
                )
            except RuntimeError:
                emit(
                    "mosaic",
                    "mosaic.failed",
                    "The Strategy Mosaic agent could not finish.",
                    "failed",
                )
                raise
            emit(
                "mosaic",
                "mosaic.completed",
                "The compact governed answer is ready.",
                "completed",
            )
            return result

        emit(
            "race",
            "race.started",
            "The app sent both live requests for the same saved question.",
            "started",
        )
        with ThreadPoolExecutor(max_workers=2) as executor:
            adls_future = executor.submit(run_adls)
            strategy_future = executor.submit(run_strategy)
            adls = adls_future.result()
            strategy = strategy_future.result()
        matches = (
            adls.matches_strategy
            and _result_matches(adls.result, strategy.result, question.id)
        )
        live = adls.mode == "live-adls" and strategy.mode == "live-mcp"
        emit(
            "race",
            "race.completed",
            (
                "Both live tables match exactly."
                if matches and live
                else "The saved answers match."
                if matches
                else "The answers differ, so no savings claim is valid."
            ),
            "completed" if matches else "failed",
        )
        return DataPathRaceRun(
            question_id=question.id,
            started_at=started_at,
            mode="live-head-to-head" if live else "saved-replay",
            adls=adls,
            strategy=strategy,
            matches=matches,
            comparison_note=(
                "Both live paths returned the same governed answer."
                if matches and live
                else "The saved replay matches the checked Strategy answer."
                if matches
                else "The two paths returned different answers. "
                "This run is not valid for a savings claim."
            ),
        )


def catalog_path() -> Path:
    return Path(__file__).resolve().parent.parent / "data" / "data-path-benchmarks.json"


def load_catalog() -> DataPathCatalog:
    return DataPathCatalog.model_validate(
        json.loads(catalog_path().read_text(encoding="utf-8"))
    )


@dataclass
class AdlsDataPathRunner:
    account_url: str
    container: str

    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> DataPathRun:
        started = perf_counter()
        source = _download_csv(self.account_url, self.container, question.adls.path)
        elapsed_ms = (perf_counter() - started) * 1000
        return _build_run(question, source, elapsed_ms, "live-adls")


@dataclass
class FoundryAdlsDataPathRunner:
    endpoint: str
    credential: DefaultAzureCredential
    client: httpx.Client

    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> DataPathRun:
        started = perf_counter()
        try:
            response = self.client.post(
                self.endpoint,
                headers={"Authorization": f"Bearer {self._token()}"},
                json={
                    "input": (
                        "Run the approved ADLS benchmark query for "
                        f"{question.id}. Return the bounded aggregate only."
                    ),
                    "metadata": {"hpd_data_path_question": question.id},
                    "stream": False,
                },
            )
            response.raise_for_status()
            payload = response.json()
        except (httpx.HTTPError, ValueError, AzureError) as error:
            raise RuntimeError(
                "The hosted ADLS query could not finish. Check the Foundry "
                "agent and its Storage Blob Data Reader role."
            ) from error
        elapsed_ms = (perf_counter() - started) * 1000
        details = payload.get("hpd_assistant")
        data_path = details.get("data_path") if isinstance(details, dict) else None
        if not isinstance(data_path, dict):
            raise RuntimeError(
                "The hosted ADLS agent did not return a usable aggregate."
            )
        source_bytes = _nonnegative_int(data_path.get("source_bytes"))
        source_rows = _nonnegative_int(data_path.get("source_rows"))
        if source_bytes is None or source_rows is None:
            raise RuntimeError("The hosted ADLS agent returned incomplete metrics.")
        result = BenchmarkTable.model_validate(data_path.get("result"))
        tokens = question.adls.data_tokens_if_sent_to_model
        if question.adls.source_bytes:
            tokens = round(tokens * source_bytes / question.adls.source_bytes)
        matches = _matches_strategy(question, result)
        return DataPathRun(
            question_id=question.id,
            mode="live-adls",
            executed_at=datetime.now(UTC).isoformat(),
            elapsed_ms=round(elapsed_ms, 1),
            path=str(data_path.get("path") or question.adls.path),
            source_bytes=source_bytes,
            source_rows=source_rows,
            data_tokens_if_sent_to_model=max(tokens, 0),
            result=result,
            matches_strategy=matches,
            comparison_note=(
                "The hosted live ADLS result matches the saved Strategy answer."
                if matches
                else "The hosted live ADLS result differs from the saved Strategy "
                "answer. Do not use this run to claim that the paths agree."
            ),
        )

    def _token(self) -> str:
        return self.credential.get_token("https://ai.azure.com/.default").token


@dataclass
class SavedDataPathRunner:
    catalog: DataPathCatalog

    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> DataPathRun:
        return DataPathRun(
            question_id=question.id,
            mode="saved-adls",
            executed_at=datetime.now(UTC).isoformat(),
            elapsed_ms=0,
            path=question.adls.path,
            source_bytes=question.adls.source_bytes,
            source_rows=question.adls.source_rows,
            data_tokens_if_sent_to_model=question.adls.data_tokens_if_sent_to_model,
            result=question.adls.result,
            matches_strategy=True,
            comparison_note=(
                "Local development is using a saved ADLS result. The deployed "
                "demo reads the ADLS file with managed identity."
            ),
        )


@dataclass
class LiveStrategyDataPathRunner:
    endpoint: str
    credential: DefaultAzureCredential
    client: httpx.Client
    config: AssistantConfigStore

    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> LiveStrategyBenchmark:
        started = perf_counter()
        request_body = {
            "input": (
                "Use live Strategy MCP only. Do not substitute a snapshot. "
                "The exact query and semantic object names below are "
                "prevalidated for this benchmark. Discover the projects and "
                "models, but do not call get_semantics or get_mosaic_models. "
                f"Execute this exact read-only query:\n{question.strategy.query}\n"
                "Call query exactly once. Return the query result as a compact "
                "table. Never change the selected dimensions or metrics."
            ),
            "stream": progress is not None,
        }
        try:
            if progress is None:
                response = self.client.post(
                    self.endpoint,
                    headers={"Authorization": f"Bearer {self._token()}"},
                    json=request_body,
                )
                response.raise_for_status()
                payload = response.json()
            else:
                with self.client.stream(
                    "POST",
                    self.endpoint,
                    headers={"Authorization": f"Bearer {self._token()}"},
                    json=request_body,
                ) as response:
                    response.raise_for_status()
                    payload = self._read_stream(response, progress)
        except httpx.HTTPStatusError as error:
            request_id = (
                error.response.headers.get("x-request-id")
                or error.response.headers.get("apim-request-id")
            )
            correlation = (
                f" Correlation: {request_id}." if request_id else ""
            )
            raise RuntimeError(
                "The live Strategy MCP query could not finish. "
                f"Foundry returned HTTP {error.response.status_code}.{correlation} "
                "Check the OAuth connection, then try again."
            ) from error
        except httpx.HTTPError as error:
            raise RuntimeError(
                "The live Strategy MCP query could not finish. "
                "The request was interrupted. "
                "Check the Foundry agent and OAuth connection, then try again."
            ) from error
        elapsed_ms = (perf_counter() - started) * 1000
        return _live_strategy_result(
            question, payload, elapsed_ms, self.config
        )

    @staticmethod
    def _read_stream(
        response: httpx.Response,
        progress: DataPathProgressEmitter,
    ) -> dict[str, object]:
        final_response: dict[str, object] | None = None
        for raw_line in response.iter_lines():
            if not raw_line.startswith("data: "):
                continue
            data = raw_line.removeprefix("data: ")
            if data == "[DONE]":
                break
            event = json.loads(data)
            if not isinstance(event, dict):
                continue
            event_type = str(event.get("type", ""))
            item = event.get("item") if isinstance(event.get("item"), dict) else {}
            if event_type == "response.created":
                progress(
                    {
                        "type": "progress",
                        "lane": "mosaic",
                        "stage": "agent.started",
                        "label": "The Foundry prompt agent accepted the request.",
                        "status": "started",
                        "tool": None,
                    }
                )
            elif (
                event_type == "response.output_item.added"
                and item.get("type") == "mcp_list_tools"
            ):
                progress(
                    {
                        "type": "progress",
                        "lane": "mosaic",
                        "stage": "tools.listing",
                        "label": "The agent is checking the allowed Strategy tools.",
                        "status": "running",
                        "tool": "list_tools",
                    }
                )
            elif (
                event_type == "response.output_item.done"
                and item.get("type") == "mcp_list_tools"
            ):
                progress(
                    {
                        "type": "progress",
                        "lane": "mosaic",
                        "stage": "tools.ready",
                        "label": "The read-only Strategy tool set is ready.",
                        "status": "completed",
                        "tool": "list_tools",
                    }
                )
            elif (
                event_type == "response.output_item.added"
                and item.get("type") == "mcp_call"
            ):
                tool = str(item.get("name") or "Strategy MCP")
                progress(
                    {
                        "type": "progress",
                        "lane": "mosaic",
                        "stage": "mcp.started",
                        "label": f"The agent is calling {tool}.",
                        "status": "running",
                        "tool": tool,
                    }
                )
            elif (
                event_type == "response.output_item.done"
                and item.get("type") == "mcp_call"
            ):
                tool = str(item.get("name") or "Strategy MCP")
                progress(
                    {
                        "type": "progress",
                        "lane": "mosaic",
                        "stage": "mcp.completed",
                        "label": f"The {tool} result is ready.",
                        "status": "completed",
                        "tool": tool,
                    }
                )
            elif (
                event_type == "response.output_item.added"
                and item.get("type") == "message"
            ):
                progress(
                    {
                        "type": "progress",
                        "lane": "mosaic",
                        "stage": "agent.answering",
                        "label": "The agent is assembling the compact table.",
                        "status": "running",
                        "tool": None,
                    }
                )
            elif event_type == "response.completed":
                candidate = event.get("response")
                if isinstance(candidate, dict):
                    final_response = candidate
        if final_response is None:
            raise RuntimeError("The live Strategy agent stream ended without a result.")
        return final_response

    def _token(self) -> str:
        return self.credential.get_token("https://ai.azure.com/.default").token


@dataclass
class SavedStrategyDataPathRunner:
    def run(
        self,
        question: DataPathQuestion,
        progress: DataPathProgressEmitter | None = None,
    ) -> LiveStrategyBenchmark:
        saved = question.strategy
        average_output = round(
            (saved.output_tokens_min + saved.output_tokens_max) / 2
        )
        average_total = round((saved.total_tokens_min + saved.total_tokens_max) / 2)
        return LiveStrategyBenchmark(
            mode="saved-mcp",
            executed_at=saved.captured_at,
            elapsed_ms=round(
                (saved.elapsed_ms_min + saved.elapsed_ms_max) / 2, 1
            ),
            model=saved.model,
            input_tokens=saved.input_tokens,
            cached_input_tokens=saved.cached_input_tokens,
            output_tokens=average_output,
            reasoning_tokens=0,
            total_tokens=average_total,
            tool_calls=[
                AssistantToolCall(
                    name="query",
                    kind="mcp",
                    server_label="strategy_mosaic",
                    status="completed",
                )
            ],
            estimated_cost_usd=round(
                (
                    saved.estimated_cost_usd_min
                    + saved.estimated_cost_usd_max
                )
                / 2,
                8,
            ),
            query=saved.query,
            result=saved.result,
            notice=(
                "Saved Strategy MCP result. Run the Azure deployment to execute "
                "both paths live."
            ),
        )


def create_data_path_race_runner() -> DataPathRaceRunner:
    catalog = load_catalog()
    account_url = os.getenv("ADLS_ACCOUNT_URL")
    strategy_endpoint = os.getenv("FOUNDRY_STRATEGY_AGENT_ENDPOINT")
    if not account_url:
        adls_runner: DataPathRunner = SavedDataPathRunner(catalog)
    elif foundry_adls_endpoint := os.getenv("FOUNDRY_AGENT_ENDPOINT"):
        adls_runner = FoundryAdlsDataPathRunner(
            endpoint=foundry_adls_endpoint,
            credential=DefaultAzureCredential(
                exclude_interactive_browser_credential=True
            ),
            client=httpx.Client(timeout=60),
        )
    else:
        adls_runner = AdlsDataPathRunner(
            account_url=account_url,
            container=os.environ["ADLS_CONTAINER"],
        )
    if not strategy_endpoint:
        strategy_runner: StrategyDataPathRunner = SavedStrategyDataPathRunner()
    else:
        strategy_runner = LiveStrategyDataPathRunner(
            endpoint=strategy_endpoint,
            credential=DefaultAzureCredential(
                exclude_interactive_browser_credential=True
            ),
            client=httpx.Client(timeout=180),
            config=AssistantConfigStore.load(),
        )
    return DataPathRaceRunner(
        adls=adls_runner,
        strategy=strategy_runner,
    )


def _download_csv(account_url: str, container: str, path: str) -> bytes:
    client = BlobClient(
        account_url=account_url,
        container_name=container,
        blob_name=path,
        credential=DefaultAzureCredential(exclude_interactive_browser_credential=True),
    )
    try:
        return client.download_blob().readall()
    except AzureError as error:
        raise RuntimeError(
            "The ADLS benchmark file could not be read. Check the file path and "
            "the app's Storage Blob Data Reader role."
        ) from error


def _build_run(
    question: DataPathQuestion,
    source: bytes,
    elapsed_ms: float,
    mode: str,
) -> DataPathRun:
    try:
        rows = list(csv.DictReader(StringIO(source.decode("utf-8"))))
    except (UnicodeDecodeError, csv.Error) as error:
        raise RuntimeError("The ADLS benchmark file is not valid UTF-8 CSV.") from error

    if question.id == "borough-totals":
        result = _borough_totals(question, rows)
    else:
        result = _complaint_deduplication(question, rows)
    matches = _matches_strategy(question, result)
    source_bytes = len(source)
    tokens = question.adls.data_tokens_if_sent_to_model
    if question.adls.source_bytes and source_bytes != question.adls.source_bytes:
        tokens = round(tokens * source_bytes / question.adls.source_bytes)
    return DataPathRun(
        question_id=question.id,
        mode=mode,
        executed_at=datetime.now(UTC).isoformat(),
        elapsed_ms=round(elapsed_ms, 1),
        path=question.adls.path,
        source_bytes=source_bytes,
        source_rows=len(rows),
        data_tokens_if_sent_to_model=max(tokens, 0),
        result=result,
        matches_strategy=matches,
        comparison_note=(
            "The direct ADLS result matches the saved Strategy answer."
            if matches
            else "The direct ADLS result differs from the saved Strategy answer. "
            "Do not use this run to claim that the two paths agree."
        ),
    )


def _borough_totals(
    question: DataPathQuestion, rows: list[dict[str, str]]
):
    totals: dict[str, dict[str, int]] = {}
    required = {"borough", "distinct_complaints", "candidate_violation_count"}
    if rows and not required.issubset(rows[0]):
        raise RuntimeError("The ADLS building summary is missing a required column.")
    for row in rows:
        borough = row["borough"].strip().title()
        current = totals.setdefault(
            borough,
            {"distinct_complaints": 0, "candidate_violations": 0},
        )
        current["distinct_complaints"] += int(row["distinct_complaints"] or 0)
        current["candidate_violations"] += int(
            row["candidate_violation_count"] or 0
        )
    result_rows = [
        {"borough": borough, **values}
        for borough, values in sorted(totals.items())
        if borough
    ]
    return question.adls.result.model_copy(update={"rows": result_rows})


def _complaint_deduplication(
    question: DataPathQuestion, rows: list[dict[str, str]]
):
    if rows and "complaint_id" not in rows[0]:
        raise RuntimeError("The ADLS complaint file is missing the complaint ID.")
    complaint_count = len({row["complaint_id"] for row in rows if row["complaint_id"]})
    result_rows = [
        {"measure": "Raw problem rows", "count": len(rows)},
        {"measure": "Separate complaints", "count": complaint_count},
        {
            "measure": "Repeated detail rows removed",
            "count": len(rows) - complaint_count,
        },
    ]
    return question.adls.result.model_copy(update={"rows": result_rows})


def _matches_strategy(question: DataPathQuestion, result) -> bool:
    if question.id == "complaint-deduplication":
        direct = next(
            (
                row.get("count")
                for row in result.rows
                if row.get("measure") == "Separate complaints"
            ),
            None,
        )
        governed = next(
            (
                row.get("count")
                for row in question.strategy.result.rows
                if row.get("measure") == "Separate complaints"
            ),
            None,
        )
        return direct == governed
    return _comparison_values(result) == _comparison_values(question.strategy.result)


def _result_matches(left, right, question_id: str) -> bool:
    if question_id == "complaint-deduplication":
        def distinct(result) -> int | None:
            return next(
                (
                    int(row["count"])
                    for row in result.rows
                    if row.get("measure") == "Separate complaints"
                ),
                None,
            )

        return distinct(left) == distinct(right)
    return _comparison_values(left) == _comparison_values(right)


def _comparison_values(result) -> list[tuple]:
    if not result.rows:
        return []
    key = "borough" if "borough" in result.rows[0] else "measure"
    comparable = []
    for row in result.rows:
        values = tuple(
            (column.key, row.get(column.key))
            for column in result.columns
            if column.key in row
        )
        comparable.append((row.get(key), values))
    return sorted(comparable, key=lambda item: str(item[0]))


def _live_strategy_result(
    question: DataPathQuestion,
    payload: dict,
    elapsed_ms: float,
    config: AssistantConfigStore,
) -> LiveStrategyBenchmark:
    output = payload.get("output")
    if not isinstance(output, list):
        raise RuntimeError("The live Strategy agent returned no tool output.")
    consent = next(
        (
            item
            for item in output
            if isinstance(item, dict) and item.get("type") == "oauth_consent_request"
        ),
        None,
    )
    consent_link = consent.get("consent_link") if isinstance(consent, dict) else None
    if isinstance(consent_link, str) and consent_link:
        raise RuntimeError(
            "Strategy authorization is required. Open this one-time link, "
            f"approve the connection, and retry: {consent_link}"
        )
    query_output = None
    calls: list[AssistantToolCall] = []
    for item in output:
        if not isinstance(item, dict) or not str(item.get("type", "")).startswith(
            "mcp_"
        ):
            continue
        item_type = str(item["type"])
        name = item.get("name") or (
            "list_tools" if item_type == "mcp_list_tools" else item_type
        )
        status = item.get("status")
        calls.append(
            AssistantToolCall(
                name=str(name),
                kind="mcp",
                server_label=(
                    str(item["server_label"])
                    if item.get("server_label")
                    else "strategy_mosaic"
                ),
                status=(
                    status
                    if status in {"completed", "failed", "in_progress"}
                    else "unknown"
                ),
            )
        )
        if item.get("name") == "query" and item.get("status") == "completed":
            query_output = item.get("output")
    if not isinstance(query_output, str) or not query_output.strip():
        raise RuntimeError(
            "The live Strategy agent completed without a usable MCP query result."
        )
    result = _parse_strategy_table(question, query_output)
    usage = payload.get("usage") if isinstance(payload.get("usage"), dict) else {}
    input_tokens = _nonnegative_int(usage.get("input_tokens"))
    output_tokens = _nonnegative_int(usage.get("output_tokens"))
    if input_tokens is None or output_tokens is None:
        raise RuntimeError("The live Strategy agent returned incomplete token usage.")
    cached_tokens = _nested_nonnegative_int(usage, "input_tokens_details", "cached_tokens")
    reasoning_tokens = _nested_nonnegative_int(
        usage, "output_tokens_details", "reasoning_tokens"
    )
    total_tokens = (
        _nonnegative_int(usage.get("total_tokens"))
        or input_tokens + output_tokens
    )
    response_model = payload.get("model")
    model = (
        response_model
        if isinstance(response_model, str)
        else question.strategy.model
    )
    return LiveStrategyBenchmark(
        mode="live-mcp",
        executed_at=datetime.now(UTC).isoformat(),
        elapsed_ms=round(elapsed_ms, 1),
        model=model,
        input_tokens=input_tokens,
        cached_input_tokens=cached_tokens,
        output_tokens=output_tokens,
        reasoning_tokens=reasoning_tokens,
        total_tokens=total_tokens,
        tool_calls=calls,
        estimated_cost_usd=_estimated_cost(
            config, model, input_tokens, cached_tokens, output_tokens
        ),
        query=question.strategy.query,
        result=result,
        notice="Live Strategy Mosaic MCP query completed during this comparison.",
    )


def _parse_strategy_table(question: DataPathQuestion, output: str):
    lines = [line.strip() for line in output.splitlines() if line.strip().startswith("|")]
    if len(lines) < 3:
        raise RuntimeError("The live Strategy MCP result was not a readable table.")
    headers = [value.strip().lower() for value in lines[0].strip("|").split("|")]
    parsed: list[dict[str, str | int]] = []
    for line in lines[2:]:
        cells = [value.strip() for value in line.strip("|").split("|")]
        if len(cells) != len(headers):
            continue
        parsed.append(dict(zip(headers, cells, strict=True)))
    if question.id == "borough-totals":
        rows = [
            {
                "borough": _value(row, "borough").title(),
                "distinct_complaints": _integer(row, "distinct complaints"),
                "candidate_violations": _integer(
                    row, "candidate violation count"
                ),
            }
            for row in parsed
        ]
    else:
        rows = [
            {
                "measure": "Separate complaints",
                "count": _integer(row, "distinct complaints"),
            }
            for row in parsed
        ]
    if not rows:
        raise RuntimeError("The live Strategy MCP result contained no answer rows.")
    return question.strategy.result.model_copy(update={"rows": rows})


def _value(row: dict[str, str | int], key: str) -> str:
    for actual, value in row.items():
        if key in actual:
            return str(value)
    raise RuntimeError(f"The live Strategy MCP result omitted {key}.")


def _integer(row: dict[str, str | int], key: str) -> int:
    value = _value(row, key)
    compact = re.sub(r"[^\d-]", "", value)
    if not compact:
        raise RuntimeError(f"The live Strategy MCP result has no number for {key}.")
    return int(compact)


def _nonnegative_int(value: object) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None


def _nested_nonnegative_int(
    usage: dict, parent: str, key: str
) -> int:
    details = usage.get(parent)
    value = _nonnegative_int(details.get(key)) if isinstance(details, dict) else None
    return value or 0


def _estimated_cost(
    config: AssistantConfigStore,
    model: str,
    input_tokens: int,
    cached_tokens: int,
    output_tokens: int,
) -> float | None:
    pricing = config.pricing(model)
    if not pricing:
        return None
    cached = min(cached_tokens, input_tokens)
    return round(
        (input_tokens - cached)
        / 1_000_000
        * pricing.inputPerMillion
        + cached / 1_000_000 * pricing.cachedInputPerMillion
        + output_tokens / 1_000_000 * pricing.outputPerMillion,
        8,
    )
