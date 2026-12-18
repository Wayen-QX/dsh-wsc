import type { Agent } from '@deepseek-ai/dsh-agent';
import type { WscSessionState } from './gateway.ts';
export declare class SessionStateUnavailable extends Error {
}
/** Read durable request evidence separately from process-local warm state. */
export declare function readWscSessionState(services: {
    get(name: string): unknown;
}, warmNamesFor: (agent: Agent) => readonly string[], sessionId: string, signal: AbortSignal): Promise<WscSessionState | undefined>;
//# sourceMappingURL=session-state.d.ts.map