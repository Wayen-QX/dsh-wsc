import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { buildWorkspaceLayers } from "./layers.js";
import { parseSkillDocument } from "./skill-document.js";
import { SkillError } from "./skill-errors.js";
import { skillIdentityKey } from "./skill-identity.js";
export const TIER_ORDER = ['system', 'user', 'workspace', 'preset', 'plugin'];
/** Providers whose bundled root is part of the deployment rather than a plugin. */
export const SYSTEM_BUNDLED_PROVIDERS = new Set(['filesystem', 'dsh-badge']);
/** Classify one registry provider contribution into the five management tiers. */
export function tierForSkillSource(source, provider) {
    if (source === 'bundled')
        return SYSTEM_BUNDLED_PROVIDERS.has(provider) ? 'system' : 'plugin';
    if (source === 'user-dsh' || source === 'user-agents')
        return 'user';
    if (source === 'project-dsh' || source === 'project-agents')
        return 'workspace';
    return 'preset';
}
export function isPathInside(root, target) {
    if (root === target)
        return true;
    const rest = relative(root, target);
    return rest !== '' && rest !== '..' && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
}
/** Deepest registered workspace that owns one directory, by path segments. */
export function deepestWorkspaceForPath(workspaces, targetPath) {
    const target = resolve(targetPath);
    let best;
    for (const entry of workspaces) {
        const workspacePath = resolve(entry.path);
        if (!isPathInside(workspacePath, target))
            continue;
        if (best === undefined || workspacePath.length > best.path.length)
            best = { entry, path: workspacePath };
    }
    return best?.entry;
}
function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
function isAbsentError(error) {
    const code = error?.code;
    return code === 'ENOENT' || code === 'ENOTDIR';
}
function scannedRow(input) {
    const { document, root, workspace } = input;
    const value = document.value;
    const key = skillIdentityKey({
        tier: root.tier,
        ...(workspace === undefined ? {} : { workspaceId: workspace.id }),
        source: root.source,
        provider: 'filesystem',
        name: value.name,
    });
    return {
        key,
        name: value.name,
        description: value.description,
        ...(value.whenToUse === undefined ? {} : { whenToUse: value.whenToUse }),
        tier: root.tier,
        source: root.source,
        provider: 'filesystem',
        modelInvocable: value.modelInvocable,
        userInvocable: value.userInvocable,
        ...(workspace === undefined ? {} : { workspaceId: workspace.id, workspaceTitle: workspace.title }),
        path: input.path,
        fileMode: input.fileMode,
        resourceBase: input.resourceBase,
        readOnly: false,
        disabled: input.disabled,
        tags: [],
        effective: false,
        scope: root.tier === 'workspace' ? 'workspace' : 'global',
    };
}
async function readContainedEntry(root, entryPath) {
    let canonical;
    try {
        canonical = await realpath(entryPath);
    }
    catch {
        return undefined;
    }
    if (!isPathInside(root, canonical))
        return undefined;
    try {
        const info = await stat(canonical);
        if (info.isDirectory())
            return { path: canonical, kind: 'directory' };
        if (info.isFile())
            return { path: canonical, kind: 'file' };
    }
    catch {
        // An entry that disappears between readdir and stat is simply absent.
    }
    return undefined;
}
async function loadDocument(path) {
    let content;
    try {
        content = await readFile(path, 'utf8');
    }
    catch {
        return undefined;
    }
    const parsed = parseSkillDocument(content);
    return parsed.ok ? parsed : undefined;
}
async function scanRoot(root, rows, failures, signal) {
    signal.throwIfAborted();
    let canonicalRoot;
    try {
        canonicalRoot = await realpath(root.path);
    }
    catch (error) {
        if (!isAbsentError(error))
            failures.push({ scope: `skill-root:${root.label}`, message: errorMessage(error) });
        return;
    }
    let names;
    try {
        names = (await readdir(canonicalRoot)).sort((left, right) => left.localeCompare(right));
    }
    catch (error) {
        if (!isAbsentError(error))
            failures.push({ scope: `skill-root:${root.label}`, message: errorMessage(error) });
        return;
    }
    const add = (draft) => {
        const existing = rows.get(draft.key);
        if (existing === undefined || (existing.fileMode === 'file' && draft.fileMode === 'directory' && !existing.disabled && !draft.disabled)) {
            rows.set(draft.key, draft);
        }
    };
    for (const name of names) {
        signal.throwIfAborted();
        if (name === '.skill_disable')
            continue;
        const entry = await readContainedEntry(canonicalRoot, join(canonicalRoot, name));
        if (entry === undefined)
            continue;
        if (entry.kind === 'directory') {
            const document = await loadDocument(join(entry.path, 'SKILL.md'));
            if (document === undefined)
                continue;
            add(scannedRow({
                document,
                root,
                fileMode: 'directory',
                path: join(entry.path, 'SKILL.md'),
                resourceBase: { kind: 'directory', path: entry.path },
                disabled: false,
                ...(root.workspace === undefined ? {} : { workspace: root.workspace }),
            }));
        }
        else if (name.endsWith('.md')) {
            const document = await loadDocument(entry.path);
            if (document === undefined)
                continue;
            add(scannedRow({
                document,
                root,
                fileMode: 'file',
                path: entry.path,
                resourceBase: { kind: 'directory', path: canonicalRoot },
                disabled: false,
                ...(root.workspace === undefined ? {} : { workspace: root.workspace }),
            }));
        }
    }
    const disabledDir = join(canonicalRoot, '.skill_disable');
    let disabledRoot;
    try {
        disabledRoot = await realpath(disabledDir);
    }
    catch (error) {
        if (!isAbsentError(error))
            failures.push({ scope: `skill-root:${root.label}:.skill_disable`, message: errorMessage(error) });
        return;
    }
    if (!isPathInside(canonicalRoot, disabledRoot))
        return;
    let disabledNames;
    try {
        disabledNames = (await readdir(disabledRoot)).sort((left, right) => left.localeCompare(right));
    }
    catch (error) {
        if (!isAbsentError(error))
            failures.push({ scope: `skill-root:${root.label}:.skill_disable`, message: errorMessage(error) });
        return;
    }
    for (const name of disabledNames) {
        signal.throwIfAborted();
        const entry = await readContainedEntry(disabledRoot, join(disabledRoot, name));
        if (entry === undefined)
            continue;
        if (entry.kind === 'directory') {
            const document = await loadDocument(join(entry.path, 'SKILL.md'));
            if (document === undefined)
                continue;
            add(scannedRow({
                document,
                root,
                fileMode: 'directory',
                path: join(entry.path, 'SKILL.md'),
                resourceBase: { kind: 'directory', path: entry.path },
                disabled: true,
                ...(root.workspace === undefined ? {} : { workspace: root.workspace }),
            }));
        }
        else if (name.endsWith('.md')) {
            const document = await loadDocument(entry.path);
            if (document === undefined)
                continue;
            add(scannedRow({
                document,
                root,
                fileMode: 'file',
                path: entry.path,
                resourceBase: { kind: 'directory', path: disabledRoot },
                disabled: true,
                ...(root.workspace === undefined ? {} : { workspace: root.workspace }),
            }));
        }
    }
}
function agentPresetId(agent, presets) {
    try {
        if (presets?.presetForSession !== undefined && agent.session !== undefined) {
            const selected = presets.presetForSession(agent.session);
            if (typeof selected === 'string' && selected !== '')
                return selected;
        }
        if (presets?.composedPreset !== undefined && agent.ctx !== undefined) {
            const composed = presets.composedPreset(agent.ctx);
            if (typeof composed === 'string' && composed !== '')
                return composed;
        }
    }
    catch {
        // A preset registry lookup failure must not erase the live agent scope.
    }
    const header = agent.session?.header?.agentPreset;
    return typeof header === 'string' && header !== '' ? header : undefined;
}
function registryRow(summary, context, workspaces) {
    const tier = tierForSkillSource(summary.source, summary.provider);
    let workspace;
    if (tier === 'workspace') {
        const candidatePath = summary.resourceBase?.kind === 'directory'
            ? summary.resourceBase.path
            : summary.path;
        workspace = candidatePath === undefined ? undefined : deepestWorkspaceForPath(workspaces, candidatePath);
        if (workspace === undefined && context.workspaceId !== undefined) {
            workspace = workspaces.find(entry => entry.id === context.workspaceId);
        }
        if (workspace === undefined)
            return undefined;
    }
    const key = skillIdentityKey({
        tier,
        ...(workspace === undefined ? {} : { workspaceId: workspace.id }),
        source: summary.source,
        provider: summary.provider,
        name: summary.name,
    });
    const readOnly = tier !== 'user' && tier !== 'workspace';
    const readOnlyReason = tier === 'system' ? 'system' : tier === 'preset' ? 'preset' : tier === 'plugin' ? 'plugin' : (summary.provider !== 'filesystem' ? 'provider' : undefined);
    const fileMode = summary.path !== undefined && basename(summary.path) === 'SKILL.md' ? 'directory' : 'file';
    return {
        key,
        name: summary.name,
        description: summary.description,
        ...(summary.whenToUse === undefined ? {} : { whenToUse: summary.whenToUse }),
        tier,
        source: summary.source,
        provider: summary.provider,
        modelInvocable: summary.invocation.modelInvocable,
        userInvocable: summary.invocation.userInvocable,
        ...(workspace === undefined ? {} : { workspaceId: workspace.id, workspaceTitle: workspace.title }),
        ...(context.preset === undefined || tier !== 'preset' ? {} : { preset: context.preset }),
        ...(summary.path === undefined ? {} : { path: summary.path }),
        fileMode,
        ...(summary.resourceBase === undefined ? {} : { resourceBase: summary.resourceBase }),
        readOnly: readOnly || readOnlyReason !== undefined,
        ...(readOnlyReason === undefined ? {} : { readOnlyReason }),
        disabled: false,
        tags: [],
        effective: false,
        scope: context.scope,
    };
}
function workspacePresetId(store, workspace, workspaces, deps) {
    const layers = buildWorkspaceLayers(workspace.path, workspaces);
    for (const layer of layers) {
        if (layer.kind === 'workspace') {
            const value = store.workspace(layer.workspaceId)?.defaults.agentPreset;
            if (typeof value === 'string' && value !== '')
                return value;
            continue;
        }
        if (layer.kind === 'profile') {
            const host = deps.hostDefaultPreset?.() ?? deps.presets?.()?.defaultId;
            if (typeof host === 'string' && host !== '')
                return host;
        }
    }
    const fallback = deps.hostDefaultPreset?.() ?? deps.presets?.()?.defaultId;
    return typeof fallback === 'string' && fallback !== '' ? fallback : undefined;
}
async function snapshotScope(registry, context, workspaces, signal, failures) {
    try {
        const snapshot = await registry.snapshot({ ...context.options, signal });
        const rows = snapshot.skills
            .map(summary => registryRow(summary, context, workspaces))
            .filter((row) => row !== undefined);
        if (!snapshot.complete)
            failures.push({ scope: context.label, message: 'provider discovery incomplete' });
        return { rows, effectiveKeys: rows.map(row => row.key), complete: snapshot.complete };
    }
    catch (error) {
        failures.push({ scope: context.label, message: errorMessage(error) });
        return undefined;
    }
}
async function releasePresetLease(lease) {
    if (lease === undefined)
        return;
    const dispose = lease[Symbol.asyncDispose];
    if (typeof dispose === 'function')
        await dispose.call(lease);
}
/**
 * Build the complete management catalog: filesystem roots, the registry's
 * global scope, live Agent scopes, and the current workspace's effective scope.
 * Every scope failure is isolated into `failures` so other rows survive.
 */
