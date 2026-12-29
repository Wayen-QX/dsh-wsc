<div align="center">

# dsh-wsc · Workspace control plugin

**Load tools on demand, set defaults per project, and manage Skills in one [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) panel.**

[中文](./README.md) · [English](./README.en.md)

[![DSH 0.2.2-rc.5](https://img.shields.io/badge/DSH-0.2.2--rc.5-2f6feb)](https://github.com/deepseek-ai/deepseek-harness)
[![Node.js >= 24.9](https://img.shields.io/badge/Node.js-%3E%3D24.9-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[Quick start](#quick-start) · [How it works](#how-it-works) · [Workspace settings](#workspace-settings) · [Skills](#skills) · [Configuration and upgrades](#configuration-and-upgrades)

</div>

Installed dozens of MCP tools but only use a handful every day? Keep your favorites **resident** and leave the rest **on demand**. The model looks up parameters as needed, leaving more context for code and conversation.

> **First-request context in PTC: 29,638 → 7,654 tokens, about 74% less.**
> One historical comparison using the same model. Results depend on your tools and settings. [See the measurements](#how-it-works).

| Tools · Choose what stays resident | Skills · See what's active in this workspace |
| :---: | :---: |
| [![Tools: read and grep are resident, while web_search is on demand](./docs/figures/tools-preview.png)](./docs/figures/tools-preview.png) | [![Skills: the user-installed uv Skill is active here, with options to view files, edit tags, or export](./docs/figures/skills-preview.png)](./docs/figures/skills-preview.png) |
| `read` and `grep` stay resident. The model looks up `web_search` only when needed. | `uv` comes from the user directory. Its green badge means it's active in this project. |

- **Less repetition in long conversations:** Discovering a tool doesn't rewrite the system prompt or append another copy of the catalog.
- **Less setup when switching projects:** Save the model, reasoning effort, agent preset, and permission mode per workspace. Subprojects override only what differs.

**Compatibility:** `main` targets DSH `0.2.2-rc.5` and Node.js `24.9+`. **Only the PTC preset reduces tool declarations** on this DSH version. Standard (Native) sessions still send the full set. For DSH `0.3.0-rc.1` through `rc.3`, see the [0.3 branch](https://github.com/Wayen-QX/dsh-wsc/tree/feat/adapt-dsh-0-3-rc1-rc3).

## Quick start

1. In the DSH sidebar, open **Plugins → Add plugin → Install a third-party plugin**. Paste the URL below, install, and select **Enable now**.

   ```text
   https://github.com/Wayen-QX/dsh-wsc
   ```

2. **Right-click a workspace → Workspace control…** and open **Tools**. Try setting `read`, `grep`, and `edit` to **Resident**. Leave occasional MCP tools **On demand** and save.
3. Start a conversation with the **PTC** preset. Ask **“Use a tool to check my current working directory.”** Even if `working_directory` isn't resident, the model can look up its parameters and call it if the host allows it.

Local keyword search works **without a search service or an extra API key**. You don't need to install `dsh-tool-search`. If a compatible search bridge is already registered, WSC provides the Web panel and policy storage without taking over discovery.

<details>
<summary>Other installation options: CLI, local package, or source</summary>

The repository includes the built `lib/`. Installing from GitHub uses the default branch and doesn't track updates automatically. The package is `private` and isn't published to npm. Replace `web` below with your Profile name.

**From GitHub:**

```sh
dsh plugin --profile web add https://github.com/Wayen-QX/dsh-wsc
```

**From a release package:** Run this in the package directory, using the actual filename.

```sh
dsh plugin --profile web add ./dsh-wsc-0.1.1.tgz
```

**From source:** Run these commands in the repository root.

```sh
npm ci
npm run build
npm pack
dsh plugin --profile web add ./dsh-wsc-0.1.1.tgz
```

</details>

If the panel doesn't appear after installation, follow the prompt to restart the DSH Web service and refresh your browser.

## How it works

### How much context does it save?

In a historical comparison on DSH `0.2.2-rc.5` with `deepseek-flash`, the on-demand PTC request used **21,984 fewer tokens** than the full PTC request.

| Session | Tool information in the first request | First-request context |
| --- | --- | ---: |
| PTC · Full | Complete declarations for all tools | 29,638 tokens |
| **PTC · On demand** | **Two discovery tools + a catalog** (no other resident tools in this run) | **7,654 tokens** |
| Standard (Native) | Full host declarations, identical across four configurations | 21,982 tokens |

These are **total first-request context sizes**, not catalog sizes or a promise of 74% lower costs per turn. This version of DSH attaches the Native tool table after prompt assembly, so WSC can't shrink it.

### Can the model still call an on-demand tool?

Yes. Here's how a working-directory lookup works in strict PTC:

1. **Check the catalog.** The initial SDK declares only `tool_search`, `tool_describe`, and explicit resident tools. A separate catalog lists other tools without their full parameter schemas.
2. **Look up the parameters.** If the model knows the name `working_directory`, it can go straight to `tool_describe`. Otherwise it can find the name with `tool_search` first.
3. **Call the tool.** On a later step the model uses `tools.working_directory({})` inside `run_code`. The host still enforces admission, approvals, and execution guards.

**Long conversations don't need another copy of the declarations after each lookup.** As long as the tool catalog and resident policy stay the same, discovery leaves the system prompt and catalog unchanged. Parameters and tool results can still appear in conversation history. If compaction removes a schema, the model can request it again.

In a separate live `deepseek-flash` session, the initial SDK contained **7 resident tools and 2 discovery tools**, with **68 tools on demand**. The model looked up parameters, called a tool, and ran a search. Across three user messages, the session recorded **one system prompt and one runtime context containing the catalog**.

<details>
<summary>How did the catalog fit in 355 tokens instead of about 8,558?</summary>

These estimates cover only the **catalog body** for the 68 tools above, excluding fixed discovery instructions. WSC sorts registered names case-sensitively and folds line breaks in descriptions without truncating or summarizing them. It tries a full listing first:

```text
- git_status: Show repository status
- mcp__maps__lookup: Find a place by name
```

The budget is `min(thresholdPct / 100 × contextWindow, listingMaxTokens)`, or `min(5% × 128000, 4000) = 4000` by default. An exact fit counts.

| Priority | Catalog body | Result in this session |
| --- | --- | --- |
| 1 | All names and descriptions | About 8,558 tokens, over budget |
| 2 | All names | **About 355 tokens, selected** |
| 3 | Tool count and discovery instructions | Used only if the names don't fit |

Going over budget never expands the full schemas. WSC omits the listing if disclosure is off or nothing is deferred. The host tool table retains `run_code`. Each session tracks up to `maxWarmTools` discoveries, but strict PTC never uses that warm set to rewrite `tools:sdk` or `dsh-wsc:catalog`. See the [host contract](./docs/contracts.md).

</details>

<details>
<summary>See a context breakdown from a long PTC conversation</summary>

![DSH context browser showing the relative sizes of tool definitions, tool results, and messages in PTC](./docs/figures/PTC模式下实际消耗.png)

This screenshot is from a different session. It illustrates the distinction between tool definitions and tool results, not the first-request comparison above.

</details>

## Workspace settings

- **Set shared defaults:** Open **Settings → Workspace control** to edit the Profile.
- **Change one project:** Right-click the workspace in the sidebar, select **Workspace control…**, and check the workspace name at the top.

For example, use PTC by default, give a documentation project read-only permissions, and keep editing tools resident in your code project. New conversations start with the settings for that workspace.

### General: set defaults for new conversations

| Setting | When it applies |
| --- | --- |
| Agent preset | A new conversation uses the workspace preset, even when the host reuses a blank session. An explicitly requested preset takes precedence. |
| Model and reasoning effort | Workspace settings apply to new root sessions. Profile defaults can also apply to existing sessions before their first model request. |
| Permission mode | Only sessions created afterwards. Workspace overrides apply to new root sessions only. |

Switching models, reasoning effort, or presets inside a conversation doesn't change saved defaults. Workspace defaults don't retroactively change started sessions or child sessions.

### Tools: what should stay resident?

| State | Meaning | Good for |
| --- | --- | --- |
| **Resident** (light green) | Full declaration in the initial PTC SDK | Tools you use in most conversations |
| **On demand** | Listed in the catalog; parameters available on request | Occasional MCP or plugin tools |
| **Mixed** (pale yellow) | One source has both resident and on-demand tools | Keeping only a few tools from a service resident |

Search by name or description, or filter by built-in, MCP, plugin, or unknown source. Change one tool or an entire source. Saving checks membership and revision to avoid overwriting concurrent edits. **Resident doesn't grant permission. On demand doesn't disable a plugin or stop an MCP server.**

Tool policies and general settings inherit per field: **current workspace → registered ancestors, nearest first → Profile → default**. For example, `/repo/app` can inherit from `/repo`, but `/repository` cannot. Each row shows the effective source. Choose **Follow upper layer** to remove the local override.

<details>
<summary>Shortcuts, diagnostics, and keyboard navigation</summary>

- Click the composer status line for a short list of resident **Profile** tools. The gear or **Resident tools** heading opens the current workspace's panel.
- **Diagnostics** reports tool conflicts. If attribution is incomplete, confirm the source before making a tool resident.
- The Tools and Skills filters stay visible as you scroll. Use Left/Right or Home/End to switch tabs. Escape closes the topmost Skill viewer or dismisses the resident-tools popover and returns focus to the status line.

</details>

## Skills

**See which Skills are active in this workspace first, then browse all sources.** Search across projects, inspect files, filter by tag, or copy a Skill from another project.

| Goal | Options and limits |
| --- | --- |
| Inspect, tag, or export | Tag or export any readable Skill as a zip, including read-only system, preset, and plugin Skills. |
| Edit, disable, or delete | Only user and workspace filesystem Skills are writable. Disabling moves files into `.skill_disable/`; enabling moves them back. Deletion requires confirmation. |
| Reuse a Skill here | Copy a user or workspace Skill not yet effective here into `.dsh/skills`, or import a zip into the user root or current workspace. Existing names are skipped, not overwritten. |

File operations change what the host discovers. **They don't temporarily hide Skills at runtime per workspace.** Directory updates can take time. Refresh the list and check imports or disabled Skills in a new session.

<details>
<summary>Skill sources, file limits, and imports</summary>

- From Settings, the current session directory selects the deepest registered workspace. The context menu uses the workspace you clicked. The collapsible **Disabled** section below the effective Skills includes only user-root and current-workspace entries.
- The catalog groups built-in, user, workspace, preset, and plugin Skills. It scans `$DSH_HOME/skills`, `$DSH_AGENTS_HOME/skills`, and `.dsh/skills` and `.agents/skills` in all registered workspaces, then deduplicates them against the host registry, live agents, and effective workspace scope. A failing source marks the list incomplete without hiding the others.
- File trees allow 2,000 nodes and depth 6. Text reads and writes are capped at 1 MiB. Binary files show metadata only. Saving a Skill document validates its name and description. The server rejects paths or symlinks escaping the root and refuses name collisions when toggling Skills.
- Tags live outside Skill files: up to 20 per Skill and 32 characters per tag. Moving or renaming a Skill leaves its previous tags behind without migrating them.
- A zip contains top-level `<name>/` directories with nested files or top-level `.md` files for single-file Skills. Limits: about 8 MiB uploaded, 2,000 entries, 20 MiB unpacked. Import validates Skill documents and rejects the entire archive on path traversal.

</details>

## Configuration and upgrades

**Using local search and the Web panel? No configuration file is required.** WSC stores tool policies, workspace defaults, and tags separately from the runtime JSON below.

**Upgrading from an older version:** `dsh-wsc-setup`, `tool_slimmer_catalog`, `tool_slimmer_update_config`, and the search result field `group` have been removed. Legacy runtime `groups` are ignored, not validated, rewritten, or converted into policies. **Check your local configuration before upgrading:** valid `matcher`, `preload`, or `core` settings previously blocked by invalid groups may take effect again.

<details>
<summary>Optional reranking, configuration paths, and data sent externally</summary>

- **Local search (default):** `tool_search({ query: "git_status" })` matches names and descriptions and returns `mode: "keyword"`, possibly with no matches. It doesn't contact an external search service.
- **Reranking enabled:** WSC sends the query and candidate names and descriptions (e.g. `git_status: Show repository status`) to the configured rerank service. Timeouts, network errors, HTTP errors, and malformed responses fall back to keyword search with a sanitized error category.
- **Optional preload:** On eligible non-strict paths, enabling preload with a matcher also sends the most recent available user text block. Strict PTC always skips preload.

Edit `~/.dsh/dsh-wsc.json` locally (the root follows `DSH_HOME`). Keys are stored in plaintext. **Never paste them into chat or commit them to a project.** The endpoint, model, and key below are placeholders.

```json
{
  "version": 1,
  "scope": "user",
  "matcher": {
    "endpoint": "https://example.com/v1/rerank",
    "apiKey": "<API key>",
    "model": "your-rerank-model",
    "topN": 10
  },
  "preload": { "enabled": false, "topK": 5 }
}
```

`configScope` selects **one whole file** without merging fields. The default `user` reads only the user file. Both `project` and `auto` prefer a valid `<workspace>/.dsh/dsh-wsc.json` and otherwise fall back to the user file. A project file containing only legacy `groups` is a valid empty configuration and shadows the user matcher. WSC refuses to write project configurations containing `matcher.apiKey`. Existing project matchers remain readable and are not automatically migrated or removed.

</details>

<details>
<summary>Advanced: plugin options and defaults</summary>

These are the effective defaults in the bundled [cordis.patch.yml](./cordis.patch.yml).

| Field | Default | Description |
| --- | --- | --- |
| `enabled` | `on` | `auto` / `on` / `off`; `off` disables WSC's declaration rewrite |
| `strictPtcOnDemand` | `auto` | Whether to enable in strict PTC steps; `auto` follows the strict PTC executor |
| `minCatalogSize` | `0` | Keep full declarations at or below this admitted catalog size unless forced by strict PTC or `on` |
| `thresholdPct` | `5` | Manifest budget as a share of the context window |
| `listingMaxTokens` | `4000` | Manifest budget cap |
| `contextWindow` | `128000` | Context window used for budget calculation |
| `searchDefaultLimit` / `maxSearchLimit` | `5` / `20` | Search result bounds |
| `configScope` | `user` | Read `user` / `project` / `auto` runtime config |
| `core` | `[]` | Extra resident tool names on non-strict paths; strict PTC ignores them |
| `matcherTimeoutMs` | `15000` | Rerank matcher timeout |
| `maxWarmTools` | `8` | Per-Session warm-set cap |
| `sourceAttribution` | `auto` | Observe sources at tool registration; `off` treats all sources as unknown |

</details>

<details>
<summary>Backups, development, and packaging</summary>

- Back up the Profile's `cordis.patch.yml`, `~/.dsh/storages/dsh_wsc_config.json`, runtime `dsh-wsc.json`, and Skill directories. Protect backups containing credentials.
- DSH hot-reloads Profile configuration. Restart the Web service and refresh after changing host plugin code or `lib/`. Recheck PTC behavior after upgrading DSH.
- Development checks: `npm run typecheck`, `npm test`, and `node --check client.js`. Before packaging, run `npm run build` and inspect `npm pack --dry-run`.

</details>

## References

This project was informed by and builds on the following open-source projects:

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness): Host runtime, plugin APIs, and documentation.
- [dsh-tool-search](https://github.com/Letter2025/dsh-tool-search): parts of its search and tool-disclosure logic are adapted under the MIT license; see [NOTICE](./NOTICE).
- [dsh-skill-manager](https://github.com/AKS1st/dsh-skill-manager): reference for the skill management page's interactions and feature design.
- [dsh-workspace-settings](https://github.com/yakumioto/dsh-workspace-settings): reference implementation for the workspace context-menu entry and workspace settings.

Issues and feedback: [GitHub Issues](https://github.com/Wayen-QX/dsh-wsc/issues)

License and attribution: [MIT](./LICENSE) · [NOTICE](./NOTICE)
