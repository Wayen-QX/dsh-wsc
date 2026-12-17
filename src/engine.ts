import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ToolSchema } from '@deepseek-ai/dsh-llm'
import type { PromptPresentation } from '@deepseek-ai/dsh-system-prompt'
import type { Session } from '@deepseek-ai/dsh-session'
import type { ToolDefinition } from '@deepseek-ai/dsh-tools'
import {
  buildCatalogView,
  describeTool,
  estimateTokens,
  resolveAgentCatalog,
  snapshotCatalog,
  type AgentCatalogKind,
  type ToolRootResolver,
} from './catalog.ts'
import { FORCED_EAGER } from './groups.ts'
import { BRIDGE_NAMES } from './bridge.ts'
import { keywordSearch, searchCatalog } from './matcher.ts'
import { RuntimeConfigStore } from './config.ts'
import {
  budgetFor,
  computeDisclosure,
  computeTier,
  MANIFEST_HEADER,
  PTC_MANIFEST_HEADER,
  withManifest,
  type DisclosureTier,
} from './disclosure.ts'
import { buildGroupedManifest } from './groups.ts'
import type {
  CatalogEntry,
  CatalogSource,
  CatalogView,
  RuntimeFileConfig,
  SearchOutcome,
  ToolSearchConfig,
  UpdateConfigInput,
  UpdateConfigResult,
} from './types.ts'
import { validateGroups } from './groups.ts'
import type { AgentWorkspaceLike } from './config-store.ts'
import { SafeRuntimeError, safeDiagnostic, safeErrorMessage, type SafeErrorCode } from './safe-error.ts'

/** Extract the last non-empty user text from a session, or `''` when none. */
function lastUserText(session: Session): string {
  const derive = (session as unknown as { deriveMessages?: () => readonly unknown[] }).deriveMessages
  if (derive === undefined) return ''
  const messages = derive.call(session)
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i] as { role?: unknown; content?: unknown } | null | undefined
    if (message?.role !== 'user') continue
    const content = message.content
    if (!Array.isArray(content)) continue
    for (let j = content.length - 1; j >= 0; j -= 1) {
      const block = content[j] as { type?: unknown; text?: unknown } | null | undefined
      if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
        return block.text
      }
    }
  }
  return ''
}

/** The agent behind a scope key, when the runtime supplied one. */
function agentOf(scope: object | undefined): Agent | undefined {
  if (scope === undefined || scope === null) return undefined
  const candidate = scope as Partial<Agent>
  return candidate.session !== undefined ? (scope as Agent) : undefined
}

/** The session workspace of an agent, when the session carries one. */
function cwdOf(agent: Agent | undefined): string | undefined {
  return agent?.session.header.cwd
}

function sameNames(current: readonly string[], next: readonly string[]): boolean {
  if (current.length !== next.length) return false
  const installed = new Set(current)
  return next.every(name => installed.has(name))
}

interface RestrictTools {
  restrict(filter: { deny: readonly string[] }): () => void
}

interface AgentState {
  readonly agent: Agent
  readonly kind: AgentCatalogKind
  /** Complete catalog definitions captured before dsh-wsc's restriction. */
  definitions: readonly ToolDefinition[]
  entries: CatalogEntry[]
  runtime: RuntimeFileConfig
  /** Tool names kept directly visible, including tools registered in the Agent's own scope. */
  eager: Set<string>
  /** Deferred catalog rows that are actually hidden by the installed restriction. */
  deferred: CatalogEntry[]
  manifest: string
  /** Deferred names currently denied (never includes Agent-owned tools). */
  deny: readonly string[]
  /** Agent-owned tools observed by the scope restriction probe. */
  ownVisible: Set<string>
  restriction: (() => void) | undefined
  applied: boolean
  diagnostic?: string
}

interface EagerOptions {
  readonly allowPreload: boolean
}

