import type { Context } from '@deepseek-ai/cordis'
import type { ToolSchema } from '@deepseek-ai/dsh-llm'
import { RUN_CODE_NAME, type ToolDefinition, type ToolRegistry, type ToolsService } from '@deepseek-ai/dsh-tools'
import type { ScopeKey } from '@deepseek-ai/dsh-scope'
import { UNKNOWN_CATALOG_SOURCE, type CatalogEntry, type CatalogSource, type CatalogView, type ToolGroupSpec } from './types.ts'
import { groupFor } from './groups.ts'

export type ProfileToolCatalogRow = Pick<CatalogView['tools'][number], 'name' | 'description' | 'source'>

const ownDefinitions = new WeakSet<ToolDefinition>()
const wscSource = { kind: 'plugin', id: 'dsh-wsc', label: 'dsh-wsc', confidence: 'verified' } as const satisfies CatalogSource

export function registerWscTool(ctx: Context, definition: ToolDefinition): () => void {
  const dispose = ctx.tools.register(definition)
  ownDefinitions.add(definition)
  return dispose
}

/** Read the global registry, not an assembled request or a session's warm set. */
export function catalogSourceOf(
  definition: ToolDefinition,
  sourceOf?: (toolName: string) => CatalogSource | undefined,
): CatalogSource {
  // The Host exposes no owner metadata; WSC's own definitions are known by
  // identity, and every other owner comes from observed registration only.
  return ownDefinitions.has(definition) ? wscSource : sourceOf?.(definition.name) ?? UNKNOWN_CATALOG_SOURCE
}

/** One setup-facing row, with the same source rules as the Web catalog. */
export function catalogRow(
  definition: ToolDefinition,
  sourceOf?: (toolName: string) => CatalogSource | undefined,
): ProfileToolCatalogRow {
  return { name: definition.name, description: definition.description ?? '', source: catalogSourceOf(definition, sourceOf) }
}

/** The kind of root that serves an Agent's model-facing declarations. */
export type AgentCatalogKind = 'native' | 'ptc'

/** The complete catalog one Agent sees before dsh-wsc restricts it. */
export interface AgentCatalogResolution {
  readonly kind: AgentCatalogKind
  /** Complete visible definitions in host order, excluding the `run_code` transport. */
  readonly definitions: readonly ToolDefinition[]
  /** A safe diagnostic when no complete catalog could be observed. */
  readonly diagnostic?: string
}

/** The nearest host-selected root for an Agent scope, when it was observed. */
export type ToolRootResolver = (scope: object | undefined) => ToolRegistry | undefined

interface PtcBindingsRegistry extends ToolRegistry {
  bindings(scope?: ScopeKey): readonly ToolDefinition[]
}

/**
 * Resolve the complete catalog for one Agent. A PTC root is authoritative only
 * through its public `bindings(agent)` method; a Native catalog is the host's
 * selected `getAll(agent)` view. A PTC root that was never observed is detected
 * from the reserved `run_code` entry and reported as unavailable instead of
 * being mistaken for a Native catalog or guessed from `run_code`.
 * @param tools - the host tools service.
 * @param rootFor - the captured host-selected root lookup, if available.
 * @param agent - the viewing Agent scope.
 * @returns the catalog kind, its complete definitions, and an optional diagnostic.
 */
export function resolveAgentCatalog(
  tools: Pick<ToolsService, 'getAll'>,
  rootFor: ToolRootResolver | undefined,
  agent: object,
): AgentCatalogResolution {
  const root = rootFor?.(agent)
  if (root !== undefined && typeof (root as Partial<PtcBindingsRegistry>).bindings === 'function') {
    try {
      const bindings = (root as PtcBindingsRegistry).bindings(agent as ScopeKey)
      return {
        kind: 'ptc',
        definitions: bindings.filter(definition => definition.name !== RUN_CODE_NAME),
      }
    } catch {
      return {
        kind: 'ptc',
        definitions: [],
        diagnostic: 'The selected PTC tool root did not expose bindings; this Agent keeps its host declarations.',
      }
    }
  }
  try {
    const entries = tools.getAll(agent as ScopeKey)
    if (entries.some(entry => entry.name === RUN_CODE_NAME)) {
      return {
        kind: 'ptc',
        definitions: [],
        diagnostic: 'The selected PTC tool root was not observable; this Agent keeps its host declarations.',
      }
    }
    return { kind: 'native', definitions: entries }
  } catch {
    return { kind: 'native', definitions: [], diagnostic: 'The complete tool catalog is unavailable for this Agent.' }
  }
}

