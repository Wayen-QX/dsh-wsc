import { basename } from 'node:path'
import { Service, type Context } from '@deepseek-ai/cordis'
import { resolveAgentsHome, resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { z } from 'zod'
import { buildWorkspaceLayers, resolveLayered, type ConfigLayer } from './layers.ts'
import type { ProfileToolCatalogRow } from './catalog.ts'
import { ConfigRevisionConflict, type WorkspaceConfigStore } from './config-store.ts'
import { SessionStateUnavailable } from './session-state.ts'
import type {
  AgentPresetsLike, LiveAgentLike, SkillHomeRoots, SkillRegistryLike, SkillSessionContext,
} from './skill-inventory.ts'
import { SkillError } from './skill-errors.ts'
import { MAX_SKILL_REQUEST_BYTES, MAX_SKILL_RESPONSE_BYTES } from './skill-limits.ts'
import { SkillManagementService } from './skill-service.ts'
import { UNKNOWN_CATALOG_SOURCE, type CatalogSource, type CatalogSourceKind } from './types.ts'
import { resolveToolPolicy, type ProfileConfig, type ToolExposure, type WorkspaceOverride } from './workspace-config.ts'

/** One registered workspace directory, as the Host registry exposes it. */
export interface WorkspaceDirectoryEntry {
  readonly id: string
  readonly path: string
  readonly title: string
}

/** Host-owned workspace registry face used to resolve scopes and ancestry. */
export interface WorkspaceDirectoryLike {
  get(id: string): WorkspaceDirectoryEntry | undefined
  list(): readonly WorkspaceDirectoryEntry[]
}

type WriteAction = Extract<z.infer<typeof rpcRequest>, { method: 'setToolPolicy' | 'resetToolPolicy' | 'setSourceToolPolicy' }>
type DefaultsAction = Extract<z.infer<typeof rpcRequest>, { method: 'updateWorkspaceDefaults' }>

export interface DshWscGatewayConfig {
  readonly catalog: () => readonly ProfileToolCatalogRow[]
  readonly store: () => Promise<WorkspaceConfigStore | undefined>
  /** Return undefined only when the requested Session does not exist. */
  readonly sessionState?: (sessionId: string, signal: AbortSignal) => Promise<WscSessionState | undefined>
  /** Optional workspace directory; without it only the Profile scope is served. */
  readonly workspaces?: () => WorkspaceDirectoryLike | undefined
  /** Host Profile-level new-session defaults, used as the Profile layer. */
  readonly hostDefaults?: () => HostSessionDefaults | undefined
  /** Host skill registry; defaults to `ctx.skills`. */
  readonly skills?: () => SkillRegistryLike | undefined
  /** Live Agents whose scopes join the inventory; defaults to `ctx.agents.list()`. */
  readonly liveAgents?: () => readonly LiveAgentLike[]
  /** Host Agent Preset registry for standing-scope fallback. */
  readonly agentPresets?: () => AgentPresetsLike | undefined
  /** Resolved user-level skill roots; defaults to `$DSH_HOME` / `$DSH_AGENTS_HOME`. */
  readonly homeRoots?: () => SkillHomeRoots
  /** Resolve one Session's durable cwd for explicit workspace attribution. */
  readonly sessionContext?: (sessionId: string, signal: AbortSignal) => Promise<SkillSessionContext | undefined>
  /** Host default Agent Preset id, used when no workspace layer selects one. */
  readonly hostDefaultPreset?: () => string | undefined
  /** Re-evaluate Agent restrictions after a WSC-owned policy/config write. */
  readonly refresh?: () => Promise<void>
}

/** Host Profile-level defaults surfaced as the Profile layer. */
export interface HostSessionDefaults {
  readonly model?: { readonly provider: string; readonly model: string; readonly reasoningEffort?: string }
  readonly permissionMode?: string
  readonly agentPreset?: string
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
const workspaceId = z.string().min(1).max(256)
const skillKeySchema = z.string().min(1).max(1024)
const relativePathSchema = z.string().min(1).max(2048)
/** `follow` removes this scope's override and falls back to the next layer. */
const writeExposureSchema = z.enum(['on-demand', 'resident', 'follow'])
const scopeFields = { workspaceId: workspaceId.optional(), workspaceRevision: revision.optional() }
const rpcRequest = z.discriminatedUnion('method', [
  z.strictObject({ method: z.literal('snapshot'), sessionId: z.string().min(1).max(256).optional(), workspaceId: workspaceId.optional() }),
  z.strictObject({ method: z.literal('setToolPolicy'), name: toolName, exposure: writeExposureSchema, revision: revision.optional(), ...scopeFields }),
  z.strictObject({ method: z.literal('resetToolPolicy'), name: toolName, revision: revision.optional(), ...scopeFields }),
  z.strictObject({
    method: z.literal('setSourceToolPolicy'), sourceBlockId: z.string().min(1),
    names: z.array(toolName).min(1).refine(names => new Set(names).size === names.length),
    exposure: writeExposureSchema, revision: revision.optional(), ...scopeFields,
  }),
  z.strictObject({
    method: z.literal('updateWorkspaceDefaults'),
    workspaceId: workspaceId,
    workspaceRevision: revision,
    ops: z.array(z.discriminatedUnion('op', [
      z.strictObject({ op: z.literal('set'), key: z.enum(['model', 'reasoningEffort', 'permissionMode', 'agentPreset']), value: z.unknown() }),
      z.strictObject({ op: z.literal('unset'), key: z.enum(['model', 'reasoningEffort', 'permissionMode', 'agentPreset']) }),
    ])).min(1),
  }),
  z.strictObject({
    method: z.literal('skillCatalog'),
    workspaceId: workspaceId.optional(),
    sessionId: z.string().min(1).max(256).optional(),
  }),
  z.strictObject({ method: z.literal('skillFiles'), skillKey: skillKeySchema }),
  z.strictObject({ method: z.literal('skillRead'), skillKey: skillKeySchema, path: relativePathSchema }),
  z.strictObject({ method: z.literal('skillWrite'), skillKey: skillKeySchema, path: relativePathSchema, content: z.string() }),
  z.strictObject({ method: z.literal('skillImport'), skillKey: skillKeySchema, workspaceId: workspaceId }),
  z.strictObject({
    method: z.literal('skillImportZip'),
    zipBase64: z.string(),
    target: z.enum(['user', 'workspace']),
    workspaceId: workspaceId.optional(),
  }),
  z.strictObject({ method: z.literal('skillExport'), skillKey: skillKeySchema }),
  z.strictObject({ method: z.literal('skillDelete'), skillKey: skillKeySchema }),
  z.strictObject({ method: z.literal('skillToggle'), skillKey: skillKeySchema, enable: z.boolean() }),
  z.strictObject({ method: z.literal('skillSetTags'), skillKey: skillKeySchema, tags: z.array(z.string()).max(1000) }),
])

type SkillReadAction = Extract<z.infer<typeof rpcRequest>, { method: 'skillCatalog' | 'skillFiles' | 'skillRead' | 'skillExport' }>
type SkillMutationAction = Extract<z.infer<typeof rpcRequest>, { method: 'skillWrite' | 'skillImport' | 'skillImportZip' | 'skillDelete' | 'skillToggle' | 'skillSetTags' }>

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function failure(status: number, code: string, message?: string): Response {
  return json(message === undefined ? { ok: false, code } : { ok: false, code, message }, status)
}

/** Client-facing layer label for one effective value. */
export type WscLayerView =
  | { readonly kind: 'workspace'; readonly workspaceId: string; readonly title: string }
  | { readonly kind: 'profile' }
  | { readonly kind: 'default' }

/** Scope a panel currently edits: the Profile, or one registered workspace. */
export type WscScope =
  | { readonly kind: 'profile' }
  | {
    readonly kind: 'workspace'
    readonly workspaceId: string
    readonly title: string
    readonly revision: number
    readonly chain: readonly { readonly workspaceId: string; readonly title: string }[]
  }

export interface WscToolRow extends ProfileToolCatalogRow {
  readonly sourceBlockId: string
  readonly loadState: 'unavailable'
  readonly exposure: ToolExposure
  readonly sourceLayer: 'workspace' | 'profile' | 'default'
  readonly explicit: boolean
  readonly layer: WscLayerView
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

/** A fresh workspace override (revision 0) for the first write. */
function emptyWorkspace(workspaceId: string): WorkspaceOverride {
  return { schemaVersion: 1, workspaceId, revision: 0, tools: {}, defaults: {}, skills: {} }
}

/** A stored string default is usable only when non-empty. */
function validStringOf(value: string | undefined): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

/** A stored model default is usable only when both halves are non-empty. */
function validModelOf(defaults: WorkspaceOverride['defaults'] | undefined): { provider: string; model: string } | undefined {
  const model = defaults?.model
  if (model === undefined) return undefined
  if (typeof model.provider !== 'string' || model.provider === '') return undefined
  if (typeof model.model !== 'string' || model.model === '') return undefined
  return { provider: model.provider, model: model.model }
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

/** One default value and the layer that supplied it. */
export interface WscDefaultView<T> {
  readonly value: T
  readonly layer: WscLayerView
}

/** Effective new-session defaults for a workspace scope. */
export interface WscDefaultsView {
  readonly model?: WscDefaultView<{ readonly provider: string; readonly model: string; readonly reasoningEffort?: string }>
  readonly reasoningEffort?: WscDefaultView<string>
  readonly permissionMode?: WscDefaultView<string>
  readonly agentPreset?: WscDefaultView<string>
}

export interface WscSnapshot {
  readonly session?: WscSessionState
  readonly scope: WscScope
  readonly profile: ProfileConfig
  readonly workspace: WorkspaceOverride | null
  readonly defaults?: WscDefaultsView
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
  private readonly skillManager: SkillManagementService

  constructor(ctx: Context, private readonly config: DshWscGatewayConfig) {
    super(ctx, 'dshWsc')
    const skillDeps = {
      skills: config.skills ?? (() => ctx.get('skills') as SkillRegistryLike | undefined),
      agents: config.liveAgents ?? (() => {
        const agents = ctx.get('agents') as { list?: () => readonly LiveAgentLike[] } | undefined
        try {
          return agents?.list?.() ?? []
        } catch {
          return []
        }
      }),
      ...(config.workspaces === undefined ? {} : { workspaces: config.workspaces }),
      ...(config.agentPresets === undefined ? {} : { presets: config.agentPresets }),
      homeRoots: config.homeRoots ?? (() => ({ dshHome: resolveDshHome(), agentsHome: resolveAgentsHome() })),
      ...(config.sessionContext === undefined ? {} : { sessionContext: config.sessionContext }),
      ...(config.hostDefaultPreset === undefined ? {} : { hostDefaultPreset: config.hostDefaultPreset }),
    }
    this.skillManager = new SkillManagementService(skillDeps)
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
    const declaredLength = Number(request.headers.get('content-length'))
    if (Number.isFinite(declaredLength) && declaredLength > MAX_SKILL_REQUEST_BYTES) {
      return failure(413, 'request-too-large')
    }
    const raw = await request.text().catch(() => undefined)
    if (raw === undefined) return failure(400, 'invalid-request')
    if (Buffer.byteLength(raw, 'utf8') > MAX_SKILL_REQUEST_BYTES) return failure(413, 'request-too-large')
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      return failure(400, 'invalid-request')
    }
    const parsed = rpcRequest.safeParse(body)
    if (!parsed.success) return failure(400, 'invalid-request')
    const action = parsed.data
    try {
      const store = await this.config.store()
      request.signal.throwIfAborted()
      if (!store) return failure(503, 'storage-unavailable')
      if (action.method === 'skillCatalog' || action.method === 'skillFiles'
        || action.method === 'skillRead' || action.method === 'skillExport') {
        return await this.handleSkillRead(store, action, request.signal)
      }
      if (action.method === 'skillWrite' || action.method === 'skillImport'
        || action.method === 'skillImportZip' || action.method === 'skillDelete'
        || action.method === 'skillToggle' || action.method === 'skillSetTags') {
        const pending = this.writes.then(async () => {
          request.signal.throwIfAborted()
          return await this.handleSkillMutation(store, action, request.signal)
        })
        this.writes = pending.then(() => undefined, () => undefined)
        return await pending
      }
      if (action.method === 'snapshot') {
        const directory = action.workspaceId === undefined ? undefined : this.workspaceDirectory()
        const entry = action.workspaceId === undefined ? undefined : directory?.get(action.workspaceId)
        if (action.workspaceId !== undefined && entry === undefined) return failure(404, 'unknown-workspace')
        const value = await this.snapshot(store, entry === undefined || directory === undefined ? undefined : { entry, directory })
        if (action.sessionId === undefined) return json({ ok: true, value })
        if (!this.config.sessionState) return failure(503, 'session-state-unavailable')
        const session = await this.config.sessionState(action.sessionId, request.signal)
        request.signal.throwIfAborted()
        if (session === undefined) return failure(404, 'session-not-found')
        return json({ ok: true, value: { ...value, session } })
      }
      const pending = this.writes.then(async () => {
        request.signal.throwIfAborted()
        if (action.method === 'updateWorkspaceDefaults') return this.writeWorkspaceDefaults(store, action)
        return action.workspaceId === undefined ? this.writeProfile(store, action) : this.writeWorkspace(store, action)
      })
      this.writes = pending.then(() => undefined, () => undefined)
      return await pending
    } catch (error) {
      if (error instanceof SkillError) return failure(error.status, error.code, error.message)
      if (error instanceof ConfigRevisionConflict) return failure(409, 'revision-conflict')
      if (error instanceof SessionStateUnavailable) return failure(503, 'session-state-unavailable')
      if (request.signal.aborted) return failure(499, 'cancelled')
      this.ctx.logger.warn('dsh-wsc: workspace configuration RPC failed')
      return failure(500, 'rpc-failed')
    }
  }

  /** Bound one skill RPC response before it becomes a buffered JSON body. */
  private skillResponse(value: unknown): Response {
    const body = { ok: true, value }
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_SKILL_RESPONSE_BYTES) {
      return failure(413, 'skill-too-large', 'response exceeds the size limit')
    }
    return json(body)
  }

  /** Read-only skill RPCs: catalog, tree, file text, and zip export. */
  private async handleSkillRead(store: WorkspaceConfigStore, action: SkillReadAction, signal: AbortSignal): Promise<Response> {
    if (action.method === 'skillCatalog') {
      if (action.workspaceId !== undefined && action.sessionId !== undefined) return failure(400, 'invalid-request')
      const value = await this.skillManager.catalog(store, {
        ...(action.workspaceId === undefined ? {} : { workspaceId: action.workspaceId }),
        ...(action.sessionId === undefined ? {} : { sessionId: action.sessionId }),
        signal,
      })
      return this.skillResponse(value)
    }
    if (action.method === 'skillFiles') return this.skillResponse(await this.skillManager.files(store, action.skillKey, signal))
    if (action.method === 'skillRead') return this.skillResponse(await this.skillManager.read(store, action.skillKey, action.path, signal))
    return this.skillResponse(await this.skillManager.exportSkill(store, action.skillKey, signal))
  }

  /** Mutating skill RPCs run through the same serialized queue as policy writes. */
  private async handleSkillMutation(store: WorkspaceConfigStore, action: SkillMutationAction, signal: AbortSignal): Promise<Response> {
    if (action.method === 'skillWrite') {
      return this.skillResponse(await this.skillManager.write(store, action.skillKey, action.path, action.content, signal))
    }
    if (action.method === 'skillImport') {
      return this.skillResponse(await this.skillManager.importIntoWorkspace(store, action.skillKey, action.workspaceId, signal))
    }
    if (action.method === 'skillImportZip') {
      if (action.target === 'workspace' && action.workspaceId === undefined) {
        return failure(400, 'invalid-request')
      }
      const target = action.target === 'user'
        ? { tier: 'user' as const }
        : { tier: 'workspace' as const, workspaceId: action.workspaceId as string }
      return this.skillResponse(await this.skillManager.importZip(action.zipBase64, target, signal))
    }
    if (action.method === 'skillDelete') return this.skillResponse(await this.skillManager.delete(store, action.skillKey, signal))
    if (action.method === 'skillToggle') return this.skillResponse(await this.skillManager.toggle(store, action.skillKey, action.enable, signal))
    return this.skillResponse(await this.skillManager.setTags(store, action.skillKey, action.tags, signal))
  }

  /** The Host workspace registry, when this composition exposes it. */
  private workspaceDirectory(): WorkspaceDirectoryLike | undefined {
    try {
      return this.config.workspaces?.()
    } catch {
      return undefined
    }
  }

  /** Resolve one registered workspace directory, when the Host exposes the registry. */
  private resolveWorkspace(id: string): WorkspaceDirectoryEntry | undefined {
    return this.workspaceDirectory()?.get(id)
  }

  /** Write one workspace's new-session defaults; `unset` falls back to the upper layer. */
  private async writeWorkspaceDefaults(store: WorkspaceConfigStore, action: DefaultsAction): Promise<Response> {
    const workspace = this.resolveWorkspace(action.workspaceId)
    if (workspace === undefined) return failure(404, 'unknown-workspace')
    const current = store.workspace(workspace.id) ?? emptyWorkspace(workspace.id)
    if (current.revision !== action.workspaceRevision) {
      throw new ConfigRevisionConflict('workspace', action.workspaceRevision, current.revision, workspace.id)
    }
    const defaults: Record<string, unknown> = { ...current.defaults }
    let changedCount = 0
    for (const op of action.ops) {
      if (op.op === 'unset') {
        if (Object.hasOwn(defaults, op.key)) {
          Reflect.deleteProperty(defaults, op.key)
          changedCount += 1
        }
        continue
      }
      if (op.key === 'model') {
        const value = op.value
        if (typeof value !== 'object' || value === null
          || typeof (value as { provider?: unknown }).provider !== 'string' || (value as { provider: string }).provider === ''
          || typeof (value as { model?: unknown }).model !== 'string' || (value as { model: string }).model === '') {
          return failure(400, 'invalid-request')
        }
        defaults.model = { provider: (value as { provider: string }).provider, model: (value as { model: string }).model }
      } else {
        if (typeof op.value !== 'string' || op.value === '') return failure(400, 'invalid-request')
        defaults[op.key] = op.value
      }
      changedCount += 1
    }
    if (changedCount === 0) return json({ ok: true, revision: current.revision, workspaceId: workspace.id })
    const saved = await store.saveWorkspace(
      { ...current, revision: current.revision + 1, defaults: defaults as WorkspaceOverride['defaults'] },
      current.revision,
    )
    await this.refreshRestrictions()
    return json({ ok: true, revision: saved.revision, workspaceId: workspace.id })
  }

  /** Write a Profile-scoped policy change. */
  private async writeProfile(store: WorkspaceConfigStore, action: WriteAction): Promise<Response> {
    if (action.method !== 'resetToolPolicy' && action.exposure === 'follow') return failure(400, 'invalid-request')
    if (action.revision === undefined) return failure(400, 'invalid-request')
    const expected = action.revision
    const current = store.profile()
    if (current.revision !== expected) throw new ConfigRevisionConflict('profile', expected, current.revision)
    if (action.method === 'setSourceToolPolicy') {
      const membership = this.sourceBlockMembership(action.sourceBlockId, action.names)
      if (membership !== undefined) return membership
      const result = await this.saveToolPolicies(store, current, action.names, action.exposure as ToolExposure, true)
      if (result.changedCount > 0) await this.refreshRestrictions()
      return json({ ok: true, ...result })
    }
    const exposure: ToolExposure = action.method === 'resetToolPolicy' ? 'on-demand' : action.exposure as ToolExposure
    const knownTool = (exposure === 'on-demand' && Object.hasOwn(current.tools, action.name))
      || this.config.catalog().some(tool => tool.name === action.name)
    if (!knownTool) return failure(404, 'unknown-tool')
    const result = await this.saveToolPolicies(store, current, [action.name], exposure)
    if (result.changedCount > 0) await this.refreshRestrictions()
    return json({ ok: true, ...result })
  }

  /** Write one workspace's own override; `follow` deletes the key instead of storing a value. */
  private async writeWorkspace(store: WorkspaceConfigStore, action: WriteAction): Promise<Response> {
    if (action.workspaceRevision === undefined || action.workspaceId === undefined) return failure(400, 'invalid-request')
    const workspace = this.resolveWorkspace(action.workspaceId)
    if (workspace === undefined) return failure(404, 'unknown-workspace')
    const current = store.workspace(workspace.id) ?? {
      schemaVersion: 1 as const, workspaceId: workspace.id, revision: 0, tools: {}, defaults: {}, skills: {},
    }
    if (current.revision !== action.workspaceRevision) {
      throw new ConfigRevisionConflict('workspace', action.workspaceRevision, current.revision, workspace.id)
    }
    if (action.method === 'setSourceToolPolicy') {
      const membership = this.sourceBlockMembership(action.sourceBlockId, action.names)
      if (membership !== undefined) return membership
    }
    if (action.method === 'setToolPolicy' && action.exposure !== 'follow') {
      if (!this.config.catalog().some(tool => tool.name === action.name)) return failure(404, 'unknown-tool')
    }
    const follow = action.method === 'resetToolPolicy' || action.exposure === 'follow'
    const names = action.method === 'setSourceToolPolicy' ? action.names : [action.name]
    const exposure: ToolExposure | undefined = follow ? undefined : action.exposure as ToolExposure
    const tools = { ...current.tools }
    let changedCount = 0
    for (const name of names) {
      if (exposure === undefined) {
        if (Object.hasOwn(tools, name)) {
          delete tools[name]
          changedCount += 1
        }
      } else if (tools[name] !== exposure) {
        tools[name] = exposure
        changedCount += 1
      }
    }
    if (changedCount === 0) return json({ ok: true, revision: current.revision, changedCount, workspaceId: workspace.id })
    const saved = await store.saveWorkspace({ ...current, revision: current.revision + 1, tools }, current.revision)
    await this.refreshRestrictions()
    return json({ ok: true, revision: saved.revision, changedCount, workspaceId: workspace.id })
  }

  /** Reject a batch whose displayed membership changed since the client read it. */
  private sourceBlockMembership(sourceBlockIdValue: string, names: readonly string[]): Response | undefined {
    const liveNames = new Set(this.config.catalog()
      .filter(row => sourceBlockId(verifiedSource(row.source)) === sourceBlockIdValue)
      .map(row => row.name))
    // A revision does not change on tool registration or removal.
    // Recheck the complete displayed membership before changing any policy.
    if (liveNames.size === names.length && names.every(name => liveNames.has(name))) return undefined
    return failure(409, 'source-block-changed')
  }

  private async snapshot(
    store: WorkspaceConfigStore,
    workspace?: { entry: WorkspaceDirectoryEntry; directory: WorkspaceDirectoryLike },
  ): Promise<WscSnapshot> {
    const profile = store.profile()
    const layers: ConfigLayer[] = workspace === undefined
      ? [{ kind: 'profile' }, { kind: 'default' }]
      : buildWorkspaceLayers(workspace.entry.path, workspace.directory.list())
    const workspaceLayers = layers.filter((layer): layer is Extract<ConfigLayer, { kind: 'workspace' }> => layer.kind === 'workspace')
    const titleCounts = new Map<string, number>()
    for (const layer of workspaceLayers) titleCounts.set(layer.title, (titleCounts.get(layer.title) ?? 0) + 1)
    const titles = new Map(workspaceLayers.map(layer => [
      layer.workspaceId,
      (titleCounts.get(layer.title) ?? 0) > 1 ? `${layer.title} · ${basename(layer.path)}` : layer.title,
    ]))
    const overrideCache = new Map<string, WorkspaceOverride | undefined>()
    const overrideOf = (workspaceIdValue: string): WorkspaceOverride | undefined => {
      if (!overrideCache.has(workspaceIdValue)) overrideCache.set(workspaceIdValue, store.workspace(workspaceIdValue))
      return overrideCache.get(workspaceIdValue)
    }
    const layerView = (layer: ConfigLayer): WscLayerView => layer.kind === 'workspace'
      ? { kind: 'workspace', workspaceId: layer.workspaceId, title: titles.get(layer.workspaceId) ?? layer.title }
      : { kind: layer.kind }
    const blocks = new Map<string, { id: string; kind: CatalogSourceKind; label?: string; names: string[]; exposure: WscSourceBlock['exposure'] }>()
    const tools = this.config.catalog().map((row): WscToolRow => {
      const { name, description } = row
      const source = verifiedSource(row.source)
      const id = sourceBlockId(source)
      const policy = resolveToolPolicy(name, layers, overrideOf, profile)
      const block = blocks.get(id)
      if (block) {
        block.names.push(name)
        if (block.exposure !== policy.exposure) block.exposure = 'mixed'
      } else {
        const label = source.label ?? source.id
        blocks.set(id, { id, kind: source.kind, ...(label === undefined ? {} : { label }), names: [name], exposure: policy.exposure })
      }
      return {
        name, description, source, sourceBlockId: id, exposure: policy.exposure,
        sourceLayer: policy.source, explicit: policy.explicit, layer: layerView(policy.layer), loadState: 'unavailable',
      }
    })
    const sourceBlocks = [...blocks.values()].map(block => ({ ...block, names: block.names.sort() }))
    const defaults = workspace === undefined ? undefined : this.defaultsView(layers, overrideOf, layerView)
    const targetOverride = workspace === undefined ? null : store.workspace(workspace.entry.id) ?? null
    const scope: WscScope = workspace === undefined ? { kind: 'profile' } : {
      kind: 'workspace',
      workspaceId: workspace.entry.id,
      title: titles.get(workspace.entry.id) ?? workspace.entry.title,
      revision: targetOverride?.revision ?? 0,
      chain: workspaceLayers.map(layer => ({ workspaceId: layer.workspaceId, title: titles.get(layer.workspaceId) ?? layer.title })),
    }
    return {
      scope, profile, workspace: targetOverride, ...(defaults === undefined ? {} : { defaults }),
      tools, sourceBlocks, skills: await this.readSkills(), diagnostics: [],
    }
  }

  /** Resolve the effective new-session defaults for a workspace scope. */
  private defaultsView(
    layers: readonly ConfigLayer[],
    overrideOf: (workspaceId: string) => WorkspaceOverride | undefined,
    layerView: (layer: ConfigLayer) => WscLayerView,
  ): WscDefaultsView {
    const host = this.config.hostDefaults?.() ?? {}
    const resolve = <T>(pick: (layer: ConfigLayer) => T | undefined): WscDefaultView<T> | undefined => {
      const result = resolveLayered<T | undefined>(layers, pick, undefined)
      return result.value === undefined ? undefined : { value: result.value, layer: layerView(result.layer) }
    }
    const model = resolve(layer => layer.kind === 'workspace'
      ? validModelOf(overrideOf(layer.workspaceId)?.defaults)
      : layer.kind === 'profile' ? host.model : undefined)
    const reasoningEffort = resolve(layer => layer.kind === 'workspace'
      ? validStringOf(overrideOf(layer.workspaceId)?.defaults?.reasoningEffort)
      : layer.kind === 'profile' ? host.model?.reasoningEffort : undefined)
    const permissionMode = resolve(layer => layer.kind === 'workspace'
      ? validStringOf(overrideOf(layer.workspaceId)?.defaults?.permissionMode)
      : layer.kind === 'profile' ? host.permissionMode : undefined)
    const agentPreset = resolve(layer => layer.kind === 'workspace'
      ? validStringOf(overrideOf(layer.workspaceId)?.defaults?.agentPreset)
      : layer.kind === 'profile' ? host.agentPreset : undefined)
    return {
      ...(model === undefined ? {} : { model }),
      ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
      ...(permissionMode === undefined ? {} : { permissionMode }),
      ...(agentPreset === undefined ? {} : { agentPreset }),
    }
  }

  /** Re-evaluate mounted Agents after one WSC-owned workspace policy write. */
  private async refreshRestrictions(): Promise<void> {
    try {
      await this.config.refresh?.()
    } catch (error) {
      this.ctx.logger.warn(`dsh-wsc: could not refresh Agent tool restrictions: ${error instanceof Error ? error.message : String(error)}`)
    }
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
