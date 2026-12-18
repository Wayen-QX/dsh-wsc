import type { Context } from '@deepseek-ai/cordis';
import { type ToolRunContext } from '@deepseek-ai/dsh-tools';
import type { SearchOutcome } from './types.ts';
/** Search and describe are the only always-eager WSC bridge tools. */
export declare const BRIDGE_NAMES: readonly ["tool_search", "tool_describe"];
/** Services the bridge tools need; implemented by the engine. */
export interface BridgeDeps {
    /** Search over the deferred catalog (rerank with keyword fallback). */
    search(query: string, limit: number | undefined, agent: ToolRunContext['agent'], toolSet?: ToolRunContext['toolSet']): Promise<SearchOutcome>;
    /** Full schema of one tool admitted in the current step, or undefined. */
    describe(name: string, agent: ToolRunContext['agent'], toolSet?: ToolRunContext['toolSet']): {
        name: string;
        description: string;
    } | undefined;
    /** Inject tools into the session's visible set for subsequent turns. */
    warm(names: readonly string[], agent: ToolRunContext['agent']): void;
}
/**
 * Register the search and describe bridge tools. Each returns a JSON string so
 * the model can parse results directly; failures return a JSON `{ error }`
 * instead of throwing, keeping the guidance model-visible. Actual tool calls
 * use the warmed real tool on the next safe step rather than a generic bridge.
 * @param ctx - the plugin context.
 * @param deps - engine-backed search/describe services.
 * @returns the combined disposer for both registrations.
 */
export declare function registerBridgeTools(ctx: Context, deps: BridgeDeps): () => void;
//# sourceMappingURL=bridge.d.ts.map