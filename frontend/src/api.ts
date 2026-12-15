import type {
  AlertThresholds,
  AssistantPreferences,
  DataPathCatalog,
  DataPathProgressEvent,
  DataPathRaceRun,
  Overview,
  ReviewRun,
} from "./types";

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new Error(
      payload?.detail ?? `Request failed with status ${response.status}.`,
    );
  }
  return (await response.json()) as T;
}

export async function getOverview(): Promise<Overview> {
  return readJson<Overview>(await fetch("/api/overview"));
}

export async function getDataPathCatalog(): Promise<DataPathCatalog> {
  return readJson<DataPathCatalog>(await fetch("/api/data-path/catalog"));
}

export async function runDataPath(
  questionId: string,
  sessionId: string,
): Promise<DataPathRaceRun> {
  return readJson<DataPathRaceRun>(
    await fetch("/api/data-path/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Demo-Session": sessionId,
      },
      body: JSON.stringify({ question_id: questionId }),
    }),
  );
}

export async function streamDataPath(
  questionId: string,
  sessionId: string,
  onProgress: (event: DataPathProgressEvent) => void,
): Promise<DataPathRaceRun> {
  const response = await fetch("/api/data-path/run/stream", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Demo-Session": sessionId,
    },
    body: JSON.stringify({ question_id: questionId }),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new Error(
      payload?.detail ?? `Request failed with status ${response.status}.`,
    );
  }
  if (!response.body) {
    throw new Error("The live execution stream was not available.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: DataPathRaceRun | null = null;
  while (true) {
    const chunk = await reader.read();
    buffer += decoder.decode(chunk.value, { stream: !chunk.done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as
        | DataPathProgressEvent
        | { type: "result"; result: DataPathRaceRun }
        | { type: "error"; message: string };
      if (event.type === "progress") onProgress(event);
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "result") result = event.result;
    }
    if (chunk.done) break;
  }
  if (!result) {
    throw new Error("The live execution stream ended without a result.");
  }
  return result;
}

export async function runReview(
  scenarioId: string,
  sessionId: string,
  serviceArea?: string,
  alertThresholds?: AlertThresholds,
  preferences?: AssistantPreferences,
): Promise<ReviewRun> {
  return readJson<ReviewRun>(
    await fetch("/api/reviews/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Demo-Session": sessionId,
      },
      body: JSON.stringify({
        scenario_id: scenarioId,
        service_area: serviceArea,
        alert_thresholds: alertThresholds,
        preferences,
      }),
    }),
  );
}
