# DSH host contract record

This document records the runtime inspection used for the initial dsh-wsc implementation.

## Baseline

- DSH: `0.2.2-rc.5`
- Node: `24.22.2`
- Inspection providers: Host `Service`, Host `Event`, Client `Service`, Client `Slots`, Client `Theme`
- Inspection is read-only; provider methods are not called from product code.

## Confirmed Host services

### `tools`

Source: Host Inspect `Service.listService({ service: "tools" })`.

Relevant methods:

- `register(definition, options?)` registers a global or scoped tool and returns its disposer.
- `schemas(scope?, toolSet?)` returns model-facing schemas after scope and step admission.
- `definitions(scope?, toolSet?)` returns visible definitions.
- `get(name, scope?, toolSet?)` resolves a visible definition.
- `executable(name, scope?, toolSet?)` resolves a callable definition with step admission.
- `resolve(context)` creates an admitted step tool set and returns a disposable result.
- `setExecutor(executor)` installs an executor for the calling scope and returns a disposer.
- `execute(input)` dispatches through the selected executor.
- `guard(guard)` registers a monotonic denial and returns a disposer.

Implication: dsh-wsc must use the actual scoped `schemas`/`definitions` surface for search and presentation, and must not bypass `execute`, guards, approval, or step admission. Executor disposers must be retained by the owning plugin context.

### WSC disclosure on 0.2.2-rc.5

- The assembly waterfall controls presentation, not the Host's final Native tool table. WSC does not claim Native hiding. Strict PTC keeps `run_code`; the SDK declares the admitted discovery pair and explicit residents, never additional warm tools.
- The separate listing orders a copy by registered name. The estimated body budget is `min(thresholdPct / 100 × contextWindow, listingMaxTokens)`, excluding fixed guidance. Use all names with original descriptions if they fit, otherwise all names if they fit (equality counts), otherwise the deferred count. No full parameter schemas are added on overflow.
- Describe a known name directly or search first. The schema is a tool result, not a system-prompt update. Later `run_code` bindings still depend on current admission and guards. Existing compatible bridges keep ownership in coexistence mode; Skill file management stays in the Web Gateway.

### `skills`

Source: Host Inspect `Service.listService({ service: "skills" })`.

Relevant methods:

- `list(options?)` returns invocation-neutral `SkillSummary[]`.
- `snapshot(options?)` returns summaries and discovery completeness.
- `get(name, options?)` loads a full `SkillDefinition`.
- `register(skill)` registers a runtime skill and returns a disposer.
- `registerProvider(create)` registers a provider and returns a disposer.

Relevant types distinguish `invocation.modelInvocable` from `invocation.userInvocable`. dsh-wsc must not expand user invocation eligibility when changing model display/loading policy.

### `storageDomain`

Source: Host Inspect `Service.listService({ service: "storageDomain" })`.

Relevant methods/types:

- `open(spec)` opens a declared versioned storage domain.
- `Domain.global.get/set` handles a validated global record.
- `Domain.table(name)` exposes validated KV records with `get`, `entries`, `put`, `update`, and delete methods.
- The caller owns `Domain.close()` and must register it as a plugin effect.
- Invalid records can use `invalidRecords: 'backup-and-skip'` when appropriate.

Implemented in P2: `src/workspace-config.ts` declares the versioned `dsh_wsc_config` domain, and `src/config-store.ts` performs revision-checked Profile/Workspace writes without an ad-hoc shared JSON file.

### `agentPresets`

Source: Host Inspect `Service.listService({ service: "agentPresets" })`.

Relevant methods:

- `presetForSession(session)` reads the committed preset identity.
- `composedPreset(ctx)` reads the live Agent preset identity.
- `composeFrom(ctx, parent)` preserves parent composition for children.
- `recompose(ctx, id)` rebinds a blank Agent.
- `select(agent, agentPreset)` selects a preset before a session's first turn.
- `list`, `resolve`, `readDocument`, and `compositionInventory` expose roster and composition information.

Implication: defaults must be applied only at the normal new-root-session boundary; restore, Fork, and child composition must retain Host behavior.

### `sessionController` and `agentDefaultModel`

Source: Host Inspect `Service.listService({ service: "sessionController" })` and `Service.listService({ service: "agentDefaultModel" })`.

Relevant methods:

- `sessionController.selectModel(request)` validates and records a Session-local model/reasoning selection.
- `agentDefaultModel.saveSelection(selection)` persists the Profile default model selection.

In DSH `0.2.2-rc.5` the session-controller calls `agentDefaultModel.saveSelection` after every Session model selection. WSC wraps `selectModel` with an `AsyncLocalStorage` marker and suppresses only the `saveSelection` call made inside that chain; direct settings-page saves continue to persist. WSC restores the original methods when disposed.

### `configEditor`

Source: Host Inspect `Service.listService({ service: "configEditor" })`.

Relevant methods:

- `entries()` lists addressable profile rows.
- `configuration()` returns inherited and explicit raw values.
- `edit(entry, change)` validates, persists, and reconciles a complete profile config.

This service is for profile configuration editing and is not a substitute for the WSC workspace overlay store; exact ownership will be decided after the storage-domain contract is implemented.

## Confirmed Host events

Source: Host Inspect `Event.listEvents`.

Relevant events:

- `agent/created` is serial and provides `{ agent, source, signal? }` for per-agent setup.
- `agent/disposed` is emitted after driver quiescence and scoped-registration unwind.
- `agent/pre-step` is a waterfall around proposed steps.
- `session/event` is post-commit and fire-and-forget.
- `session/flush` is an awaited durability checkpoint.
- `tools/change` announces registration or restriction changes.
- `tools/pre-execute`, `tools/execute`, `tools/post-execute`, and `tools/result` cover the tool pipeline.
- `tools/ptc-dispatch-log` can transform the durable log copy of one PTC sub-dispatch.
- `skills/change` announces discovery/catalog changes.
- `agent-preset/selected` records a committed preset selection.
- `app-boot/config-reload` announces profile patch reconciliation.

The implementation will not append unknown Session event types. Session-derived state will be reconstructed from existing durable events or stored in the inspected storage domain.

## Confirmed Client extension points

Source: Client Inspect `Slots.listSubTree`.

- `settings.section` is the additive page-level seat for settings.
- `settings.plugins.tab` is an additive page inside the Plugins settings section.
- `settings.action` is an additive header action seat.
- `conversation.composer.dock` is an ambient per-session seat, not the intended home for the management page.

The planned Chinese management entry will use the additive settings surface after its registration props and Client module contract are confirmed. It will not replace `root`, `sidebar`, or an existing shipped page.

## Confirmed Client theme tokens

The management UI will use host tokens such as:

- `--dsw-alias-bg-base`
- `--dsw-alias-bg-layer-1`
- `--dsw-alias-bg-layer-2`
- `--dsw-alias-border-l1`
- `--dsw-alias-label-primary`
- `--dsw-alias-label-secondary`
- `--dsw-alias-state-error-primary`
- `--dsw-alias-state-success-primary`
- `--dsw-alias-state-warn-primary`

## Remaining P1 gaps

The following still need targeted source/fixture verification before claiming support:

- Exact normal Web new-session creation hook and explicit-selection provenance.
- Exact Client `settings.section` / `settings.plugins.tab` registration props and component factory shape.
- Reliable registration-failure visibility for third-party plugin conflicts.
- Reliable source attribution for registered tools and MCP associations.
- Native/PTC executor selection and restoration when another executor is already installed.
- Permission preset and reasoning-effort default application at the normal Web boundary.
