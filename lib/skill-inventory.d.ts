import type { WorkspaceConfigStore } from './config-store.ts';
import { type SkillTier } from './skill-identity.ts';
/** One registered workspace directory, as the Host registry exposes it. */
export interface SkillWorkspaceEntry {
    readonly id: string;
    readonly path: string;
    readonly title: string;
}
/** Host workspace registry face used for current-workspace resolution. */
export interface SkillWorkspaceDirectory {
    get(id: string): SkillWorkspaceEntry | undefined;
    list(): readonly SkillWorkspaceEntry[];
}
/** Provider resource base shape copied into a management row. */
export type SkillResourceBase = {
    readonly kind: 'directory';
    readonly path: string;
} | {
    readonly kind: 'url';
    readonly url: string;
} | {
    readonly kind: 'opaque';
    readonly description: string;
};
/** One invocation-neutral registry summary. */
export interface SkillSummaryLike {
    readonly name: string;
    readonly description: string;
    readonly whenToUse?: string;
    readonly invocation: {
        readonly modelInvocable: boolean;
        readonly userInvocable: boolean;
    };
    readonly source: string;
    readonly provider: string;
    readonly path?: string;
    readonly resourceBase?: SkillResourceBase;
}
export interface SkillSnapshotLike {
    readonly skills: readonly SkillSummaryLike[];
    readonly complete: boolean;
}
/** The slice of `ctx.skills` the inventory depends on. */
export interface SkillRegistryLike {
    snapshot(options: {
        readonly scope?: object;
        readonly cwd?: string;
        readonly signal?: AbortSignal;
    }): Promise<SkillSnapshotLike>;
}
/** Live Agent shape used for scope selection; extra runtime fields are ignored. */
export interface LiveAgentLike {
    readonly id?: string;
    readonly ctx?: object;
    readonly session?: {
        readonly header?: {
            readonly cwd?: string;
            readonly agentPreset?: string;
        };
    };
}
/** Revision lease for one standing preset scope; release it after the read completes. */
export interface AgentPresetScopeLease {
    readonly key: object;
    readonly [Symbol.asyncDispose]?: () => PromiseLike<void>;
}
/** The slice of `ctx.agentPresets` used for standing-scope resolution. */
export interface AgentPresetsLike {
    /** Acquire the current scope of a standing preset; dispose the lease after reading. */
    acquireScope?(id: string): Promise<AgentPresetScopeLease>;
    readonly defaultId?: string;
    /** Committed preset selection of one Session, including a selection after creation. */
    presetForSession?: (session: unknown) => string | null;
    /** Preset currently composed for a live Agent context. */
    composedPreset?: (ctx: unknown) => string | undefined;
}
export interface SkillHomeRoots {
    readonly dshHome: string;
    readonly agentsHome: string;
}
export interface SkillSessionContext {
    readonly cwd?: string;
    readonly agentPreset?: string;
}
export interface SkillInventoryDeps {
    readonly skills?: () => SkillRegistryLike | undefined;
    readonly agents?: () => readonly LiveAgentLike[];
    readonly workspaces?: () => SkillWorkspaceDirectory | undefined;
    readonly presets?: () => AgentPresetsLike | undefined;
    readonly homeRoots: () => SkillHomeRoots;
    readonly sessionContext?: (sessionId: string, signal: AbortSignal) => Promise<SkillSessionContext | undefined>;
    readonly hostDefaultPreset?: () => string | undefined;
}
export interface SkillFailure {
    readonly scope: string;
    readonly message: string;
}
/** Wire row served to the management page. */
export interface SkillRow {
    readonly key: string;
    readonly name: string;
    readonly description: string;
    readonly whenToUse?: string;
    readonly tier: SkillTier;
    readonly source: string;
    readonly provider: string;
    readonly modelInvocable: boolean;
    readonly userInvocable: boolean;
    readonly workspaceId?: string;
    readonly workspaceTitle?: string;
    readonly preset?: string;
    readonly path?: string;
    /** Whether the skill body is a `SKILL.md` directory bundle or a flat `.md` file. */
    readonly fileMode: 'directory' | 'file';
    readonly resourceBase?: SkillResourceBase;
    readonly readOnly: boolean;
    readonly readOnlyReason?: 'system' | 'preset' | 'plugin' | 'provider';
    readonly disabled: boolean;
    readonly tags: readonly string[];
    readonly effective: boolean;
    readonly shadowedBy?: string;
    readonly scope: 'global' | 'agent' | 'workspace';
}
export interface SkillCatalog {
    readonly rows: readonly SkillRow[];
    readonly currentWorkspace?: {
        readonly id: string;
        readonly title: string;
        readonly path: string;
    };
    readonly effectiveKeys: readonly string[];
    readonly presetScope: 'live-agent' | 'standing-preset' | 'unavailable' | 'none';
    readonly complete: boolean;
    readonly failures: readonly SkillFailure[];
}
export interface SkillCatalogInput {
    readonly workspaceId?: string;
    readonly sessionId?: string;
    readonly signal: AbortSignal;
}
export declare const TIER_ORDER: readonly SkillTier[];
/** Providers whose bundled root is part of the deployment rather than a plugin. */
export declare const SYSTEM_BUNDLED_PROVIDERS: ReadonlySet<string>;
/** Classify one registry provider contribution into the five management tiers. */
export declare function tierForSkillSource(source: string, provider: string): SkillTier;
export declare function isPathInside(root: string, target: string): boolean;
/** Deepest registered workspace that owns one directory, by path segments. */
export declare function deepestWorkspaceForPath(workspaces: readonly SkillWorkspaceEntry[], targetPath: string): SkillWorkspaceEntry | undefined;
/**
 * Build the complete management catalog: filesystem roots, the registry's
 * global scope, live Agent scopes, and the current workspace's effective scope.
 * Every scope failure is isolated into `failures` so other rows survive.
 */
export declare function buildSkillCatalog(deps: SkillInventoryDeps, store: WorkspaceConfigStore, input: SkillCatalogInput): Promise<SkillCatalog>;
//# sourceMappingURL=skill-inventory.d.ts.map