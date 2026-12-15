/**
 * Workspace-scoped new-session defaults.
 *
 * Model, reasoning effort, permission mode and Agent Preset resolve through
 * the same directory-prefix layer chain as tool policy. Only an explicit workspace
 * layer contributes; the Profile layer is the Host's own default and is applied
 * by the Host, so WSC leaves it untouched.
 *
 * @module dsh-wsc/session-defaults
 */
import { resolveLayered, type ConfigLayer } from './layers.ts'
import { workspaceLayersForPath, type WorkspaceRegistryLike } from './config-store.ts'
import type { SessionDefaults, WorkspaceOverride } from './workspace-config.ts'

/** One resolved field plus the workspace layer that supplied it. */
export interface ResolvedDefault<T> {
  readonly value: T
  readonly layer: ConfigLayer
}

/** Fields WSC applies to a newly created root session. */
export interface ResolvedWorkspaceDefaults {
  readonly model?: ResolvedDefault<{ readonly provider: string; readonly model: string }>
  readonly reasoningEffort?: ResolvedDefault<string>
  readonly permissionMode?: ResolvedDefault<string>
  /** Agent Preset; applied before any other selection because rebinding re-mounts the composition. */
  readonly agentPreset?: ResolvedDefault<string>
}

/** A model selection is usable only when both halves are non-empty strings. */
function validModel(defaults: SessionDefaults | undefined): { provider: string; model: string } | undefined {
  const model = defaults?.model
  if (model === undefined) return undefined
  if (typeof model.provider !== 'string' || model.provider === '') return undefined
  if (typeof model.model !== 'string' || model.model === '') return undefined
  return { provider: model.provider, model: model.model }
}

/** A stored string is usable only when non-empty. */
function validString(value: string | undefined): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

/**
 * Resolve the workspace layer of each new-session default.
 * @param layers - ordered workspace/Profile/default layers.
 * @param overrideOf - reads one workspace's stored override.
 * @returns each explicitly configured field with its layer; absent otherwise.
 */
export function resolveWorkspaceDefaults(
  layers: readonly ConfigLayer[],
  overrideOf: (workspaceId: string) => WorkspaceOverride | undefined,
): ResolvedWorkspaceDefaults {
  const workspaceOnly = (pick: (defaults: SessionDefaults | undefined) => string | undefined) =>
    resolveLayered<string>(
      layers.filter(layer => layer.kind === 'workspace'),
      layer => layer.kind === 'workspace' ? pick(overrideOf(layer.workspaceId)?.defaults) : undefined,
      '',
    )
  const model = resolveLayered<{ provider: string; model: string }>(
    layers.filter(layer => layer.kind === 'workspace'),
    layer => layer.kind === 'workspace' ? validModel(overrideOf(layer.workspaceId)?.defaults) : undefined,
    { provider: '', model: '' },
  )
  const reasoning = workspaceOnly(defaults => validString(defaults?.reasoningEffort))
  const permission = workspaceOnly(defaults => validString(defaults?.permissionMode))
  const agentPreset = workspaceOnly(defaults => validString(defaults?.agentPreset))
  return {
    ...(model.layer.kind === 'workspace' ? { model } : {}),
    ...(reasoning.layer.kind === 'workspace' ? { reasoningEffort: reasoning } : {}),
    ...(permission.layer.kind === 'workspace' ? { permissionMode: permission } : {}),
    ...(agentPreset.layer.kind === 'workspace' ? { agentPreset } : {}),
  }
}

/** Minimal Agent face used when a session is created. */
export interface SessionDefaultAgent {
  readonly session: {
    readonly header?: { readonly cwd?: string; readonly origin?: string; readonly agentPreset?: string }
    requestHeader?(): unknown
  }
  readonly model?: {
    select(selection: { provider: string; model: string; reasoningEffort?: string }): void
  }
}

/** Minimal permission service face used to apply a workspace preset. */
export interface SessionDefaultPermission {
  catalog(): { readonly options: readonly { readonly value: string }[]; readonly defaultOptions?: readonly { readonly value: string }[] }
  set(session: unknown, name: string): void
}