/**
 * The dsh-wsc engine: resolves runtime config, serves bridge/management tools,
 * maintains the per-session warm set, and owns the Agent-scope restrictions
 * that make strict PTC declarations on-demand. One instance per plugin load.
 */
export interface WorkspacePolicyProvider {
  residentNames(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<readonly string[]>
}

export class ToolSearchEngine {
  /** Session id → tool name → last-use sequence (warm set, LRU-bounded). */
  private readonly warm = new Map<string, Map<string, number>>()
  /** Sessions whose preload already ran. */
  private readonly preloadedSessions = new Set<string>()
  /** Warnings deduplicated per Session, effective config object and reason. */
  private readonly preloadWarnings = new Map<string | undefined, { config: RuntimeFileConfig; codes: Set<SafeErrorCode> }>()
  /** Mounted Agents and the restriction state WSC owns for each. */
  private readonly states = new Map<Agent, AgentState>()
  /** Catalog diagnostics already reported for one Agent. */
  private readonly warnedCatalogs = new Map<Agent, string>()
  /**
   * Nesting depth of WSC's own restrict()/dispose calls. A restriction emits
   * tools/change, so a refresh triggered by that event must not re-enter while
   * WSC is the producer of the change.
   */
  private quiet = 0
  private warmSeq = 0

  constructor(
    private readonly ctx: Context,
    private readonly config: ToolSearchConfig,
    private readonly store: RuntimeConfigStore,
    private readonly workspacePolicy?: WorkspacePolicyProvider,
    private readonly sourceOf?: (toolName: string) => CatalogSource | undefined,
    private readonly rootFor?: ToolRootResolver,
  ) {}

  /** Whether WSC is currently changing its own restrictions. */
  isQuiet(): boolean {
    return this.quiet > 0
  }

  /**
   * Mount one Agent: capture its complete catalog and install the strict-PTC
   * restriction that hides its deferred business tools.
   * @param agent - the live Agent.
   */
  async mountAgent(agent: Agent): Promise<void> {
    const existing = this.states.get(agent)
    if (existing !== undefined) this.clearRestriction(existing)
    const runtime = await this.store.resolve(this.config.configScope, cwdOf(agent))
    const resolution = resolveAgentCatalog(this.ctx.tools, this.rootFor, agent)
    const state: AgentState = {
      agent,
      kind: resolution.kind,
      definitions: resolution.definitions,
      entries: [],
      runtime: runtime.config,
      eager: new Set(),
      deferred: [],
      manifest: '',
      deny: [],
      ownVisible: new Set(),
      restriction: undefined,
      applied: false,
      ...(resolution.diagnostic === undefined ? {} : { diagnostic: resolution.diagnostic }),
    }
    this.states.set(agent, state)
    if (resolution.diagnostic !== undefined) {
      this.warnCatalog(agent, resolution.diagnostic)
      return
    }
    await this.syncState(state, { allowPreload: false })
  }

  /** Lift one Agent's restriction and forget its captured catalog. */
  unmountAgent(agent: Agent): void {
    const state = this.states.get(agent)
    if (state !== undefined) this.clearRestriction(state)
    this.states.delete(agent)
    this.warnedCatalogs.delete(agent)
  }

  /** Refresh every mounted Agent after a host tool-registry change. */
  handleToolsChange(): void {
    if (this.quiet > 0) return
    void this.refreshAgents()
  }

  /** Re-read every mounted Agent's complete catalog and reinstall its restriction. */
  async refreshAgents(): Promise<void> {
    if (this.quiet > 0) return
    for (const agent of [...this.states.keys()]) await this.mountAgent(agent)
  }

  /** Re-evaluate restrictions from cached complete catalogs after warm/config/policy changes. */
  async refreshAgentsFromConfig(): Promise<void> {
    for (const state of [...this.states.values()]) await this.syncState(state, { allowPreload: false })
  }

