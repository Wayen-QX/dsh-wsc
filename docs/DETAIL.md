# DSH Workspace Control

`dsh-wsc` is the DSH Workspace Control bundle. It provides the on-demand tool-search foundation, Profile/Workspace policy storage, and a native-feeling Client surface attached to the active Session header and composer dock.

## Scope

- Search and describe tools without requiring user-defined groups.
- Keep necessary management tools and explicitly configured core tools visible.
- Load searched tools for later steps without bypassing the Host execution, approval, guard, or session-log paths.
- Fall back to deterministic keyword search when no rerank matcher is configured or the matcher fails.
- Open a compact workspace configuration overlay from the Session header or composer status row.
- Review General, Tools, Skills, and Diagnostics tabs with token-based theme styling.

The current UI milestone is implemented and locally checked, but live installation into the active Web Profile and request-level Host/Client transport remain separate verification steps. Workspace-specific remote selection, default-setting writes, and conflict records are not yet claimed complete.
