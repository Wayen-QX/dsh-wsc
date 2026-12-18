import type { WorkspaceConfigStore } from './config-store.ts';
import { type SkillCatalog, type SkillCatalogInput, type SkillInventoryDeps } from './skill-inventory.ts';
import { type SkillReadResult, type SkillTree } from './skill-files.ts';
export type SkillZipTarget = {
    readonly tier: 'user';
} | {
    readonly tier: 'workspace';
    readonly workspaceId: string;
};
/** Orchestrates inventory resolution, tag storage, and bounded file operations. */
export declare class SkillManagementService {
    private readonly deps;
    constructor(deps: SkillInventoryDeps);
    catalog(store: WorkspaceConfigStore, input: SkillCatalogInput): Promise<SkillCatalog>;
    private rows;
    private rowOf;
    files(store: WorkspaceConfigStore, key: string, signal: AbortSignal): Promise<SkillTree>;
    read(store: WorkspaceConfigStore, key: string, path: string, signal: AbortSignal): Promise<SkillReadResult>;
    write(store: WorkspaceConfigStore, key: string, path: string, content: string, signal: AbortSignal): Promise<{
        path: string;
        size: number;
    }>;
    exportSkill(store: WorkspaceConfigStore, key: string, signal: AbortSignal): Promise<{
        zipBase64: string;
        fileName: string;
    }>;
    private workspaceDirectory;
    private writableRoots;
    delete(store: WorkspaceConfigStore, key: string, signal: AbortSignal): Promise<{
        deleted: true;
    }>;
    toggle(store: WorkspaceConfigStore, key: string, enable: boolean, signal: AbortSignal): Promise<{
        enabled: boolean;
    }>;
    importIntoWorkspace(store: WorkspaceConfigStore, key: string, workspaceId: string, signal: AbortSignal): Promise<{
        workspaceId: string;
        imported: string[];
        skipped: string[];
    }>;
    importZip(zipBase64: string, target: SkillZipTarget, signal: AbortSignal): Promise<{
        target: 'user' | 'workspace';
        workspaceId?: string;
        imported: string[];
        skipped: string[];
    }>;
    setTags(store: WorkspaceConfigStore, key: string, input: unknown, signal: AbortSignal): Promise<{
        key: string;
        tags: readonly string[];
    }>;
}
//# sourceMappingURL=skill-service.d.ts.map