  /**
   * Transform one settled assembly: append the tiered manifest as a runtime
   * context. Tool declarations belong to the host's per-Agent provider, so the
   * restriction installed on the Agent scope is what actually hides deferred
   * tools. A step whose ToolStep was already captured keeps its declarations;
   * changes made here take effect at the next safe step.
   * @param assembly - the settled presentation from the waterfall chain.
   * @param agent - the calling Agent, when the assembly belongs to one.
   * @returns the transformed presentation.
   */
  async assemble(assembly: PromptPresentation, agent: Agent | undefined): Promise<PromptPresentation> {
    if (this.config.enabled === 'off') return assembly
    if (agent === undefined) return assembly
    const state = this.states.get(agent)
    if (state === undefined) {
      if (this.config.strictPtcOnDemand === true) {
        const kind = resolveAgentCatalog(this.ctx.tools, this.rootFor, agent).kind
        if (kind !== 'ptc') throw new Error('dsh-wsc: strictPtcOnDemand requires a strict PTC executor')
      }
      return assembly
    }
    if (this.config.strictPtcOnDemand === true && state.kind !== 'ptc') {
      throw new Error('dsh-wsc: strictPtcOnDemand requires a strict PTC executor')
    }
    if (state.diagnostic !== undefined) return assembly
    await this.syncState(state, { allowPreload: true })
    return withManifest(assembly, state.manifest)
  }

  /**
   * Search the deferred catalog. Uses the configured rerank matcher when
   * present; falls back to keyword matching when absent or on rerank failure,
   * so `tool_search` never dead-ends. Also warms the matched tools and
   * synchronizes the Agent restriction for the next safe step.
   * @param query - the model's search query.
   * @param limit - requested result count (clamped to config bounds).
   * @param scope - the calling agent.
   * @returns matches plus the ranking mode used.
   */
  async search(query: string, limit: number | undefined, scope: object | undefined): Promise<SearchOutcome> {
    const agent = agentOf(scope)
    const runtime = await this.store.resolve(this.config.configScope, cwdOf(agent))
    const catalog = this.catalogFor(agent, runtime.config.groups ?? [])
    const eager = await this.eagerNames(agent, catalog.entries, runtime.config, { allowPreload: true })
    const state = agent === undefined ? undefined : this.states.get(agent)
    if (state !== undefined) for (const name of state.ownVisible) eager.add(name)
    const deferred = catalog.entries.filter(entry => !eager.has(entry.name))
    const bounded = Math.min(Math.max(limit ?? this.config.searchDefaultLimit, 1), this.config.maxSearchLimit)
    const matcher = runtime.config.matcher
    if (matcher === undefined) {
      const matches = keywordSearch(query, deferred, bounded)
      await this.afterWarm(agent, matches.map(match => match.name))
      return {
        matches,
        mode: 'keyword',
        hint: 'no rerank matcher configured: run the dsh-wsc-setup skill to configure one for semantic ranking',
      }
    }
    try {
      const matches = await searchCatalog(matcher, query, deferred, bounded, this.config.matcherTimeoutMs)
      await this.afterWarm(agent, matches.map(match => match.name))
      return { matches, mode: 'rerank' }
    } catch (error) {
      this.ctx.logger.warn(`dsh-wsc: rerank failed, falling back to keyword matching: ${safeErrorMessage(error, 'tool-search-failed')}`)
      const matches = keywordSearch(query, deferred, bounded)
      await this.afterWarm(agent, matches.map(match => match.name))
      return {
        matches,
        mode: 'keyword',
        hint: `rerank failed (${safeErrorMessage(error, 'tool-search-failed')}); fell back to keyword matching`,
      }
    }
  }

