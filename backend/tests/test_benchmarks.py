import csv
import json
from io import StringIO

import pytest
from fastapi.testclient import TestClient

from app.assistant_config import AssistantConfigStore
from app.benchmarks import (
    FoundryAdlsDataPathRunner,
    LiveStrategyDataPathRunner,
    _build_run,
    _live_strategy_result,
    load_catalog,
)
from app.main import app


def _csv_text(rows: list[dict[str, object]]) -> bytes:
    buffer = StringIO()
    writer = csv.DictWriter(buffer, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue().encode("utf-8")


def test_benchmark_catalog_matches_the_saved_strategy_snapshot() -> None:
    catalog = load_catalog()

    assert catalog.mode == "live-head-to-head"
    assert catalog.snapshot_end == "2026-11-24"
    assert [question.id for question in catalog.questions] == [
        "borough-totals",
        "complaint-deduplication",
    ]
    boroughs = catalog.questions[0].strategy.result.rows
    assert sum(row["distinct_complaints"] for row in boroughs) == 31189
    assert sum(row["candidate_violations"] for row in boroughs) == 4458


def test_borough_run_reads_governed_building_summary_without_raw_rows() -> None:
    question = load_catalog().questions[0]
    source = _csv_text(
        [
            {
                "borough": "BRONX",
                "distinct_complaints": 10291,
                "candidate_violation_count": 1875,
            }
        ]
    )

    run = _build_run(question, source, elapsed_ms=12.5, mode="live-adls")

    assert run.source_rows == 1
    assert run.elapsed_ms == 12.5
    assert run.result.rows == [
        {
            "borough": "Bronx",
            "distinct_complaints": 10291,
            "candidate_violations": 1875,
        }
    ]
    assert run.matches_strategy is False


def test_deduplication_run_only_compares_the_approved_distinct_count() -> None:
    question = load_catalog().questions[1]
    changed_strategy = question.strategy.model_copy(
        update={
            "result": question.strategy.result.model_copy(
                update={
                    "rows": [
                        {"measure": "Separate complaints", "count": 2},
                    ]
                }
            )
        }
    )
    question = question.model_copy(update={"strategy": changed_strategy})
    source = _csv_text(
        [
            {"complaint_id": "1", "problem_id": "10"},
            {"complaint_id": "1", "problem_id": "11"},
            {"complaint_id": "2", "problem_id": "12"},
        ]
    )

    run = _build_run(question, source, elapsed_ms=4.2, mode="live-adls")

    assert [row["count"] for row in run.result.rows] == [3, 2, 1]
    assert run.matches_strategy is True


def test_saved_data_path_route_is_bounded_and_labeled() -> None:
    with TestClient(app) as client:
        catalog = client.get("/api/data-path/catalog")
        run = client.post(
            "/api/data-path/run",
            json={"question_id": "borough-totals"},
            headers={"X-Demo-Session": "a" * 32},
        )

    assert catalog.status_code == 200
    assert len(catalog.json()["questions"]) == 2
    assert run.status_code == 200
    assert run.json()["mode"] == "saved-replay"
    assert run.json()["adls"]["mode"] == "saved-adls"
    assert run.json()["strategy"]["mode"] == "saved-mcp"
    assert run.json()["matches"] is True


def test_streamed_data_path_route_reports_progress_and_result() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/data-path/run/stream",
            json={"question_id": "borough-totals"},
            headers={"X-Demo-Session": "b" * 32},
        )

    events = [
        json.loads(line)
        for line in response.text.splitlines()
        if line.strip()
    ]
    progress = [event for event in events if event["type"] == "progress"]
    result = next(event for event in events if event["type"] == "result")

    assert response.status_code == 200
    assert progress[0]["stage"] == "race.started"
    assert any(event["stage"] == "adls.started" for event in progress)
    assert any(event["stage"] == "mosaic.completed" for event in progress)
    assert all("SELECT" not in event["label"] for event in progress)
    assert result["result"]["matches"] is True


def test_strategy_stream_reports_observed_tool_lifecycle_only() -> None:
    class Response:
        @staticmethod
        def iter_lines():
            final = {
                "model": "gpt-5.4-nano-2026-03-17",
                "usage": {
                    "input_tokens": 200,
                    "output_tokens": 20,
                    "total_tokens": 220,
                },
                "output": [],
            }
            lines = [
                {"type": "response.created"},
                {
                    "type": "response.output_item.added",
                    "item": {"type": "mcp_list_tools"},
                },
                {
                    "type": "response.output_item.done",
                    "item": {"type": "mcp_list_tools"},
                },
                {
                    "type": "response.output_item.added",
                    "item": {"type": "mcp_call", "name": "get_projects"},
                },
                {
                    "type": "response.output_item.done",
                    "item": {
                        "type": "mcp_call",
                        "name": "get_projects",
                        "output": "private tool output",
                    },
                },
                {
                    "type": "response.output_item.added",
                    "item": {"type": "message"},
                },
                {"type": "response.completed", "response": final},
            ]
            return [
                *(f"data: {json.dumps(line)}" for line in lines),
                "data: [DONE]",
            ]

    progress: list[dict[str, object]] = []
    result = LiveStrategyDataPathRunner._read_stream(
        Response(), progress.append
    )

    assert result["model"] == "gpt-5.4-nano-2026-03-17"
    assert [event["tool"] for event in progress].count("get_projects") == 2
    assert all("private tool output" not in event["label"] for event in progress)


