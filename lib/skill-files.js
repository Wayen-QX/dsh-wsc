import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { isPathInside } from "./skill-inventory.js";
import { parseSkillDocument, validateSkillDocument } from "./skill-document.js";
import { SkillError } from "./skill-errors.js";
import { MAX_SKILL_TEXT_BYTES, MAX_SKILL_TREE_DEPTH, MAX_SKILL_TREE_NODES, MAX_SKILL_ZIP_BASE64_LENGTH, MAX_SKILL_ZIP_BYTES, MAX_SKILL_ZIP_ENTRIES, MAX_SKILL_ZIP_UPLOAD_BYTES, } from "./skill-limits.js";
function assertWritableTier(row) {
    if (row.tier !== 'user' && row.tier !== 'workspace') {
        throw new SkillError('skill-read-only', 403, `${row.tier} skills are read-only`);
    }
    if (row.readOnly || row.provider !== 'filesystem') {
        throw new SkillError('skill-read-only', 403, 'this skill has no writable filesystem root');
    }
}
function resolveScope(row) {
    if (row.path === undefined || row.path === '') {
        throw new SkillError('skill-path-forbidden', 400, 'skill has no filesystem document path');
    }
    if (row.fileMode === 'directory') {
        if (basename(row.path) !== 'SKILL.md') {
            throw new SkillError('skill-path-forbidden', 400, 'directory skill document must be named SKILL.md');
        }
        return {
            mode: 'directory',
            root: dirname(row.path),
            bodyPath: row.path,
            bodyRelative: 'SKILL.md',
        };
    }
    return {
        mode: 'file',
        root: dirname(row.path),
        bodyPath: row.path,
        bodyRelative: basename(row.path),
        filePath: row.path,
    };
}
function relativeSegments(input) {
    if (typeof input !== 'string' || input === '' || input.length > 2048) {
        throw new SkillError('skill-path-forbidden', 400, 'invalid skill-relative path');
    }
    if (input.includes('\u0000') || input.includes('\\') || input.startsWith('/') || /^[A-Za-z]:/.test(input)) {
        throw new SkillError('skill-path-forbidden', 400, 'only skill-relative paths are accepted');
    }
    const segments = input.split('/');
    if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) {
        throw new SkillError('skill-path-forbidden', 400, 'path traversal is not allowed');
    }
    return segments;
}
async function canonicalInside(root, target) {
    let canonicalRoot;
    let canonicalTarget;
    try {
        canonicalRoot = await realpath(root);
    }
    catch {
        throw new SkillError('skill-path-forbidden', 400, 'skill directory no longer exists');
    }
    try {
        canonicalTarget = await realpath(target);
    }
    catch {
        throw new SkillError('skill-path-forbidden', 400, 'file does not exist inside the skill directory');
    }
    if (!isPathInside(canonicalRoot, canonicalTarget)) {
        throw new SkillError('skill-path-forbidden', 400, 'path escapes the skill directory');
    }
    return canonicalTarget;
}
function resolveRelative(row, path) {
    const scope = resolveScope(row);
    const segments = relativeSegments(path);
    if (scope.mode === 'file' && segments.length !== 1) {
        throw new SkillError('skill-path-forbidden', 400, 'a flat-file skill exposes only its document');
    }
    if (scope.mode === 'file' && segments[0] !== scope.bodyRelative) {
        throw new SkillError('skill-path-forbidden', 400, 'a flat-file skill exposes only its document');
    }
    return { scope, segments };
}
async function walkDirectory(root, dir, relativeDir, depth, budget) {
    if (depth > MAX_SKILL_TREE_DEPTH) {
        budget.truncated = true;
        return [];
    }
    let entries;
    try {
        entries = await readdir(dir, { withFileTypes: true });
    }
    catch {
        return [];
    }
    entries.sort((left, right) => left.name.localeCompare(right.name));
    const children = [];
    for (const entry of entries) {
        if (budget.nodes >= MAX_SKILL_TREE_NODES) {
            budget.truncated = true;
            break;
        }
        const entryPath = join(dir, entry.name);
        let canonical;
        try {
            canonical = await realpath(entryPath);
        }
        catch {
            continue;
        }
        if (!isPathInside(root, canonical))
            continue;
        let info;
        try {
            info = await stat(canonical);
        }
        catch {
            continue;
        }
        if (!info.isFile() && !info.isDirectory())
            continue;
        budget.nodes += 1;
        const relative = relativeDir === '' ? entry.name : `${relativeDir}/${entry.name}`;
        if (info.isDirectory()) {
            const nested = depth < MAX_SKILL_TREE_DEPTH
                ? await walkDirectory(root, canonical, relative, depth + 1, budget)
                : [];
            if (depth >= MAX_SKILL_TREE_DEPTH)
                budget.truncated = true;
            children.push({
                name: entry.name,
                kind: 'directory',
                path: relative,
                ...(nested.length === 0 ? {} : { children: nested }),
            });
        }
        else {
            children.push({
                name: entry.name,
                kind: 'file',
                path: relative,
                size: info.size,
            });
        }
    }
    return children;
}
/** List a skill's file tree with node/depth bounds and symlink containment. */
export async function listSkillTree(row) {
    const scope = resolveScope(row);
    if (scope.mode === 'file') {
        const info = await stat(scope.bodyPath);
        if (!info.isFile())
            throw new SkillError('skill-path-forbidden', 400, 'skill document is not a regular file');
        return {
            root: {
                name: basename(scope.bodyPath),
                kind: 'file',
                path: basename(scope.bodyPath),
                size: info.size,
            },
            truncated: false,
        };
    }
    const canonicalRoot = await realpath(scope.root);
    const budget = { nodes: 0, truncated: false };
    const children = await walkDirectory(canonicalRoot, canonicalRoot, '', 1, budget);
    return {
        root: { name: basename(canonicalRoot), kind: 'directory', path: '', children },
        truncated: budget.truncated,
    };
}
/** Read one text file, reporting metadata instead of content for binary files. */
export async function readSkillFile(row, path) {
    const { scope, segments } = resolveRelative(row, path);
    const canonical = await canonicalInside(scope.root, join(scope.root, ...segments));
    const info = await stat(canonical);
    if (!info.isFile())
        throw new SkillError('skill-path-forbidden', 400, 'not a regular file');
    if (info.size > MAX_SKILL_TEXT_BYTES) {
        throw new SkillError('skill-too-large', 413, `file exceeds the ${MAX_SKILL_TEXT_BYTES} byte text limit`);
    }
    const data = await readFile(canonical);
    if (data.length > MAX_SKILL_TEXT_BYTES) {
        throw new SkillError('skill-too-large', 413, `file exceeds the ${MAX_SKILL_TEXT_BYTES} byte text limit`);
    }
    if (data.includes(0))
        return { path, size: data.length, binary: true };
    try {
        const content = new TextDecoder('utf-8', { fatal: true }).decode(data);
        return { path, size: data.length, binary: false, content };
    }
    catch {
        return { path, size: data.length, binary: true };
    }
}
/** Write one existing file inside a writable skill; skill documents are validated first. */
export async function writeSkillFile(row, path, content) {
    assertWritableTier(row);
    const { scope, segments } = resolveRelative(row, path);
    if (Buffer.byteLength(content, 'utf8') > MAX_SKILL_TEXT_BYTES) {
        throw new SkillError('skill-too-large', 413, `content exceeds the ${MAX_SKILL_TEXT_BYTES} byte text limit`);
    }
    const canonical = await canonicalInside(scope.root, join(scope.root, ...segments));
    const info = await stat(canonical);
    if (!info.isFile())
        throw new SkillError('skill-path-forbidden', 400, 'not a regular file');
    const isSkillDocument = scope.mode === 'file'
        ? path === scope.bodyRelative
        : path === 'SKILL.md';
    if (isSkillDocument) {
        const problems = validateSkillDocument(content);
        if (problems.length > 0)
            throw new SkillError('skill-document-invalid', 422, problems.join('; '));
    }
    await writeFile(canonical, content, 'utf8');
    return { path, size: Buffer.byteLength(content, 'utf8') };
}
/** Read every contained regular file of a skill into a relative-path map. */
export async function collectSkillFiles(row) {
    const scope = resolveScope(row);
    const files = new Map();
    let bytes = 0;
    const add = (relative, data) => {
        if (files.size >= MAX_SKILL_ZIP_ENTRIES) {
            throw new SkillError('skill-too-large', 413, `skill exceeds the ${MAX_SKILL_ZIP_ENTRIES} file limit`);
        }
        bytes += data.length;
        if (bytes > MAX_SKILL_ZIP_BYTES) {
            throw new SkillError('skill-too-large', 413, `skill exceeds the ${MAX_SKILL_ZIP_BYTES} byte limit`);
        }
        files.set(relative, data);
    };
    if (scope.mode === 'file') {
        const canonical = await canonicalInside(scope.root, scope.bodyPath);
        add(scope.bodyRelative, new Uint8Array(await readFile(canonical)));
        return files;
    }
    const canonicalRoot = await realpath(scope.root);
    const collect = async (dir, relativeDir) => {
        const entries = await readdir(dir, { withFileTypes: true });
        entries.sort((left, right) => left.name.localeCompare(right.name));
        for (const entry of entries) {
            const entryPath = join(dir, entry.name);
            let canonical;
            try {
                canonical = await realpath(entryPath);
            }
            catch {
                continue;
            }
            if (!isPathInside(canonicalRoot, canonical))
                continue;
            const info = await stat(canonical);
            const relative = relativeDir === '' ? entry.name : `${relativeDir}/${entry.name}`;
            if (info.isDirectory())
                await collect(canonical, relative);
            else if (info.isFile())
                add(relative, new Uint8Array(await readFile(canonical)));
        }
    };
    await collect(canonicalRoot, '');
    return files;
}
/** Package one readable skill as a zip; read-only tiers may export. */
export async function exportSkillZip(row) {
    const files = await collectSkillFiles(row);
    if (files.size === 0)
        throw new SkillError('skill-path-forbidden', 400, 'skill has no files to export');
    // Directory skills export under a top-level folder so re-import keeps the
    // directory layout; a flat SKILL.md at the archive root is a flat-file skill.
    const entries = row.fileMode === 'directory'
        ? Object.fromEntries([...files].map(([path, data]) => [`${row.name}/${path}`, data]))
        : Object.fromEntries(files);
    const zipped = zipSync(entries, { level: 6 });
    if (zipped.length > MAX_SKILL_ZIP_BYTES) {
        throw new SkillError('skill-too-large', 413, `export exceeds the ${MAX_SKILL_ZIP_BYTES} byte limit`);
    }
    return { zipBase64: Buffer.from(zipped).toString('base64'), fileName: `${row.name}.zip` };
}
async function exists(path) {
    try {
        await lstat(path);
        return true;
    }
    catch {
        return false;
    }
}
/** Names visible or disabled directly in one skills root. */
export async function skillNamesAtRoot(root) {
    const names = new Set();
    const add = async (path) => {
        try {
            const content = await readFile(path, 'utf8');
            const parsed = parseSkillDocument(content);
            if (parsed.ok)
                names.add(parsed.value.name);
        }
        catch {
            // Invalid or absent documents do not reserve a skill name.
        }
    };
    const scan = async (dir) => {
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (entry.name === '.skill_disable')
                continue;
            const entryPath = join(dir, entry.name);
            if (entry.isDirectory())
                await add(join(entryPath, 'SKILL.md'));
            else if (entry.isFile() && entry.name.endsWith('.md'))
                await add(entryPath);
        }
    };
    let canonicalRoot;
    try {
        canonicalRoot = await realpath(root);
    }
    catch {
        return names;
    }
    await scan(canonicalRoot);
    await scan(join(canonicalRoot, '.skill_disable'));
    return names;
}
/** Resolve the skills root a writable skill item belongs to, and its current item path. */
function toggleContext(row) {
    assertWritableTier(row);
    const scope = resolveScope(row);
    const itemPath = scope.mode === 'directory' ? dirname(scope.bodyPath) : scope.bodyPath;
    const itemName = basename(itemPath);
    const skillsRoot = row.disabled
        ? dirname(dirname(itemPath))
        : dirname(itemPath);
    return { itemPath, itemName, skillsRoot };
}
async function assertAllowedRoot(skillsRoot, allowedRoots) {
    let canonical;
    try {
        canonical = await realpath(skillsRoot);
    }
    catch {
        throw new SkillError('skill-path-forbidden', 400, 'skill root does not exist');
    }
    if (!allowedRoots.includes(canonical)) {
        throw new SkillError('skill-path-forbidden', 403, 'skill root is not a managed writable root');
    }
    return canonical;
}
/** Delete one writable skill (directory bundle or flat file), including a disabled one. */
export async function deleteSkill(row, allowedRoots) {
    const { itemPath, skillsRoot } = toggleContext(row);
    const canonicalRoot = await assertAllowedRoot(skillsRoot, allowedRoots);
    const canonicalItem = await realpath(itemPath).catch(() => {
        throw new SkillError('unknown-skill', 404, 'skill no longer exists');
    });
    if (canonicalItem === canonicalRoot || !isPathInside(canonicalRoot, canonicalItem)) {
        throw new SkillError('skill-path-forbidden', 403, 'skill item is outside its managed root');
    }
    await rm(canonicalItem, { recursive: row.fileMode === 'directory', force: false });
    return { deleted: true };
}
/** Move a writable skill between `<root>/<name>` and `<root>/.skill_disable/<name>`. */
export async function toggleSkill(row, enable, allowedRoots) {
    const { itemPath, itemName, skillsRoot } = toggleContext(row);
    const canonicalRoot = await assertAllowedRoot(skillsRoot, allowedRoots);
    if (itemName === '' || itemName === '.skill_disable') {
        throw new SkillError('skill-path-forbidden', 403, 'cannot toggle the skills root itself');
    }
    const hiddenTarget = join(canonicalRoot, '.skill_disable', itemName);
    const visibleTarget = join(canonicalRoot, itemName);
    const source = itemPath;
    const target = enable ? visibleTarget : hiddenTarget;
    if (!(await exists(source)))
        throw new SkillError('unknown-skill', 404, 'skill no longer exists');
    if (await exists(target))
        throw new SkillError('skill-exists', 409, 'the target skill item already exists');
    if (!enable)
        await mkdir(join(canonicalRoot, '.skill_disable'), { recursive: true });
    await rename(source, target);
    return { enabled: enable };
}
function decodeEntryName(zipPath) {
    if (zipPath.includes('__MACOSX'))
        return '';
    if (zipPath.includes('\u0000') || zipPath.startsWith('/') || zipPath.startsWith('\\') || /^[A-Za-z]:/.test(zipPath)) {
        throw new SkillError('skill-path-forbidden', 400, 'zip entry has an absolute path');
    }
    const raw = zipPath.replaceAll('\\', '/');
    if (raw.endsWith('/'))
        return '';
    const segments = raw.split('/');
    if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) {
        throw new SkillError('skill-path-forbidden', 400, 'zip entry attempts path traversal');
    }
    let parts = segments;
    if (parts[0] === 'skills' && parts.length > 1)
        parts = parts.slice(1);
    else if (parts[0] === '.dsh' && parts[1] === 'skills' && parts.length > 2)
        parts = parts.slice(2);
    else if (parts[0] === '.agents' && parts[1] === 'skills' && parts.length > 2)
        parts = parts.slice(2);
    if (parts.length === 0 || parts[0] === '.skill_disable')
        return '';
    return parts.join('/');
}
function parseZipSkills(archive) {
    const directories = new Map();
    const flatFiles = new Map();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    for (const [zipPath, data] of Object.entries(archive)) {
        const normalized = decodeEntryName(zipPath);
        if (normalized === '')
            continue;
        const parts = normalized.split('/');
        if (parts.length === 1) {
            if (!parts[0].endsWith('.md'))
                continue;
            flatFiles.set(parts[0], data);
            continue;
        }
        const folder = parts[0];
        const relative = parts.slice(1).join('/');
        const group = directories.get(folder) ?? new Map();
        group.set(relative, data);
        directories.set(folder, group);
    }
    const skills = [];
    for (const [fileName, data] of [...flatFiles.entries()].sort(([left], [right]) => left.localeCompare(right))) {
        let content;
        try {
            content = decoder.decode(data);
        }
        catch {
            throw new SkillError('skill-document-invalid', 422, `${fileName} is not valid UTF-8`);
        }
        const document = parseSkillDocument(content);
        if (!document.ok)
            throw new SkillError('skill-document-invalid', 422, `${fileName}: ${document.errors.join('; ')}`);
        skills.push({ name: document.value.name, mode: 'file', files: new Map([[fileName, data]]), flatFileName: fileName });
    }
    for (const [folder, group] of [...directories.entries()].sort(([left], [right]) => left.localeCompare(right))) {
        const body = group.get('SKILL.md');
        if (body === undefined)
            continue;
        let content;
        try {
            content = decoder.decode(body);
        }
        catch {
            throw new SkillError('skill-document-invalid', 422, `${folder}/SKILL.md is not valid UTF-8`);
        }
        const document = parseSkillDocument(content);
        if (!document.ok)
            throw new SkillError('skill-document-invalid', 422, `${folder}/SKILL.md: ${document.errors.join('; ')}`);
        skills.push({ name: document.value.name, mode: 'directory', files: group });
    }
    return skills;
}
async function writeSkillPayload(targetRoot, skill) {
    const temp = join(targetRoot, `.wsc-import-${randomUUID()}`);
    const targetPath = skill.mode === 'directory'
        ? join(targetRoot, skill.name)
        : join(targetRoot, `${skill.name}.md`);
    const cleanup = async () => {
        await rm(temp, { recursive: true, force: true });
        await rm(`${temp}.md`, { force: true });
    };
    if (skill.mode === 'directory') {
        await mkdir(temp, { recursive: true });
        for (const [relative, data] of skill.files) {
            const out = join(temp, ...relative.split('/'));
            await mkdir(dirname(out), { recursive: true });
            await writeFile(out, data);
        }
        await rename(temp, targetPath);
        return { targetPath, cleanup };
    }
    const out = join(targetRoot, tempFileName(temp));
    await writeFile(out, [...skill.files.values()][0] ?? new Uint8Array());
    await rename(out, targetPath);
    return { targetPath, cleanup };
}
function tempFileName(temp) {
    return `${basename(temp)}.md`;
}
/**
 * Import skills from a zip into one managed skills root. Traversal rejects the
 * whole archive; existing names are skipped without overwriting.
 */
