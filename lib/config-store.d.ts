import { type ConfigLayer } from './layers.ts';
import type { ProfileConfig, SkillTagEntry, WorkspaceOverride } from './workspace-config.ts';
import { workspaceConfigDomain, type EffectiveToolPolicy } from './workspace-config.ts';
/** A stale write must never replace a newer Profile or Workspace revision. */
export declare class ConfigRevisionConflict extends Error {
    readonly scope: 'profile' | 'workspace';
    readonly expectedRevision: number;
    readonly actualRevision: number;
    readonly workspaceId?: string | undefined;
    readonly code = "revision-conflict";
    constructor(scope: 'profile' | 'workspace', expectedRevision: number, actualRevision: number, workspaceId?: string | undefined);
}
/** Invalid revision transitions are rejected before reaching the durable domain. */
export declare class InvalidConfigRevision extends Error {
    readonly code = "invalid-revision";
    constructor(message: string);
}
export interface WorkspaceConfigDomainHandle {
    readonly global: {
        get(): ProfileConfig;
        set(value: ProfileConfig): Promise<void>;
    };
    table(name: 'workspace_overrides'): {
        get(key: string): WorkspaceOverride | undefined;
        put(key: string, value: WorkspaceOverride): Promise<void>;
        delete(key: string): Promise<boolean>;
        entries(): IterableIterator<[string, WorkspaceOverride]>;
    };
    table(name: 'skill_tags'): {
        get(key: string): SkillTagEntry | undefined;
        put(key: string, value: SkillTagEntry): Promise<void>;
        delete(key: string): Promise<boolean>;
        entries(): IterableIterator<[string, SkillTagEntry]>;
    };
    close(): Promise<void>;
}
export interface StorageDomainLike {
    open(spec: typeof workspaceConfigDomain): Promise<WorkspaceConfigDomainHandle>;
}
/**
 * Profile/Workspace configuration facade. It owns no policy merging logic
 * beyond revision-safe persistence; callers use the pure resolvers in
 * workspace-config.ts for effective values.
 */
export declare class WorkspaceConfigStore {
    private readonly domain;
    private readonly workspaces;
    private readonly skillTagTable;
    constructor(domain: WorkspaceConfigDomainHandle);
    profile(): ProfileConfig;
    workspace(workspaceId: string): WorkspaceOverride | undefined;
    listWorkspaces(): WorkspaceOverride[];
    saveProfile(next: ProfileConfig, expectedRevision: number): Promise<ProfileConfig>;
    saveWorkspace(next: WorkspaceOverride, expectedRevision: number): Promise<WorkspaceOverride>;
    deleteWorkspace(workspaceId: string, expectedRevision: number): Promise<boolean>;
    /** Tags for one exact skill identity; an absent skill reveals no tags to callers. */
    skillTags(key: string): readonly string[];
    /** Every stored tag entry, including stale keys whose skill is currently absent. */
    allSkillTags(): ReadonlyMap<string, readonly string[]>;
    /** Replace one skill's tags with last-write-wins semantics; no policy revision advances. */
    saveSkillTags(key: string, tags: readonly string[]): Promise<readonly string[]>;
    close(): Promise<void>;
}
/** One registered workspace directory, as the Host registry exposes it. */
export interface WorkspaceDirectoryEntry {
    readonly id: string;
    readonly path: string;
    readonly title: string;
}
export interface WorkspaceRegistryLike {
    /** Exact canonical-directory lookup; the Host implementation canonicalizes the path. */
    resolveByPath(path: string): Promise<{
        readonly id: string;
        readonly path?: string;
        readonly title?: string;
    } | undefined>;
    /** Every registered workspace; omitted in minimal stubs that only support exact lookup. */
    list?(): readonly WorkspaceDirectoryEntry[];
}
export interface AgentWorkspaceLike {
    readonly session?: {
        readonly header?: {
            readonly cwd?: string;
        };
    };
}
/** Layers for a directory with no workspace scope at all. */
export declare function profileOnlyLayers(): ConfigLayer[];
/**
 * Build the layer chain for one session directory.
 *
 * An exact registered lookup canonicalizes the path first; when only an
 * ancestor owns the directory, the raw cwd is used so the prefix chain can
 * still be built. An unavailable registry or a failed canonicalization leaves
 * the Profile and the default only, so a temporary failure never changes the
 * effective policy or blocks a model step.
 * @param registry - Host workspace registry, when available.
 * @param cwd - session working directory.
 * @returns ordered layers, deepest workspace first.
 */
export declare function workspaceLayersForPath(registry: WorkspaceRegistryLike | undefined, cwd: string): Promise<ConfigLayer[]>;
/** Reads effective resident policies without mutating the durable store. */
export declare class StoredWorkspacePolicyProvider {
    private readonly store;
    private readonly workspaceRegistry?;
    constructor(store: WorkspaceConfigStore, workspaceRegistry?: WorkspaceRegistryLike | undefined);
    resolve(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<EffectiveToolPolicy[]>;
    residentNames(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<string[]>;
    /**
     * Build the layer chain for one Agent from its workspace directory.
     *
     * The exact registered lookup canonicalizes the path first; when the
     * directory is only owned by an ancestor workspace, the raw cwd is used so
     * the prefix chain can still be built. An unavailable registry or a failed
     * canonicalization leaves the Profile and the default only, so a temporary
     * failure never changes the effective policy or blocks a model step.
     * @param agent - Agent whose current directory is resolved.
     * @returns ordered layers, deepest workspace first.
     */
    private layersFor;
}
/** Open the versioned domain through the Host storage service. */
export declare function openWorkspaceConfigStore(storageDomain: StorageDomainLike): Promise<WorkspaceConfigStore>;
/** Create an isolated in-memory domain handle for unit tests and offline adapters. */
export declare function createMemoryWorkspaceConfigDomain(): WorkspaceConfigDomainHandle;
//# sourceMappingURL=config-store.d.ts.map