  /**
   * Resolve the full schema of one catalog tool and warm it into the session.
   * @param name - the tool name.
   * @param scope - the calling agent.
   * @returns the model-facing schema fields, or `undefined` when unknown.
   */
  async describe(name: string, scope: object | undefined): Promise<{ name: string; description: string; parameters: ToolSchema['parameters'] } | undefined> {
    const agent = agentOf(scope)
    const catalog = this.catalogFor(agent, [])
    const schema = describeTool(catalog.entries, name)
    if (schema !== undefined) await this.afterWarm(agent, [name])
    return schema
  }

  /** The grouped catalog view the setup skill reads to propose grouping. */
  async catalogView(scope: object | undefined): Promise<CatalogView> {
    const agent = agentOf(scope)
    const runtime = await this.store.resolve(this.config.configScope, cwdOf(agent))
    const catalog = this.catalogFor(agent, runtime.config.groups ?? [])
    const eager = await this.eagerNames(agent, catalog.entries, runtime.config, { allowPreload: true })
    const state = agent === undefined ? undefined : this.states.get(agent)
    if (state !== undefined) for (const name of state.ownVisible) eager.add(name)
    const deferredNames = new Set(catalog.entries.filter(entry => !eager.has(entry.name)).map(entry => entry.name))
    const loadedNames = new Set(this.warmNamesFor(agent))
    return buildCatalogView(catalog.entries, deferredNames, loadedNames)
  }

  /**
   * Validate and persist a runtime config update, then sync mounted Agents so
   * the next safe step sees the changed policy.
   * @param input - groups/matcher/preload/core changes and the target scope.
   * @param scope - the calling agent (drives the default scope and workspace).
   * @returns the written path, effective scope, and a summary for the model.
   */
  async updateConfig(input: UpdateConfigInput, scope: object | undefined): Promise<UpdateConfigResult> {
    const agent = agentOf(scope)
    const current = await this.store.resolve(this.config.configScope, cwdOf(agent))
    const target = input.scope ?? current.scope
    if (input.groups !== undefined) {
      const reason = validateGroups(input.groups)
      if (reason !== undefined) throw new SafeRuntimeError('invalid-groups')
    }
    const next: RuntimeFileConfig = {
      ...current.config,
      ...input.groups !== undefined ? { groups: input.groups } : {},
      ...input.matcher !== undefined ? { matcher: input.matcher } : {},
      ...input.preload !== undefined ? { preload: input.preload } : {},
      ...input.core !== undefined ? { core: input.core } : {},
    }
    const path = await this.store.write(target, cwdOf(agent), next).catch(error => {
      const diagnostic = safeDiagnostic(error, 'config-write-failed')
      throw new SafeRuntimeError(diagnostic.code, diagnostic.status)
    })
    this.warm.clear()
    this.preloadedSessions.clear()
    this.preloadWarnings.clear()
    await this.refreshAgentsFromConfig()
    return {
      path,
      scope: target,
      groups: (next.groups ?? []).map(group => ({ name: group.name, tools: [...(group.tools ?? []), ...(group.prefixes ?? [])] })),
      matcherConfigured: next.matcher !== undefined,
      preloadEnabled: next.preload?.enabled === true,
      ...(next.preload?.enabled === true && next.matcher === undefined
        ? { diagnostics: [safeDiagnostic(new SafeRuntimeError('preload-matcher-missing'), 'preload-matcher-missing')] }
        : {}),
    }
  }

  /**
   * Add tools to a session's warm set, LRU-bounded by `maxWarmTools`.
   * @param agent - the owning agent (warmth is per session).
   * @param names - tool names to warm.
   */
  warmTools(agent: Agent | undefined, names: readonly string[]): void {
    const session = agent?.session
    if (session === undefined || names.length === 0) return
    let set = this.warm.get(session.id)
    if (set === undefined) {
      set = new Map<string, number>()
      this.warm.set(session.id, set)
    }
    for (const name of names) {
      set.set(name, ++this.warmSeq)
    }
    while (set.size > this.config.maxWarmTools) {
      let oldest: string | undefined
      let oldestSeq = Number.POSITIVE_INFINITY
      for (const [name, seq] of set) {
        if (seq < oldestSeq) {
          oldestSeq = seq
          oldest = name
        }
      }
      if (oldest === undefined) break
      set.delete(oldest)
    }
  }

