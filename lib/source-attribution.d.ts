import type { Context } from '@deepseek-ai/cordis';
import type { CatalogSource } from './types.ts';
/** Everything observed about one registering call, in priority order. */
export interface ObservedRegistration {
    /** A future definition-level owner field, when the Host ever provides one. */
    declared?: unknown;
    /** Loader row id, e.g. `tool-fs` or `mcp-markitdown`. */
    entryId?: unknown;
    /** Package mounted by that row, e.g. `@deepseek-ai/dsh-tool-fs`. */
    packageName?: unknown;
    /** The plugin module's own name export, e.g. `tool-fs`. */
    fiberName?: unknown;
}
/** Observer of tool registrations for the lifetime of one plugin activation. */
export interface SourceAttribution {
    /** The resolved source observed for a tool name, if any. */
    sourceOf(name: string): CatalogSource | undefined;
    /** How many tool names this Host process has observed a source for. */
    count(): number;
    /** Restore the wrapped registry method. Idempotent. */
    dispose(): void;
}
/** A no-op attribution used when the feature is disabled. */
export declare function disabledSourceAttribution(): SourceAttribution;
/**
 * Map one observed registration to a catalog source using loader metadata
 * only. Entry namespaces and package names are the evidence; tool names are
 * never inspected.
 * @param observed - what the registering call exposed.
 * @returns the verified source, or `undefined` when nothing identifies it.
 */
export declare function sourceFromRegistration(observed: ObservedRegistration): CatalogSource | undefined;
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
export declare function installSourceAttribution(ctx: Context, enabled: boolean): SourceAttribution;
//# sourceMappingURL=source-attribution.d.ts.map