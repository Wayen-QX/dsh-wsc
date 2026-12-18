import { defineTool } from '@deepseek-ai/dsh-tools';
import { registerWscTool } from "./catalog.js";
import { safeDiagnostic, safeErrorMessage } from "./safe-error.js";
/** Search and describe are the only always-eager WSC bridge tools. */
export const BRIDGE_NAMES = ['tool_search', 'tool_describe'];
function textRender(_args, value) {
    return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }];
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
export function registerBridgeTools(ctx, deps) {
    const disposers = [
        registerWscTool(ctx, defineTool({
            name: 'tool_search',
            description: 'Search the deferred tool catalog (tools hidden to save tokens) and return ranked matches. Matches are warmed for later steps; call tool_describe to load a tool\'s full schema before invoking it. Ranking uses the configured rerank matcher with a keyword fallback.',
            parameters: {
                query: { type: 'string', required: true },
                limit: { type: 'integer' },
            },
            output: { schema: { type: 'string' }, render: textRender },
            async execute(args, exec) {
                try {
                    const { query, limit } = args;
                    const outcome = await deps.search(query, limit, exec.agent, exec.toolSet);
                    deps.warm(outcome.matches.map(match => match.name), exec.agent);
                    const payload = { matches: outcome.matches, mode: outcome.mode };
                    if (outcome.hint !== undefined)
                        payload.hint = outcome.hint;
                    return JSON.stringify(payload);
                }
                catch (error) {
                    return JSON.stringify({ error: safeErrorMessage(error, 'tool-search-failed'), code: safeDiagnostic(error, 'tool-search-failed').code });
                }
            },
        })),
        registerWscTool(ctx, defineTool({
            name: 'tool_describe',
            description: 'Load the full schema (parameters and description) of one deferred tool by name. The tool becomes callable on later steps (in strict PTC, from inside run_code via tools.<name>).',
            parameters: {
                name: { type: 'string', required: true },
            },
            output: { schema: { type: 'string' }, render: textRender },
            async execute(args, exec) {
                try {
                    const { name } = args;
                    const schema = deps.describe(name, exec.agent, exec.toolSet);
                    if (schema === undefined)
                        return JSON.stringify({ error: 'unknown tool' });
                    deps.warm([name], exec.agent);
                    return JSON.stringify(schema);
                }
                catch (error) {
                    return JSON.stringify({ error: safeErrorMessage(error, 'tool-describe-failed'), code: safeDiagnostic(error, 'tool-describe-failed').code });
                }
            },
        })),
    ];
    return () => { for (const dispose of disposers)
        dispose(); };
}
//# sourceMappingURL=bridge.js.map