  /** The names of a session's warm tools, in warm order (oldest first). */
  warmNamesFor(agent: Agent | undefined): readonly string[] {
    if (agent === undefined) return []
    return [...(this.warm.get(agent.session.id) ?? new Map<string, number>()).keys()]
  }

  /** Release every Agent restriction owned by this plugin activation. */
  dispose(): void {
    for (const state of this.states.values()) this.clearRestriction(state)
    this.states.clear()
    this.warnedCatalogs.clear()
  }

  private async afterWarm(agent: Agent | undefined, names: readonly string[]): Promise<void> {
    this.warmTools(agent, names)
    if (agent === undefined) return
    const state = this.states.get(agent)
    if (state === undefined) return
    await this.syncState(state, { allowPreload: false })
  }

  private catalogFor(
    agent: Agent | undefined,
    groups: readonly { name: string; tools?: readonly string[]; prefixes?: readonly string[] }[],
  ): { kind: AgentCatalogKind; entries: CatalogEntry[]; diagnostic?: string } {
    if (agent !== undefined) {
      const state = this.states.get(agent)
      if (state !== undefined && state.diagnostic === undefined) {
        return { kind: state.kind, entries: snapshotCatalog(state.definitions, groups, this.sourceOf) }
      }
      const resolution = resolveAgentCatalog(this.ctx.tools, this.rootFor, agent)
      if (resolution.diagnostic !== undefined) this.warnCatalog(agent, resolution.diagnostic)
      return {
        kind: resolution.kind,
        entries: snapshotCatalog(resolution.definitions, groups, this.sourceOf),
        ...(resolution.diagnostic === undefined ? {} : { diagnostic: resolution.diagnostic }),
      }
    }
    try {
      return { kind: 'native', entries: snapshotCatalog(this.ctx.tools.getAll(), groups, this.sourceOf) }
    } catch {
      return { kind: 'native', entries: [] }
    }
  }

  private async syncState(state: AgentState, options: EagerOptions): Promise<void> {
    const runtime = await this.store.resolve(this.config.configScope, cwdOf(state.agent))
    state.runtime = runtime.config
    const entries = snapshotCatalog(state.definitions, runtime.config.groups ?? [], this.sourceOf)
    state.entries = entries
    const disclosure = this.disclosurePolicy(state.kind)
    if (disclosure === undefined) {
      this.clearRestriction(state)
      state.manifest = ''
      state.deferred = []
      state.eager = new Set()
      return
    }
    if (BRIDGE_NAMES.some(name => !entries.some(entry => entry.name === name))) {
      if (disclosure.strictPtc) throw new Error('dsh-wsc: strictPtcOnDemand requires both admitted discovery tools')
      this.clearRestriction(state)
      state.manifest = ''
      state.deferred = []
      state.eager = new Set()
      this.warnCatalog(state.agent, 'The discovery bridge is incomplete; this Agent keeps its host declarations.')
      return
    }
    let eager = await this.eagerNames(state.agent, entries, runtime.config, options)
    for (const name of state.ownVisible) eager.add(name)
    let deferred = entries.filter(entry => !eager.has(entry.name))
    const tier = this.disclosureTier(entries.length, deferred.length, deferred, disclosure.forced)
    if (deferred.length === 0 || tier === 0) {
      this.clearRestriction(state)
      state.eager = eager
      state.deferred = []
      state.manifest = ''
      return
    }
    const applied = this.applyRestriction(state, deferred.map(entry => entry.name))
    if (applied === 'unavailable') {
      state.eager = eager
      state.deferred = []
      state.manifest = ''
      return
    }
    if (state.ownVisible.size > 0) {
      for (const name of state.ownVisible) eager.add(name)
      deferred = entries.filter(entry => !eager.has(entry.name))
    }
    state.eager = eager
    state.deferred = deferred
    state.manifest = this.manifestFor(entries, eager, deferred, disclosure.forced, disclosure.header)
  }

