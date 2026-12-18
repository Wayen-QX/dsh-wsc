import { buildWorkspaceLayers } from "./layers.js";
import { initialProfileConfig, resolveToolPolicies, workspaceConfigDomain } from "./workspace-config.js";
/** A stale write must never replace a newer Profile or Workspace revision. */
export class ConfigRevisionConflict extends Error {
    scope;
    expectedRevision;
    actualRevision;
    workspaceId;
    code = 'revision-conflict';
    constructor(scope, expectedRevision, actualRevision, workspaceId) {
        super(`${scope} configuration revision conflict: expected ${expectedRevision}, actual ${actualRevision}`);
        this.scope = scope;
        this.expectedRevision = expectedRevision;
        this.actualRevision = actualRevision;
        this.workspaceId = workspaceId;
        this.name = 'ConfigRevisionConflict';
    }
}
/** Invalid revision transitions are rejected before reaching the durable domain. */
export class InvalidConfigRevision extends Error {
    code = 'invalid-revision';
    constructor(message) {
        super(message);
        this.name = 'InvalidConfigRevision';
    }
}
/**
 * Profile/Workspace configuration facade. It owns no policy merging logic
 * beyond revision-safe persistence; callers use the pure resolvers in
 * workspace-config.ts for effective values.
 */
export class WorkspaceConfigStore {
    domain;
    workspaces;
    skillTagTable;
    constructor(domain) {
        this.domain = domain;
        this.workspaces = domain.table('workspace_overrides');
        this.skillTagTable = domain.table('skill_tags');
    }
    profile() {
        return this.domain.global.get();
    }
    workspace(workspaceId) {
        return this.workspaces.get(workspaceId);
    }
    listWorkspaces() {
        return [...this.workspaces.entries()].map(([, value]) => value);
    }
    async saveProfile(next, expectedRevision) {
        const current = this.profile();
        assertExpectedRevision('profile', expectedRevision, current.revision);
        assertNextRevision(next.revision, current.revision, 'profile');
        await this.domain.global.set(next);
        return next;
    }
    async saveWorkspace(next, expectedRevision) {
        const current = this.workspace(next.workspaceId);
        const actualRevision = current?.revision ?? 0;
        assertExpectedRevision('workspace', expectedRevision, actualRevision, next.workspaceId);
        assertNextRevision(next.revision, actualRevision, `workspace ${next.workspaceId}`);
        await this.workspaces.put(next.workspaceId, next);
        return next;
    }
    async deleteWorkspace(workspaceId, expectedRevision) {
        const current = this.workspace(workspaceId);
        const actualRevision = current?.revision ?? 0;
        assertExpectedRevision('workspace', expectedRevision, actualRevision, workspaceId);
        if (current === undefined)
            return false;
        return this.workspaces.delete(workspaceId);
    }
    /** Tags for one exact skill identity; an absent skill reveals no tags to callers. */
    skillTags(key) {
        return this.skillTagTable.get(key)?.tags ?? [];
    }
    /** Every stored tag entry, including stale keys whose skill is currently absent. */
    allSkillTags() {
        return new Map([...this.skillTagTable.entries()].map(([key, entry]) => [key, entry.tags]));
    }
    /** Replace one skill's tags with last-write-wins semantics; no policy revision advances. */
    async saveSkillTags(key, tags) {
        if (tags.length === 0) {
            await this.skillTagTable.delete(key);
            return [];
        }
        await this.skillTagTable.put(key, { schemaVersion: 1, tags: [...tags] });
        return [...tags];
    }
    async close() {
        await this.domain.close();
    }
}
/** Layers for a directory with no workspace scope at all. */
export function profileOnlyLayers() {
    return [{ kind: 'profile' }, { kind: 'default' }];
}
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
export async function workspaceLayersForPath(registry, cwd) {
    if (registry === undefined)
        return profileOnlyLayers();
    try {
        const exact = await registry.resolveByPath(cwd);
        const listed = registry.list?.();
        if (listed !== undefined) {
            const sources = listed.map(workspace => ({ id: workspace.id, path: workspace.path, title: workspace.title }));
            return buildWorkspaceLayers(exact?.path ?? cwd, sources);
        }
        if (exact === undefined)
            return profileOnlyLayers();
        const path = exact.path ?? cwd;
        return buildWorkspaceLayers(path, [{ id: exact.id, path, title: exact.title ?? path }]);
    }
    catch {
        return profileOnlyLayers();
    }
}
/** Reads effective resident policies without mutating the durable store. */
export class StoredWorkspacePolicyProvider {
    store;
    workspaceRegistry;
    constructor(store, workspaceRegistry) {
        this.store = store;
        this.workspaceRegistry = workspaceRegistry;
    }
    async resolve(agent, names) {
        const profile = this.store.profile();
        const layers = await this.layersFor(agent);
        return resolveToolPolicies(names, layers, workspaceId => this.store.workspace(workspaceId), profile);
    }
    async residentNames(agent, names) {
        const policies = await this.resolve(agent, names);
        return policies.filter(policy => policy.exposure === 'resident').map(policy => policy.name);
    }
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
    async layersFor(agent) {
        const cwd = agent?.session?.header?.cwd;
        if (cwd === undefined)
            return profileOnlyLayers();
        return workspaceLayersForPath(this.workspaceRegistry, cwd);
    }
}
/** Open the versioned domain through the Host storage service. */
export async function openWorkspaceConfigStore(storageDomain) {
    return new WorkspaceConfigStore(await storageDomain.open(workspaceConfigDomain));
}
/** Create an isolated in-memory domain handle for unit tests and offline adapters. */
export function createMemoryWorkspaceConfigDomain() {
    let profile = structuredClone(initialProfileConfig);
    const overrides = new Map();
    const tags = new Map();
    const overridesTable = {
        get: (key) => overrides.get(key),
        put: async (key, value) => { overrides.set(key, structuredClone(value)); },
        delete: async (key) => overrides.delete(key),
        entries: () => overrides.entries(),
    };
    const tagsTable = {
        get: (key) => tags.get(key),
        put: async (key, value) => { tags.set(key, structuredClone(value)); },
        delete: async (key) => tags.delete(key),
        entries: () => tags.entries(),
    };
    function table(name) {
        return name === 'workspace_overrides' ? overridesTable : tagsTable;
    }
    return {
        global: {
            get: () => profile,
            set: async (value) => { profile = structuredClone(value); },
        },
        table,
        close: async () => undefined,
    };
}
function assertExpectedRevision(scope, expected, actual, workspaceId) {
    if (expected !== actual)
        throw new ConfigRevisionConflict(scope, expected, actual, workspaceId);
}
function assertNextRevision(next, current, label) {
    if (next !== current + 1) {
        throw new InvalidConfigRevision(`${label} revision must advance from ${current} to ${current + 1}, got ${next}`);
    }
}
//# sourceMappingURL=config-store.js.map