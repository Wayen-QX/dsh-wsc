/**
 * dsh-wsc: DSH Workspace Control with on-demand tool exposure.
 *
 * For a strict PTC Agent the model-visible tool surface is narrowed on the
 * Agent's own scope through host restrictions; the host generates the
 * declarations and `tools:sdk`. WSC appends a tiered grouped manifest as a
 * runtime context, and long-tail tools are discovered through a configured
 * rerank model and invoked by their real name on the next safe step, so
 * approvals, guards, and session events stay on the Host path. Native Agents
 * keep the host's complete declarations in this change. Tool groups, the
 * rerank matcher, and optional preload live in a runtime config file
 * (`~/.dsh/dsh-wsc.json` or `<workspace>/.dsh/dsh-wsc.json`) that the bundled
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
import { DshWscGateway } from './gateway.ts'
import { unionToolCatalog } from './catalog.ts'
import { installSourceAttribution } from './source-attribution.ts'
import { readSkillSessionContext, readWscSessionState, type SessionObservationQuery } from './session-state.ts'
import { installToolRootCapture } from './roots.ts'
import { resolveAgentsHome, resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type { AgentPresetsLike, LiveAgentLike, SkillRegistryLike, SkillSessionContext } from './skill-inventory.ts'
import type { ToolSearchConfig } from './types.ts'
import { isSupportedNodeVersion, SUPPORTED_DSH_RANGE, SUPPORTED_NODE_RANGE } from './host-compatibility.ts'

export const name = 'dsh-wsc'
export const inject = ['tools', 'skills']

export const Config = ToolSearchConfigSchema

/**
 * Apply the plugin: register Agent restrictions, the search and describe
 * tools, the setup/management tools, and the onboarding skill.
 * @param ctx - the plugin context.
 * @param config - validated static tuning from cordis.yml.
 */
export async function apply(ctx: Context, config: ToolSearchConfig): Promise<void> {
  if (!isSupportedNodeVersion(process.version)) {
    throw new Error(`dsh-wsc: this release requires Node.js ${SUPPORTED_NODE_RANGE}`)
  }
  const tools = ctx.tools as unknown as { getAll?: unknown }
  if (typeof tools.getAll !== 'function') {
    throw new Error(`dsh-wsc: this release requires the DSH 0.3 tool registry API (getAll); install a dsh-wsc release compatible with DSH ${SUPPORTED_DSH_RANGE}`)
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
  if (config.sourceAttribution !== 'off' && attribution.count() === 0) {
    let hasTools = false
    try {
      hasTools = ctx.tools.getAll().length > 0
    } catch {
      hasTools = false
    }
    if (hasTools) {
      ctx.logger.warn('dsh-wsc: no tool source was observed before this activation; restart `dsh web` to restore verified attribution')
    }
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
  const roots = installToolRootCapture(ctx)
  ctx.effect(() => () => roots.dispose(), 'dsh-wsc.tool-root-capture')
  const engine = new ToolSearchEngine(ctx, config, store, workspacePolicy, sourceOf, scope => roots.rootFor(scope))
  ctx.effect(() => () => engine.dispose(), 'dsh-wsc.agent-restrictions')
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
    .then(() => undefined), { global: true }), 'dsh-wsc.workspace-session-defaults-listener')
  // Mount restrictions before an Agent's first model step; a failed mount keeps
  // the host's complete declarations and logs the diagnostic.
  ctx.effect(() => ctx.on('agent/created', async ({ agent }) => {
    await engine.mountAgent(agent).catch(error => {
      ctx.logger.warn(`dsh-wsc: could not mount Agent tool restrictions: ${error instanceof Error ? error.message : String(error)}`)
    })
  }, { global: true }), 'dsh-wsc.agent-created-listener')
  ctx.effect(() => ctx.on('agent/disposed', ({ agent }) => engine.unmountAgent(agent), { global: true }), 'dsh-wsc.agent-disposed-listener')
  ctx.effect(() => ctx.on('tools/change', () => engine.handleToolsChange()), 'dsh-wsc.tools-change-listener')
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
  await ctx.plugin(DshWscGateway, {
    catalog: () => unionToolCatalog(ctx.tools, liveAgentScopes(), sourceOf, scope => roots.rootFor(scope)),
    store: getPolicyStore,
    sessionState: (sessionId: string, signal: AbortSignal) => readWscSessionState(services, agent => engine.warmNamesFor(agent), sessionId, signal),
    refresh: () => engine.refreshAgentsFromConfig(),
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
    sessionContext: (sessionId: string, signal: AbortSignal): Promise<SkillSessionContext | undefined> =>
      readSkillSessionContext(services.get('sessionQuery') as SessionObservationQuery | undefined, sessionId, signal),
  })

  // dsh-tool-search may already be mounted in a profile. Its global bridge
  // names are not replaceable in-place, so keep WSC's UI/config gateway alive
  // and let the existing search plugin own the shared search surface.
  if (existingSearchBridge) {
    ctx.logger.warn('dsh-wsc: existing tool discovery bridge detected; using UI/config coexistence mode')
    return
  }

  // Transform the settled assembly last so earlier listeners keep their turn;
  // a later-registered listener inside next() may still override this result.
  ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    const settled = await next()
    if (config.enabled === 'off') return settled
    const scoped = context as typeof context & { agent?: Parameters<ToolSearchEngine['assemble']>[1] }
    return engine.assemble(settled, scoped.agent)
  })

  const deps: BridgeDeps = {
    search: (query, limit, agent) => engine.search(query, limit, agent),
    describe: (name, agent) => engine.describe(name, agent),
  }
  registerBridgeTools(ctx, deps)
  registerManagementTools(ctx, engine)
  registerSetupSkill(ctx)

  for (const agent of liveAgentScopes()) {
    await engine.mountAgent(agent as Parameters<ToolSearchEngine['mountAgent']>[0]).catch(error => {
      ctx.logger.warn(`dsh-wsc: could not mount existing Agent tool restrictions: ${error instanceof Error ? error.message : String(error)}`)
    })
  }
}
