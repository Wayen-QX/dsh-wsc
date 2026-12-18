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
/** Result of installing the wrappers. */
export interface SessionModelSelectionGuardHandle {
    readonly installed: boolean;
    /** Why installation failed; empty when installed. */
    readonly reason: string;
    /** Restores the wrapped methods when this wrapper is still the current one. */
    dispose(): void;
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
export declare function installSessionModelSelectionGuard(sessionController: unknown, agentDefaultModel: unknown): SessionModelSelectionGuardHandle;
//# sourceMappingURL=session-model-selection.d.ts.map