/** The unscoped host view, when the unscoped root is available. */
function unscopedNativeCatalog(tools: Pick<ToolsService, 'getAll'>): readonly ToolDefinition[] {
  try {
    return tools.getAll().filter(entry => entry.name !== RUN_CODE_NAME)
  } catch {
    return []
  }
}

export function profileToolCatalog(
  tools: Pick<ToolsService, 'getAll'>,
  sourceOf?: (toolName: string) => CatalogSource | undefined,
): ProfileToolCatalogRow[] {
  return unscopedNativeCatalog(tools).map(definition => catalogRow(definition, sourceOf))
}

/**
 * The management catalog union: the unscoped Native view plus the complete
 * catalog each live Agent sees. PTC Agents contribute their root bindings;
 * Native Agents contribute their selected registry entries. Scoped tools that
 * the unscoped view omits are still callable policy targets, so they belong in
 * the union.
 * @param tools - the tool registry.
 * @param scopes - live Agent contexts to include.
 * @param sourceOf - observed source attribution.
 * @param rootFor - the captured host-selected root lookup.
 * @returns unique rows, unscoped view first.
 */
export function unionToolCatalog(
  tools: Pick<ToolsService, 'getAll'>,
  scopes: readonly object[],
  sourceOf?: (toolName: string) => CatalogSource | undefined,
  rootFor?: ToolRootResolver,
): ProfileToolCatalogRow[] {
  const rows = profileToolCatalog(tools, sourceOf)
  const seen = new Set(rows.map(row => row.name))
  for (const scope of scopes) {
    const resolution = resolveAgentCatalog(tools, rootFor, scope)
    for (const definition of resolution.definitions) {
      if (seen.has(definition.name)) continue
      seen.add(definition.name)
      rows.push(catalogRow(definition, sourceOf))
    }
  }
  return rows
}

/**
 * Estimate the token cost of manifest text. Conservative upper bound: CJK
 * characters at 1.5 chars/token, everything else at 4 chars/token (the same
 * rule of thumb as the cx-ai TokenEstimationMiddleware).
 * @param text - the manifest text to budget.
 * @returns an estimated token count.
 */
export function estimateTokens(text: string): number {
  let cjk = 0
  let other = 0
  for (const char of text) {
    if (/[\u3000-\u9fff\uf900-\ufaff]/.test(char)) cjk += 1
    else other += 1
  }
  return Math.ceil(cjk / 1.5 + other / 4)
}

/**
 * Snapshot the model-visible tool catalog as group-annotated rows.
 * @param schemas - visible schemas or complete tool definitions.
 * @param groups - the configured groups used to annotate each tool.
 * @returns catalog rows in schema order.
 */
export function snapshotCatalog(
  schemas: readonly ToolSchema[],
  groups: readonly ToolGroupSpec[],
  sourceOf?: (toolName: string) => CatalogSource | undefined,
): CatalogEntry[] {
  return schemas.map(schema => ({
    name: schema.name,
    description: schema.description ?? '',
    parameters: schema.parameters,
    group: groupFor(schema.name, groups),
    source: sourceOf?.(schema.name) ?? UNKNOWN_CATALOG_SOURCE,
  }))
}

/**
 * Resolve the full schema for one catalog tool.
 * @param entries - the catalog snapshot.
 * @param name - the tool name to look up.
 * @returns the model-facing schema fields, or `undefined` when unknown.
 */
export function describeTool(entries: readonly CatalogEntry[], name: string): { name: string; description: string; parameters: ToolSchema['parameters'] } | undefined {
  const entry = entries.find(candidate => candidate.name === name)
  if (entry === undefined) return undefined
  return { name: entry.name, description: entry.description, parameters: entry.parameters }
}

/**
 * Build the setup-facing catalog view: per-group counts plus every tool row,
 * annotated with whether each tool is currently deferred (folded behind the
 * bridge) so the setup skill and the model can tell registry from visibility.
 * @param entries - the catalog snapshot.
 * @param deferredNames - tool names currently folded; omitted marks none.
 * @param loadedNames - tool names already warmed for the current Agent.
 * @returns the grouped view the setup skill reads.
 */
export function buildCatalogView(
  entries: readonly CatalogEntry[],
  deferredNames?: ReadonlySet<string>,
  loadedNames?: ReadonlySet<string>,
): CatalogView {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    const key = entry.group ?? 'ungrouped'
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return {
    count: entries.length,
    groups: [...counts.entries()].map(([name, count]) => ({ name, count })),
    tools: entries.map(entry => ({
      name: entry.name,
      description: entry.description,
      group: entry.group ?? null,
      deferred: deferredNames?.has(entry.name) ?? false,
      loaded: loadedNames?.has(entry.name) ?? false,
      source: entry.source ?? UNKNOWN_CATALOG_SOURCE,
    })),
  }
}