/** Minimal Agent Preset registry face used while a session is still blank. */
export interface SessionDefaultPreset {
  resolve(id?: string): Promise<{ readonly id: string; readonly broken?: unknown }>
  select(agent: unknown, id: string): Promise<string>
}

/** Inputs for applying workspace defaults to one created Agent. */
export interface ApplyWorkspaceDefaultsInput {
  readonly agent: SessionDefaultAgent
  /** The Host lifecycle source that emitted `agent/created`. */
  readonly source: 'startup' | 'resume' | 'clear' | 'compact'
  /** The Host's current default preset, used to recognize an explicit initial choice. */
  readonly hostDefault: string | undefined
  readonly store: { readonly workspace: (workspaceId: string) => WorkspaceOverride | undefined } | undefined
  readonly registry?: WorkspaceRegistryLike | undefined
  readonly permission?: SessionDefaultPermission | undefined
  readonly preset?: SessionDefaultPreset | undefined
  readonly warn: (message: string) => void
}

/** Inputs for enforcing an Agent Preset at the new-conversation boundary. */
export interface ApplyNewConversationPresetInput {
  readonly agent?: SessionDefaultAgent | undefined
  /** The preset explicitly named by the new-conversation request, if any. */
  readonly requestAgentPreset?: unknown
  readonly store?: { readonly workspace: (workspaceId: string) => WorkspaceOverride | undefined } | undefined
  readonly registry?: WorkspaceRegistryLike | undefined
  readonly preset?: SessionDefaultPreset | undefined
  readonly warn: (message: string) => void
}

/** Readable reason for any thrown value. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Validate one stored Agent Preset before rebinding.
 *
 * An unavailable service, an unknown identity or a broken composition is
 * skipped with a warning: the session then keeps the Host default preset.
 * @param preset - registry face, when the Host exposes it.
 * @param id - stored workspace preset identity.
 * @param warn - warning sink.
 * @returns the identity to select, or undefined to keep the Host default.
 */
async function selectablePreset(
  preset: SessionDefaultPreset | undefined,
  id: string | undefined,
  warn: (message: string) => void,
): Promise<string | undefined> {
  if (id === undefined) return undefined
  if (preset === undefined) {
    warn(`dsh-wsc: workspace Agent Preset "${id}" ignored: agent preset service unavailable`)
    return undefined
  }
  try {
    const row = await preset.resolve(id)
    if (row.broken !== undefined) {
      warn(`dsh-wsc: workspace Agent Preset "${id}" is broken; keeping the Host default`)
      return undefined
    }
    return row.id
  } catch {
    warn(`dsh-wsc: workspace Agent Preset "${id}" is not available; keeping the Host default`)
    return undefined
  }
}

/** Whether a preset name is currently selectable. */
function knownPreset(permission: SessionDefaultPermission, name: string): boolean {
  const catalog = permission.catalog()
  return catalog.options.some(option => option.value === name)
    || (catalog.defaultOptions ?? []).some(option => option.value === name)
}

/**
 * Apply workspace-scoped defaults to one newly created root Agent.
 *
 * Runs only for a `startup` root session that has not recorded a request, so an
 * existing or already-started conversation is never rewritten. Invalid stored
 * values are skipped with a warning; failures never block creation.
 * @param input - Agent, configuration store, workspace registry and warning sink.
 */
