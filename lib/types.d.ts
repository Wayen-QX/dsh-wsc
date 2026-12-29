import type { ToolSchema } from '@deepseek-ai/dsh-llm';
/** Where the runtime config file lives: user-global or per-project. */
export type RuntimeScope = 'user' | 'project';
/** Which runtime config file the engine reads; `auto` prefers the project file. */
export type ConfigScope = RuntimeScope | 'auto';
/** When the bridge activates: `auto` gates on catalog size. */
export type EnableMode = 'auto' | 'on' | 'off';
/** Rerank matcher (OpenAI-compatible `/v1/rerank` shape). The only matcher type. */
export interface RerankMatcherConfig {
    readonly endpoint: string;
    readonly apiKey: string;
    readonly model: string;
    readonly topN?: number;
}
/** Optional session-start semantic preload; requires a configured matcher. */
export interface PreloadConfig {
    readonly enabled: boolean;
    readonly topK: number;
}
/** The runtime `dsh-wsc.json` file maintained by the user. */
export interface RuntimeFileConfig {
    readonly version?: number;
    readonly matcher?: RerankMatcherConfig;
    readonly preload?: PreloadConfig;
    readonly core?: readonly string[];
    readonly scope?: RuntimeScope;
}
/** Static engine tuning from cordis.yml (restart to change). */
export interface ToolSearchConfig {
    enabled: EnableMode;
    /** Auto applies to strict PTC steps only; true requires PTC and a WSC-owned bridge. */
    strictPtcOnDemand?: boolean | 'auto';
    thresholdPct: number;
    listingMaxTokens: number;
    contextWindow: number;
    searchDefaultLimit: number;
    maxSearchLimit: number;
    minCatalogSize: number;
    configScope: ConfigScope;
    core: string[];
    matcherTimeoutMs: number;
    maxWarmTools: number;
    /** Where tool-source attribution comes from: observed registration, or off. */
    sourceAttribution?: 'auto' | 'off';
}
/** How a search was ranked: the configured rerank model, or the keyword fallback. */
export type SearchMode = 'rerank' | 'keyword';
/** One search result plus its ranking mode and any guidance. */
export interface SearchOutcome {
    readonly matches: readonly SearchMatch[];
    readonly mode: SearchMode;
    readonly hint?: string;
}
/** Source attribution confidence is explicit; unknown never means guessed. */
export type CatalogSourceKind = 'host' | 'plugin' | 'mcp' | 'unknown';
export type CatalogSourceConfidence = 'verified' | 'unknown';
export interface CatalogSource {
    readonly kind: CatalogSourceKind;
    readonly id?: string;
    readonly label?: string;
    readonly confidence: CatalogSourceConfidence;
    readonly reason?: string;
}
export declare const UNKNOWN_CATALOG_SOURCE: CatalogSource;
/** One catalog row: schema fields and source attribution. */
export interface CatalogEntry {
    readonly name: string;
    readonly description: string;
    readonly parameters: ToolSchema['parameters'];
    readonly source?: CatalogSource;
}
/** One rerank result projected back onto its catalog entry. */
export interface SearchMatch {
    readonly name: string;
    readonly description: string;
    readonly score: number;
    readonly source?: CatalogSource;
}
//# sourceMappingURL=types.d.ts.map