from abc import ABC, abstractmethod
from datetime import UTC, date, datetime

from .fixtures import ScenarioRepository
from .models import (
    AlertThresholds,
    AssistantPreferences,
    BuildingSnapshot,
    Citation,
    ReviewItem,
    ReviewRun,
    Scenario,
)

RULE_VERSION = "alert-practice-0.2"


class EligibilityEvaluator(ABC):
    @abstractmethod
    def evaluate(self, building: BuildingSnapshot, review_date: date) -> tuple[bool, str]:
        raise NotImplementedError


class ProvisionalEligibilityEvaluator(EligibilityEvaluator):
    minimum_complaints = 2

    def evaluate(self, building: BuildingSnapshot, review_date: date) -> tuple[bool, str]:
        violation = building.violation
        if (
            violation.classification != "approved_heat_or_hot_water"
            or violation.status == "unknown"
            or violation.recorded_correct_by_date is None
        ):
            return False, "A required field or approved classification is missing."
        eligible = (
            violation.status == "open"
            and violation.recorded_correct_by_date < review_date
            and building.distinct_complaints >= self.minimum_complaints
        )
        if eligible:
            return True, (
                f"The recorded correction date passed and the building has "
                f"{building.distinct_complaints} distinct complaints."
            )
        if violation.status == "closed":
            return False, "The violation was recorded as closed in this snapshot."
        if violation.recorded_correct_by_date >= review_date:
            return False, "The recorded correction date has not passed in this scenario."
        return False, "The practice repeat-complaint minimum was not reached."


class BuildingAlertEvaluator:
    def evaluate(
        self, building: BuildingSnapshot, thresholds: AlertThresholds
    ) -> tuple[bool, str, list[str], int, int]:
        matching_counts = next(
            (
                item
                for item in building.window_counts
                if item.window_days == thresholds.window_days
            ),
            None,
        )
        if matching_counts is None:
            raise ValueError(
                f"Building {building.building_id} has no "
                f"{thresholds.window_days}-day counts."
            )

        reasons: list[str] = []
        if matching_counts.complaints >= thresholds.complaint_count:
            reasons.append("complaints")
        if matching_counts.candidate_violations >= thresholds.violation_count:
            reasons.append("violations")
        if not reasons:
            return (
                False,
                (
                    "The saved building counts are below both alert thresholds for "
                    f"the {thresholds.window_days}-day window."
                ),
                reasons,
                matching_counts.complaints,
                matching_counts.candidate_violations,
            )

        reason_text = []
        if "complaints" in reasons:
            reason_text.append(
                f"{matching_counts.complaints} complaints met the "
                f"{thresholds.complaint_count}-complaint threshold"
            )
        if "violations" in reasons:
            reason_text.append(
                f"{matching_counts.candidate_violations} candidate violations met the "
                f"{thresholds.violation_count}-violation threshold"
            )
        return (
            True,
            (
                "Alert queued for person review because "
                + " or ".join(reason_text)
                + f" in {thresholds.window_days} days."
            ),
            reasons,
            matching_counts.complaints,
            matching_counts.candidate_violations,
        )