export async function applyWorkspaceSessionDefaults(input: ApplyWorkspaceDefaultsInput): Promise<void> {
  const { agent, source, hostDefault, store, registry, permission, preset, warn } = input
  try {
    if (source !== 'startup') return
    const header = agent.session.header
    if (header === undefined) return
    if (header.origin === 'subagent') return
    const cwd = header.cwd
    if (typeof cwd !== 'string' || cwd === '') return
    if (typeof agent.session.requestHeader === 'function' && agent.session.requestHeader() !== undefined) return
    if (store === undefined) return
    const layers = await workspaceLayersForPath(registry, cwd)
    const resolved = resolveWorkspaceDefaults(layers, workspaceId => store.workspace(workspaceId))
    // A non-default preset already on the Session came from the creation request.
    // Keep it instead of replacing it with the workspace layer; the new-conversation
    // boundary also retains an explicitly requested preset after creation.
    const initialPreset = header.agentPreset
    const preserveInitialPreset = typeof initialPreset === 'string' && initialPreset !== ''
      && hostDefault !== undefined && initialPreset !== hostDefault
    // Rebinding a preset re-mounts the Agent composition, which may reinstall the
    // model selection, so the preset must settle before model and permission.
    if (!preserveInitialPreset && resolved.agentPreset !== undefined) {
      const presetId = await selectablePreset(preset, resolved.agentPreset.value, warn)
      if (presetId !== undefined && preset !== undefined) {
        try {
          await preset.select(agent, presetId)
        } catch (error) {
          warn(`dsh-wsc: workspace Agent Preset "${presetId}" was not applied: ${messageOf(error)}`)
        }
      }
    }
    if (resolved.model !== undefined && typeof agent.model?.select === 'function') {
      agent.model.select({
        provider: resolved.model.value.provider,
        model: resolved.model.value.model,
        ...(resolved.reasoningEffort === undefined ? {} : { reasoningEffort: resolved.reasoningEffort.value }),
      })
    }
    if (resolved.permissionMode !== undefined) {
      if (permission === undefined) {
        warn(`dsh-wsc: workspace "${resolved.permissionMode.value}" default ignored: permission service unavailable`)
        return
      }
      if (!knownPreset(permission, resolved.permissionMode.value)) {
        warn(`dsh-wsc: workspace permission default "${resolved.permissionMode.value}" is not selectable; keeping the Host default`)
        return
      }
      permission.set(agent.session, resolved.permissionMode.value)
    }
  } catch (error) {
    warn(`dsh-wsc: workspace session defaults were not applied: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * Enforce the Agent Preset at a new-conversation create/reuse boundary.
 *
 * An explicit request preset wins. Otherwise the current workspace layer's
 * valid preset is applied to the still-blank root Session. This runs after the
 * Host has finished its own create/reuse work, so it also covers the case where
 * the Host does nothing because its current preset already equals its default
 * and therefore records no `agent-preset/selected` event.
 * @param input - Live Agent, request preset, configuration store and Host services.
 * @returns the preset committed by WSC, or undefined when nothing was changed.
 */
export async function applyNewConversationPreset(
  input: ApplyNewConversationPresetInput,
): Promise<string | undefined> {
  const { agent, requestAgentPreset, store, registry, preset, warn } = input
  if (agent === undefined || preset === undefined) return undefined
  try {
    const header = agent.session.header
    if (header === undefined || header.origin === 'subagent') return undefined
    if (typeof agent.session.requestHeader === 'function' && agent.session.requestHeader() !== undefined) return undefined
    const explicit = typeof requestAgentPreset === 'string' && requestAgentPreset !== ''
      ? requestAgentPreset
      : undefined
    if (explicit !== undefined) {
      try {
        return await preset.select(agent, explicit)
      } catch (error) {
        warn(`dsh-wsc: new-conversation Agent Preset "${explicit}" was not applied: ${messageOf(error)}`)
        return undefined
      }
    }
    if (store === undefined) return undefined
    const cwd = header.cwd
    if (typeof cwd !== 'string' || cwd === '') return undefined
    const layers = await workspaceLayersForPath(registry, cwd)
    const target = await selectablePreset(
      preset,
      resolveWorkspaceDefaults(layers, workspaceId => store.workspace(workspaceId)).agentPreset?.value,
      warn,
    )
    if (target === undefined) return undefined
    try {
      return await preset.select(agent, target)
    } catch (error) {
      warn(`dsh-wsc: new-conversation Agent Preset "${target}" was not applied: ${messageOf(error)}`)
      return undefined
    }
  } catch (error) {
    warn(`dsh-wsc: new-conversation Agent Preset check failed: ${messageOf(error)}`)
    return undefined
  }
}
