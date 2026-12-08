from pathlib import Path

from fastapi.testclient import TestClient

from app.assistant_config import AssistantConfigStore
from app.briefings import _response_telemetry, _responses_url
from app.fixtures import ScenarioRepository
from app.main import app
from app.models import AlertThresholds, AssistantPreferences
from app.services import ProvisionalEligibilityEvaluator, ReviewCoordinator

FIXTURE = Path(__file__).parents[1] / "data" / "practice-scenarios.json"


def test_starting_scenario_queues_three_alerts_for_person_review() -> None:
    run = ReviewCoordinator(ScenarioRepository(FIXTURE)).run("winter-start")

    assert run.eligible_count == 2
    assert run.strategy_count == 3
    assert run.alerted_building_count == 3
    assert {item.building_id for item in run.items} == {"BLD-101", "BLD-102", "BLD-103"}
    assert {item.state for item in run.items} == {"new", "needs_verification"}
    assert {item.owner_team for item in run.items} == {
        "Bronx Response Team",
        "Brooklyn North Response Team",
        "Manhattan Housing Response Team",
    }
    assert all(item.action_plan for item in run.items)


def test_later_scenario_carries_items_forward_and_handles_closed_violation() -> None:
    run = ReviewCoordinator(ScenarioRepository(FIXTURE)).run("one-week-later")

    assert run.eligible_count == 3
    assert run.strategy_count == 4
    by_id = {item.building_id: item for item in run.items}
    assert by_id["BLD-101"].state == "carried_forward"
    assert by_id["BLD-102"].state == "carried_forward"
    assert by_id["BLD-103"].state == "needs_verification"
    assert "BLD-105" not in by_id
    assert by_id["BLD-106"].state == "new"


def test_review_can_focus_on_one_service_area() -> None:
    run = ReviewCoordinator(ScenarioRepository(FIXTURE)).run(
        "winter-start",
        "Brooklyn Heights",
        AlertThresholds(complaint_count=2, violation_count=2, window_days=14),
    )

    assert {item.building_id for item in run.items} == {"BLD-105"}
    assert run.eligible_count == 1
    assert run.strategy_count == 1


def test_alert_uses_either_threshold_inside_the_selected_window() -> None:
    coordinator = ReviewCoordinator(ScenarioRepository(FIXTURE))
    run = coordinator.run(
        "one-week-later",
        alert_thresholds=AlertThresholds(
            complaint_count=10,
            violation_count=2,
            window_days=14,
        ),
    )

    assert {item.building_id for item in run.items} == {
        "BLD-101",
        "BLD-102",
        "BLD-103",
    }
    assert all("violations" in item.alert_reasons for item in run.items)


def test_shorter_alert_window_can_remove_an_alert() -> None:
    coordinator = ReviewCoordinator(ScenarioRepository(FIXTURE))
    fourteen_day = coordinator.run(
        "one-week-later",
        "Brooklyn Heights",
        AlertThresholds(complaint_count=3, violation_count=2, window_days=14),
    )
    seven_day = coordinator.run(
        "one-week-later",
        "Brooklyn Heights",
        AlertThresholds(complaint_count=3, violation_count=2, window_days=7),
    )

    assert {item.building_id for item in fourteen_day.items} == {"BLD-106"}
    assert seven_day.items == []


def test_practice_source_record_is_a_readable_page() -> None:
    with TestClient(app) as client:
        response = client.get(
            "/practice-records/winter-start/BLD-101",
        )

    assert response.status_code == 200
    assert "River Court" in response.text
    assert "Synthetic practice record" in response.text
    assert "BLD-101" in response.text
    assert "Resident" not in response.text


def test_missing_practice_source_record_is_not_found() -> None:
    with TestClient(app) as client:
        response = client.get(
            "/practice-records/winter-start/not-a-building",
        )

    assert response.status_code == 404


def test_missing_scenario_is_rejected() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/reviews/run",
            headers={"X-Demo-Session": "12345678-1234-1234-1234-123456789012"},
            json={"scenario_id": "not-real"},
        )

    assert response.status_code == 404


def test_unbounded_session_is_rejected() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/reviews/run",
            json={"scenario_id": "winter-start"},
        )

    assert response.status_code == 400


def test_review_is_rate_limited() -> None:
    headers = {"X-Demo-Session": "rate-limit-session-123456789012345"}
    with TestClient(app) as client:
        responses = [
            client.post(
                "/api/reviews/run",
                headers=headers,
                json={"scenario_id": "winter-start"},
            )
            for _ in range(7)
        ]

    assert responses[-1].status_code == 429


