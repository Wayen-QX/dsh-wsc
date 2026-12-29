# Upstream reference record

## Reference

- Project: `dsh-tool-search`
- Repository: `https://github.com/Letter2025/dsh-tool-search`
- Branch: `main`
- Locked commit: `92538e01efd98f491f5b3470ebc49ba99a839d93`
- Reference version: `0.1.11`
- License: MIT

Reference files were read from the locked `reference/dsh-tool-search` checkout recorded by the workspace plan. No reference files are modified by this project.

## Selectively adapted source

The initial P0 implementation copied the following search primitives as a starting point, with the package identity and runtime config namespace changed to `dsh-wsc`:

- `src/types.ts`
- `src/config.ts`
- `src/catalog.ts`
- `src/matcher.ts`
- `src/disclosure.ts`
- `src/ptc.ts`
- `src/sdk.ts`
- `src/engine.ts`
- `src/bridge.ts`

The original setup and custom grouping modules have since been removed. The adapted tests in `tests/unit/` now cover flat listings, configuration compatibility, ranking and disclosure.

## Deliberate differences already applied

1. Product package identity is `dsh-wsc`, not `dsh-tool-search`.
2. Runtime config path is `.dsh/dsh-wsc.json`.
3. Users maintain runtime files directly. Legacy `groups` have no effect on disclosure, source attribution or search. Keyword search is the local default; optional reranking receives `name: description` in catalog order.
4. Only `tool_search` and `tool_describe` are registered by WSC, and only when it owns discovery. The generic `tool_call` bridge is not carried into WSC because the approved design uses native direct calls and PTC SDK direct calls instead of the known incompatible generic bridge.
5. `tool_search` and `tool_describe` warm the real tool for later safe steps. In strict PTC the warm set does not rewrite `tools:sdk` or the manifest: the model uses the schema returned by `tool_describe` and invokes the admitted binding through `run_code`'s `tools.<name>`, avoiding stacked in-history system-prompt/context updates. The Host remains responsible for execution, approval, guards, conditions, and durable events.
6. The PTC renderer path remains runtime-aware and is not replaced with a fixed function-body prompt.
7. The deferred manifest uses a sorted copy of the admitted tail. It fits the full body, all names, or a count and discovery instructions; it does not declare parameter schemas. Web source blocks and workspace policy use the independent management catalog.

## Host boundary

On DSH 0.2.2-rc.5 the Native table remains Host-owned. The strict PTC listing budget and execution boundary are described in [the Host contract](contracts.md). Offline fixtures are not live Profile acceptance.
