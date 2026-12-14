# Architecture overview

The demo helps a supervisor review building records without assembling the
sources, definitions, and guidance by hand.

## Strategy-first data path

```mermaid
flowchart LR
    A[NYC public data] --> B[Azure ingestion job]
    B --> C[ADLS Gen2 stable current files]
    B --> D[ADLS Gen2 dated archive]
    C --> E[Strategy ADLS Gen2 connector]
    E --> F[Strategy Mosaic model]
    F --> G[Strategy dashboard]
    F --> H[Review worklist API]
```

ADLS Gen2 is built on Blob Storage and provides a hierarchical namespace.
Strategy imports CSV files through its Azure Data Lake Storage Gen2 file-storage
connector. Strategy owns the relationships, attributes, measures, and
hierarchies.

## Why these parts are separate

The Azure ingestion job reads each source at its original grain. It writes:

- complaint problems;
- candidate violations;
- supporting 311 requests;
- a building-level summary; and
- a process manifest.

Strategy maps `building_id` and creates the business view. The app reads the
process manifest and the approved review result. It does not access raw Blob
Storage data from the browser.

## Refresh

The file layout keeps stable current paths, one Strategy folder per table, and
immutable dated archives. Strategy's Daily refresh replaces data from the
`strategy-*` folders. The archive preserves the evidence for each run.

## Current status

The deployment creates an ADLS Gen2 account and the `heat-hot-water` container.
Resource names stay in the authorized Azure deployment. Current files and a
dated archive are present.

The app uses managed identity. Shared-key storage authentication is disabled
in the public Bicep deployment. Any external Strategy connection is configured
outside this repository.

## Live comparison path

The Data Path Lab starts two read-only calls for the same saved question:

```mermaid
flowchart LR
    U[Demo visitor] --> A[Container App API]
    A --> H[Foundry hosted ADLS agent]
    H -->|managed private endpoint| S[(ADLS Gen2)]
    A --> P[Foundry Strategy prompt agent]
    P --> M[Strategy Mosaic MCP]
    H --> R[Exact result table]
    P --> R
```

The hosted agent and the prompt agent run in the new Foundry project. Its
Microsoft-managed outbound network reaches ADLS through Private Link. The
public Foundry endpoint remains authenticated and public so the demo app can
invoke it.

