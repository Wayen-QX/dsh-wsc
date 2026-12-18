import { z } from 'zod';
import { type ConfigLayer } from './layers.ts';
/** The two supported tool exposure policies. */
export declare const toolExposureSchema: z.ZodEnum<{
    "on-demand": "on-demand";
    resident: "resident";
}>;
export type ToolExposure = z.infer<typeof toolExposureSchema>;
/** A stored tool policy keyed by the Host's real registered tool name. */
export declare const toolPolicyMapSchema: z.ZodRecord<z.ZodString, z.ZodEnum<{
    "on-demand": "on-demand";
    resident: "resident";
}>>;
export type ToolPolicyMap = z.infer<typeof toolPolicyMapSchema>;
/** Four optional defaults applied only when a new root session is created. */
export declare const sessionDefaultsSchema: z.ZodObject<{
    model: z.ZodOptional<z.ZodObject<{
        provider: z.ZodString;
        model: z.ZodString;
    }, z.core.$strip>>;
    agentPreset: z.ZodOptional<z.ZodString>;
    permissionMode: z.ZodOptional<z.ZodString>;
    reasoningEffort: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type SessionDefaults = z.infer<typeof sessionDefaultsSchema>;
/** Profile-only custom grouping; grouping never changes exposure policy. */
export declare const customGroupSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    members: z.ZodArray<z.ZodString>;
    order: z.ZodNumber;
}, z.core.$strict>;
export type CustomGroup = z.infer<typeof customGroupSchema>;
/** Model-side Skill policy; user invocation eligibility remains Host-owned. */
export declare const skillPolicyMapSchema: z.ZodRecord<z.ZodString, z.ZodBoolean>;
export type SkillPolicyMap = z.infer<typeof skillPolicyMapSchema>;
/** The Profile-level configuration stored in the domain global slot. */
export declare const profileConfigSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    revision: z.ZodNumber;
    tools: z.ZodRecord<z.ZodString, z.ZodEnum<{
        "on-demand": "on-demand";
        resident: "resident";
    }>>;
    defaults: z.ZodObject<{
        model: z.ZodOptional<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        agentPreset: z.ZodOptional<z.ZodString>;
        permissionMode: z.ZodOptional<z.ZodString>;
        reasoningEffort: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    skills: z.ZodRecord<z.ZodString, z.ZodBoolean>;
    groups: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        members: z.ZodArray<z.ZodString>;
        order: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type ProfileConfig = z.infer<typeof profileConfigSchema>;
/** A Workspace overlay. Omitted fields mean "follow Profile". */
export declare const workspaceOverrideSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    workspaceId: z.ZodString;
    revision: z.ZodNumber;
    tools: z.ZodRecord<z.ZodString, z.ZodEnum<{
        "on-demand": "on-demand";
        resident: "resident";
    }>>;
    defaults: z.ZodObject<{
        model: z.ZodOptional<z.ZodObject<{
            provider: z.ZodString;
            model: z.ZodString;
        }, z.core.$strip>>;
        agentPreset: z.ZodOptional<z.ZodString>;
        permissionMode: z.ZodOptional<z.ZodString>;
        reasoningEffort: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    skills: z.ZodRecord<z.ZodString, z.ZodBoolean>;
}, z.core.$strict>;
export type WorkspaceOverride = z.infer<typeof workspaceOverrideSchema>;
/** WSC-owned custom tags for one skill identity; never written into skill files. */
export declare const skillTagEntrySchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    tags: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
export type SkillTagEntry = z.infer<typeof skillTagEntrySchema>;
/** Empty initial Profile state: all tools are on-demand by policy default. */
export declare const initialProfileConfig: ProfileConfig;
/** Versioned durable storage domain for Profile defaults and Workspace overrides. */
export declare const workspaceConfigDomain: {
    name: string;
    version: number;
    global: {
        schema: z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            revision: z.ZodNumber;
            tools: z.ZodRecord<z.ZodString, z.ZodEnum<{
                "on-demand": "on-demand";
                resident: "resident";
            }>>;
            defaults: z.ZodObject<{
                model: z.ZodOptional<z.ZodObject<{
                    provider: z.ZodString;
                    model: z.ZodString;
                }, z.core.$strip>>;
                agentPreset: z.ZodOptional<z.ZodString>;
                permissionMode: z.ZodOptional<z.ZodString>;
                reasoningEffort: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>;
            skills: z.ZodRecord<z.ZodString, z.ZodBoolean>;
            groups: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                name: z.ZodString;
                members: z.ZodArray<z.ZodString>;
                order: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        initial: {
            schemaVersion: 1;
            revision: number;
            tools: Record<string, "on-demand" | "resident">;
            defaults: {
                model?: {
                    provider: string;
                    model: string;
                } | undefined;
                agentPreset?: string | undefined;
                permissionMode?: string | undefined;
                reasoningEffort?: string | undefined;
            };
            skills: Record<string, boolean>;
            groups: {
                id: string;
                name: string;
                members: string[];
                order: number;
            }[];
        };
    };
    tables: {
        workspace_overrides: import("@deepseek-ai/dsh-storage-domain").DomainTableSpec<string, {
            schemaVersion: 1;
            workspaceId: string;
            revision: number;
            tools: Record<string, "on-demand" | "resident">;
            defaults: {
                model?: {
                    provider: string;
                    model: string;
                } | undefined;
                agentPreset?: string | undefined;
                permissionMode?: string | undefined;
                reasoningEffort?: string | undefined;
            };
            skills: Record<string, boolean>;
        }>;
        skill_tags: import("@deepseek-ai/dsh-storage-domain").DomainTableSpec<string, {
            schemaVersion: 1;
            tags: string[];
        }>;
    };
};
export type WorkspaceConfigDomain = typeof workspaceConfigDomain;
export type ConfigSource = 'workspace' | 'profile' | 'default';
export interface EffectiveToolPolicy {
    readonly name: string;
    readonly exposure: ToolExposure;
    readonly source: ConfigSource;
    readonly explicit: boolean;
    /** The ordered layer that supplied the effective value. */
    readonly layer: ConfigLayer;
}
/**
 * Resolve one tool through the ordered layer chain.
 * @param name - exact Host tool name.
 * @param layers - deepest workspace layer first, then Profile and default.
 * @param overrideOf - reads one workspace's stored override.
 * @param profile - the Profile configuration.
 * @returns the effective exposure and the layer that supplied it.
 */
export declare function resolveToolPolicy(name: string, layers: readonly ConfigLayer[], overrideOf: (workspaceId: string) => WorkspaceOverride | undefined, profile: ProfileConfig): EffectiveToolPolicy;
/** Resolve a set of tool names through the same layer chain, without inventing group membership. */
export declare function resolveToolPolicies(names: readonly string[], layers: readonly ConfigLayer[], overrideOf: (workspaceId: string) => WorkspaceOverride | undefined, profile: ProfileConfig): EffectiveToolPolicy[];
/** Set or remove one Profile policy without mutating the stored object. */
export declare function withProfileToolPolicy(profile: ProfileConfig, name: string, exposure: ToolExposure | undefined): ProfileConfig;
/** Set or remove one Workspace policy; removal restores Profile follow mode. */
export declare function withWorkspaceToolPolicy(workspace: WorkspaceOverride, name: string, exposure: ToolExposure | undefined): WorkspaceOverride;
/** Whether a Profile tool can be explicitly overridden to on-demand. */
export declare function canOverrideResidentToOnDemand(profileExposure: ToolExposure | undefined): boolean;
//# sourceMappingURL=workspace-config.d.ts.map