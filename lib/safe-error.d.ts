/** Public diagnostics are constructed from constants, never from caught text. */
declare const messages: Readonly<{
    'project-secret-not-allowed': "Project configuration cannot store a matcher API key; no configuration was written.";
    'invalid-groups': "Invalid tool groups; check group names and explicit tool membership.";
    'invalid-runtime-config': "Invalid runtime configuration; check the configuration fields.";
    'invalid-update': "Invalid configuration update; check the declared fields.";
    'config-read-failed': "Runtime configuration could not be read.";
    'config-write-failed': "Runtime configuration could not be written.";
    'tool-search-failed': "Tool search could not be completed.";
    'tool-describe-failed': "Tool description could not be read.";
    'tool-catalog-failed': "Tool catalog could not be read.";
    'matcher-http-error': "Rerank service returned an unsuccessful HTTP status.";
    'matcher-timeout': "Rerank request timed out.";
    'matcher-network-error': "Rerank service could not be reached.";
    'matcher-invalid-response': "Rerank service returned an invalid response.";
    'preload-matcher-missing': "Preload is configured but inactive because no matcher is configured.";
    'preload-disabled-strict-ptc': "Preload is inactive in strict PTC; configuring a matcher does not enable it on this path.";
}>;
export type SafeErrorCode = keyof typeof messages;
export interface RuntimeDiagnostic {
    readonly code: SafeErrorCode;
    readonly message: string;
    readonly status?: number;
}
export declare class SafeRuntimeError extends Error {
    readonly code: SafeErrorCode;
    constructor(code: SafeErrorCode, status?: number);
}
/** No getters, stringification, cause, stack, or prototype checks on the caught value. */
export declare function safeDiagnostic(error: unknown, fallback: SafeErrorCode): RuntimeDiagnostic;
export declare function safeErrorMessage(error: unknown, fallback: SafeErrorCode): string;
export {};
//# sourceMappingURL=safe-error.d.ts.map