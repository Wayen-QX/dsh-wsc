/**
 * Keep a conversation's manual model selection local.
 *
 * DSH's session-controller saves every Session model selection as the Profile
 * default by calling `agentDefaultModel.saveSelection` in the background. WSC
 * wants model/reasoning changes made inside a conversation to override only
 * that Session, while the Profile/workspace defaults stay editable through the
 * dedicated settings surface. This module wraps the two Host services and
 * suppresses only the save that originates from `sessionController.selectModel`.
 *
 * @module dsh-wsc/session-model-selection
 */

import { AsyncLocalStorage } from 'node:async_hooks'

const ORIGINAL_SERVICE = Symbol.for('cordis.original')

/** Marks the async call chain of one conversation model selection. */
const selectingInSession = new AsyncLocalStorage<boolean>()

/** Result of installing the wrappers. */
export interface SessionModelSelectionGuardHandle {
  readonly installed: boolean
  /** Why installation failed; empty when installed. */
  readonly reason: string
  /** Restores the wrapped methods when this wrapper is still the current one. */
  dispose(): void
}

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
 * Install idempotent wrappers on the raw Host services behind Cordis views.
 *
 * `sessionController.selectModel` runs inside an AsyncLocalStorage marker;
 * `agentDefaultModel.saveSelection` returns immediately without persisting
 * only while that marker is active. A direct save from the settings surface
 * keeps its normal behavior.
 * @param sessionController - the `sessionController` service view or original instance.
 * @param agentDefaultModel - the `agentDefaultModel` service view or original instance.
 * @returns installation state and an idempotent disposer.
 */
export function installSessionModelSelectionGuard(
  sessionController: unknown,
  agentDefaultModel: unknown,
): SessionModelSelectionGuardHandle {
  const noop = (): void => undefined
  const controller = originalOf(sessionController)
  if (controller === undefined) {
    return { installed: false, reason: 'the sessionController service is unavailable', dispose: noop }
  }
  const defaults = originalOf(agentDefaultModel)
  if (defaults === undefined) {
    return { installed: false, reason: 'the agentDefaultModel service is unavailable', dispose: noop }
  }
  const previousSelect: unknown = Reflect.get(controller, 'selectModel')
  if (typeof previousSelect !== 'function') {
    return { installed: false, reason: 'the sessionController service has no callable selectModel method', dispose: noop }
  }
  const previousSave: unknown = Reflect.get(defaults, 'saveSelection')
  if (typeof previousSave !== 'function') {
    return { installed: false, reason: 'the agentDefaultModel service has no callable saveSelection method', dispose: noop }
  }
  const selectDescriptor = Object.getOwnPropertyDescriptor(controller, 'selectModel')
  const saveDescriptor = Object.getOwnPropertyDescriptor(defaults, 'saveSelection')
  let active = true
  const select = previousSelect as (this: unknown, ...args: unknown[]) => unknown
  const save = previousSave as (this: unknown, ...args: unknown[]) => unknown
  const wrappedSelect = function (this: unknown, ...args: unknown[]): unknown {
    if (!active) return Reflect.apply(select, this, args)
    return selectingInSession.run(true, () => Reflect.apply(select, this, args))
  }
  const wrappedSave = function (this: unknown, ...args: unknown[]): unknown {
    if (active && selectingInSession.getStore() === true) return Promise.resolve()
    return Reflect.apply(save, this, args)
  }
  try {
    Object.defineProperty(defaults, 'saveSelection', {
      value: wrappedSave,
      writable: true,
      configurable: true,
      enumerable: saveDescriptor?.enumerable ?? false,
    })
    Object.defineProperty(controller, 'selectModel', {
      value: wrappedSelect,
      writable: true,
      configurable: true,
      enumerable: selectDescriptor?.enumerable ?? false,
    })
  } catch (error) {
    restore(defaults, 'saveSelection', saveDescriptor, wrappedSave)
    restore(controller, 'selectModel', selectDescriptor, wrappedSelect)
    return {
      installed: false,
      reason: `the session model-selection methods cannot be wrapped: ${messageOf(error)}`,
      dispose: noop,
    }
  }
  return {
    installed: true,
    reason: '',
    dispose: () => {
      if (!active) return
      active = false
      restore(controller, 'selectModel', selectDescriptor, wrappedSelect)
      restore(defaults, 'saveSelection', saveDescriptor, wrappedSave)
    },
  }
}

function restore(
  target: object,
  key: string,
  descriptor: PropertyDescriptor | undefined,
  wrapper: unknown,
): void {
  if (Reflect.get(target, key) !== wrapper) return
  if (descriptor === undefined) {
    Reflect.deleteProperty(target, key)
  } else {
    Object.defineProperty(target, key, descriptor)
  }
}
