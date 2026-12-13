# dsh-wsc

DSH workspace control: on-demand tool exposure, workspace defaults, and a read-only Skill list.

## What it does

`dsh-wsc` is an optional plugin for DeepSeek Harness (DSH). It provides:

* **On-demand tool exposure in the PTC preset**: the first request declares only `tool_search` / `tool_describe` plus a tool manifest; matched business tools expand on later steps.
* A dedicated Workspace control section in Settings (General / Tools / Skills / Diagnostics), with a composer status line that expands a short resident-tool list.
* Tools grouped by source block, with block-level on-demand/resident switches checked against the live membership and revision.
* Tool policy inherits along the canonical directory tree: the workspace entry edits that workspace's own override, and unset fields follow a parent workspace → the Profile → the default, with the effective layer shown per row.
* A read-only Skill list with observable call state; it does not control Skill loading or distribution.

## On-demand exposure applies to the PTC preset only

Live measurements (DSH 0.2.2-rc.5, `deepseek-flash`):

| Session | First-request tool declarations | First-request context |
| --- | --- | --- |
| PTC, on-demand | `tool_search` / `tool_describe` + manifest only | 7,654 tokens |
| PTC, full declarations | all business tools | 29,638 tokens |
| Standard (Native), any WSC config | all business tools | 21,982 tokens (identical across four configs) |

The Host hands `system-prompt/assemble` an assembly without `tools` and re-attaches provider tool declarations after the waterfall, so a plugin's Native declaration rewrite is discarded; WSC also cannot mark other plugins' tools as `deferLoading`. **Standard (Native) sessions cannot reduce tool exposure in this version**; choose the PTC preset when declaration tokens matter.

## Quick start

1. Install the plugin or add it to a profile's bundle list.
2. Pick the **PTC** Agent preset for new Web sessions and keep the defaults.
3. `dsh-tool-search` is not required; when an existing search bridge is registered, WSC keeps it and only provides the UI and policy storage.
4. After starting a session, open Settings → Workspace control for Host defaults, tool policy, Skills, and diagnostics, or right-click a workspace in the sidebar and choose “Workspace control…” to open the same panel (the dialog edits that workspace's own override; unset values follow parent workspaces and the Profile). Click the status line to see the resident tool list.

## Configuration

`enabled` (`auto`), `strictPtcOnDemand` (`false`), `minCatalogSize` (12), `thresholdPct` (5), `listingMaxTokens` (4000), `contextWindow` (128000), `searchDefaultLimit` / `maxSearchLimit` (5 / 20), `configScope` (`auto`), `matcherTimeoutMs` (15000), `maxWarmTools` (8), `sourceAttribution` (`auto`).

An optional rerank matcher sends search queries and candidate tool metadata to the configured `endpoint`; without it, search falls back to local keyword matching. A project-level config containing a plaintext matcher key is rejected at save time and the existing file stays unchanged. Tool policy and the General tab's model/reasoning/permission defaults inherit by canonical directory prefix: child workspace > parent workspace > Profile > default. “Follow upper layer” deletes this workspace's override and falls back to a parent workspace or the Profile; ancestry only uses registered workspaces and complete path segments (`/repo` never matches `/repository`). Workspace defaults apply only when a new root session is created; existing sessions, started sessions, and subagents are untouched, and invalid values are ignored with a warning. Agent preset also has a workspace layer: a new root session rebinds to the workspace preset before its first turn through the Host's public selection entry, which records the choice; unknown or broken presets are skipped with a warning, and an unset field falls back to the Profile default preset. A blank Session reused by the Host is rebound to the Profile default preset, so WSC restores the workspace preset while that Session is still blank; a non-default preset you pick explicitly is left alone.

## Not promised yet

New-session defaults are edited through the Host settings namespaces: agent preset and permission mode apply only to sessions created afterwards, while model and reasoning effort apply to sessions with no recorded model request at their next request and leave sessions with a recorded request unchanged; the actual Profile hot-reload effect still requires live acceptance. The Skill list does not guarantee complete discovery for every project or preset; on-demand/resident policy is not a plugin switch, permission grant, or MCP server toggle. Conflict collection, Native on-demand trimming, and signed-in UI acceptance remain out of scope. Agent preset follows the same layers but is applied only before a session's first turn (the Host rebinds through its public selection entry and records it, and sessions past their first turn are never rewritten); workspace defaults apply only to newly created root sessions, and a reused blank Web session is not refreshed.