def test_live_strategy_request_pins_the_prevalidated_tool_path(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    request_body: dict[str, object] = {}

    class Credential:
        @staticmethod
        def get_token(scope: str):
            assert scope == "https://ai.azure.com/.default"
            return type("Token", (), {"token": "test-token"})()

    class Response:
        @staticmethod
        def raise_for_status() -> None:
            return None

        @staticmethod
        def json() -> dict:
            return {}

    class Client:
        @staticmethod
        def post(url: str, **kwargs):
            assert url == "https://foundry.example/responses"
            request_body.update(kwargs["json"])
            return Response()

    monkeypatch.setattr(
        "app.benchmarks._live_strategy_result",
        lambda *args: "result",
    )
    runner = LiveStrategyDataPathRunner(
        endpoint="https://foundry.example/responses",
        credential=Credential(),
        client=Client(),
        config=AssistantConfigStore.load(),
    )

    assert runner.run(load_catalog().questions[0]) == "result"
    prompt = str(request_body["input"])
    assert "do not call get_semantics or get_mosaic_models" in prompt
    assert "Call query exactly once" in prompt


def test_live_strategy_result_uses_the_mcp_query_output() -> None:
    question = load_catalog().questions[0]
    payload = {
        "model": "gpt-5.4-nano-2026-03-17",
        "usage": {
            "input_tokens": 2332,
            "input_tokens_details": {"cached_tokens": 1788},
            "output_tokens": 424,
            "output_tokens_details": {"reasoning_tokens": 197},
            "total_tokens": 2756,
        },
        "output": [
            {
                "type": "mcp_list_tools",
                "server_label": "strategy_mosaic",
            },
            {
                "type": "mcp_call",
                "name": "query",
                "server_label": "strategy_mosaic",
                "status": "completed",
                "output": (
                    "| Borough | Distinct Complaints | Candidate Violation Count |\n"
                    "| --- | ---: | ---: |\n"
                    "| BRONX | 10,291 | 1,875 |\n"
                    "| BROOKLYN | 8,860 | 1,086 |\n"
                    "| MANHATTAN | 7,650 | 1,080 |\n"
                    "| QUEENS | 4,139 | 375 |\n"
                    "| STATEN ISLAND | 249 | 42 |"
                ),
            },
        ],
    }

    result = _live_strategy_result(
        question, payload, 17973, AssistantConfigStore.load()
    )

    assert result.mode == "live-mcp"
    assert result.total_tokens == 2756
    assert result.estimated_cost_usd == 0.00067456
    assert len(result.tool_calls) == 2
    assert result.result.rows[0] == {
        "borough": "Bronx",
        "distinct_complaints": 10291,
        "candidate_violations": 1875,
    }


def test_live_strategy_result_returns_the_one_time_oauth_link() -> None:
    question = load_catalog().questions[0]
    consent_link = "https://consent.example/approve"
    payload = {
        "output": [
            {
                "type": "oauth_consent_request",
                "consent_link": consent_link,
                "server_label": "strategy_mosaic",
            }
        ]
    }

    with pytest.raises(RuntimeError, match=consent_link):
        _live_strategy_result(
            question,
            payload,
            1000,
            AssistantConfigStore.load(),
        )


def test_hosted_adls_runner_returns_only_the_bounded_aggregate() -> None:
    class Credential:
        @staticmethod
        def get_token(scope: str):
            assert scope == "https://ai.azure.com/.default"
            return type("Token", (), {"token": "test-token"})()

    class Response:
        def raise_for_status(self) -> None:
            return None

        @staticmethod
        def json() -> dict:
            return {
                "hpd_assistant": {
                    "data_path": {
                        "path": "strategy-buildings/building-review.csv",
                        "source_bytes": 1581628,
                        "source_rows": 10163,
                        "result": {
                            "columns": [
                                {"key": "borough", "label": "Borough", "kind": "text"},
                                {
                                    "key": "distinct_complaints",
                                    "label": "Separate complaints",
                                    "kind": "number",
                                },
                                {
                                    "key": "candidate_violations",
                                    "label": "Possible violations",
                                    "kind": "number",
                                },
                            ],
                            "rows": load_catalog().questions[0].strategy.result.rows,
                        },
                    }
                }
            }

    class Client:
        @staticmethod
        def post(url: str, **kwargs):
            assert url == "https://foundry.example/responses"
            assert kwargs["json"]["metadata"]["hpd_data_path_question"] == "borough-totals"
            return Response()

    runner = FoundryAdlsDataPathRunner(
        endpoint="https://foundry.example/responses",
        credential=Credential(),
        client=Client(),
    )

    result = runner.run(load_catalog().questions[0])

    assert result.mode == "live-adls"
    assert result.source_rows == 10163
    assert result.matches_strategy is True
