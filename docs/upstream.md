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

The initial P0 implementation copies the following search primitives as a starting point, with the package identity and runtime config namespace changed to `dsh-wsc`:

- `src/types.ts`
- `src/config.ts`
- `src/catalog.ts`
- `src/groups.ts`
- `src/matcher.ts`
- `src/disclosure.ts`
- `src/ptc.ts`
- `src/sdk.ts`
- `src/engine.ts`
- `src/bridge.ts`
- `src/setup.ts`

The reference tests for configuration, groups, matcher, and disclosure were copied into `tests/unit/` and adjusted for the new source layout and product decisions.

## Deliberate differences already applied

1. Product package identity is `dsh-wsc`, not `dsh-tool-search`.
2. Runtime config path is `.dsh/dsh-wsc.json`.
3. User-facing setup skill is named `dsh-wsc-setup`.
4. Only `tool_search` and `tool_describe` are registered as eager bridge tools. The generic `tool_call` bridge is not carried into WSC because the approved design uses native direct calls and PTC SDK direct calls instead of the known incompatible generic bridge.
5. `tool_search` and `tool_describe` warm the real tool for later safe steps. In strict PTC the warm set does not rewrite `tools:sdk` or the manifest: the model uses the schema returned by `tool_describe` and invokes the admitted binding through `run_code`'s `tools.<name>`, avoiding stacked in-history system-prompt/context updates. The Host remains responsible for execution, approval, guards, conditions, and durable events.
6. The PTC renderer path remains runtime-aware and is not replaced with a fixed function-body prompt.

## Not yet claimed

The copied search foundation does not yet satisfy the complete WSC product scope. Profile/Workspace two-layer configuration, source attribution, conflict diagnostics, normal Web defaults, Skill model-side policy, Client management UI, lifecycle recovery, and isolated install verification remain implementation and acceptance work.
