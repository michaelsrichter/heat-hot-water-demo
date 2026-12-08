import json
import os
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from .models import AssistantConfiguration, AssistantModelOption


class ModelModeConfig(BaseModel):
    id: Literal["fixed", "router"]
    displayName: str
    description: str
    deployment: str
    baseline: bool = False
    model: str | None = None
    version: str | None = None
    routingMode: str | None = None


class ModelPricingConfig(BaseModel):
    inputPerMillion: float = Field(gt=0)
    cachedInputPerMillion: float = Field(gt=0)
    outputPerMillion: float = Field(gt=0)


class AssistantDefinition(BaseModel):
    displayName: str
    defaultMode: Literal["fixed", "router"]
    fixed: ModelModeConfig
    router: ModelModeConfig
    pricing: dict[str, ModelPricingConfig]
    pricingSource: str


class ModelsDefinition(BaseModel):
    assistant: AssistantDefinition


def models_config_path() -> Path:
    return Path(__file__).resolve().parents[2] / "config" / "models.json"


class AssistantConfigStore:
    def __init__(self, definition: AssistantDefinition) -> None:
        self.definition = definition

    @classmethod
    def load(cls, path: Path | None = None) -> "AssistantConfigStore":
        selected_path = path or models_config_path()
        payload = json.loads(selected_path.read_text(encoding="utf-8"))
        return cls(ModelsDefinition.model_validate(payload).assistant)

    def mode(self, mode: Literal["fixed", "router"]) -> ModelModeConfig:
        return self.definition.fixed if mode == "fixed" else self.definition.router

    def pricing(self, response_model: str | None) -> ModelPricingConfig | None:
        if not response_model:
            return None
        exact = self.definition.pricing.get(response_model)
        if exact:
            return exact
        matches = [
            (name, pricing)
            for name, pricing in self.definition.pricing.items()
            if response_model.startswith(f"{name}-")
        ]
        if not matches:
            return None
        return max(matches, key=lambda item: len(item[0]))[1]

    def public_configuration(
        self, endpoint_configured: bool
    ) -> AssistantConfiguration:
        practice = os.getenv("FAKE_AI", "0") == "1"
        router_configured = os.getenv("HPD_ASSISTANT_ROUTER_AVAILABLE", "0") == "1"
        modes: list[AssistantModelOption] = []
        for mode_config in (self.definition.fixed, self.definition.router):
            if practice:
                status = "practice"
            elif endpoint_configured and (
                mode_config.id == "fixed" or router_configured
            ):
                status = "configured"
            else:
                status = "not_configured"
            modes.append(
                AssistantModelOption(
                    id=mode_config.id,
                    display_name=mode_config.displayName,
                    description=mode_config.description,
                    requested_model=mode_config.deployment,
                    status=status,
                    baseline=mode_config.baseline,
                )
            )
        return AssistantConfiguration(
            display_name=self.definition.displayName,
            default_model_mode=self.definition.defaultMode,
            model_modes=modes,
            pricing_source=self.definition.pricingSource,
        )
