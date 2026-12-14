import csv
import json
import os
from dataclasses import dataclass
from datetime import UTC, datetime
from io import StringIO
from pathlib import Path
from time import perf_counter
from typing import Protocol

from azure.core.exceptions import AzureError
from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobClient

from .models import DataPathCatalog, DataPathQuestion, DataPathRun


class DataPathRunner(Protocol):
    def run(self, question: DataPathQuestion) -> DataPathRun:
        raise NotImplementedError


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

    def run(self, question: DataPathQuestion) -> DataPathRun:
        started = perf_counter()
        source = _download_csv(self.account_url, self.container, question.adls.path)
        elapsed_ms = (perf_counter() - started) * 1000
        return _build_run(question, source, elapsed_ms, "live-adls")


@dataclass
class SavedDataPathRunner:
    catalog: DataPathCatalog

    def run(self, question: DataPathQuestion) -> DataPathRun:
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


def create_data_path_runner() -> DataPathRunner:
    catalog = load_catalog()
    account_url = os.getenv("ADLS_ACCOUNT_URL")
    if not account_url:
        return SavedDataPathRunner(catalog)
    return AdlsDataPathRunner(
        account_url=account_url,
        container=os.environ["ADLS_CONTAINER"],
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
