import { Service, type Context } from '@deepseek-ai/cordis';
import type { ProfileToolCatalogRow } from './catalog.ts';
import { type WorkspaceConfigStore } from './config-store.ts';
import type { AgentPresetsLike, LiveAgentLike, SkillHomeRoots, SkillRegistryLike, SkillSessionContext } from './skill-inventory.ts';
import { type CatalogSourceKind } from './types.ts';
import { type ProfileConfig, type ToolExposure, type WorkspaceOverride } from './workspace-config.ts';
/** One registered workspace directory, as the Host registry exposes it. */
export interface WorkspaceDirectoryEntry {
    readonly id: string;
    readonly path: string;
    readonly title: string;
}
/** Host-owned workspace registry face used to resolve scopes and ancestry. */
export interface WorkspaceDirectoryLike {
    get(id: string): WorkspaceDirectoryEntry | undefined;
    list(): readonly WorkspaceDirectoryEntry[];
}
export interface DshWscGatewayConfig {
    readonly catalog: () => readonly ProfileToolCatalogRow[];
    readonly store: () => Promise<WorkspaceConfigStore | undefined>;
    /** Return undefined only when the requested Session does not exist. */
    readonly sessionState?: (sessionId: string, signal: AbortSignal) => Promise<WscSessionState | undefined>;
    /** Optional workspace directory; without it only the Profile scope is served. */
    readonly workspaces?: () => WorkspaceDirectoryLike | undefined;
    /** Host Profile-level new-session defaults, used as the Profile layer. */
    readonly hostDefaults?: () => HostSessionDefaults | undefined;
    /** Host skill registry; defaults to `ctx.skills`. */
    readonly skills?: () => SkillRegistryLike | undefined;
    /** Live Agents whose scopes join the inventory; defaults to `ctx.agents.list()`. */
    readonly liveAgents?: () => readonly LiveAgentLike[];
    /** Host Agent Preset registry for standing-scope fallback. */
    readonly agentPresets?: () => AgentPresetsLike | undefined;
    /** Resolved user-level skill roots; defaults to `$DSH_HOME` / `$DSH_AGENTS_HOME`. */
    readonly homeRoots?: () => SkillHomeRoots;
    /** Resolve one Session's durable cwd for explicit workspace attribution. */
    readonly sessionContext?: (sessionId: string, signal: AbortSignal) => Promise<SkillSessionContext | undefined>;
    /** Host default Agent Preset id, used when no workspace layer selects one. */
    readonly hostDefaultPreset?: () => string | undefined;
}
/** Host Profile-level defaults surfaced as the Profile layer. */
export interface HostSessionDefaults {
    readonly model?: {
        readonly provider: string;
        readonly model: string;
        readonly reasoningEffort?: string;
    };
    readonly permissionMode?: string;
    readonly agentPreset?: string;
}
export declare const wscRpcPath = "/api/dsh-wsc";
/** Client-facing layer label for one effective value. */
export type WscLayerView = {
    readonly kind: 'workspace';
    readonly workspaceId: string;
    readonly title: string;
} | {
    readonly kind: 'profile';
} | {
    readonly kind: 'default';
};
/** Scope a panel currently edits: the Profile, or one registered workspace. */
export type WscScope = {
    readonly kind: 'profile';
} | {
    readonly kind: 'workspace';
    readonly workspaceId: string;
    readonly title: string;
    readonly revision: number;
    readonly chain: readonly {
        readonly workspaceId: string;
        readonly title: string;
    }[];
};
export interface WscToolRow extends ProfileToolCatalogRow {
    readonly sourceBlockId: string;
    readonly loadState: 'unavailable';
    readonly exposure: ToolExposure;
    readonly sourceLayer: 'workspace' | 'profile' | 'default';
    readonly explicit: boolean;
    readonly layer: WscLayerView;
}
export interface WscSourceBlock {
    readonly id: string;
    readonly kind: CatalogSourceKind;
    readonly label?: string;
    readonly names: readonly string[];
    readonly exposure: ToolExposure | 'mixed';
}
export interface WscSessionState {
    readonly sessionId: string;
    /** The most recent persisted request header, never a speculative next request. */
    readonly request: {
        readonly status: 'observed' | 'not-sent';
        readonly directNames: readonly string[];
        readonly asOfSeq: number;
    };
    /** WSC's current-process warm set, unavailable for cold or restored Sessions. */
    readonly warm: {
        readonly status: 'observed' | 'unavailable';
        readonly names: readonly string[];
    };
    /** PTC SDK declarations have no structured durable Session field. */
    readonly sdk: {
        readonly status: 'unavailable';
    };
}
/** One default value and the layer that supplied it. */
export interface WscDefaultView<T> {
    readonly value: T;
    readonly layer: WscLayerView;
}
/** Effective new-session defaults for a workspace scope. */
export interface WscDefaultsView {
    readonly model?: WscDefaultView<{
        readonly provider: string;
        readonly model: string;
        readonly reasoningEffort?: string;
    }>;
    readonly reasoningEffort?: WscDefaultView<string>;
    readonly permissionMode?: WscDefaultView<string>;
    readonly agentPreset?: WscDefaultView<string>;
}
export interface WscSnapshot {
    readonly session?: WscSessionState;
    readonly scope: WscScope;
    readonly profile: ProfileConfig;
    readonly workspace: WorkspaceOverride | null;
    readonly defaults?: WscDefaultsView;
    readonly tools: readonly WscToolRow[];
    readonly sourceBlocks: readonly WscSourceBlock[];
    readonly skills: readonly {
        readonly name: string;
        readonly description: string;
        readonly source: string;
        readonly modelInvocable: boolean;
        readonly userInvocable: boolean;
    }[];
    readonly diagnostics: readonly {
        readonly tool: string;
        readonly source: string;
        readonly scope: string;
        readonly reason: string;
        readonly status: 'conflict';
        readonly observedAt: string;
    }[];
}
export declare class DshWscGateway extends Service {
    private readonly config;
    private writes;
    private readonly skillManager;
    constructor(ctx: Context, config: DshWscGatewayConfig);
    protected [Service.init](): void;
    handleRequest(request: Request): Promise<Response>;
    /** Bound one skill RPC response before it becomes a buffered JSON body. */
    private skillResponse;
    /** Read-only skill RPCs: catalog, tree, file text, and zip export. */
    private handleSkillRead;
    /** Mutating skill RPCs run through the same serialized queue as policy writes. */
    private handleSkillMutation;
    /** The Host workspace registry, when this composition exposes it. */
    private workspaceDirectory;
    /** Resolve one registered workspace directory, when the Host exposes the registry. */
    private resolveWorkspace;
    /** Write one workspace's new-session defaults; `unset` falls back to the upper layer. */
    private writeWorkspaceDefaults;
    /** Write a Profile-scoped policy change. */
    private writeProfile;
    /** Write one workspace's own override; `follow` deletes the key instead of storing a value. */
    private writeWorkspace;
    /** Reject a batch whose displayed membership changed since the client read it. */
    private sourceBlockMembership;
    private snapshot;
    /** Resolve the effective new-session defaults for a workspace scope. */
    private defaultsView;
    private saveToolPolicies;
    private readSkills;
}
//# sourceMappingURL=gateway.d.ts.map