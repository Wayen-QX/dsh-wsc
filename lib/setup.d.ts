import type { Context } from '@deepseek-ai/cordis';
import type { SkillRegistry } from '@deepseek-ai/dsh-skill';
import type { ToolSearchEngine } from './engine.ts';
declare module '@deepseek-ai/cordis' {
    interface Context {
        skills: SkillRegistry;
    }
}
/** The setup/management tool names; the search bridge never replaces them. */
export declare const MANAGEMENT_NAMES: readonly ["tool_slimmer_catalog", "tool_slimmer_update_config"];
/**
 * Register the setup/management tools the bundled skill drives: a catalog
 * reader and a config writer.
 * @param ctx - the plugin context.
 * @param engine - the engine backing catalog reads and config writes.
 * @returns the combined disposer for both registrations.
 */
export declare function registerManagementTools(ctx: Context, engine: ToolSearchEngine): () => void;
/** The bundled onboarding skill body (registered at plugin load). */
export declare const SETUP_SKILL_CONTENT = "# dsh-wsc-setup\n\nConfigure the dsh-wsc plugin: group tools conversationally, configure the rerank matcher, and optionally enable per-session preload.\n\n## When to use\n- The user asks to group tools, set up tool search, configure the rerank model, enable preload, or change where the tool-search config lives.\n- `tool_search` reports \"no rerank matcher configured\" or \"fell back to keyword matching\" and the user wants semantic ranking.\n\n## Workflow\nIn strict PTC, setup tools may be deferred; use `tool_search` to discover them before calling them directly.\n1. Call `tool_slimmer_catalog` to read the current tool registry catalog (names, descriptions, and existing groups). It lists EVERY tool \u2014 the model-visible set may be smaller when the bridge is active.\n2. Propose a grouping in the conversation: group tools by domain (git, web, mcp-*, media, data, ...), using exact tool names or shared name prefixes. Keep the number of groups small (5-12). Explicit tools entries must not repeat across groups; overlapping prefixes retain declaration-order first-match behavior (an earlier prefix can win over a later exact-name entry). Grouping is neither exposure policy nor verified source attribution.\n3. Present the proposal and ask the user to confirm or adjust. Iterate until the user accepts.\n4. Ask whether the config should be global (user-level) or per-project. Non-sensitive project settings use `.dsh/dsh-wsc.json`. BREAKING: a final project candidate containing matcher.apiKey is rejected before writing, including implicit copies from current settings. Keep the apiKey schema field; never silently remove it, replace it with an empty placeholder, switch scope, or migrate credentials. Existing user and legacy project reads remain compatible; historical keys are not automatically cleaned up.\n5. ALWAYS explain and offer the rerank matcher before writing the config: `tool_search` ranks with it, and it is required for preload. Describe what it is \u2014 an OpenAI-compatible `/v1/rerank` endpoint (for example DashScope compatible-mode with `qwen3-reranker`) \u2014 and explain the existing `endpoint`, `apiKey`, and `model` fields. Do not ask the user to paste real keys into chat; let them configure credentials privately in the compatible user-level configuration. Project candidates containing a key are rejected, not rewritten. If they cannot configure one now, proceed without it: `tool_search` then uses the built-in keyword fallback (exact-name and token matches), which works but ranks less well.\n6. Explain optional semantic preload before enabling it. It stays inactive without a matcher and is skipped in strict PTC even when configured. Non-strict eligible preload sends the last available user text block; explicit search sends query plus tool names/descriptions/groups to the configured HTTP service. Obtain the user's configuration choice without printing credentials. Report safe diagnostics; preloadEnabled records intent, not active execution.\n7. Write the confirmed configuration with `tool_slimmer_update_config` (groups, optional matcher, optional preload), then confirm the written path and the returned summary with the user. Mention that discovered tools are considered at the next safe step, not authorized or executed by warming. Do not claim runtime per-workspace Skill hiding/filtering, Native on-demand exposure, or plugin/MCP server disabling. The Web panel writes Profile policy or the selected workspace's own tool-policy override, edits workspace Session defaults, and manages Skill files; Skill file changes can wait for the Host directory watcher and apply to new Sessions rather than the current one.";
/**
 * Register the bundled onboarding skill so the model can run conversational
 * grouping and matcher setup on request.
 * @param ctx - the plugin context.
 * @returns the skill registration disposer.
 */
export declare function registerSetupSkill(ctx: Context): () => void;
//# sourceMappingURL=setup.d.ts.map