import { describe, expect, it } from 'vitest'
import { SafeRuntimeError, safeDiagnostic, safeErrorMessage, type SafeErrorCode } from '../../src/safe-error.ts'

const privateText = 'fixture-secret https://private.invalid/?key=fixture-secret Authorization: Bearer fixture-secret'

describe('allowlisted runtime diagnostics', () => {
  it('does not inspect or stringify arbitrary errors, causes, stacks, or getters', () => {
    const ordinary = new Error(privateText, { cause: new Error(privateText) })
    ordinary.stack = privateText
    const forged = { code: 'matcher-http-error', status: privateText, message: privateText }
    const hostile = new Proxy({}, { get() { throw new Error(privateText) }, getPrototypeOf() { throw new Error(privateText) } })
    for (const error of [ordinary, forged, hostile, privateText, null, undefined, Object.create(SafeRuntimeError.prototype)]) {
      const output = safeErrorMessage(error, 'tool-search-failed')
      expect(output).toContain('tool-search-failed')
      expect(output).not.toContain('fixture-secret')
      expect(output).not.toContain('https:')
    }
  })

  it('keeps trusted diagnostics private when public Error properties change', () => {
    const error = new SafeRuntimeError('matcher-http-error', 401)
    Object.assign(error, { code: privateText, message: privateText, status: privateText, stack: privateText, cause: privateText })
    expect(safeDiagnostic(error, 'tool-search-failed')).toEqual({
      code: 'matcher-http-error', message: 'Rerank service returned an unsuccessful HTTP status.', status: 401,
    })
    expect(safeErrorMessage(error, 'tool-search-failed')).not.toContain('fixture-secret')
    const copy = safeDiagnostic(error, 'tool-search-failed')
    Object.assign(copy, { message: privateText })
    expect(safeErrorMessage(error, 'tool-search-failed')).not.toContain('fixture-secret')
  })

  it('allows only bounded numeric HTTP status for the HTTP error category', () => {
    expect(safeErrorMessage(new SafeRuntimeError('matcher-http-error', 503), 'tool-search-failed')).toContain('HTTP 503')
    for (const status of [0, 99, 600, NaN, Infinity, 401.5, privateText as unknown as number]) {
      expect(safeDiagnostic(new SafeRuntimeError('matcher-http-error', status), 'tool-search-failed')).not.toHaveProperty('status')
    }
    expect(safeDiagnostic(new SafeRuntimeError('matcher-network-error', 401), 'tool-search-failed')).not.toHaveProperty('status')
  })

  it('never treats an unknown runtime code as a message template', () => {
    expect(safeErrorMessage(new SafeRuntimeError(privateText as SafeErrorCode), 'invalid-update')).toContain('invalid-update')
    expect(safeErrorMessage(new SafeRuntimeError(privateText as SafeErrorCode), 'invalid-update')).not.toContain('fixture-secret')
    expect(safeDiagnostic(null, '__proto__' as SafeErrorCode).code).toBe('invalid-update')
  })
})