export async function importSkillZip(zipBase64, targetRoot, existingNames) {
    if (typeof zipBase64 !== 'string' || zipBase64.length > MAX_SKILL_ZIP_BASE64_LENGTH) {
        throw new SkillError('zip-too-large', 413, `uploaded package exceeds the ${MAX_SKILL_ZIP_UPLOAD_BYTES} byte limit`);
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(zipBase64))
        throw new SkillError('zip-invalid', 400, 'invalid base64 package');
    const bytes = Buffer.from(zipBase64, 'base64');
    if (bytes.length === 0)
        throw new SkillError('zip-invalid', 400, 'empty package');
    if (bytes.length > MAX_SKILL_ZIP_UPLOAD_BYTES) {
        throw new SkillError('zip-too-large', 413, `uploaded package exceeds the ${MAX_SKILL_ZIP_UPLOAD_BYTES} byte limit`);
    }
    let entryCount = 0;
    let declaredBytes = 0;
    let archive;
    try {
        archive = unzipSync(new Uint8Array(bytes), {
            filter(entry) {
                entryCount += 1;
                if (entryCount > MAX_SKILL_ZIP_ENTRIES) {
                    throw new SkillError('zip-too-large', 413, `package has more than ${MAX_SKILL_ZIP_ENTRIES} entries`);
                }
                declaredBytes += entry.originalSize;
                if (declaredBytes > MAX_SKILL_ZIP_BYTES) {
                    throw new SkillError('zip-too-large', 413, `package expands beyond ${MAX_SKILL_ZIP_BYTES} bytes`);
                }
                return true;
            },
        });
    }
    catch (error) {
        if (error instanceof SkillError)
            throw error;
        throw new SkillError('zip-invalid', 400, `invalid zip package: ${error instanceof Error ? error.message : String(error)}`);
    }
    const skills = parseZipSkills(archive);
    if (skills.length === 0)
        throw new SkillError('zip-invalid', 400, 'no skills found in package');
    await mkdir(targetRoot, { recursive: true });
    const imported = [];
    const skipped = [];
    const seen = new Set();
    for (const skill of skills) {
        if (seen.has(skill.name) || existingNames.has(skill.name)) {
            if (!skipped.includes(skill.name))
                skipped.push(skill.name);
            continue;
        }
        const targetPath = skill.mode === 'directory' ? join(targetRoot, skill.name) : join(targetRoot, `${skill.name}.md`);
        if (await exists(targetPath)) {
            skipped.push(skill.name);
            continue;
        }
        seen.add(skill.name);
        let cleanup;
        try {
            const written = await writeSkillPayload(targetRoot, skill);
            cleanup = written.cleanup;
            imported.push(skill.name);
        }
        catch (error) {
            if (error instanceof SkillError)
                throw error;
            throw new SkillError('zip-invalid', 500, `could not import ${skill.name}: ${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            if (cleanup !== undefined)
                await cleanup();
        }
    }
    return { imported, skipped };
}
/** Copy a user/workspace skill into a target workspace's `.dsh/skills` root. */
export async function copySkillIntoWorkspace(row, workspacePath, existingNames) {
    assertWritableTier(row);
    if (existingNames.has(row.name)) {
        throw new SkillError('skill-exists', 409, 'the workspace already provides a skill with this name');
    }
    const targetRoot = join(workspacePath, '.dsh', 'skills');
    const targetPath = row.fileMode === 'directory'
        ? join(targetRoot, row.name)
        : join(targetRoot, `${row.name}.md`);
    if (await exists(targetPath))
        throw new SkillError('skill-exists', 409, 'the workspace already has this skill name');
    const files = await collectSkillFiles(row);
    await mkdir(targetRoot, { recursive: true });
    const skill = {
        name: row.name,
        mode: row.fileMode,
        files: row.fileMode === 'directory'
            ? files
            : new Map([[`${row.name}.md`, [...files.values()][0] ?? new Uint8Array()]]),
        ...(row.fileMode === 'file' ? { flatFileName: `${row.name}.md` } : {}),
    };
    const temp = join(targetRoot, `.wsc-import-${randomUUID()}`);
    try {
        if (skill.mode === 'directory') {
            await mkdir(temp, { recursive: true });
            for (const [relative, data] of skill.files) {
                const out = join(temp, ...relative.split('/'));
                await mkdir(dirname(out), { recursive: true });
                await writeFile(out, data);
            }
            await rename(temp, targetPath);
        }
        else {
            const out = join(targetRoot, tempFileName(temp));
            await writeFile(out, [...skill.files.values()][0] ?? new Uint8Array());
            await rename(out, targetPath);
        }
    }
    finally {
        await rm(temp, { recursive: true, force: true });
        await rm(`${temp}.md`, { force: true });
    }
    return { imported: [row.name], skipped: [] };
}
//# sourceMappingURL=skill-files.js.map