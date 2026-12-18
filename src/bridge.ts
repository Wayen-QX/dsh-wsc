import type { Context } from '@deepseek-ai/cordis'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { SearchOutcome } from './types.ts'
import { registerWscTool } from './catalog.ts'
import { safeDiagnostic, safeErrorMessage } from './safe-error.ts'

/** Search and describe are the only always-eager WSC bridge tools. */
export const BRIDGE_NAMES = ['tool_search', 'tool_describe'] as const

/** Services the bridge tools need; implemented by the engine. */
export interface BridgeDeps {
  /** Search over the deferred catalog (rerank with keyword fallback). */
  search(query: string, limit: number | undefined, agent: ToolRunContext['agent'], toolSet?: ToolRunContext['toolSet']): Promise<SearchOutcome>
  /** Full schema of one tool admitted in the current step, or undefined. */
  describe(name: string, agent: ToolRunContext['agent'], toolSet?: ToolRunContext['toolSet']): { name: string; description: string } | undefined
  /** Inject tools into the session's visible set for subsequent turns. */
  warm(names: readonly string[], agent: ToolRunContext['agent']): void
}

function textRender(_args: unknown, value: unknown): { type: 'text'; text: string }[] {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }]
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
export function registerBridgeTools(ctx: Context, deps: BridgeDeps): () => void {
  const disposers = [
    registerWscTool(ctx, defineTool({
      name: 'tool_search',
      description: 'Search the deferred tool catalog (tools hidden to save tokens) and return ranked matches. Matches are warmed for later steps; call tool_describe to load a tool\'s full schema before invoking it. Ranking uses the configured rerank matcher with a keyword fallback.',
      parameters: {
        query: { type: 'string', required: true },
        limit: { type: 'integer' },
      },
      output: { schema: { type: 'string' }, render: textRender },
      async execute(args: unknown, exec: ToolRunContext): Promise<string> {
        try {
          const { query, limit } = args as { query: string; limit?: number }
          const outcome = await deps.search(query, limit, exec.agent, exec.toolSet)
          deps.warm(outcome.matches.map(match => match.name), exec.agent)
          const payload: Record<string, unknown> = { matches: outcome.matches, mode: outcome.mode }
          if (outcome.hint !== undefined) payload.hint = outcome.hint
          return JSON.stringify(payload)
        } catch (error) {
          return JSON.stringify({ error: safeErrorMessage(error, 'tool-search-failed'), code: safeDiagnostic(error, 'tool-search-failed').code })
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
      async execute(args: unknown, exec: ToolRunContext): Promise<string> {
        try {
          const { name } = args as { name: string }
          const schema = deps.describe(name, exec.agent, exec.toolSet)
          if (schema === undefined) return JSON.stringify({ error: 'unknown tool' })
          deps.warm([name], exec.agent)
          return JSON.stringify(schema)
        } catch (error) {
          return JSON.stringify({ error: safeErrorMessage(error, 'tool-describe-failed'), code: safeDiagnostic(error, 'tool-describe-failed').code })
        }
      },
    })),
  ]
  return () => { for (const dispose of disposers) dispose() }
}
