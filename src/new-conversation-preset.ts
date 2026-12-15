/**
 * Host seam for the new-conversation Agent Preset boundary.
 *
 * DSH creates and reuses blank Sessions through `sessionController.create`.
 * WSC wraps that method so its own Agent Preset default is enforced after the
 * Host finishes creating/reusing a Session, including when the Host's current
 * preset already equals its default and therefore records no selection event.
 *
 * @module dsh-wsc/new-conversation-preset
 */

/** The request fields this seam reads from `sessionController.create`. */
export interface SessionCreateRequestLike {
  readonly agentPreset?: unknown
}

/** The result field this seam needs from `sessionController.create`. */
export interface SessionCreateResultLike {
  readonly sessionId?: unknown
}

/** Callback and error reporting for the wrapped create method. */
export interface SessionCreateGuardOptions {
  /** Runs after the original method resolves; failures are isolated from creation. */
  readonly afterCreate: (request: SessionCreateRequestLike, result: SessionCreateResultLike) => void | Promise<void>
  /** Receives failures from afterCreate without changing the create result. */
  readonly onError?: (error: unknown) => void
}

/** Installed wrapper handle. */
export interface SessionCreateGuardHandle {
  readonly installed: boolean
  /** Why installation failed; empty when installed. */
  readonly reason: string
  /** Removes only this wrapper if it is still the current method. */
  dispose(): void
}

const ORIGINAL_SERVICE = Symbol.for('cordis.original')

function isObject(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function'
}

function originalOf(service: unknown): object | undefined {
  if (!isObject(service)) return undefined
  const original: unknown = Reflect.get(service, ORIGINAL_SERVICE)
  return isObject(original) ? original : service
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Wrap the session-controller create method without replacing the service.
 *
 * The wrapper keeps the original receiver, arguments, resolved value and
 * rejection. A failure from the post-create callback is reported separately
 * and never changes the Session creation result.
 * @param service - the `sessionController` service view or its original instance.
 * @param options - post-create callback and error sink.
 * @returns installation state and an idempotent disposer.
 */
export function installSessionCreateGuard(
  service: unknown,
  options: SessionCreateGuardOptions,
): SessionCreateGuardHandle {
  const noop = (): void => undefined
  const original = originalOf(service)
  if (original === undefined) {
    return { installed: false, reason: 'the sessionController service is unavailable', dispose: noop }
  }
  const current: unknown = Reflect.get(original, 'create')
  if (typeof current !== 'function') {
    return { installed: false, reason: 'the sessionController service has no callable create method', dispose: noop }
  }
  const previousMethod = current as (this: unknown, ...args: unknown[]) => unknown
  const previousDescriptor = Object.getOwnPropertyDescriptor(original, 'create')
  let active = true
  const wrapped = function (this: unknown, ...args: unknown[]): unknown {
    const result = Reflect.apply(previousMethod, this, args)
    if (!active) return result
    return Promise.resolve(result).then(async (value) => {
      if (active && isObject(args[0]) && isObject(value)) {
        try {
          await options.afterCreate(args[0] as SessionCreateRequestLike, value as SessionCreateResultLike)
        } catch (error) {
          try {
            options.onError?.(error)
          } catch {
            // A reporting failure must not change the create result either.
          }
        }
      }
      return value
    })
  }
  try {
    Object.defineProperty(original, 'create', {
      value: wrapped,
      writable: true,
      configurable: true,
      enumerable: previousDescriptor?.enumerable ?? false,
    })
  } catch (error) {
    return {
      installed: false,
      reason: `the sessionController create method cannot be wrapped: ${messageOf(error)}`,
      dispose: noop,
    }
  }
  return {
    installed: true,
    reason: '',
    dispose: () => {
      if (!active) return
      active = false
      if (Reflect.get(original, 'create') !== wrapped) return
      if (previousDescriptor === undefined) {
        Reflect.deleteProperty(original, 'create')
      } else {
        Object.defineProperty(original, 'create', previousDescriptor)
      }
    },
  }
}
