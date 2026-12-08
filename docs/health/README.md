# Health

The local `/health` response reports `available` for Practice. It means the saved
fictional data and deterministic rule are usable. It does not prove that ADLS,
Strategy, or HPD Assistant is live.

| Component | Current state |
|---|---|
| Practice data | configured |
| ADLS manifest | network-isolated in the current deployment |
| Strategy | daily ADLS refresh configured |
| HPD Assistant | deployed `hpd-review-agent`; public review returns a live plan |

Before release, add ADLS freshness checks, Strategy expected-denial probes, and
guidance retrieval without paid model inference. Cache and coalesce health
probes. Never schedule paid model calls just to paint a component green.

If ADLS is configured and `current/manifest.json` cannot be read, the API
returns the bundled governed export with `manifest_source=bundled-snapshot` and
a visible notice. The bundled data keeps its original snapshot date. It is not
presented as a live ADLS read.
