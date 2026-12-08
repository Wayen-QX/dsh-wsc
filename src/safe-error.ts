/** Public diagnostics are constructed from constants, never from caught text. */
const messages = Object.freeze({
  'project-secret-not-allowed': 'Project configuration cannot store a matcher API key; no configuration was written.',
  'invalid-groups': 'Invalid tool groups; check group names and explicit tool membership.',
  'invalid-runtime-config': 'Invalid runtime configuration; check the configuration fields.',
  'invalid-update': 'Invalid configuration update; check the declared fields.',
  'config-read-failed': 'Runtime configuration could not be read.',
  'config-write-failed': 'Runtime configuration could not be written.',
  'tool-search-failed': 'Tool search could not be completed.',
  'tool-describe-failed': 'Tool description could not be read.',
  'tool-catalog-failed': 'Tool catalog could not be read.',
  'matcher-http-error': 'Rerank service returned an unsuccessful HTTP status.',
  'matcher-timeout': 'Rerank request timed out.',
  'matcher-network-error': 'Rerank service could not be reached.',
  'matcher-invalid-response': 'Rerank service returned an invalid response.',
  'preload-matcher-missing': 'Preload is configured but inactive because no matcher is configured.',
  'preload-disabled-strict-ptc': 'Preload is inactive in strict PTC; configuring a matcher does not enable it on this path.',
})

export type SafeErrorCode = keyof typeof messages

export interface RuntimeDiagnostic {
  readonly code: SafeErrorCode
  readonly message: string
  readonly status?: number
}

// Identity, not instanceof or public properties, establishes trusted diagnostics.
// Even a genuine Error's code/message/status can be mutated after construction.
const diagnostics = new WeakMap<object, Readonly<RuntimeDiagnostic>>()

function makeDiagnostic(code: SafeErrorCode, status?: number): Readonly<RuntimeDiagnostic> {
  const safeCode = typeof code === 'string' && Object.hasOwn(messages, code) ? code : 'invalid-update'
  return Object.freeze({
    code: safeCode,
    message: messages[safeCode],
    ...(safeCode === 'matcher-http-error' && typeof status === 'number'
      && Number.isInteger(status) && status >= 100 && status <= 599 ? { status } : {}),
  })
}

function format(diagnostic: RuntimeDiagnostic): string {
  return `${diagnostic.code}: ${diagnostic.message}${diagnostic.status === undefined ? '' : ` (HTTP ${diagnostic.status})`}`
}

export class SafeRuntimeError extends Error {
  readonly code: SafeErrorCode

  constructor(code: SafeErrorCode, status?: number) {
    const diagnostic = makeDiagnostic(code, status)
    super(format(diagnostic))
    this.name = 'SafeRuntimeError'
    this.code = diagnostic.code
    diagnostics.set(this, diagnostic)
  }
}

/** No getters, stringification, cause, stack, or prototype checks on the caught value. */
export function safeDiagnostic(error: unknown, fallback: SafeErrorCode): RuntimeDiagnostic {
  const trusted = typeof error === 'object' && error !== null ? diagnostics.get(error) : undefined
  return { ...(trusted ?? makeDiagnostic(fallback)) }
}

export function safeErrorMessage(error: unknown, fallback: SafeErrorCode): string {
  return format(safeDiagnostic(error, fallback))
}
