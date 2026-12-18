import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { buildSkillCatalog, } from "./skill-inventory.js";
import { copySkillIntoWorkspace, deleteSkill, exportSkillZip, importSkillZip, listSkillTree, readSkillFile, skillNamesAtRoot, toggleSkill, writeSkillFile, } from "./skill-files.js";
import { normalizeSkillTags } from "./skill-identity.js";
import { SkillError } from "./skill-errors.js";
/** Orchestrates inventory resolution, tag storage, and bounded file operations. */
export class SkillManagementService {
    deps;
    constructor(deps) {
        this.deps = deps;
    }
    catalog(store, input) {
        return buildSkillCatalog(this.deps, store, input);
    }
    async rows(store, signal) {
        const catalog = await buildSkillCatalog(this.deps, store, { signal });
        return catalog.rows;
    }
    async rowOf(store, key, signal) {
        const row = (await this.rows(store, signal)).find(candidate => candidate.key === key);
        if (row === undefined)
            throw new SkillError('unknown-skill', 404, 'skill key is not in the current inventory');
        return row;
    }
    async files(store, key, signal) {
        return listSkillTree(await this.rowOf(store, key, signal));
    }
    async read(store, key, path, signal) {
        return readSkillFile(await this.rowOf(store, key, signal), path);
    }
    async write(store, key, path, content, signal) {
        return writeSkillFile(await this.rowOf(store, key, signal), path, content);
    }
    async exportSkill(store, key, signal) {
        return exportSkillZip(await this.rowOf(store, key, signal));
    }
    workspaceDirectory() {
        return this.deps.workspaces?.();
    }
    async writableRoots() {
        const home = this.deps.homeRoots();
        const workspaces = this.workspaceDirectory()?.list() ?? [];
        const roots = [
            join(home.dshHome, 'skills'),
            join(home.agentsHome, 'skills'),
            ...workspaces.flatMap(workspace => [
                join(workspace.path, '.dsh', 'skills'),
                join(workspace.path, '.agents', 'skills'),
            ]),
        ];
        const canonical = [];
        for (const root of roots) {
            try {
                canonical.push(await realpath(root));
            }
            catch {
                // A missing root cannot host a managed skill.
            }
        }
        return canonical;
    }
    async delete(store, key, signal) {
        const row = await this.rowOf(store, key, signal);
        return deleteSkill(row, await this.writableRoots());
    }
    async toggle(store, key, enable, signal) {
        const row = await this.rowOf(store, key, signal);
        return toggleSkill(row, enable, await this.writableRoots());
    }
    async importIntoWorkspace(store, key, workspaceId, signal) {
        const catalog = await this.catalog(store, { workspaceId, signal });
        const row = catalog.rows.find(candidate => candidate.key === key);
        if (row === undefined)
            throw new SkillError('unknown-skill', 404, 'skill key is not in the current inventory');
        if (row.tier !== 'user' && row.tier !== 'workspace') {
            throw new SkillError('skill-read-only', 403, `${row.tier} skills cannot be copied into a workspace`);
        }
        const workspace = this.workspaceDirectory()?.get(workspaceId);
        if (workspace === undefined)
            throw new SkillError('workspace-unavailable', 404, 'workspace is not registered');
        const existing = new Set();
        for (const root of [join(workspace.path, '.dsh', 'skills'), join(workspace.path, '.agents', 'skills')]) {
            for (const name of await skillNamesAtRoot(root))
                existing.add(name);
        }
        for (const candidate of catalog.rows) {
            if (candidate.workspaceId === workspaceId && candidate.name === row.name)
                existing.add(row.name);
        }
        const copied = await copySkillIntoWorkspace(row, workspace.path, existing);
        return { workspaceId, ...copied };
    }
    async importZip(zipBase64, target, signal) {
        signal.throwIfAborted();
        const home = this.deps.homeRoots();
        let targetRoot;
        const roots = [];
        if (target.tier === 'user') {
            targetRoot = join(home.dshHome, 'skills');
            roots.push(join(home.dshHome, 'skills'), join(home.agentsHome, 'skills'));
        }
        else {
            const workspace = this.workspaceDirectory()?.get(target.workspaceId);
            if (workspace === undefined)
                throw new SkillError('workspace-unavailable', 404, 'workspace is not registered');
            targetRoot = join(workspace.path, '.dsh', 'skills');
            roots.push(join(workspace.path, '.dsh', 'skills'), join(workspace.path, '.agents', 'skills'));
        }
        const existing = new Set();
        for (const root of roots) {
            for (const name of await skillNamesAtRoot(root))
                existing.add(name);
        }
        const imported = await importSkillZip(zipBase64, targetRoot, existing);
        return {
            target: target.tier,
            ...(target.tier === 'workspace' ? { workspaceId: target.workspaceId } : {}),
            ...imported,
        };
    }
    async setTags(store, key, input, signal) {
        const tags = normalizeSkillTags(input);
        await this.rowOf(store, key, signal);
        signal.throwIfAborted();
        await store.saveSkillTags(key, tags);
        return { key, tags };
    }
}
//# sourceMappingURL=skill-service.js.map