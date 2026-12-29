import { UNKNOWN_CATALOG_SOURCE } from "./types.js";
const ownDefinitions = new WeakSet();
const wscSource = { kind: 'plugin', id: 'dsh-wsc', label: 'dsh-wsc', confidence: 'verified' };
export function registerWscTool(ctx, definition) {
    const dispose = ctx.tools.register(definition);
    ownDefinitions.add(definition);
    return dispose;
}
/** Read the global registry, not an assembled request or a session's warm set. */
export function catalogSourceOf(definition, sourceOf) {
    // The Host exposes no owner metadata; WSC's own definitions are known by
    // identity, and every other owner comes from observed registration only.
    return ownDefinitions.has(definition) ? wscSource : sourceOf?.(definition.name) ?? UNKNOWN_CATALOG_SOURCE;
}
/** One Web catalog row with verified or explicitly unknown source. */
export function catalogRow(definition, sourceOf) {
    return { name: definition.name, description: definition.description ?? '', source: catalogSourceOf(definition, sourceOf) };
}
export function profileToolCatalog(tools, sourceOf) {
    return tools.definitions().map(definition => catalogRow(definition, sourceOf));
}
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
export function unionToolCatalog(tools, scopes, sourceOf) {
    const rows = profileToolCatalog(tools, sourceOf);
    const seen = new Set(rows.map(row => row.name));
    for (const scope of scopes) {
        let definitions;
        try {
            definitions = tools.definitions(scope);
        }
        catch {
            continue;
        }
        for (const definition of definitions) {
            if (seen.has(definition.name))
                continue;
            seen.add(definition.name);
            rows.push(catalogRow(definition, sourceOf));
        }
    }
    return rows;
}
/**
 * Estimate the token cost of manifest text. Conservative upper bound: CJK
 * characters at 1.5 chars/token, everything else at 4 chars/token (the same
 * rule of thumb as the cx-ai TokenEstimationMiddleware).
 * @param text - the manifest text to budget.
 * @returns an estimated token count.
 */
export function estimateTokens(text) {
    let cjk = 0;
    let other = 0;
    for (const char of text) {
        if (/[\u3000-\u9fff\uf900-\ufaff]/.test(char))
            cjk += 1;
        else
            other += 1;
    }
    return Math.ceil(cjk / 1.5 + other / 4);
}
/**
 * Snapshot the model-visible tool catalog in admission order.
 * @param schemas - the registry's visible schemas (`ctx.tools.schemas(scope)`).
 * @param sourceOf - verified attribution, independent of disclosure.
 * @returns catalog rows in schema order.
 */
export function snapshotCatalog(schemas, sourceOf) {
    return schemas.map(schema => ({
        name: schema.name,
        description: schema.description ?? '',
        parameters: schema.parameters,
        source: sourceOf?.(schema.name) ?? UNKNOWN_CATALOG_SOURCE,
    }));
}
/**
 * Resolve the full schema for one catalog tool.
 * @param entries - the catalog snapshot.
 * @param name - the tool name to look up.
 * @returns the model-facing schema fields, or `undefined` when unknown.
 */
export function describeTool(entries, name) {
    const entry = entries.find(candidate => candidate.name === name);
    if (entry === undefined)
        return undefined;
    return { name: entry.name, description: entry.description, parameters: entry.parameters };
}
//# sourceMappingURL=catalog.js.map