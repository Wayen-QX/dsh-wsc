import { type SkillRow } from './skill-inventory.ts';
/** One node in a skill's relative file tree. */
export interface SkillFileNode {
    readonly name: string;
    readonly kind: 'directory' | 'file';
    readonly path: string;
    readonly size?: number;
    readonly children?: readonly SkillFileNode[];
}
export interface SkillTree {
    readonly root: SkillFileNode;
    readonly truncated: boolean;
}
/** List a skill's file tree with node/depth bounds and symlink containment. */
export declare function listSkillTree(row: SkillRow): Promise<SkillTree>;
export interface SkillReadResult {
    readonly path: string;
    readonly size: number;
    readonly binary: boolean;
    readonly content?: string;
}
/** Read one text file, reporting metadata instead of content for binary files. */
export declare function readSkillFile(row: SkillRow, path: string): Promise<SkillReadResult>;
/** Write one existing file inside a writable skill; skill documents are validated first. */
export declare function writeSkillFile(row: SkillRow, path: string, content: string): Promise<{
    path: string;
    size: number;
}>;
/** Read every contained regular file of a skill into a relative-path map. */
export declare function collectSkillFiles(row: SkillRow): Promise<Map<string, Uint8Array>>;
/** Package one readable skill as a zip; read-only tiers may export. */
export declare function exportSkillZip(row: SkillRow): Promise<{
    zipBase64: string;
    fileName: string;
}>;
/** Names visible or disabled directly in one skills root. */
export declare function skillNamesAtRoot(root: string): Promise<Set<string>>;
/** Delete one writable skill (directory bundle or flat file), including a disabled one. */
export declare function deleteSkill(row: SkillRow, allowedRoots: readonly string[]): Promise<{
    deleted: true;
}>;
/** Move a writable skill between `<root>/<name>` and `<root>/.skill_disable/<name>`. */
export declare function toggleSkill(row: SkillRow, enable: boolean, allowedRoots: readonly string[]): Promise<{
    enabled: boolean;
}>;
/**
 * Import skills from a zip into one managed skills root. Traversal rejects the
 * whole archive; existing names are skipped without overwriting.
 */
export declare function importSkillZip(zipBase64: string, targetRoot: string, existingNames: ReadonlySet<string>): Promise<{
    imported: string[];
    skipped: string[];
}>;
/** Copy a user/workspace skill into a target workspace's `.dsh/skills` root. */
export declare function copySkillIntoWorkspace(row: SkillRow, workspacePath: string, existingNames: ReadonlySet<string>): Promise<{
    imported: string[];
    skipped: string[];
}>;
//# sourceMappingURL=skill-files.d.ts.map