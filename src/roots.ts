/**
 * Observe the host tool roots selected through `ctx.tools.setRoot()`.
 *
 * DSH 0.3 routes scoped tool queries to the nearest root selected along an
 * Agent's scope chain. The selected PTC root is the only authoritative source
 * of its business bindings, so dsh-wsc captures every selection as it is made.
 * The captured map lives on the raw ToolsService, not the plugin activation, so
 * a plugin reload keeps roots selected before it.
 * @module dsh-wsc/roots
 */

import type { Context } from '@deepseek-ai/cordis'
import { scopeChainOf, scopeOf, type ScopeKey } from '@deepseek-ai/dsh-scope'
import type { ToolRegistry } from '@deepseek-ai/dsh-tools'

/** Cordis keeps the unshadowed service under this well-known symbol. */
const ORIGINAL = Symbol.for('cordis.original')
/** Registry-anchored capture state shared by every WSC activation. */
const SHARED_ROOTS = Symbol.for('dsh-wsc.tool-roots')

interface CapturedRoot {
  readonly registry: ToolRegistry
  readonly token: object
}

interface SharedRootState {
  readonly roots: Map<ScopeKey | undefined, CapturedRoot>
  wrapper: ((this: CallerLike, registry: ToolRegistry) => () => void) | undefined
  original: ((this: CallerLike, registry: ToolRegistry) => () => void) | undefined
  users: number
}

interface CallerLike {
  /** The caller's shadow context, as Cordis binds a service method call. */
  ctx?: Context | undefined
}

interface RawToolsService {
  setRoot?: ((registry: ToolRegistry) => () => void) | undefined
  [ORIGINAL]?: unknown
  [SHARED_ROOTS]?: SharedRootState
}

/** The selected root lookup for one activation. */
export interface ToolRootCapture {
  /** The nearest captured root for an Agent or preset scope. */
  rootFor(scope: object | undefined): ToolRegistry | undefined
  /** Release this activation's wrapper; the captured map stays on the registry. */
  dispose(): void
}

const disabledCapture: ToolRootCapture = {
  rootFor: () => undefined,
  dispose: () => undefined,
}

function isObject(value: unknown): value is Record<PropertyKey, unknown> {
  return (value !== null && typeof value === 'object') || typeof value === 'function'
}

function unwrap(value: unknown): RawToolsService | undefined {
  if (!isObject(value)) return undefined
  const original = value[ORIGINAL]
  return (isObject(original) ? original : value) as RawToolsService
}

function sharedState(raw: RawToolsService): SharedRootState {
  let state = raw[SHARED_ROOTS]
  if (state === undefined) {
    state = { roots: new Map(), wrapper: undefined, original: undefined, users: 0 }
    raw[SHARED_ROOTS] = state
  }
  return state
}

/** The caller scope of a `setRoot()` call, or the unscoped selection. */
function callerScope(caller: CallerLike | undefined): ScopeKey | undefined {
  if (caller?.ctx === undefined) return undefined
  try {
    return scopeOf(caller.ctx)
  } catch {
    return undefined
  }
}

/**
 * Wrap the raw `ToolsService.setRoot()` once per service. Installing twice
 * shares the existing wrapper and capture map; disposing every handle restores
 * the original method without discarding the captured roots.
 * @param ctx - the plugin context whose tools service is observed.
 * @returns the captured-root lookup for this activation.
 */
export function installToolRootCapture(ctx: Context): ToolRootCapture {
  let raw: RawToolsService | undefined
  try {
    raw = unwrap(ctx.get('tools'))
  } catch {
    return disabledCapture
  }
  const service = raw
  if (service === undefined || typeof service.setRoot !== 'function') return disabledCapture
  const state = sharedState(service)
  const original = service.setRoot

  if (state.wrapper === undefined || service.setRoot !== state.wrapper) {
    const capturedState = state
    const previousOriginal = original
    const wrapper = function (this: CallerLike, registry: ToolRegistry): () => void {
      const scope = callerScope(this)
      const entry: CapturedRoot = { registry, token: {} }
      const previous = capturedState.roots.get(scope)
      capturedState.roots.set(scope, entry)
      let dispose: () => void
      try {
        dispose = previousOriginal.apply(this, [registry])
      } catch (error) {
        if (capturedState.roots.get(scope) === entry) {
          if (previous === undefined) capturedState.roots.delete(scope)
          else capturedState.roots.set(scope, previous)
        }
        throw error
      }
      let disposed = false
      return () => {
        if (disposed) return
        disposed = true
        if (capturedState.roots.get(scope) === entry) capturedState.roots.delete(scope)
        dispose()
      }
    }
    state.wrapper = wrapper
    state.original = previousOriginal
    service.setRoot = wrapper as RawToolsService['setRoot']
  }
  state.users += 1

  return {
    rootFor(scope) {
      if (scope !== undefined) {
        for (const key of scopeChainOf(scope)) {
          const entry = state.roots.get(key)
          if (entry !== undefined) return entry.registry
        }
      }
      return state.roots.get(undefined)?.registry
    },
    dispose() {
      state.users = Math.max(0, state.users - 1)
      if (state.users > 0) return
      if (state.wrapper !== undefined && service.setRoot === state.wrapper) {
        service.setRoot = state.original
      }
      state.wrapper = undefined
      state.original = undefined
    },
  }
}