class ReviewItemBuilder:
    def __init__(self, evaluator: BuildingAlertEvaluator) -> None:
        self._evaluator = evaluator

    def build(
        self,
        scenario: Scenario,
        previously_alerted: set[str],
        thresholds: AlertThresholds,
    ) -> list[ReviewItem]:
        items: list[ReviewItem] = []
        for building in scenario.buildings:
            alerted, trigger, alert_reasons, complaint_count, violation_count = (
                self._evaluator.evaluate(building, thresholds)
            )
            violation = building.violation
            needs_verification = (
                violation.status == "unknown"
                or violation.recorded_correct_by_date is None
                or violation.classification != "approved_heat_or_hot_water"
            )
            if not alerted:
                continue

            if needs_verification:
                state = "needs_verification"
            elif building.building_id in previously_alerted:
                state = "carried_forward"
            else:
                state = "new"

            unknowns = []
            if violation.status == "unknown":
                unknowns.append("The violation status is unknown in this snapshot.")
            if violation.recorded_correct_by_date is None:
                unknowns.append("A usable recorded correction date is missing.")
            if violation.classification != "approved_heat_or_hot_water":
                unknowns.append("The heat and hot-water classification needs review.")

            if needs_verification:
                action_plan = [
                    f"Assign this alert to the {building.owner_team}.",
                    (
                        "Open the current source record and fill the missing or uncertain "
                        "violation fields."
                    ),
                    (
                        "Compare the result with the official HPD heat and hot-water "
                        "guidance before choosing a response."
                    ),
                ]
            else:
                action_plan = [
                    f"Assign this alert to the {building.owner_team}.",
                    (
                        "Confirm the complaint and candidate-violation counts in the "
                        f"selected {thresholds.window_days}-day window."
                    ),
                    (
                        "Open the cited building record and compare the current source "
                        "with the alert preview."
                    ),
                    "Document the official follow-up outside this demo.",
                ]

            items.append(
                ReviewItem(
                    building_id=building.building_id,
                    building_label=building.label,
                    borough=building.borough,
                    service_area=building.service_area,
                    owner_team=building.owner_team,
                    state=state,
                    trigger=trigger,
                    rule_version=RULE_VERSION,
                    alert_reasons=alert_reasons,
                    alert_window_days=thresholds.window_days,
                    complaint_count=complaint_count,
                    candidate_violation_count=violation_count,
                    observed_facts=[
                        f"Violation {violation.violation_id} is recorded as {violation.status}.",
                        (
                            f"The recorded correction date is "
                            f"{violation.recorded_correct_by_date or 'not available'}."
                        ),
                        (
                            f"{complaint_count} complaints and {violation_count} "
                            f"candidate violations appear inside the "
                            f"{thresholds.window_days}-day alert window."
                        ),
                    ],
                    unknowns=unknowns,
                    suggested_follow_up=(
                        f"The {building.owner_team} should verify the cited records and "
                        "current official guidance. A person chooses any official follow-up."
                    ),
                    action_plan=action_plan,
                    source_snapshot_date=scenario.source_snapshot_date,
                    simulated_review_date=scenario.simulated_review_date,
                    citations=[
                        Citation(
                            title="Practice building record",
                            url=(
                                f"/practice-records/{scenario.id}/"
                                f"{building.building_id}"
                            ),
                            scope="data",
                            passage="Synthetic record for the selected source snapshot.",
                        ),
                        Citation(
                            title="HPD heat and hot water information",
                            url=(
                                "https://www.nyc.gov/site/hpd/"
                                "services-and-information/heat-and-hot-water-information.page"
                            ),
                            scope="guidance",
                            passage=(
                                "Use the current HPD page for official heat and hot-water "
                                "requirements. This demo does not restate a legal deadline."
                            ),
                        ),
                    ],
                )
            )
        return items


class ReviewCoordinator:
    def __init__(self, repository: ScenarioRepository) -> None:
        self._repository = repository
        self._evaluator = BuildingAlertEvaluator()
        self._builder = ReviewItemBuilder(self._evaluator)

    def _alerted_count(
        self, scenario: Scenario, thresholds: AlertThresholds
    ) -> int:
        return sum(
            1
            for building in scenario.buildings
            if self._evaluator.evaluate(building, thresholds)[0]
        )

    def run(
        self,
        scenario_id: str,
        service_area: str | None = None,
        alert_thresholds: AlertThresholds | None = None,
        preferences: AssistantPreferences | None = None,
    ) -> ReviewRun:
        thresholds = alert_thresholds or AlertThresholds()
        selected_preferences = preferences or AssistantPreferences()
        scenario = self._repository.by_id(scenario_id)
        if service_area:
            scenario = scenario.model_copy(
                update={
                    "buildings": [
                        building
                        for building in scenario.buildings
                        if building.service_area == service_area
                    ]
                }
            )
        all_scenarios = self._repository.load_all()
        previous_dates = [
            item
            for item in all_scenarios
            if item.simulated_review_date < scenario.simulated_review_date
        ]
        previously_alerted: set[str] = set()
        for previous in previous_dates:
            for building in previous.buildings:
                if service_area and building.service_area != service_area:
                    continue
                alerted = self._evaluator.evaluate(building, thresholds)[0]
                if alerted:
                    previously_alerted.add(building.building_id)

        started_at = datetime.now(UTC)
        items = self._builder.build(scenario, previously_alerted, thresholds)
        eligible_count = sum(item.state in {"new", "carried_forward"} for item in items)
        alerted_count = self._alerted_count(scenario, thresholds)
        return ReviewRun(
            scenario_id=scenario.id,
            mode="practice",
            started_at=started_at.isoformat(),
            completed_at=datetime.now(UTC).isoformat(),
            rule_version=RULE_VERSION,
            steps=[
                "Checked the saved source snapshot.",
                (
                    f"Applied the {thresholds.complaint_count}-complaint and "
                    f"{thresholds.violation_count}-candidate-violation alert thresholds "
                    f"to the {thresholds.window_days}-day window."
                ),
                "Retrieved the approved practice guidance links.",
                "Grouped buildings by borough and neighborhood service area.",
                "Queued a person-reviewed plan for each building that crossed either threshold.",
                (
                    f"Reconciled {alerted_count} alert "
                    f"{'record' if alerted_count == 1 else 'records'} with the same "
                    "threshold preview shown to the visitor."
                ),
            ],
            eligible_count=eligible_count,
            strategy_count=alerted_count,
            alerted_building_count=alerted_count,
            items=items,
            alert_thresholds=thresholds,
            preferences=selected_preferences,
        )

