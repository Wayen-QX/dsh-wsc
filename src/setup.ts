import type { Context } from '@deepseek-ai/cordis'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { SkillRegistry } from '@deepseek-ai/dsh-skill'
import type { ToolSearchEngine } from './engine.ts'
import { registerWscTool } from './catalog.ts'
import { SafeRuntimeError, safeDiagnostic, safeErrorMessage } from './safe-error.ts'
import type { PreloadConfig, RerankMatcherConfig, RuntimeScope, ToolGroupSpec, UpdateConfigInput } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    skills: SkillRegistry
  }
}

/** The setup/management tool names; the search bridge never replaces them. */
export const MANAGEMENT_NAMES = ['tool_slimmer_catalog', 'tool_slimmer_update_config'] as const

function textRender(_args: unknown, value: unknown): { type: 'text'; text: string }[] {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }]
}

/** Shape-validate the update input before it reaches the engine. */
function validateUpdateInput(input: Record<string, unknown>): UpdateConfigInput {
  let scope: RuntimeScope | undefined
  let groups: ToolGroupSpec[] | undefined
  let matcher: RerankMatcherConfig | undefined
  let preload: PreloadConfig | undefined
  let core: string[] | undefined
  if (input.scope !== undefined) {
    if (input.scope !== 'user' && input.scope !== 'project') {
      throw new Error('"scope" must be "user" or "project"')
    }
    scope = input.scope
  }
  if (input.groups !== undefined) {
    if (!Array.isArray(input.groups)) throw new Error('"groups" must be an array')
    groups = input.groups.map(group => {
      if (group === null || typeof group !== 'object' || Array.isArray(group)) {
        throw new Error('each group must be an object with a "name"')
      }
      const record = group as Record<string, unknown>
      if (typeof record.name !== 'string' || record.name === '') throw new Error('each group needs a non-empty string "name"')
      const tools = arrayOfStrings(record.tools, 'tools')
      const prefixes = arrayOfStrings(record.prefixes, 'prefixes')
      return {
        name: record.name,
        ...tools !== undefined ? { tools } : {},
        ...prefixes !== undefined ? { prefixes } : {},
      }
    })
  }
  if (input.matcher !== undefined) {
    if (input.matcher === null || typeof input.matcher !== 'object' || Array.isArray(input.matcher)) {
      throw new Error('"matcher" must be an object with endpoint, apiKey, and model')
    }
    const record = input.matcher as Record<string, unknown>
    for (const key of ['endpoint', 'apiKey', 'model'] as const) {
      if (typeof record[key] !== 'string' || record[key] === '') {
        throw new Error(`matcher "${key}" must be a non-empty string`)
      }
    }
    const topN = record.topN
    if (topN !== undefined && (typeof topN !== 'number' || !Number.isInteger(topN) || topN <= 0)) {
      throw new Error('matcher "topN" must be a positive integer')
    }
    matcher = {
      endpoint: record.endpoint as string,
      apiKey: record.apiKey as string,
      model: record.model as string,
      ...topN !== undefined ? { topN } : {},
    }
  }
  if (input.preload !== undefined) {
    if (input.preload === null || typeof input.preload !== 'object' || Array.isArray(input.preload)) {
      throw new Error('"preload" must be an object with "enabled" and "topK"')
    }
    const record = input.preload as Record<string, unknown>
    if (typeof record.enabled !== 'boolean') throw new Error('preload "enabled" must be a boolean')
    if (typeof record.topK !== 'number' || !Number.isInteger(record.topK) || record.topK <= 0) {
      throw new Error('preload "topK" must be a positive integer')
    }
    preload = { enabled: record.enabled, topK: record.topK }
  }
  if (input.core !== undefined) {
    core = arrayOfStrings(input.core, 'core')
  }
  return {
    ...scope !== undefined ? { scope } : {},
    ...groups !== undefined ? { groups } : {},
    ...matcher !== undefined ? { matcher } : {},
    ...preload !== undefined ? { preload } : {},
    ...core !== undefined ? { core } : {},
  }
}

function arrayOfStrings(value: unknown, where: string): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new Error(`"${where}" must be an array of strings`)
  }
  return value as string[]
}

/**
 * Register the setup/management tools the bundled skill drives: a catalog
 * reader and a config writer.
 * @param ctx - the plugin context.
 * @param engine - the engine backing catalog reads and config writes.
 * @returns the combined disposer for both registrations.
 */