def test_future_recorded_date_is_not_eligible() -> None:
    repository = ScenarioRepository(FIXTURE)
    scenario = repository.by_id("winter-start")
    building = next(item for item in scenario.buildings if item.building_id == "BLD-102")

    eligible, reason = ProvisionalEligibilityEvaluator().evaluate(
        building, scenario.simulated_review_date
    )

    assert eligible is False
    assert "not passed" in reason


def test_health_is_explicitly_a_practice_state() -> None:
    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "available"
    assert response.json()["checks"]["strategy"] == "bundled-snapshot"
    assert response.json()["data_notice"]
    assert response.json()["checks"]["foundry"] == "practice"


def test_overview_exposes_the_adls_to_strategy_process() -> None:
    with TestClient(app) as client:
        response = client.get("/api/overview")

    pipeline = response.json()["data_pipeline"]
    assert response.status_code == 200
    assert pipeline["mode"] == "adls-gen2-strategy"
    assert [step["id"] for step in pipeline["steps"]] == [
        "public-data",
        "prepare",
        "store",
        "connect",
        "model",
        "briefing",
        "present",
    ]
    assert response.json()["strategy_connection"] == "adls_scheduled"
    assert "Brooklyn Heights" in response.json()["service_areas"]


def test_practice_review_includes_a_cited_strategy_briefing() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/reviews/run",
            headers={"X-Demo-Session": "briefing-session-12345678901234567"},
            json={"scenario_id": "winter-start"},
        )

    briefing = response.json()["briefing"]
    assert response.status_code == 200
    assert briefing["mode"] == "practice"
    assert "Strategy Mosaic" in briefing["text"]
    assert "Action plan by service area" in briefing["text"]
    assert "Bronx Response Team" in briefing["text"]
    assert briefing["citations"]


def test_foundry_endpoint_preserves_the_protocol_query_string() -> None:
    endpoint = (
        "https://example.services.ai.azure.com/api/projects/demo/agents/"
        "hpd/endpoint/protocols/openai/responses?api-version=v1"
    )

    assert _responses_url(endpoint) == endpoint


def test_router_cost_uses_provider_tokens_and_fixed_baseline() -> None:
    telemetry = _response_telemetry(
        {
            "id": "resp_1",
            "model": "gpt-5.4-nano-2026-03-17",
            "usage": {
                "input_tokens": 1000,
                "input_tokens_details": {"cached_tokens": 400},
                "output_tokens": 200,
                "output_tokens_details": {"reasoning_tokens": 50},
            },
            "output": [],
            "hpd_assistant": {
                "tool_calls": [
                    {
                        "type": "mcp_call",
                        "name": "query",
                        "server_label": "strategy_tools",
                        "status": "completed",
                    }
                ]
            },
        },
        AssistantPreferences(model_mode="router"),
        AssistantConfigStore.load(),
    )

    assert telemetry.response_model == "gpt-5.4-nano-2026-03-17"
    assert telemetry.model_attribution == "provider"
    assert telemetry.usage.input_tokens == 1000
    assert telemetry.usage.reasoning_tokens == 50
    assert telemetry.tool_call_count == 1
    assert telemetry.tool_calls[0].server_label == "strategy_tools"
    assert telemetry.cost.status == "estimated"
    assert telemetry.cost.savings_usd is not None
    assert telemetry.cost.savings_usd > 0


def test_router_alias_never_becomes_model_attribution() -> None:
    telemetry = _response_telemetry(
        {
            "model": "hpd-assistant-router",
            "usage": {"input_tokens": 100, "output_tokens": 20},
            "output": [],
        },
        AssistantPreferences(model_mode="router"),
        AssistantConfigStore.load(),
    )

    assert telemetry.response_model is None
    assert telemetry.model_attribution == "unavailable"
    assert telemetry.cost.status == "unavailable"


def test_fixed_deployment_alias_uses_the_configured_model_mapping() -> None:
    telemetry = _response_telemetry(
        {
            "model": "gpt-5-4-mini",
            "usage": {"input_tokens": 100, "output_tokens": 20},
            "output": [],
        },
        AssistantPreferences(model_mode="fixed"),
        AssistantConfigStore.load(),
    )

    assert telemetry.response_model == "gpt-5.4-mini"
    assert telemetry.model_attribution == "configured"
    assert telemetry.cost.status == "estimated"


def test_bounded_plan_options_are_rejected() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/reviews/run",
            headers={"X-Demo-Session": "bounded-options-12345678901234567"},
            json={
                "scenario_id": "winter-start",
                "alert_thresholds": {
                    "complaint_count": 21,
                    "violation_count": 2,
                    "window_days": 14,
                },
                "preferences": {
                    "objective": "x" * 181,
                },
            },
        )

    assert response.status_code == 422
