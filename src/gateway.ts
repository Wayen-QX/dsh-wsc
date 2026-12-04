import { Service, type Context } from '@deepseek-ai/cordis'
import { TypertRemoteService, Remote } from '@deepseek-ai/dsh-typert-protocol'
import type { ToolSearchEngine } from './engine.ts'
import { openWorkspaceConfigStore, type StorageDomainLike, type WorkspaceConfigStore } from './config-store.ts'
import { resolveToolPolicy, type ProfileConfig, type ToolExposure, type WorkspaceOverride } from './workspace-config.ts'

export interface DshWscGatewayConfig {
  readonly engine: ToolSearchEngine
}

export interface WscToolRow {
  readonly name: string
  readonly description: string
  readonly group: string | null
  readonly deferred: boolean
  readonly loaded: boolean
  readonly source: {
    readonly kind: string
    readonly confidence: string
    readonly label?: string
    readonly reason?: string
  }
  readonly exposure: ToolExposure
  readonly sourceLayer: 'workspace' | 'profile' | 'default'
  readonly explicit: boolean
}

export interface WscSnapshot {
  readonly profile: ProfileConfig
  readonly workspace: WorkspaceOverride | null
  readonly tools: readonly WscToolRow[]
  readonly skills: readonly {
    readonly name: string
    readonly description: string
    readonly source: string
    readonly modelInvocable: boolean
    readonly userInvocable: boolean
  }[]
  readonly diagnostics: readonly {
    readonly tool: string
    readonly source: string
    readonly scope: string
    readonly reason: string
    readonly status: 'conflict'
    readonly observedAt: string
  }[]
}

export class DshWscGateway extends TypertRemoteService {
  static inject = ['storageDomain']

  private readonly engine: ToolSearchEngine
  private store?: WorkspaceConfigStore

  constructor(ctx: Context, config: DshWscGatewayConfig) {
    super(ctx, 'dshWsc')
    this.engine = config.engine
  }

  protected async [Service.init](): Promise<void> {
    const storageDomain = this.ctx.get('storageDomain') as StorageDomainLike | undefined
    if (storageDomain === undefined) return
    try {
      this.store = await openWorkspaceConfigStore(storageDomain)
      this.ctx.effect(() => () => { void this.store?.close() }, 'dsh-wsc.gateway-store-close')
    } catch (error) {
      this.ctx.logger.warn(`dsh-wsc: gateway storage unavailable: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  @Remote('snapshot')
  async snapshot(): Promise<{ ok: true; value: WscSnapshot }> {
    const view = await this.engine.catalogView(undefined)
    const profile = this.store?.profile() ?? {
      schemaVersion: 1 as const,
      revision: 0,
      tools: {},
      defaults: {},
      skills: {},
      groups: [],
    }
    const tools = view.tools.map(row => {
      const policy = resolveToolPolicy(row.name, undefined, profile)
      return {
        ...row,
        exposure: policy.exposure,
        sourceLayer: policy.source,
        explicit: policy.explicit,
      }
    })
    const skills = await this.readSkills()
    return {
      ok: true,
      value: {
        profile,
        workspace: null,
        tools,
        skills,
        diagnostics: [],
      },
    }
  }

  @Remote('setToolPolicy')
  async setToolPolicy(request: { name: string; exposure: ToolExposure }): Promise<{ ok: true } | { ok: false; error: string }> {
    if (this.store === undefined) return { ok: false, error: 'Workspace configuration storage is unavailable.' }
    const current = this.store.profile()
    const tools = { ...current.tools }
    if (request.exposure === 'on-demand') delete tools[request.name]
    else tools[request.name] = request.exposure
    await this.store.saveProfile({ ...current, revision: current.revision + 1, tools }, current.revision)
    return { ok: true }
  }

  @Remote('resetToolPolicy')
  async resetToolPolicy(request: { name: string }): Promise<{ ok: true } | { ok: false; error: string }> {
    return this.setToolPolicy({ name: request.name, exposure: 'on-demand' })
  }

  private async readSkills(): Promise<WscSnapshot['skills']> {
    const skills = this.ctx.get('skills') as { list(options?: Record<string, unknown>): Promise<readonly { name: string; description: string; source: string; invocation?: { modelInvocable?: boolean; userInvocable?: boolean } }[]> } | undefined
    if (skills === undefined) return []
    try {
      const rows = await skills.list()
      return rows.map(skill => ({
        name: skill.name,
        description: skill.description,
        source: skill.source,
        modelInvocable: skill.invocation?.modelInvocable !== false,
        userInvocable: skill.invocation?.userInvocable !== false,
      }))
    } catch {
      return []
    }
  }
}
