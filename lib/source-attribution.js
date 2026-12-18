/** Cordis keeps the unshadowed service under this well-known symbol. */
const ORIGINAL = Symbol.for('cordis.original');
/** A no-op attribution used when the feature is disabled. */
export function disabledSourceAttribution() {
    return { sourceOf: () => undefined, count: () => 0, dispose: () => undefined };
}
/** Unwrap a Cordis shadow/traceable proxy to the original service object. */
function unwrap(value) {
    if (value === null || typeof value !== 'object' && typeof value !== 'function')
        return undefined;
    const original = value[ORIGINAL];
    return (original ?? value);
}
/** Registry-anchored memory, shared by every activation of this Host process. */
const SHARED_SOURCES = Symbol.for('dsh-wsc.source-attribution');
/**
 * Read the observed map from the registry object instead of the plugin
 * activation. A Host hot reload replaces this module and re-applies the plugin
 * while the tools service keeps running, so anchoring the map on the registry
 * preserves registration-time evidence for tools that will never register
 * again in this process.
 * @param raw - the unwrapped tools registry.
 * @returns the map shared by every activation that wraps this registry.
 */
function sharedSources(raw) {
    const registry = raw;
    const existing = registry[SHARED_SOURCES];
    if (existing !== undefined)
        return existing;
    const created = new Map();
    registry[SHARED_SOURCES] = created;
    return created;
}
/** Accept only a concrete non-empty name; root carries no owner. */
function nameOf(value) {
    if (typeof value !== 'string')
        return undefined;
    const name = value.trim();
    return name === '' || name === 'root' ? undefined : name;
}
/** Gateway labels use the short package name; ids stay fully qualified. */
function shortName(name) {
    return name.startsWith('@deepseek-ai/') ? name.slice('@deepseek-ai/'.length) : name;
}
/**
 * Map one observed registration to a catalog source using loader metadata
 * only. Entry namespaces and package names are the evidence; tool names are
 * never inspected.
 * @param observed - what the registering call exposed.
 * @returns the verified source, or `undefined` when nothing identifies it.
 */
export function sourceFromRegistration(observed) {
    const declared = nameOf(observed.declared);
    if (declared !== undefined) {
        return { kind: 'plugin', id: declared, label: shortName(declared), confidence: 'verified', reason: 'observed-registration' };
    }
    const entryId = nameOf(observed.entryId);
    const packageName = nameOf(observed.packageName);
    const fiberName = nameOf(observed.fiberName);
    const isMcp = entryId?.startsWith('mcp') === true
        || packageName?.includes('mcp-client') === true
        || fiberName?.startsWith('mcp') === true;
    if (isMcp) {
        const id = entryId ?? packageName ?? fiberName;
        return id === undefined ? undefined : { kind: 'mcp', id, label: shortName(id), confidence: 'verified', reason: 'observed-registration' };
    }
    if (packageName?.startsWith('@deepseek-ai/') === true) {
        return { kind: 'host', id: packageName, label: shortName(packageName), confidence: 'verified', reason: 'observed-registration' };
    }
    const id = packageName ?? fiberName ?? entryId;
    return id === undefined ? undefined : { kind: 'plugin', id, label: shortName(id), confidence: 'verified', reason: 'observed-registration' };
}
/**
 * Observe `tools.register` calls for this activation and remember which entry
 * registered each tool. The Host exposes no owner metadata in 0.2.2-rc.5, so
 * the loader row (id + package) behind the registering context is the only
 * attributable evidence.
 *
 * The wrapper records a source only; it never changes the registration result,
 * and it restores the original method on disposal. Observed sources outlive the
 * activation: the map lives on the registry so a hot reload keeps them.
 * @param ctx - the plugin context that owns the registry.
 * @param enabled - whether to install the wrapper at all.
 * @returns the observer, including its restore hook.
 */
export function installSourceAttribution(ctx, enabled) {
    if (!enabled)
        return disabledSourceAttribution();
    let raw;
    try {
        raw = unwrap(ctx.get('tools'));
    }
    catch {
        return disabledSourceAttribution();
    }
    const previous = raw?.register;
    if (raw === undefined || typeof previous !== 'function')
        return disabledSourceAttribution();
    const sources = sharedSources(raw);
    const wrapped = function (...args) {
        const definition = args[0];
        const name = typeof definition?.name === 'string' ? definition.name : undefined;
        const fiber = this?.ctx?.fiber;
        const source = sourceFromRegistration({
            declared: definition?.plugin,
            entryId: fiber?.entry?.options?.id,
            packageName: fiber?.entry?.options?.name,
            fiberName: fiber?.name,
        });
        if (name !== undefined && source !== undefined)
            sources.set(name, source);
        return previous.apply(this, args);
    };
    raw.register = wrapped;
    return {
        sourceOf: name => sources.get(name),
        count: () => sources.size,
        dispose() {
            if (raw.register === wrapped)
                raw.register = previous;
        },
    };
}
//# sourceMappingURL=source-attribution.js.map