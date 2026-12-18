import type { Context } from '@deepseek-ai/cordis';
import type { ToolSchema } from '@deepseek-ai/dsh-llm';
import type { ToolDefinition, ToolsService } from '@deepseek-ai/dsh-tools';
import { type CatalogEntry, type CatalogSource, type CatalogView, type ToolGroupSpec } from './types.ts';
export type ProfileToolCatalogRow = Pick<CatalogView['tools'][number], 'name' | 'description' | 'source'>;
export declare function registerWscTool(ctx: Context, definition: ToolDefinition): () => void;
/** Read the global registry, not an assembled request or a session's warm set. */
export declare function catalogSourceOf(definition: ToolDefinition, sourceOf?: (toolName: string) => CatalogSource | undefined): CatalogSource;
/** One setup-facing row, with the same source rules as the Web catalog. */
export declare function catalogRow(definition: ToolDefinition, sourceOf?: (toolName: string) => CatalogSource | undefined): ProfileToolCatalogRow;
export declare function profileToolCatalog(tools: Pick<ToolsService, 'definitions'>, sourceOf?: (toolName: string) => CatalogSource | undefined): ProfileToolCatalogRow[];
/**
 * The registry's global view omits tools that plugins register in an Agent or
 * preset scope. The management catalog must include those tools too: they are
 * callable (and policy targets) in their owning scopes, so the union of the
 * global view and every live Agent scope is the complete management surface.
 * @param tools - the tool registry.
 * @param scopes - live Agent contexts to include.
 * @param sourceOf - observed source attribution.
 * @returns unique rows, global view first.
 */
export declare function unionToolCatalog(tools: Pick<ToolsService, 'definitions'>, scopes: readonly object[], sourceOf?: (toolName: string) => CatalogSource | undefined): ProfileToolCatalogRow[];
/**
 * Estimate the token cost of manifest text. Conservative upper bound: CJK
 * characters at 1.5 chars/token, everything else at 4 chars/token (the same
 * rule of thumb as the cx-ai TokenEstimationMiddleware).
 * @param text - the manifest text to budget.
 * @returns an estimated token count.
 */
export declare function estimateTokens(text: string): number;
/**
 * Snapshot the model-visible tool catalog as group-annotated rows.
 * @param schemas - the registry's visible schemas (`ctx.tools.schemas(scope)`).
 * @param groups - the configured groups used to annotate each tool.
 * @returns catalog rows in schema order.
 */
export declare function snapshotCatalog(schemas: readonly ToolSchema[], groups: readonly ToolGroupSpec[], sourceOf?: (toolName: string) => CatalogSource | undefined): CatalogEntry[];
/**
 * Resolve the full schema for one catalog tool.
 * @param entries - the catalog snapshot.
 * @param name - the tool name to look up.
 * @returns the model-facing schema fields, or `undefined` when unknown.
 */
export declare function describeTool(entries: readonly CatalogEntry[], name: string): {
    name: string;
    description: string;
    parameters: ToolSchema['parameters'];
} | undefined;
/**
 * Build the setup-facing catalog view: per-group counts plus every tool row,
 * annotated with whether each tool is currently deferred (folded behind the
 * bridge) so the setup skill and the model can tell registry from visibility.
 * @param entries - the catalog snapshot.
 * @param deferredNames - tool names currently folded; omitted marks none.
 * @param loadedNames - tool names already warmed for the current Agent.
 * @returns the grouped view the setup skill reads.
 */
export declare function buildCatalogView(entries: readonly CatalogEntry[], deferredNames?: ReadonlySet<string>, loadedNames?: ReadonlySet<string>): CatalogView;
//# sourceMappingURL=catalog.d.ts.map