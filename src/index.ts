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
import { registerBridgeTools, type BridgeDeps } from './bridge.ts'
import { registerManagementTools, registerSetupSkill } from './setup.ts'
import { openWorkspaceConfigStore, StoredWorkspacePolicyProvider, type AgentWorkspaceLike, type StorageDomainLike, type WorkspaceRegistryLike } from './config-store.ts'
import { DshWscGateway } from './gateway.ts'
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
  const store = new RuntimeConfigStore(message => ctx.logger.warn(message))
  const services = ctx as unknown as { get(name: string): unknown }
  const storageDomain = services.get('storageDomain') as StorageDomainLike | undefined
  const workspaceRegistry = services.get('workspaceRegistry') as WorkspaceRegistryLike | undefined
  let closed = false
  const policyStore = storageDomain === undefined
    ? Promise.resolve(undefined)
    : openWorkspaceConfigStore(storageDomain).catch(error => {
        ctx.logger.warn(`dsh-wsc: workspace policy storage unavailable: ${error instanceof Error ? error.message : String(error)}`)
        return undefined
      })
  ctx.effect(() => () => {
    closed = true
    void policyStore.then(current => current?.close())
  }, 'dsh-wsc.workspace-config-close')
  const workspacePolicy = {
    residentNames: async (agent: AgentWorkspaceLike | undefined, names: readonly string[]) => {
      const current = await policyStore
      if (current === undefined || closed) return []
      return new StoredWorkspacePolicyProvider(current, workspaceRegistry).residentNames(agent, names)
    },
  }
  const engine = new ToolSearchEngine(ctx, config, store, workspacePolicy)
  ctx.plugin(DshWscGateway, { engine })

  // dsh-tool-search may already be mounted in a profile. Its global bridge
  // names are not replaceable in-place, so keep WSC's UI/config gateway alive
  // and let the existing search plugin own the shared search surface.
  const existingSearchBridge = ctx.tools.get('tool_search') !== undefined
  if (existingSearchBridge) {
    ctx.logger.warn('dsh-wsc: existing tool_search detected; using UI/config coexistence mode')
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
    search: (query, limit, agent) => engine.search(query, limit, agent),
    describe: (name, agent) => engine.describe(name, agent),
    warm: (names, agent) => engine.warmTools(agent, names),
  }
  registerBridgeTools(ctx, deps)
  registerManagementTools(ctx, engine)
  registerSetupSkill(ctx)
  return engine
}
