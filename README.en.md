<div align="center">

# dsh-wsc

**DSH workspace control plugin**

[**English**](./README.en.md) · [**中文**](./README.md)

[![DSH 0.2.2-rc.5](https://img.shields.io/badge/DSH-0.2.2--rc.5-2f6feb)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 24.9](https://img.shields.io/badge/Node.js-%3E%3D24.9-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

An independent bundle plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH). It discloses tools on demand in PTC Sessions, gives each workspace its own tool policy and new-Session defaults, and manages Skills from user, workspace, preset, and plugin sources in a Web panel.

</div>

---

> **DSH 0.3 beta adaptation branch:** `feat/adapt-dsh-0-3-rc1-rc3` contains adaptation for DSH `0.3.0-rc.1` through `rc.3`; `main` still targets DSH `0.2.2-rc.5`.

## Why dsh-wsc

More tools make first-request tool declarations longer; more projects make per-project rules harder to maintain; Skills scatter across user roots, workspaces, presets, and plugins. dsh-wsc handles these in one plugin and one Web panel.

| Goal | How it works |
| --- | --- |
| Shrink first-request tool declarations in PTC Sessions | The first request declares only `tool_search`, `tool_describe`, and a tool manifest; discovered business tools are called on later steps using the schema returned by `tool_describe`, without rewriting the system prompt again. |
| Give each project its own tool policy | Tools are grouped by source block with block-level on-demand/resident switches; policy inherits along canonical directory prefixes and shows the effective layer. |
| Prepare consistent defaults for new Sessions | Set model, reasoning effort, agent preset, and permission mode at the Profile or workspace layer. |
| Manage Skills in one place | Browse user, every registered workspace, system built-in, preset, and plugin Skills; view or edit files, import/export, tag, disable, or copy them. |
| See tool sources, resident policy, and diagnostics | The Tools tab shows sources, effective layers, and resident state; the composer status line expands a short list of resident Profile tools, and Diagnostics reports tool conflicts. |

## Install and try it

Requires Node.js 24.9.0 or newer and DSH `0.2.2-rc.5`. The package is marked `private` and is not published to npm; install it from GitHub through the Web Plugins page, use a release package, or build from source. Replace `<profile>` with the actual profile name.

### Install from GitHub through the Web Plugins page

Open **Plugins** in the DSH sidebar, choose **Add plugin** → **Install a third-party plugin**, and enter the GitHub repository address:

```text
https://github.com/Wayen-QX/dsh-wsc
```

Install it, then choose **Enable now** when offered. The repository includes the built `lib/`, so pnpm installs it straight from Git without a local build. If the current DSH has no HMR, restart the Web service and refresh as prompted. This installs the repository's default branch and does not follow updates automatically; use the release package below for a fixed version or offline install. The CLI equivalent is:

```sh
dsh plugin --profile <profile> add https://github.com/Wayen-QX/dsh-wsc
```

Once you have this version's package `dsh-wsc-0.1.1.tgz`, run from its directory:

```sh
dsh plugin --profile <profile> add ./dsh-wsc-0.1.1.tgz
```

Or build and pack from source:

```sh
npm ci
npm run build
npm pack
dsh plugin --profile <profile> add ./dsh-wsc-0.1.1.tgz
```

Restart the DSH Web service and refresh the page.

1. Choose the **PTC** agent preset when you create a Web Session.
2. Open **Settings → Workspace control**, or right-click a workspace in the sidebar and choose **Workspace control…**.
3. Use **General / Tools / Skills / Diagnostics** to view defaults, tool policy, and Skills.
4. Click the status line in the composer to expand a short list of resident tools for the current Profile; the gear and **Resident tools** heading in the popover open Workspace control for the current workspace.

You do not need to install `dsh-tool-search` separately. When an existing search bridge is detected, WSC keeps that path and only provides the panel and policy store.

## On-demand exposure applies to the PTC preset only

Measured live (DSH 0.2.2-rc.5, `deepseek-flash`):

| Session | First-request business tool declarations | First-request context |
| --- | --- | --- |
| PTC, on-demand | `tool_search` / `tool_describe` + manifest only | 7,654 tokens |
| PTC, full declarations | all business tools | 29,638 tokens |
| Standard (Native), any WSC config | all business tools | 21,982 tokens (identical across four configs) |

Numbers vary with the model, preset, and installed tools; this was one measurement. PTC's own `run_code` transport stays in the Host tool table and is not counted as a business tool.

The cause is a Host seam: `system-prompt/assemble` receives an assembly without `tools`, and the Host reattaches provider tool declarations after that hook, so WSC's Native tool rewrite is discarded. **Standard (Native) Sessions cannot reduce tool exposure in this version**; choose the PTC preset when declaration tokens matter.

At cold start the PTC SDK declares only `tool_search`, `tool_describe`, and a budgeted manifest. A tool found by search or describe enters the current Session's warm set (bounded by `maxWarmTools`) but does not rewrite `tools:sdk` or the tool manifest again: DSH appends changed system prompts and runtime contexts to the Session history, so repeated declarations would stack context. The model uses the full schema returned by `tool_describe` and calls a discovered tool through `run_code`'s `tools.<name>` on later safe steps. Tool calls still go through Host approvals, guards, and session events; on-demand display is not access control.

## Workspace control

**Settings → Workspace control** and the sidebar right-click **Workspace control…** share the same panel. The workspace entry edits that workspace's own override by default, and each row shows its effective layer. **Follow upper layer** deletes this layer's override and falls back to a parent workspace, the Profile, or the default.

Keyboard: the tabs support Left/Right and Home/End navigation; in a skill file viewer, Escape closes only the topmost viewer; opening the resident-tools popover moves focus to its Workspace control action, and Escape closes it back to the status line.

The search and filter toolbars on the Tools and Skills tabs stay visible while their content scrolls.

**Tools**

- Tools are grouped by source (built-in / MCP / plugin / unknown), with source filtering and name or description search.
- Blocks support on-demand/resident switches; saving checks source membership and revision so concurrent edits are not overwritten.
- Policy inherits along canonical directory prefixes: child workspace > parent workspace > Profile > default. Ancestors must be registered workspaces and matching uses complete path segments (`/repo` never matches `/repository`).
- Resident tools enter the model declarations directly; on-demand tools warm through search or describe. Policy affects only declarations and warming; it grants no permissions, and actual calls still go through Host approvals and guards.

**General**

Set model, reasoning effort, agent preset, and permission mode in Host defaults or a workspace override. Workspace overrides use the same directory inheritance chain as tool policy.

| Field | When it applies |
| --- | --- |
| Agent preset | May be changed in the current conversation without changing defaults; new conversations (including blank-Session reuse) start from the workspace preset |
| Permission mode | Only Sessions created afterwards |
| Model, reasoning effort | Defaults apply at the next request for Sessions with no recorded model request; a manual change inside a conversation overrides only that Session and does not rewrite the saved Profile/workspace default |
| Workspace defaults | Applied when a new root Session is created; Agent preset is reapplied for a new conversation (including blank-Session reuse); started and child Sessions are unchanged |

Workspace model, reasoning effort, and permission defaults apply only when a new root Session is created; Profile-level model and reasoning defaults can apply to existing Sessions with no recorded model request.

The workspace preset is the default for new conversations. A manual agent-preset change applies only to the current conversation and does not change the workspace default. A later new conversation, including when the Host reuses a blank Session, reapplies the current workspace preset. An explicitly specified preset in the new-conversation request takes precedence.

**Diagnostics**

The Diagnostics tab reports current tool conflicts or "No conflicts found". When source information is incomplete, the Tools tab asks you to confirm ownership before setting a resident policy.

## Skill management

The Skills tab is a management page shared by Settings and the workspace dialog:

- **Current workspace first**: From Settings, the Host resolves the current Session's `cwd` to the deepest registered workspace; the workspace menu uses its target workspace. Without either, the page asks you to select a workspace, and a divider separates the top section from the full catalog. The top section is expanded by default and collapsible; when disabled Skills exist in the current-workspace context, a sibling collapsible Disabled section appears below it and above the divider, covering current-workspace-owned and user-root-global disabled Skills but not other workspaces'.
- **Five tiers**: system built-in, user, workspace, preset, and plugin. System built-ins are kept separate from user additions; workspace, preset, and plugin providers are grouped separately. Disabled Skills remain in their own tier groups; disabled Skills in the current-workspace context also appear in the sibling Disabled section.
- **Inventory**: user roots (`$DSH_HOME/skills`, `$DSH_AGENTS_HOME/skills`), every registered workspace's `.dsh/skills` and `.agents/skills` (including disabled entries under `.skill_disable/`), merged and deduplicated with the Host registry's global layer, live Agent scopes, and the current workspace's effective scope. One failing source marks the inventory incomplete; other sources remain visible.
- **Read-only and writable**: system, preset, and plugin tiers and non-filesystem sources are read-only; user/workspace filesystem Skills are writable. The server checks tier, path, and content again.
- **Files**: file tree, text viewing and editing; saving `SKILL.md` or a flat-file Skill validates name and description. The tree is capped at 2000 nodes and depth 6; text reads and writes at 1 MiB; binary files show metadata only. The server rejects `..`, absolute paths, and escaping symlinks.
- **Tags**: kept in WSC's own store, never in Skill files, so read-only Skills can be tagged; at most 20 tags per Skill and 32 characters per tag, with tag filtering. Renaming or moving a Skill creates a new identity; old tags persist but are not migrated.
- **Zip import and export**: any readable Skill can be exported; import targets the user root or the current workspace. Directory Skills use a top-level `<name>/` folder in both export and import, keeping nested files; flat-file Skills stay a top-level `.md` file. Existing same-name Skills are skipped, never overwritten; path traversal rejects the whole archive; entry and size limits apply (about 8 MiB uploaded zip, up to 2000 entries, 20 MiB uncompressed). Every Skill document is validated before import.
- **Delete and toggle**: only user or workspace filesystem Skills. Disabling moves the Skill under `.skill_disable/` in its skill root; enabling moves it back; an existing target name is refused. Delete asks for a second confirmation, and the server still checks tier and path.
- **Import to current workspace**: offered for user or workspace Skills not yet effective in the current workspace; copies the full directory or flat file into `.dsh/skills` in that workspace and skips same-name entries. System, preset, and plugin Skills are never copied.

**Boundary:** the Host has no runtime per-workspace Skill hiding or filtering, and this page does not offer that policy. File-level changes alter the directories the Host actually discovers; the directory watcher may rebuild after a delay, and the page offers refresh. Imported or disabled Skills are seen by Sessions created afterwards in that workspace; the current Session is not promised to change immediately.

## What the agent can do

The plugin provides two on-demand search bridge tools, two configuration tools, and the `dsh-wsc-setup` Skill.

| Purpose | Tools |
| --- | --- |
| Search and describe business tools | `tool_search`, `tool_describe` |
| Read the full tool catalog; write tool groups, rerank, and preload config | `tool_slimmer_catalog`, `tool_slimmer_update_config` |

`dsh-wsc-setup` reads the full tool catalog, proposes groups, asks whether to write user or project config, then calls the configuration tool. Tool groups affect the manifest and search-result grouping, not the on-demand/resident policy in the Web Tools tab. Skill file management is only available in the Web panel; there are no model-side management tools.

## Configuration

### Plugin-row configuration

The plugin row in `cordis.patch.yml` holds static tuning. Effective defaults in this bundle:

| Field | Default | Description |
| --- | --- | --- |
| `enabled` | `on` | `auto` / `on` / `off`; `off` disables WSC's declaration rewrite |
| `strictPtcOnDemand` | `auto` | Whether to enable in strict PTC steps; `auto` follows the strict PTC executor |
| `minCatalogSize` | `0` | Keep full declarations below this catalog size; this bundle disables the threshold |
| `thresholdPct` | `5` | Manifest budget as a share of the context window |
| `listingMaxTokens` | `4000` | Manifest budget cap |
| `contextWindow` | `128000` | Context window used for budget calculation |
| `searchDefaultLimit` / `maxSearchLimit` | `5` / `20` | Search result bounds |
| `configScope` | `user` | Read `user` / `project` / `auto` runtime config |
| `core` | `[]` | Extra resident tool names on non-strict paths; strict PTC ignores them |
| `matcherTimeoutMs` | `15000` | Rerank matcher timeout |
| `maxWarmTools` | `8` | Per-Session warm-set cap |
| `sourceAttribution` | `auto` | Observe sources at tool registration; `off` treats all sources as unknown |

### Runtime configuration

Tool groups, the rerank matcher, optional preload, and extra core tools are stored in:

- User: `~/.dsh/dsh-wsc.json`
- Project: `<workspace>/.dsh/dsh-wsc.json`

The user path follows `DSH_HOME` (default `~/.dsh`). The file is written by `dsh-wsc-setup` or `tool_slimmer_update_config`; you can also edit it manually. `configScope` picks the layer: `user` reads only user config; `auto` prefers project config; `project` reads project config and falls back to user config when missing.

- Without a matcher, search uses local keyword matching.
- With a matcher, `tool_search` sends the query and candidate tool names, descriptions, and groups to the configured `endpoint` (an OpenAI-compatible rerank service).
- On non-strict paths where preload is allowed, the last available user text block is also sent to that service; strict PTC always skips preload.
- A project config with a plaintext `matcher.apiKey` is rejected at save time and the existing file is unchanged. A user config stores the key in plaintext; it is not an encrypted credential store. Never paste real credentials into the conversation.

<details>
<summary>Runtime config example</summary>

```json
{
  "version": 1,
  "scope": "user",
  "groups": [
    { "name": "git", "prefixes": ["git_"] },
    { "name": "web", "tools": ["web_search", "web_fetch"] }
  ],
  "matcher": {
    "endpoint": "https://example.com/v1/rerank",
    "apiKey": "<API key>",
    "model": "your-rerank-model",
    "topN": 10
  },
  "preload": { "enabled": false, "topK": 5 }
}
```

</details>

`groups` here affect only the tool manifest and search-result grouping; the Web Tools tab's on-demand/resident policy is stored in WSC's storage domain, not this JSON.

## Running and maintenance

- The target versions are DSH `0.2.2-rc.5` and Node.js `24.9+`. Changes to plugin code or `lib/` require a Web service restart; DSH hot-reloads Profile config.
- Standard (Native) Sessions do not reduce tool declarations. On-demand exposure relies on the current PTC / `system-prompt/assemble` seam; re-verify after upgrading DSH.
- On-demand/resident is not plugin disable, permission grant, or MCP server toggle. Workspace defaults apply only to new root Sessions; model and reasoning effort do not change Sessions with recorded requests; a manual model or reasoning-effort change inside a conversation overrides only that conversation, and saved Profile/workspace defaults are changed only from their configuration page.
- The Skills page has no runtime per-workspace hiding; file changes depend on the Host directory rebuild.
- Back up the DSH Profile `cordis.patch.yml`, `~/.dsh/storages/dsh_wsc_config.json`, runtime `dsh-wsc.json`, and Skill directories to retain tool policy, session defaults, tags, and Skill changes.
- The package is `private` and not on npm. Run `npm run build` before packaging, and inspect the `npm pack --dry-run` file list.
- Development checks: `npm run typecheck`, `npm test`, `npm run build`, and `node --check client.js`.

## References

This project was informed by and builds on the following open-source projects:

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness): Host runtime, plugin APIs, and documentation.
- [dsh-tool-search](https://github.com/Letter2025/dsh-tool-search): parts of its search and tool-disclosure logic are adapted under the MIT license; see [NOTICE](./NOTICE).
- [dsh-skill-manager](https://github.com/AKS1st/dsh-skill-manager): reference for the skill management page's interactions and feature design.
- [dsh-workspace-settings](https://github.com/yakumioto/dsh-workspace-settings): reference implementation for the workspace context-menu entry and workspace settings.

Issues and feedback: [GitHub Issues](https://github.com/Wayen-QX/dsh-wsc/issues)

License and attribution: [MIT](./LICENSE) · [NOTICE](./NOTICE)
