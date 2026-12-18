import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import { resolveLayered } from "./layers.js";
/** The two supported tool exposure policies. */
export const toolExposureSchema = z.enum(['on-demand', 'resident']);
/** A stored tool policy keyed by the Host's real registered tool name. */
export const toolPolicyMapSchema = z.record(z.string(), toolExposureSchema);
/** Four optional defaults applied only when a new root session is created. */
export const sessionDefaultsSchema = z.object({
    model: z.object({ provider: z.string().min(1), model: z.string().min(1) }).optional(),
    agentPreset: z.string().min(1).optional(),
    permissionMode: z.string().min(1).optional(),
    reasoningEffort: z.string().min(1).optional(),
}).strict();
/** Profile-only custom grouping; grouping never changes exposure policy. */
export const customGroupSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    members: z.array(z.string().min(1)),
    order: z.number().int().nonnegative(),
}).strict();
/** Model-side Skill policy; user invocation eligibility remains Host-owned. */
export const skillPolicyMapSchema = z.record(z.string(), z.boolean());
/** The Profile-level configuration stored in the domain global slot. */
export const profileConfigSchema = z.object({
    schemaVersion: z.literal(1),
    revision: z.number().int().nonnegative(),
    tools: toolPolicyMapSchema,
    defaults: sessionDefaultsSchema,
    skills: skillPolicyMapSchema,
    groups: z.array(customGroupSchema),
}).strict();
/** A Workspace overlay. Omitted fields mean "follow Profile". */
export const workspaceOverrideSchema = z.object({
    schemaVersion: z.literal(1),
    workspaceId: z.string().min(1),
    revision: z.number().int().nonnegative(),
    tools: toolPolicyMapSchema,
    defaults: sessionDefaultsSchema,
    skills: skillPolicyMapSchema,
}).strict();
/** WSC-owned custom tags for one skill identity; never written into skill files. */
export const skillTagEntrySchema = z.object({
    schemaVersion: z.literal(1),
    tags: z.array(z.string().min(1).max(32)).max(20),
}).strict();
/** Empty initial Profile state: all tools are on-demand by policy default. */
export const initialProfileConfig = {
    schemaVersion: 1,
    revision: 0,
    tools: {},
    defaults: {},
    skills: {},
    groups: [],
};
/** Versioned durable storage domain for Profile defaults and Workspace overrides. */
export const workspaceConfigDomain = defineDomain({
    name: 'dsh_wsc_config',
    version: 1,
    global: {
        schema: profileConfigSchema,
        initial: initialProfileConfig,
    },
    tables: {
        workspace_overrides: domainTable(workspaceOverrideSchema),
        skill_tags: domainTable(skillTagEntrySchema),
    },
});
/**
 * Resolve one tool through the ordered layer chain.
 * @param name - exact Host tool name.
 * @param layers - deepest workspace layer first, then Profile and default.
 * @param overrideOf - reads one workspace's stored override.
 * @param profile - the Profile configuration.
 * @returns the effective exposure and the layer that supplied it.
 */
export function resolveToolPolicy(name, layers, overrideOf, profile) {
    const resolved = resolveLayered(layers, layer => {
        if (layer.kind === 'workspace')
            return overrideOf(layer.workspaceId)?.tools[name];
        if (layer.kind === 'profile')
            return profile.tools[name];
        return undefined;
    }, 'on-demand');
    return {
        name,
        exposure: resolved.value,
        source: resolved.layer.kind,
        explicit: resolved.layer.kind !== 'default',
        layer: resolved.layer,
    };
}
/** Resolve a set of tool names through the same layer chain, without inventing group membership. */
export function resolveToolPolicies(names, layers, overrideOf, profile) {
    return names.map(name => resolveToolPolicy(name, layers, overrideOf, profile));
}
/** Set or remove one Profile policy without mutating the stored object. */
export function withProfileToolPolicy(profile, name, exposure) {
    const tools = { ...profile.tools };
    if (exposure === undefined || exposure === 'on-demand')
        delete tools[name];
    else
        tools[name] = exposure;
    return { ...profile, revision: profile.revision + 1, tools };
}
/** Set or remove one Workspace policy; removal restores Profile follow mode. */
export function withWorkspaceToolPolicy(workspace, name, exposure) {
    const tools = { ...workspace.tools };
    if (exposure === undefined)
        delete tools[name];
    else
        tools[name] = exposure;
    return { ...workspace, revision: workspace.revision + 1, tools };
}
/** Whether a Profile tool can be explicitly overridden to on-demand. */
export function canOverrideResidentToOnDemand(profileExposure) {
    return profileExposure === 'resident';
}
//# sourceMappingURL=workspace-config.js.map