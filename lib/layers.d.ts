/** One registered workspace that can contribute a layer. */
export interface WorkspaceLayerSource {
    readonly id: string;
    readonly path: string;
    readonly title: string;
}
/** One layer in resolution order, deepest workspace first. */
export type ConfigLayer = {
    readonly kind: 'workspace';
    readonly workspaceId: string;
    readonly path: string;
    readonly title: string;
} | {
    readonly kind: 'profile';
} | {
    readonly kind: 'default';
};
/** A resolved value together with the layer that supplied it. */
export interface LayeredValue<T> {
    readonly value: T;
    readonly layer: ConfigLayer;
}
/**
 * Whether `ancestor` owns `target` by complete path segments.
 * @param ancestor - canonical directory of the candidate ancestor.
 * @param target - canonical directory being resolved.
 * @returns whether the target is the ancestor or lives beneath it.
 */
export declare function isPathAncestor(ancestor: string, target: string): boolean;
/**
 * Build the ordered layer chain for one target directory.
 * @param targetPath - canonical directory whose configuration is requested.
 * @param workspaces - every registered workspace the Host exposes.
 * @returns workspace layers deepest first, then the Profile and the default.
 */
export declare function buildWorkspaceLayers(targetPath: string, workspaces: readonly WorkspaceLayerSource[]): ConfigLayer[];
/**
 * Resolve the first layer that supplies a value.
 * @param layers - ordered layers, deepest first.
 * @param pick - per-layer value reader; `undefined` means "not configured".
 * @param fallback - value used when no layer supplies one.
 * @returns the winning value and its layer.
 */
export declare function resolveLayered<T>(layers: readonly ConfigLayer[], pick: (layer: ConfigLayer) => T | undefined, fallback: T): LayeredValue<T>;
//# sourceMappingURL=layers.d.ts.map