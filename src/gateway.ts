import { Service, type Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import type { ProfileToolCatalogRow } from './catalog.ts'
import { ConfigRevisionConflict, type WorkspaceConfigStore } from './config-store.ts'
import { SessionStateUnavailable } from './session-state.ts'
import { UNKNOWN_CATALOG_SOURCE, type CatalogSource, type CatalogSourceKind } from './types.ts'
import { resolveToolPolicy, toolExposureSchema, type ProfileConfig, type ToolExposure, type WorkspaceOverride } from './workspace-config.ts'

export interface DshWscGatewayConfig {
  readonly catalog: () => readonly ProfileToolCatalogRow[]
  readonly store: () => Promise<WorkspaceConfigStore | undefined>
  /** Return undefined only when the requested Session does not exist. */
  readonly sessionState?: (sessionId: string, signal: AbortSignal) => Promise<WscSessionState | undefined>
}

export const wscRpcPath = '/api/dsh-wsc'

// The Web Connection owns authentication and permits only owner Peers to reach exact routes.
interface ConnectionFetchRegistry {
  readonly fetch: {
    register(route: {
      readonly path: string
      readonly methods: readonly ['POST']
      readonly requestBody: 'buffered'
      readonly fetch: (request: Request) => Promise<Response>
    }): () => Promise<void>
  }
}

const toolName = z.string().min(1).refine(name => !['__proto__', 'prototype', 'constructor'].includes(name))
const revision = z.int().nonnegative()
const rpcRequest = z.discriminatedUnion('method', [
  z.strictObject({ method: z.literal('snapshot'), sessionId: z.string().min(1).max(256).optional() }),
  z.strictObject({ method: z.literal('setToolPolicy'), name: toolName, exposure: toolExposureSchema, revision }),
  z.strictObject({ method: z.literal('resetToolPolicy'), name: toolName, revision }),
  z.strictObject({
    method: z.literal('setSourceToolPolicy'), sourceBlockId: z.string().min(1),
    names: z.array(toolName).min(1).refine(names => new Set(names).size === names.length),
    exposure: toolExposureSchema, revision,
  }),
])

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function failure(status: number, code: string): Response {
  return json({ ok: false, code }, status)
}

export interface WscToolRow extends ProfileToolCatalogRow {
  readonly sourceBlockId: string
  readonly loadState: 'unavailable'
  readonly exposure: ToolExposure
  readonly sourceLayer: 'workspace' | 'profile' | 'default'
  readonly explicit: boolean
}

export interface WscSourceBlock {
  readonly id: string
  readonly kind: CatalogSourceKind
  readonly label?: string
  readonly names: readonly string[]
  readonly exposure: ToolExposure | 'mixed'
}

function verifiedSource(source: CatalogSource): CatalogSource {
  if (source.confidence === 'verified' && (source.kind === 'host'
    || ((source.kind === 'plugin' || source.kind === 'mcp') && source.id?.trim()))) return source
  return source.kind === 'unknown' && source.confidence === 'unknown' ? source : UNKNOWN_CATALOG_SOURCE
}

function sourceBlockId(source: CatalogSource): string {
  return source.kind === 'plugin' || source.kind === 'mcp' ? `${source.kind}:${source.id}` : source.kind
}

export interface WscSessionState {
  readonly sessionId: string
  /** The most recent persisted request header, never a speculative next request. */
  readonly request: { readonly status: 'observed' | 'not-sent'; readonly directNames: readonly string[]; readonly asOfSeq: number }
  /** WSC's current-process warm set, unavailable for cold or restored Sessions. */
  readonly warm: { readonly status: 'observed' | 'unavailable'; readonly names: readonly string[] }
  /** PTC SDK declarations have no structured durable Session field. */
  readonly sdk: { readonly status: 'unavailable' }
}

export interface WscSnapshot {
  readonly session?: WscSessionState
  readonly profile: ProfileConfig
  readonly workspace: WorkspaceOverride | null
  readonly tools: readonly WscToolRow[]
  readonly sourceBlocks: readonly WscSourceBlock[]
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

export class DshWscGateway extends Service {
  private writes = Promise.resolve()

  constructor(ctx: Context, private readonly config: DshWscGatewayConfig) {
    super(ctx, 'dshWsc')
  }

  protected [Service.init](): void {
    // A CLI-only composition may have no Web Connection. The rest of WSC must still run.
    this.ctx.inject(['connection'], ctx => {
      const connection = ctx.get('connection') as ConnectionFetchRegistry | undefined
      connection?.fetch.register({
        path: wscRpcPath,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: request => this.handleRequest(request),
      })
    })
  }

  async handleRequest(request: Request): Promise<Response> {
    if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
      return failure(415, 'invalid-content-type')
    }
    const parsed = rpcRequest.safeParse(await request.json().catch(() => undefined))
    if (!parsed.success) return failure(400, 'invalid-request')
    const action = parsed.data
    try {
      const store = await this.config.store()
      request.signal.throwIfAborted()
      if (!store) return failure(503, 'storage-unavailable')
      if (action.method === 'snapshot') {
        if (action.sessionId === undefined) return json({ ok: true, value: await this.snapshot(store) })
        if (!this.config.sessionState) return failure(503, 'session-state-unavailable')
        const session = await this.config.sessionState(action.sessionId, request.signal)
        request.signal.throwIfAborted()
        if (session === undefined) return failure(404, 'session-not-found')
        return json({ ok: true, value: { ...await this.snapshot(store), session } })
      }
      const pending = this.writes.then(async () => {
        request.signal.throwIfAborted()
        const current = store.profile()
        if (current.revision !== action.revision) throw new ConfigRevisionConflict('profile', action.revision, current.revision)
        if (action.method === 'setSourceToolPolicy') {
          const liveNames = new Set(this.config.catalog()
            .filter(row => sourceBlockId(verifiedSource(row.source)) === action.sourceBlockId)
            .map(row => row.name))
          // A Profile revision does not change on tool registration or removal.
          // Recheck the complete displayed membership before changing any policy.
          if (liveNames.size !== action.names.length || !action.names.every(name => liveNames.has(name))) {
            return failure(409, 'source-block-changed')
          }
          const result = await this.saveToolPolicies(store, current, action.names, action.exposure, true)
          return json({ ok: true, ...result })
        }
        const exposure = action.method === 'resetToolPolicy' ? 'on-demand' : action.exposure
        const knownTool = (exposure === 'on-demand' && Object.hasOwn(current.tools, action.name))
          || this.config.catalog().some(tool => tool.name === action.name)
        if (!knownTool) return failure(404, 'unknown-tool')
        await this.saveToolPolicies(store, current, [action.name], exposure)
        return json({ ok: true })
      })
      this.writes = pending.then(() => undefined, () => undefined)
      return await pending
    } catch (error) {
      if (error instanceof ConfigRevisionConflict) return failure(409, 'revision-conflict')
      if (error instanceof SessionStateUnavailable) return failure(503, 'session-state-unavailable')
      if (request.signal.aborted) return failure(499, 'cancelled')
      this.ctx.logger.warn('dsh-wsc: workspace configuration RPC failed')
      return failure(500, 'rpc-failed')
    }
  }

  private async snapshot(store: WorkspaceConfigStore): Promise<WscSnapshot> {
    const profile = store.profile()
    const blocks = new Map<string, { id: string; kind: CatalogSourceKind; label?: string; names: string[]; exposure: WscSourceBlock['exposure'] }>()
    const tools = this.config.catalog().map((row): WscToolRow => {
      const { name, description } = row
      const source = verifiedSource(row.source)
      const id = sourceBlockId(source)
      const policy = resolveToolPolicy(name, undefined, profile)
      const block = blocks.get(id)
      if (block) {
        block.names.push(name)
        if (block.exposure !== policy.exposure) block.exposure = 'mixed'
      } else {
        const label = source.label ?? source.id
        blocks.set(id, { id, kind: source.kind, ...(label === undefined ? {} : { label }), names: [name], exposure: policy.exposure })
      }
      return { name, description, source, sourceBlockId: id, exposure: policy.exposure, sourceLayer: policy.source, explicit: policy.explicit, loadState: 'unavailable' }
    })
    const sourceBlocks = [...blocks.values()].map(block => ({ ...block, names: block.names.sort() }))
    return { profile, workspace: null, tools, sourceBlocks, skills: await this.readSkills(), diagnostics: [] }
  }

  private async saveToolPolicies(
    store: WorkspaceConfigStore, current: ProfileConfig, names: readonly string[], exposure: ToolExposure, skipUnchanged = false,
  ): Promise<{ revision: number; changedCount: number }> {
    const tools = { ...current.tools }
    let changedCount = 0
    for (const name of names) {
      if (exposure === 'on-demand') {
        if (Object.hasOwn(tools, name)) changedCount++
        delete tools[name]
      } else if (tools[name] !== exposure) {
        tools[name] = exposure
        changedCount++
      }
    }
    if (skipUnchanged && changedCount === 0) return { revision: current.revision, changedCount }
    const next = await store.saveProfile({ ...current, revision: current.revision + 1, tools }, current.revision)
    return { revision: next.revision, changedCount }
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
