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
    readonly agentPreset?: unknown;
}
/** The result field this seam needs from `sessionController.create`. */
export interface SessionCreateResultLike {
    readonly sessionId?: unknown;
}
/** Callback and error reporting for the wrapped create method. */
export interface SessionCreateGuardOptions {
    /** Runs after the original method resolves; failures are isolated from creation. */
    readonly afterCreate: (request: SessionCreateRequestLike, result: SessionCreateResultLike) => void | Promise<void>;
    /** Receives failures from afterCreate without changing the create result. */
    readonly onError?: (error: unknown) => void;
}
/** Installed wrapper handle. */
export interface SessionCreateGuardHandle {
    readonly installed: boolean;
    /** Why installation failed; empty when installed. */
    readonly reason: string;
    /** Removes only this wrapper if it is still the current method. */
    dispose(): void;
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
export declare function installSessionCreateGuard(service: unknown, options: SessionCreateGuardOptions): SessionCreateGuardHandle;
//# sourceMappingURL=new-conversation-preset.d.ts.map