# DSH Workspace Control

`dsh-wsc` is the planned DSH Workspace Control bundle. The current development milestone provides the on-demand tool-search foundation adapted from `dsh-tool-search` 0.1.11, while the Profile/Workspace configuration and management UI are implemented in subsequent milestones.

## Scope

- Search and describe tools without requiring user-defined groups.
- Keep necessary management tools and explicitly configured core tools visible.
- Load searched tools for later steps without bypassing the Host execution, approval, guard, or session-log paths.
- Fall back to deterministic keyword search when no rerank matcher is configured or the matcher fails.

Workspace defaults, source diagnostics, Skill controls, and the Chinese management panel remain subject to the verification gates recorded in the project implementation plan.
