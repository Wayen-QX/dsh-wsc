import { estimateTokens } from "./catalog.js";
/**
 * The runtime-context name the catalog manifest rides under. Contexts survive
 * the complete-prompt section replacement in `SystemPrompt.assemble`, which
 * would otherwise drop a manifest appended to `sections`.
 */
export const MANIFEST_CONTEXT = 'dsh-wsc:catalog';
/**
 * Framing header prepended to every manifest so the model cannot mistake
 * deferred tools (listed, not directly callable) for its visible set.
 */
export const MANIFEST_HEADER = 'Deferred tool catalog — these tools are NOT directly callable. Use tool_search to find a name or tool_describe to get its full schema. Call admitted tools on a later safe step.';
/**
 * Decide the disclosure tier. Tier 0 keeps the surface untouched; tiers 1-3
 * replace it with the bridge plus progressively cheaper listings.
 * @param input - the tier inputs.
 * @returns the tier for this assembly.
 */
export function computeTier(input) {
    if (input.deferredSize === 0)
        return 0;
    if (!input.forced && input.catalogSize <= input.minCatalogSize)
        return 0;
    if (input.manifestTokens <= input.budget)
        return 1;
    if (input.namesOnlyTokens <= input.budget)
        return 2;
    return 3;
}
/** The listing budget: `min(thresholdPct% × contextWindow, listingMaxTokens)`. */
export function budgetFor(thresholdPct, contextWindow, listingMaxTokens) {
    return Math.min((thresholdPct / 100) * contextWindow, listingMaxTokens);
}
/** Sort only the listing copy. Search ties and rerank indexes use registry order. */
export function listingBodies(deferred) {
    const sorted = deferred.toSorted((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    const names = sorted.map(entry => `- ${entry.name}`);
    const full = sorted.map(({ description }, index) => {
        const text = description.split(/[\r\n\u2028\u2029]+/).map(line => line.trim()).filter(Boolean).join(' ');
        return text ? `${names[index]}: ${text}` : names[index];
    });
    return { full: full.join('\n'), names: names.join('\n') };
}
/**
 * Compute the slimmed model surface for one assembly: eager schemas plus the
 * search/describe bridge schemas, and the manifest text for the current tier.
 * @param entries - the full catalog snapshot.
 * @param eagerNames - tool names that stay directly visible (core + preload).
 * @param bridgeNames - the bridge tool names (always visible).
 * @param policy - size gate and listing budget.
 * @param header - framing header for the manifest; defaults to the native one.
 * @returns the slimmed tools and manifest text (empty for tier 0).
 */
export function computeDisclosure(entries, eagerNames, bridgeNames, policy, header = MANIFEST_HEADER) {
    const deferred = entries.filter(entry => !eagerNames.has(entry.name) && !bridgeNames.has(entry.name));
    const bodies = listingBodies(deferred);
    const tier = computeTier({
        ...policy,
        catalogSize: entries.length,
        deferredSize: deferred.length,
        manifestTokens: estimateTokens(bodies.full),
        namesOnlyTokens: estimateTokens(bodies.names),
    });
    if (tier === 0) {
        return { tier, tools: entries.map(schemaOf), manifest: '' };
    }
    const seen = new Set();
    const tools = [];
    for (const entry of entries) {
        if (eagerNames.has(entry.name) || bridgeNames.has(entry.name)) {
            seen.add(entry.name);
            tools.push(schemaOf(entry));
        }
    }
    for (const name of bridgeNames) {
        if (!seen.has(name)) {
            // The bridge schema is normally part of the catalog; this guard covers
            // an assembly where the registry was observed mid-registration.
            tools.push({ name, description: bridgeFallbackDescription(name), parameters: { type: 'object', properties: {} } });
        }
    }
    const listing = tier === 1 ? bodies.full : tier === 2 ? bodies.names
        : `${deferred.length} deferred tool${deferred.length === 1 ? '' : 's'}`;
    return { tier, tools, manifest: `${header}\n\n${listing}` };
}
function bridgeFallbackDescription(name) {
    switch (name) {
        case 'tool_search': return 'Search the deferred tool catalog and return ranked matches.';
        case 'tool_describe': return 'Load the full schema of one deferred tool.';
        default: return 'Tool search bridge.';
    }
}
/**
 * Apply the slimmed surface to an assembly: replace `assembly.tools` and, for
 * tiers 1-3, append the manifest as a runtime context (sections may be
 * replaced by a complete prompt; contexts survive). Pure and idempotent —
 * the catalog comes from the registry, never from the incoming assembly.
 * @param assembly - the settled assembly from the waterfall chain.
 * @param disclosure - the computed slimmed surface.
 * @returns the transformed assembly.
 */
export function applyDisclosure(assembly, disclosure) {
    if (disclosure.tier === 0)
        return assembly;
    return withManifest({ ...assembly, tools: disclosure.tools }, disclosure.manifest);
}
/**
 * Append the tiered manifest as a runtime context. A strict `ptc` scope keeps
 * its collapsed tool table yet still needs the catalog, so the manifest is
 * applied independently of the table replacement.
 * @param assembly - the settled assembly from the waterfall chain.
 * @param manifest - the manifest text; empty contributes nothing.
 * @returns the assembly with the manifest context appended.
 */
export function withManifest(assembly, manifest) {
    if (manifest === '')
        return assembly;
    return { ...assembly, contexts: [...assembly.contexts, { name: MANIFEST_CONTEXT, text: manifest }] };
}
function schemaOf(entry) {
    return { name: entry.name, description: entry.description, parameters: entry.parameters };
}
//# sourceMappingURL=disclosure.js.map