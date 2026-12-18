/**
 * dsh-wsc: DSH Workspace Control with on-demand tool exposure.
 *
 * When the model-visible tool catalog is large, the `system-prompt/assemble`
 * waterfall replaces the visible tool schemas with the search and describe
 * bridge tools plus a tiered grouped manifest; long-tail tools are discovered
 * through a configured rerank model and invoked by their real name on the next
 * safe step, so approvals, guards, and session events stay on the Host path.
 * Core tools stay
 * eager. Tool groups, the rerank matcher, and optional preload live in a
 * runtime config file (`~/.dsh/dsh-wsc.json` or
 * `<workspace>/.dsh/dsh-wsc.json`) that the bundled
 * `dsh-wsc-setup` skill writes after conversational setup.
 * @module dsh-wsc
 */

import type { Context } from '@deepseek-ai/cordis'
import { RuntimeConfigStore, ToolSearchConfigSchema } from './config.ts'
import { ToolSearchEngine } from './engine.ts'
import { BRIDGE_NAMES, registerBridgeTools, type BridgeDeps } from './bridge.ts'
import { registerManagementTools, registerSetupSkill } from './setup.ts'
import { openWorkspaceConfigStore, StoredWorkspacePolicyProvider, type AgentWorkspaceLike, type StorageDomainLike, type WorkspaceConfigStore, type WorkspaceRegistryLike } from './config-store.ts'
import { applyNewConversationPreset, applyWorkspaceSessionDefaults, type SessionDefaultAgent, type SessionDefaultPermission, type SessionDefaultPreset } from './session-defaults.ts'
import { installSessionCreateGuard } from './new-conversation-preset.ts'
import { installSessionModelSelectionGuard } from './session-model-selection.ts'
import { DshWscGateway } from './gateway.ts'
import { unionToolCatalog } from './catalog.ts'
import { installSourceAttribution } from './source-attribution.ts'
import { readWscSessionState } from './session-state.ts'
import { resolveAgentsHome, resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type { AgentPresetsLike, LiveAgentLike, SkillRegistryLike, SkillSessionContext } from './skill-inventory.ts'
import type { ToolSearchConfig } from './types.ts'

export const name = 'dsh-wsc'
export const inject = ['tools', 'skills']

export const Config = ToolSearchConfigSchema

/**
 * Apply the plugin: register the assemble waterfall transform, the search and
 * describe tools, the setup/management tools, and the onboarding skill.
 * @param ctx - the plugin context.
 * @param config - validated static tuning from cordis.yml.
 * @returns the engine instance (usable by the runtime and tests).
 */
export function apply(ctx: Context, config: ToolSearchConfig): ToolSearchEngine {
  const tools = ctx.tools as unknown as { schemas?: unknown, definitions?: unknown }
  if (typeof tools.schemas !== 'function' || typeof tools.definitions !== 'function') {
    throw new Error('dsh-wsc: this release requires the DSH 0.2.2-rc.5 tool catalog API (schemas and definitions); install the dsh-wsc release that matches this DSH version')
  }
  const existingSearchBridge = BRIDGE_NAMES.some(name => ctx.tools.get(name) !== undefined)
  if (config.strictPtcOnDemand === true && existingSearchBridge) {
    throw new Error('dsh-wsc: strictPtcOnDemand requires WSC to be the only tool search bridge in this composition')
  }
  if (config.strictPtcOnDemand === true && config.enabled === 'off') {
    throw new Error('dsh-wsc: strictPtcOnDemand cannot be enabled with disclosure off')
  }
  const store = new RuntimeConfigStore(message => ctx.logger.warn(message))
  const services = ctx as unknown as { get(name: string): unknown }
  // The domain facility allows one open handle per name. The engine and Web
  // gateway must share this activation-owned store, including its lifecycle.
  let policyStore: Promise<WorkspaceConfigStore | undefined> | undefined
  const getPolicyStore = () => policyStore ?? Promise.resolve(undefined)
  ctx.inject(['storageDomain'], storageCtx => {
    const domain = storageCtx.get('storageDomain') as StorageDomainLike
    const opened = openWorkspaceConfigStore(domain).catch(error => {
      ctx.logger.warn(`dsh-wsc: workspace policy storage unavailable: ${error instanceof Error ? error.message : String(error)}`)
      return undefined
    })
    policyStore = opened
    storageCtx.effect(() => async () => {
      if (policyStore === opened) policyStore = undefined
      await (await opened)?.close()
    }, 'dsh-wsc.workspace-config-close')
  })
  const workspacePolicy = {
    residentNames: async (agent: AgentWorkspaceLike | undefined, names: readonly string[]) => {
      const pending = getPolicyStore()
      const current = await pending
      if (current === undefined || policyStore !== pending) return []
      const workspaceRegistry = services.get('workspaceRegistry') as WorkspaceRegistryLike | undefined
      return new StoredWorkspacePolicyProvider(current, workspaceRegistry).residentNames(agent, names)
    },
  }
  const attribution = installSourceAttribution(ctx, config.sourceAttribution !== 'off')
  ctx.effect(() => () => attribution.dispose(), 'dsh-wsc.source-attribution')
  if (config.sourceAttribution !== 'off' && attribution.count() === 0 && ctx.tools.definitions().length > 0) {
    ctx.logger.warn('dsh-wsc: no tool source was observed before this activation; restart `dsh web` to restore verified attribution')
  }
  const sourceOf = (toolName: string) => attribution.sourceOf(toolName)
  const liveAgentScopes = () => {
    const agents = services.get('agents') as { list?: () => readonly object[] } | undefined
    try {
      return agents?.list?.() ?? []
    } catch {
      return []
    }
  }
  const engine = new ToolSearchEngine(ctx, config, store, workspacePolicy, sourceOf)
  const hostDefaultPreset = (): string | undefined => {
    const presets = services.get('agentPresets') as { defaultId?: unknown } | undefined
    return typeof presets?.defaultId === 'string' && presets.defaultId !== '' ? presets.defaultId : undefined
  }
  const applyDefaultsForAgent = async (
    agent: unknown,
    source: 'startup' | 'resume' | 'clear' | 'compact',
  ): Promise<void> => {
    const pending = getPolicyStore()
    const policy = await pending
    if (policy === undefined || policyStore !== pending) return
    await applyWorkspaceSessionDefaults({
      agent: agent as SessionDefaultAgent,
      source,
      hostDefault: hostDefaultPreset(),
      store: policy,
      registry: services.get('workspaceRegistry') as WorkspaceRegistryLike | undefined,
      permission: services.get('permissionPresets') as SessionDefaultPermission | undefined,
      preset: services.get('agentPresets') as SessionDefaultPreset | undefined,
      warn: message => ctx.logger.warn(message),
    })
  }
  // The listener returns its promise so creation waits: an Agent Preset rebind is
  // asynchronous, and a session that sends its first request immediately would
  // otherwise reach the Host's first-turn lock before the preset settles.
  ctx.effect(() => ctx.on('agent/created', ({ agent, source }) => applyDefaultsForAgent(agent, source)
    .catch(error => ctx.logger.warn(`dsh-wsc: workspace session defaults listener failed: ${String(error)}`))
    .then(() => undefined)), 'dsh-wsc.workspace-session-defaults-listener')
  ctx.inject(['sessionController'], sessionCtx => {
    const guard = installSessionCreateGuard(sessionCtx.get('sessionController'), {
      afterCreate: async (request, result) => {
        const sessionId = result.sessionId
        if (typeof sessionId !== 'string' || sessionId === '') return
        const agents = services.get('agents') as { get?: (id: string) => unknown } | undefined
        const agent = agents?.get?.(sessionId)
        if (agent === undefined) return
        const pending = getPolicyStore()
        const policy = await pending
        if (policyStore !== pending) return
        await applyNewConversationPreset({
          agent: agent as SessionDefaultAgent,
          requestAgentPreset: request.agentPreset,
          store: policy,
          registry: services.get('workspaceRegistry') as WorkspaceRegistryLike | undefined,
          preset: services.get('agentPresets') as SessionDefaultPreset | undefined,
          warn: message => ctx.logger.warn(message),
        })
      },
      onError: error => ctx.logger.warn(`dsh-wsc: new-conversation Agent Preset guard failed: ${String(error)}`),
    })
    if (!guard.installed) {
      ctx.logger.warn(`dsh-wsc: new-conversation Agent Preset guard is unavailable: ${guard.reason}`)
      return
    }
    sessionCtx.effect(() => () => guard.dispose(), 'dsh-wsc.new-conversation-preset-guard')
  })
  // A model pick inside one conversation overrides only that Session; saved
  // Profile defaults stay editable from the dedicated configuration surface.
  ctx.inject(['sessionController', 'agentDefaultModel'], modelCtx => {
    const guard = installSessionModelSelectionGuard(
      modelCtx.get('sessionController'),
      modelCtx.get('agentDefaultModel'),
    )
    if (!guard.installed) {
      ctx.logger.warn(`dsh-wsc: session-local model selection guard is unavailable: ${guard.reason}`)
      return
    }
    modelCtx.effect(() => () => guard.dispose(), 'dsh-wsc.session-model-selection-guard')
  })
  ctx.plugin(DshWscGateway, {
    catalog: () => unionToolCatalog(ctx.tools, liveAgentScopes(), sourceOf), store: getPolicyStore,
    sessionState: (sessionId: string, signal: AbortSignal) => readWscSessionState(services, agent => engine.warmNamesFor(agent), sessionId, signal),
    hostDefaults: () => {
      const defaults = services.get('agentDefaultModel') as {
        currentSelection?: () => { provider?: unknown, model?: unknown, reasoningEffort?: unknown }
      } | undefined
      const current = defaults?.currentSelection?.()
      const permission = services.get('permissionPresets') as { catalog?: () => { defaultPreset?: unknown } } | undefined
      const permissionMode = permission?.catalog?.()?.defaultPreset
      const presets = services.get('agentPresets') as { defaultId?: unknown } | undefined
      const agentPreset = presets?.defaultId
      return {
        ...(current && typeof current.provider === 'string' && typeof current.model === 'string'
          ? {
            model: {
              provider: current.provider,
              model: current.model,
              ...(typeof current.reasoningEffort === 'string' && current.reasoningEffort !== ''
                ? { reasoningEffort: current.reasoningEffort }
                : {}),
            },
          }
          : {}),
        ...(typeof permissionMode === 'string' && permissionMode !== '' ? { permissionMode } : {}),
        ...(typeof agentPreset === 'string' && agentPreset !== '' ? { agentPreset } : {}),
      }
    },
    workspaces: () => {
      const registry = services.get('workspaceRegistry') as {
        get?: (id: string) => { id: string, path: string, title: string } | undefined
        list?: () => readonly { id: string, path: string, title: string }[]
      } | undefined
      if (registry?.get === undefined || registry.list === undefined) return undefined
      return {
        get: (id: string) => registry.get?.(id),
        list: () => registry.list?.() ?? [],
      }
    },
    skills: () => services.get('skills') as SkillRegistryLike | undefined,
    liveAgents: () => liveAgentScopes() as readonly LiveAgentLike[],
    agentPresets: () => services.get('agentPresets') as AgentPresetsLike | undefined,
    homeRoots: () => ({ dshHome: resolveDshHome(), agentsHome: resolveAgentsHome() }),
    hostDefaultPreset,
    sessionContext: async (sessionId: string, signal: AbortSignal): Promise<SkillSessionContext | undefined> => {
      const query = services.get('sessionQuery') as {
        inspectSession?: <T>(id: unknown, read: (session: {
          header: { cwd?: string; agentPreset?: string }
        }) => T, signal?: AbortSignal) => Promise<T>
      } | undefined
      if (query?.inspectSession === undefined) return undefined
      try {
        return await query.inspectSession(sessionId, session => ({
          ...(typeof session.header.cwd === 'string' ? { cwd: session.header.cwd } : {}),
          ...(typeof session.header.agentPreset === 'string' ? { agentPreset: session.header.agentPreset } : {}),
        }), signal)
      } catch (error) {
        if ((error as { code?: unknown })?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') return undefined
        throw error
      }
    },
  })

  // dsh-tool-search may already be mounted in a profile. Its global bridge
  // names are not replaceable in-place, so keep WSC's UI/config gateway alive
  // and let the existing search plugin own the shared search surface.
  if (existingSearchBridge) {
    ctx.logger.warn('dsh-wsc: existing tool discovery bridge detected; using UI/config coexistence mode')
    return engine
  }

  // Transform the settled assembly last so earlier listeners keep their turn;
  // a later-registered listener inside next() may still override this result.
  ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    const settled = await next()
    if (config.enabled === 'off') return settled
    return engine.assemble(settled, context.scope, context.toolSet)
  })

  const deps: BridgeDeps = {
    search: (query, limit, agent, toolSet) => engine.search(query, limit, agent, toolSet),
    describe: (name, agent, toolSet) => engine.describe(name, agent, toolSet),
    warm: (names, agent) => engine.warmTools(agent, names),
  }
  registerBridgeTools(ctx, deps)
  registerManagementTools(ctx, engine)
  registerSetupSkill(ctx)
  return engine
}
