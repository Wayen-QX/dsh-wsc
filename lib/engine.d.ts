import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolSchema } from '@deepseek-ai/dsh-llm';
import type { PromptPresentation } from '@deepseek-ai/dsh-system-prompt';
import type { ResolvedToolSet } from '@deepseek-ai/dsh-tools';
import { RuntimeConfigStore } from './config.ts';
import type { CatalogSource, SearchOutcome, ToolSearchConfig } from './types.ts';
import type { AgentWorkspaceLike } from './config-store.ts';
type AssemblySurface = PromptPresentation & {
    tools?: ToolSchema[];
};
export interface WorkspacePolicyProvider {
    residentNames(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<readonly string[]>;
}
export declare class ToolSearchEngine {
    private readonly ctx;
    private readonly config;
    private readonly store;
    private readonly workspacePolicy?;
    private readonly sourceOf?;
    /** Session id → tool name → last-use sequence (warm set, LRU-bounded). */
    private readonly warm;
    /** Auto mode follows the executor selected for the exact admitted step. */
    private readonly onDemandSteps;
    /** Sessions whose preload already ran. */
    private readonly preloadedSessions;
    /** One warning per Session, effective config object and reason. */
    private readonly preloadWarnings;
    private warmSeq;
    constructor(ctx: Context, config: ToolSearchConfig, store: RuntimeConfigStore, workspacePolicy?: WorkspacePolicyProvider | undefined, sourceOf?: ((toolName: string) => CatalogSource | undefined) | undefined);
    /**
     * Transform one settled assembly: replace `assembly.tools` with the eager
     * core, bridge tools, and warm tools, re-render the `tools:sdk` declarations
     * for that same surface, and append the tiered manifest as a runtime context
     * (sections may be clobbered by a complete prompt; contexts survive). A strict
     * `ptc` scope keeps its collapsed tool table — the `run_code` transport — and
     * is slimmed through the SDK section instead. Tier 0 returns the assembly
     * untouched. Idempotent: the catalog is re-read from the registry on every
     * call.
     * @param assembly - the settled assembly from the waterfall chain.
     * @param scope - the calling agent (or undefined for the global view).
     * @returns the transformed assembly.
     */
    assemble(assembly: AssemblySurface, scope: object | undefined, toolSet?: ResolvedToolSet): Promise<AssemblySurface>;
    /**
     * Search the deferred catalog. Uses the configured rerank matcher when
     * present; falls back to keyword matching when absent or on rerank failure,
     * so `tool_search` never dead-ends. Record matches in the Session warm set.
     * @param query - the model's search query.
     * @param limit - requested result count (clamped to config bounds).
     * @param scope - the calling agent.
     * @param toolSet - the host's admitted tool set, when called inside a step.
     * @returns matches plus the ranking mode used.
     */
    search(query: string, limit: number | undefined, scope: object | undefined, toolSet?: ResolvedToolSet): Promise<SearchOutcome>;
    /**
     * Resolve the full schema of one catalog tool and warm it into the session.
     * @param name - the tool name.
     * @param scope - the calling agent.
     * @param toolSet - the host's admitted tool set, when called inside a step.
     * @returns the model-facing schema fields, or `undefined` when unknown or not admitted.
     */
    describe(name: string, scope: object | undefined, toolSet?: ResolvedToolSet): {
        name: string;
        description: string;
        parameters: ToolSchema['parameters'];
    } | undefined;
    /**
     * Add tools to a session's warm set, LRU-bounded by `maxWarmTools`. Strict PTC
     * uses this state for observation only, never for declaration changes.
     * @param agent - the owning agent (warmth is per session).
     * @param names - tool names to warm.
     */
    warmTools(agent: Agent | undefined, names: readonly string[]): void;
    /** The names of a session's warm tools, in warm order (oldest first). */
    warmNamesFor(agent: Agent | undefined): readonly string[];
    private strictForStep;
    private eagerNames;
    private warnPreload;
    private preloadNames;
}
export {};
//# sourceMappingURL=engine.d.ts.map