import csv
from io import StringIO

from fastapi.testclient import TestClient

from app.benchmarks import _build_run, load_catalog
from app.main import app


def _csv_text(rows: list[dict[str, object]]) -> bytes:
    buffer = StringIO()
    writer = csv.DictWriter(buffer, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    return buffer.getvalue().encode("utf-8")


def test_benchmark_catalog_matches_the_saved_strategy_snapshot() -> None:
    catalog = load_catalog()

    assert catalog.mode == "saved-strategy-live-adls"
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
    assert run.json()["mode"] == "saved-adls"
    assert run.json()["matches_strategy"] is True