export async function buildSkillCatalog(deps, store, input) {
    const { signal } = input;
    signal.throwIfAborted();
    const failures = [];
    let complete = true;
    let workspaces = [];
    try {
        workspaces = [...(deps.workspaces?.()?.list() ?? [])];
    }
    catch (error) {
        failures.push({ scope: 'workspace-registry', message: errorMessage(error) });
        complete = false;
    }
    let currentWorkspace;
    if (input.workspaceId !== undefined) {
        currentWorkspace = workspaces.find(entry => entry.id === input.workspaceId);
        if (currentWorkspace === undefined)
            throw new SkillError('workspace-unavailable', 404, 'workspace is not registered');
    }
    else if (input.sessionId !== undefined) {
        if (deps.sessionContext === undefined)
            throw new SkillError('workspace-unavailable', 503, 'session context is unavailable');
        const context = await deps.sessionContext(input.sessionId, signal);
        signal.throwIfAborted();
        if (context?.cwd === undefined)
            throw new SkillError('workspace-unavailable', 404, 'session has no resolvable workspace');
        currentWorkspace = deepestWorkspaceForPath(workspaces, context.cwd);
        if (currentWorkspace === undefined)
            throw new SkillError('workspace-unavailable', 404, 'session directory is not a registered workspace');
    }
    let roots = [];
    try {
        const home = deps.homeRoots();
        roots = [
            { label: 'user-dsh', path: join(home.dshHome, 'skills'), tier: 'user', source: 'user-dsh' },
            { label: 'user-agents', path: join(home.agentsHome, 'skills'), tier: 'user', source: 'user-agents' },
            ...workspaces.flatMap((workspace) => [
                { label: `workspace:${workspace.id}:project-dsh`, path: join(workspace.path, '.dsh', 'skills'), tier: 'workspace', source: 'project-dsh', workspace },
                { label: `workspace:${workspace.id}:project-agents`, path: join(workspace.path, '.agents', 'skills'), tier: 'workspace', source: 'project-agents', workspace },
            ]),
        ];
    }
    catch (error) {
        failures.push({ scope: 'skill-roots', message: errorMessage(error) });
        complete = false;
    }
    const byKey = new Map();
    for (const root of roots) {
        await scanRoot(root, byKey, failures, signal);
        if (failures.length > 0)
            complete = false;
    }
    let registry;
    try {
        registry = deps.skills?.();
    }
    catch (error) {
        failures.push({ scope: 'skills-registry', message: errorMessage(error) });
        complete = false;
    }
    let effectiveKeys = [];
    let presetScope = 'none';
    if (registry === undefined) {
        if (!failures.some(failure => failure.scope === 'skills-registry')) {
            failures.push({ scope: 'skills-registry', message: 'skill registry is unavailable' });
        }
        complete = false;
    }
    else {
        let liveAgents = [];
        try {
            liveAgents = deps.agents?.() ?? [];
        }
        catch (error) {
            failures.push({ scope: 'agents-registry', message: errorMessage(error) });
            complete = false;
        }
        const contexts = [
            { label: 'scope:global', options: {}, scope: 'global', effective: currentWorkspace === undefined },
            ...liveAgents.map((agent, index) => {
                const cwd = agent.session?.header?.cwd;
                const workspace = cwd === undefined ? undefined : deepestWorkspaceForPath(workspaces, cwd);
                const preset = agentPresetId(agent, deps.presets?.());
                return {
                    label: `agent:${agent.id ?? index}`,
                    options: { scope: agent, ...(cwd === undefined ? {} : { cwd }) },
                    scope: 'agent',
                    ...(workspace === undefined ? {} : { workspaceId: workspace.id }),
                    ...(preset === undefined ? {} : { preset }),
                    effective: false,
                };
            }),
        ];
        let effectiveContext;
        let presetLease;
        if (currentWorkspace !== undefined) {
            const liveAgent = liveAgents.find(agent => agent.id !== undefined && agent.id === input.sessionId)
                ?? liveAgents.find(agent => {
                    const cwd = agent.session?.header?.cwd;
                    return cwd !== undefined && deepestWorkspaceForPath(workspaces, cwd)?.id === currentWorkspace?.id;
                });
            let scope;
            let preset;
            if (liveAgent !== undefined) {
                scope = liveAgent;
                presetScope = 'live-agent';
                preset = agentPresetId(liveAgent, deps.presets?.());
            }
            else {
                preset = workspacePresetId(store, currentWorkspace, workspaces, deps);
                const presets = deps.presets?.();
                if (preset !== undefined && presets !== undefined) {
                    try {
                        if (typeof presets.acquireScope !== 'function') {
                            throw new Error('agent preset scope acquisition is unavailable');
                        }
                        presetLease = await presets.acquireScope(preset);
                        scope = presetLease.key;
                        presetScope = 'standing-preset';
                    }
                    catch (error) {
                        failures.push({ scope: `preset:${preset}`, message: errorMessage(error) });
                        complete = false;
                        presetScope = 'unavailable';
                    }
                }
                else {
                    presetScope = 'unavailable';
                }
            }
            effectiveContext = {
                label: `workspace:${currentWorkspace.id}`,
                options: { ...(scope === undefined ? {} : { scope }), cwd: currentWorkspace.path },
                scope: 'workspace',
                workspaceId: currentWorkspace.id,
                ...(preset === undefined ? {} : { preset }),
                effective: true,
            };
            if (scope === undefined) {
                // Global + project layers still yield a useful effective view; the preset layer is honestly unavailable.
                if (presetScope === 'unavailable') {
                    failures.push({ scope: `preset:${currentWorkspace.id}`, message: 'preset scope cannot be enumerated' });
                    complete = false;
                }
            }
        }
        const allContexts = effectiveContext === undefined ? contexts : [...contexts, effectiveContext];
        const outcomes = [];
        try {
            for (const context of allContexts) {
                let outcome = await snapshotScope(registry, context, workspaces, signal, failures);
                if (outcome === undefined && context.effective && currentWorkspace !== undefined && presetScope === 'standing-preset') {
                    // A standing preset mount can fail independently; recompute without it and say so.
                    presetScope = 'unavailable';
                    const fallback = {
                        ...context,
                        options: { cwd: currentWorkspace.path },
                    };
                    outcome = await snapshotScope(registry, fallback, workspaces, signal, failures);
                }
                if (outcome === undefined || !outcome.complete)
                    complete = false;
                outcomes.push({ context, outcome });
                if (outcome === undefined)
                    continue;
                for (const row of outcome.rows) {
                    const existing = byKey.get(row.key);
                    if (existing === undefined) {
                        byKey.set(row.key, row);
                    }
                    else {
                        // The registry supplies invocation policy and provider metadata; the
                        // scanned filesystem entry keeps the validated file scope.
                        byKey.set(row.key, {
                            ...existing,
                            description: row.description,
                            ...(row.whenToUse === undefined ? {} : { whenToUse: row.whenToUse }),
                            modelInvocable: row.modelInvocable,
                            userInvocable: row.userInvocable,
                            ...(row.preset === undefined ? {} : { preset: row.preset }),
                            ...(row.path === undefined && existing.path !== undefined ? { path: existing.path } : {}),
                            ...(row.resourceBase === undefined && existing.resourceBase !== undefined ? { resourceBase: existing.resourceBase } : {}),
                            readOnly: existing.readOnly && row.readOnly,
                            ...(existing.readOnlyReason === undefined && row.readOnlyReason !== undefined ? { readOnlyReason: row.readOnlyReason } : {}),
                            ...(existing.preset === undefined && row.preset !== undefined ? { preset: row.preset } : {}),
                        });
                    }
                }
            }
        }
        finally {
            await releasePresetLease(presetLease);
        }
        const effectiveOutcome = outcomes.find(item => item.context.effective)?.outcome;
        if (effectiveOutcome !== undefined) {
            effectiveKeys = [...effectiveOutcome.effectiveKeys];
        }
        else if (currentWorkspace === undefined) {
            const globalOutcome = outcomes.find(item => item.context.label === 'scope:global')?.outcome;
            if (globalOutcome !== undefined)
                effectiveKeys = [...globalOutcome.effectiveKeys];
        }
        if (currentWorkspace !== undefined && effectiveOutcome === undefined)
            complete = false;
        if (currentWorkspace !== undefined && presetScope === 'standing-preset' && effectiveOutcome === undefined)
            presetScope = 'unavailable';
    }
    const tags = store.allSkillTags();
    const effectiveSet = new Set(effectiveKeys);
    const rows = [...byKey.values()].map(row => ({
        ...row,
        tags: tags.get(row.key) ?? [],
        effective: effectiveSet.has(row.key),
    }));
    const relevant = currentWorkspace === undefined
        ? rows.filter(row => row.workspaceId === undefined)
        : rows.filter(row => row.workspaceId === undefined || row.workspaceId === currentWorkspace.id);
    const winnerByName = new Map();
    for (const row of relevant) {
        if (row.effective && !winnerByName.has(row.name))
            winnerByName.set(row.name, row.key);
    }
    const marked = rows.map(row => {
        if (row.effective)
            return row;
        const winner = relevant.includes(row) ? winnerByName.get(row.name) : undefined;
        return winner === undefined || winner === row.key ? row : { ...row, shadowedBy: winner };
    });
    marked.sort((left, right) => {
        const tierDelta = TIER_ORDER.indexOf(left.tier) - TIER_ORDER.indexOf(right.tier);
        if (tierDelta !== 0)
            return tierDelta;
        const workspaceDelta = (left.workspaceTitle ?? '').localeCompare(right.workspaceTitle ?? '');
        if (workspaceDelta !== 0)
            return workspaceDelta;
        const nameDelta = left.name.localeCompare(right.name);
        if (nameDelta !== 0)
            return nameDelta;
        return left.key.localeCompare(right.key);
    });
    return {
        rows: marked,
        ...(currentWorkspace === undefined ? {} : {
            currentWorkspace: { id: currentWorkspace.id, title: currentWorkspace.title, path: currentWorkspace.path },
        }),
        effectiveKeys,
        presetScope,
        complete,
        failures,
    };
}
//# sourceMappingURL=skill-inventory.js.map