  /** The on-demand policy for one Agent kind, or undefined when it stays complete. */
  private disclosurePolicy(kind: AgentCatalogKind): { readonly forced: boolean; readonly header: string; readonly strictPtc: boolean } | undefined {
    if (this.config.enabled === 'off') return undefined
    const mode = this.config.strictPtcOnDemand
    if (kind === 'ptc') {
      if (mode !== true && mode !== 'auto') return undefined
      return { forced: true, header: PTC_MANIFEST_HEADER, strictPtc: true }
    }
    if (mode === true || this.config.nativeOnDemand === false) return undefined
    return { forced: this.config.enabled === 'on', header: MANIFEST_HEADER, strictPtc: false }
  }

  private disclosureTier(
    catalogSize: number,
    deferredSize: number,
    deferred: readonly CatalogEntry[],
    forced: boolean,
  ): DisclosureTier {
    const budget = budgetFor(this.config.thresholdPct, this.config.contextWindow, this.config.listingMaxTokens)
    return computeTier({
      catalogSize,
      deferredSize,
      manifestTokens: estimateTokens(buildGroupedManifest(deferred, 'full')),
      namesOnlyTokens: estimateTokens(buildGroupedManifest(deferred, 'names')),
      budget,
      minCatalogSize: this.config.minCatalogSize,
      forced,
    })
  }

  private manifestFor(
    entries: readonly CatalogEntry[],
    eager: ReadonlySet<string>,
    deferred: readonly CatalogEntry[],
    forced: boolean,
    header: string,
  ): string {
    if (deferred.length === 0) return ''
    const tier = this.disclosureTier(entries.length, deferred.length, deferred, forced)
    return computeDisclosure(entries, eager, new Set<string>(BRIDGE_NAMES), tier, header).manifest
  }

  /**
   * Apply a deny restriction on the Agent's own scope. The scope restriction
   * masks inherited tools only, so a name still visible after the probe belongs
   * to the Agent itself and is removed from the deny set. An unchanged deny set
   * performs no registry operation.
   */
  private applyRestriction(state: AgentState, desired: readonly string[]): 'applied' | 'unavailable' {
    const restrict = this.restrictFor(state.agent)
    if (restrict === undefined) {
      this.warnCatalog(state.agent, 'The host Agent scope does not expose tools.restrict(); declarations are left unchanged.')
      return 'unavailable'
    }
    if (state.applied && sameNames(state.deny, desired) && (desired.length === 0 || state.restriction !== undefined)) {
      return 'applied'
    }
    this.clearRestriction(state)
    if (desired.length === 0) {
      state.applied = true
      return 'applied'
    }
    let dispose: () => void
    this.quiet += 1
    try {
      dispose = restrict({ deny: [...desired] })
    } catch (error) {
      this.warnCatalog(state.agent, `dsh-wsc could not restrict deferred tools: ${safeErrorMessage(error, 'tool-catalog-failed')}`)
      return 'unavailable'
    } finally {
      this.quiet -= 1
    }
    state.restriction = dispose
    state.deny = [...desired]
    const visible = this.visibleNames(state)
    if (visible === undefined) {
      state.applied = true
      return 'applied'
    }
    const own = desired.filter(name => visible.has(name))
    if (own.length === 0) {
      state.applied = true
      return 'applied'
    }
    for (const name of own) state.ownVisible.add(name)
    const finalDeny = desired.filter(name => !own.includes(name))
    this.clearRestriction(state)
    if (finalDeny.length > 0) {
      this.quiet += 1
      try {
        state.restriction = restrict({ deny: [...finalDeny] })
        state.deny = [...finalDeny]
      } catch (error) {
        this.warnCatalog(state.agent, `dsh-wsc could not restrict deferred tools: ${safeErrorMessage(error, 'tool-catalog-failed')}`)
        state.restriction = undefined
        state.deny = []
        state.applied = false
        return 'unavailable'
      } finally {
        this.quiet -= 1
      }
    }
    state.applied = true
    return 'applied'
  }

