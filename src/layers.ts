/**
 * Domain-agnostic configuration layers.
 *
 * A layer chain orders the registered workspace that owns a directory, its
 * registered ancestors, the Profile, and the deployment default. Workspaces
 * are host-owned and flat, so ancestry is derived from canonical directory
 * paths by complete path segments: `/work/repo` owns `/work/repo/app`, while
 * `/work/repository` never owns `/work/repo/app`.
 *
 * The chain carries no configuration itself: callers pass a picker per domain
 * (tool policy here, Skill policy later) and receive the winning value with
 * the layer that supplied it.
 *
 * @module dsh-wsc/layers
 */
import { isAbsolute, relative, sep } from 'node:path'

/** One registered workspace that can contribute a layer. */
export interface WorkspaceLayerSource {
  readonly id: string
  readonly path: string
  readonly title: string
}

/** One layer in resolution order, deepest workspace first. */
export type ConfigLayer =
  | {
    readonly kind: 'workspace'
    readonly workspaceId: string
    readonly path: string
    readonly title: string
  }
  | { readonly kind: 'profile' }
  | { readonly kind: 'default' }

/** A resolved value together with the layer that supplied it. */
export interface LayeredValue<T> {
  readonly value: T
  readonly layer: ConfigLayer
}

/**
 * Whether `ancestor` owns `target` by complete path segments.
 * @param ancestor - canonical directory of the candidate ancestor.
 * @param target - canonical directory being resolved.
 * @returns whether the target is the ancestor or lives beneath it.
 */
export function isPathAncestor(ancestor: string, target: string): boolean {
  if (ancestor === target) return true
  const rest = relative(ancestor, target)
  return rest !== '' && rest !== '..' && !rest.startsWith(`..${sep}`) && !isAbsolute(rest)
}

/** Number of path segments, used to order ancestors deepest first. */
function depth(path: string): number {
  return path.split(sep).filter(Boolean).length
}

/**
 * Build the ordered layer chain for one target directory.
 * @param targetPath - canonical directory whose configuration is requested.
 * @param workspaces - every registered workspace the Host exposes.
 * @returns workspace layers deepest first, then the Profile and the default.
 */
export function buildWorkspaceLayers(targetPath: string, workspaces: readonly WorkspaceLayerSource[]): ConfigLayer[] {
  const ancestors = workspaces
    .filter(workspace => isPathAncestor(workspace.path, targetPath))
    .sort((left, right) => depth(right.path) - depth(left.path) || (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
  return [
    ...ancestors.map(workspace => ({
      kind: 'workspace' as const,
      workspaceId: workspace.id,
      path: workspace.path,
      title: workspace.title,
    })),
    { kind: 'profile' },
    { kind: 'default' },
  ]
}

/**
 * Resolve the first layer that supplies a value.
 * @param layers - ordered layers, deepest first.
 * @param pick - per-layer value reader; `undefined` means "not configured".
 * @param fallback - value used when no layer supplies one.
 * @returns the winning value and its layer.
 */
export function resolveLayered<T>(
  layers: readonly ConfigLayer[],
  pick: (layer: ConfigLayer) => T | undefined,
  fallback: T,
): LayeredValue<T> {
  for (const layer of layers) {
    const value = pick(layer)
    if (value !== undefined) return { value, layer }
  }
  return { value: fallback, layer: { kind: 'default' } }
}