export function registerManagementTools(ctx: Context, engine: ToolSearchEngine): () => void {
  const disposers = [
    registerWscTool(ctx, defineTool({
      name: 'tool_slimmer_catalog',
      description: 'List the full tool registry catalog (every tool, visible or deferred). Use this to plan tool groups with the user. The model-visible set may be smaller when the bridge is active.',
      parameters: {},
      output: { schema: { type: 'string' }, render: textRender },
      async execute(_args: unknown, exec: ToolRunContext): Promise<string> {
        try {
          return JSON.stringify(await engine.catalogView(exec.agent))
        } catch (error) {
          return JSON.stringify({ error: safeErrorMessage(error, 'tool-catalog-failed'), code: safeDiagnostic(error, 'tool-catalog-failed').code })
        }
      },
    })),
    registerWscTool(ctx, defineTool({
      name: 'tool_slimmer_update_config',
      description: 'Validate and persist dsh-wsc configuration (groups, rerank matcher, optional preload, extra core tools) to the user or project config file.',
      parameters: {
        scope: { type: 'string', enum: ['user', 'project'] },
        groups: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: true,
            properties: {
              name: { type: 'string' },
              tools: { type: 'array', items: { type: 'string' } },
              prefixes: { type: 'array', items: { type: 'string' } },
            },
          },
        },
        matcher: {
          type: 'object',
          additionalProperties: true,
          properties: {
            endpoint: { type: 'string' },
            apiKey: { type: 'string' },
            model: { type: 'string' },
            topN: { type: 'integer' },
          },
        },
        preload: {
          type: 'object',
          additionalProperties: true,
          properties: {
            enabled: { type: 'boolean' },
            topK: { type: 'integer' },
          },
        },
        core: { type: 'array', items: { type: 'string' } },
      },
      output: { schema: { type: 'string' }, render: textRender },
      async execute(args: unknown, exec: ToolRunContext): Promise<string> {
        try {
          let input: UpdateConfigInput
          try {
            input = validateUpdateInput((args ?? {}) as Record<string, unknown>)
          } catch {
            throw new SafeRuntimeError('invalid-update')
          }
          return JSON.stringify(await engine.updateConfig(input, exec.agent))
        } catch (error) {
          return JSON.stringify({ error: safeErrorMessage(error, 'config-write-failed'), code: safeDiagnostic(error, 'config-write-failed').code })
        }
      },
    })),
  ]
  return () => { for (const dispose of disposers) dispose() }
}

/** The bundled onboarding skill body (registered at plugin load). */
export const SETUP_SKILL_CONTENT = `# dsh-wsc-setup

Configure the dsh-wsc plugin: group tools conversationally, configure the rerank matcher, and optionally enable per-session preload.

## When to use
- The user asks to group tools, set up tool search, configure the rerank model, enable preload, or change where the tool-search config lives.
- \`tool_search\` reports "no rerank matcher configured" or "fell back to keyword matching" and the user wants semantic ranking.

## Workflow
In strict PTC, setup tools may be deferred; use \`tool_search\` to discover them before calling them directly.
1. Call \`tool_slimmer_catalog\` to read the current tool registry catalog (names, descriptions, and existing groups). It lists EVERY tool — the model-visible set may be smaller when the bridge is active.
2. Propose a grouping in the conversation: group tools by domain (git, web, mcp-*, media, data, ...), using exact tool names or shared name prefixes. Keep the number of groups small (5-12). Explicit tools entries must not repeat across groups; overlapping prefixes retain declaration-order first-match behavior (an earlier prefix can win over a later exact-name entry). Grouping is neither exposure policy nor verified source attribution.
3. Present the proposal and ask the user to confirm or adjust. Iterate until the user accepts.
4. Ask whether the config should be global (user-level) or per-project. Non-sensitive project settings use \`.dsh/dsh-wsc.json\`. BREAKING: a final project candidate containing matcher.apiKey is rejected before writing, including implicit copies from current settings. Keep the apiKey schema field; never silently remove it, replace it with an empty placeholder, switch scope, or migrate credentials. Existing user and legacy project reads remain compatible; historical keys are not automatically cleaned up.
5. ALWAYS explain and offer the rerank matcher before writing the config: \`tool_search\` ranks with it, and it is required for preload. Describe what it is — an OpenAI-compatible \`/v1/rerank\` endpoint (for example DashScope compatible-mode with \`qwen3-reranker\`) — and explain the existing \`endpoint\`, \`apiKey\`, and \`model\` fields. Do not ask the user to paste real keys into chat; let them configure credentials privately in the compatible user-level configuration. Project candidates containing a key are rejected, not rewritten. If they cannot configure one now, proceed without it: \`tool_search\` then uses the built-in keyword fallback (exact-name and token matches), which works but ranks less well.
6. Explain optional semantic preload before enabling it. It stays inactive without a matcher. Eligible preload sends the last available user text block; explicit search sends query plus tool names/descriptions/groups to the configured HTTP service. Obtain the user's configuration choice without printing credentials. Report safe diagnostics; preloadEnabled records intent, not active execution.
7. Write the confirmed configuration with \`tool_slimmer_update_config\` (groups, optional matcher, optional preload), then confirm the written path and the returned summary with the user. Mention that discovered tools are considered at the next safe step, not authorized or executed by warming. Native and strict PTC both use Agent-scope on-demand restrictions: Native is controlled by the static \`nativeOnDemand\` setting (default on) and strict PTC by \`strictPtcOnDemand\`; tools registered directly in an Agent's own scope remain visible. Do not claim runtime per-workspace Skill hiding/filtering or plugin/MCP server disabling. The Web panel writes Profile policy or the selected workspace's own tool-policy override, edits workspace Session defaults, and manages Skill files; Skill file changes can wait for the Host directory watcher and apply to new Sessions rather than the current one.`

/**
 * Register the bundled onboarding skill so the model can run conversational
 * grouping and matcher setup on request.
 * @param ctx - the plugin context.
 * @returns the skill registration disposer.
 */
export function registerSetupSkill(ctx: Context): () => void {
  return ctx.skills.register({
    name: 'dsh-wsc-setup',
    description: 'Configure dsh-wsc: group tools conversationally, configure the rerank matcher, optional preload.',
    content: SETUP_SKILL_CONTENT,
    source: 'bundled',
  })
}