  private visibleNames(state: AgentState): Set<string> | undefined {
    const resolution = resolveAgentCatalog(this.ctx.tools, this.rootFor, state.agent)
    if (resolution.diagnostic !== undefined) return undefined
    return new Set(resolution.definitions.map(definition => definition.name))
  }

  private restrictFor(agent: Agent): ((filter: { deny: readonly string[] }) => () => void) | undefined {
    const tools = (agent as unknown as { ctx?: { tools?: Partial<RestrictTools> } }).ctx?.tools
    if (typeof tools?.restrict !== 'function') return undefined
    return filter => tools.restrict!(filter)
  }

  private clearRestriction(state: AgentState): void {
    if (state.restriction !== undefined) {
      const dispose = state.restriction
      state.restriction = undefined
      this.quiet += 1
      try {
        dispose()
      } finally {
        this.quiet -= 1
      }
    }
    state.deny = []
    state.applied = false
  }

  private warnCatalog(agent: Agent, message: string): void {
    if (this.warnedCatalogs.get(agent) === message) return
    this.warnedCatalogs.set(agent, message)
    this.ctx.logger.warn(`dsh-wsc: ${message}`)
  }

  private async eagerNames(
    agent: Agent | undefined,
    entries: readonly CatalogEntry[],
    runtime: RuntimeFileConfig,
    options: EagerOptions,
  ): Promise<Set<string>> {
    const preload = options.allowPreload ? await this.preloadNames(agent, entries, runtime) : []
    const resident = this.workspacePolicy === undefined
      ? []
      : await this.workspacePolicy.residentNames(agent as AgentWorkspaceLike, entries.map(entry => entry.name))
    return new Set<string>([
      ...this.config.core,
      ...(runtime.core ?? []),
      ...FORCED_EAGER,
      ...this.warmNamesFor(agent),
      ...preload,
      ...resident,
    ])
  }

  private warnPreload(agent: Agent | undefined, runtime: RuntimeFileConfig, code: SafeErrorCode): void {
    const sessionId = agent?.session.id
    let warning = this.preloadWarnings.get(sessionId)
    if (warning === undefined || warning.config !== runtime) {
      warning = { config: runtime, codes: new Set() }
      this.preloadWarnings.set(sessionId, warning)
    }
    if (warning.codes.has(code)) return
    warning.codes.add(code)
    this.ctx.logger.warn(`dsh-wsc: ${safeErrorMessage(new SafeRuntimeError(code), code)}`)
  }

  private async preloadNames(agent: Agent | undefined, entries: readonly CatalogEntry[], runtime: RuntimeFileConfig): Promise<string[]> {
    const preload = runtime.preload
    if (preload?.enabled !== true) return []
    if (runtime.matcher === undefined) {
      this.warnPreload(agent, runtime, 'preload-matcher-missing')
      return []
    }
    const session = agent?.session
    if (session === undefined || this.preloadedSessions.has(session.id)) return []
    const query = lastUserText(session)
    if (query === '') return []
    this.preloadedSessions.add(session.id)
    try {
      const matches = await searchCatalog(runtime.matcher, query, entries, preload.topK, this.config.matcherTimeoutMs)
      const names = matches.map(match => match.name)
      this.warmTools(agent, names)
      return names
    } catch (error) {
      this.ctx.logger.warn(`dsh-wsc: preload failed: ${safeErrorMessage(error, 'matcher-network-error')}`)
      return []
    }
  }
}
