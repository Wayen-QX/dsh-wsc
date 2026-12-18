/**
 * Workspace-scoped new-session defaults.
 *
 * Model, reasoning effort, permission mode and Agent Preset resolve through
 * the same directory-prefix layer chain as tool policy. Only an explicit workspace
 * layer contributes; the Profile layer is the Host's own default and is applied
 * by the Host, so WSC leaves it untouched.
 *
 * @module dsh-wsc/session-defaults
 */
import { type ConfigLayer } from './layers.ts';
import { type WorkspaceRegistryLike } from './config-store.ts';
import type { WorkspaceOverride } from './workspace-config.ts';
/** One resolved field plus the workspace layer that supplied it. */
export interface ResolvedDefault<T> {
    readonly value: T;
    readonly layer: ConfigLayer;
}
/** Fields WSC applies to a newly created root session. */
export interface ResolvedWorkspaceDefaults {
    readonly model?: ResolvedDefault<{
        readonly provider: string;
        readonly model: string;
    }>;
    readonly reasoningEffort?: ResolvedDefault<string>;
    readonly permissionMode?: ResolvedDefault<string>;
    /** Agent Preset; applied before any other selection because rebinding re-mounts the composition. */
    readonly agentPreset?: ResolvedDefault<string>;
}
/**
 * Resolve the workspace layer of each new-session default.
 * @param layers - ordered workspace/Profile/default layers.
 * @param overrideOf - reads one workspace's stored override.
 * @returns each explicitly configured field with its layer; absent otherwise.
 */
export declare function resolveWorkspaceDefaults(layers: readonly ConfigLayer[], overrideOf: (workspaceId: string) => WorkspaceOverride | undefined): ResolvedWorkspaceDefaults;
/** Minimal Agent face used when a session is created. */
export interface SessionDefaultAgent {
    readonly session: {
        readonly header?: {
            readonly cwd?: string;
            readonly origin?: string;
            readonly agentPreset?: string;
        };
        requestHeader?(): unknown;
    };
    readonly model?: {
        select(selection: {
            provider: string;
            model: string;
            reasoningEffort?: string;
        }): void;
    };
}
/** Minimal permission service face used to apply a workspace preset. */
export interface SessionDefaultPermission {
    catalog(): {
        readonly options: readonly {
            readonly value: string;
        }[];
        readonly defaultOptions?: readonly {
            readonly value: string;
        }[];
    };
    set(session: unknown, name: string): void;
}
/** Minimal Agent Preset registry face used while a session is still blank. */
export interface SessionDefaultPreset {
    resolve(id?: string): Promise<{
        readonly id: string;
        readonly broken?: unknown;
    }>;
    select(agent: unknown, id: string): Promise<string>;
}
/** Inputs for applying workspace defaults to one created Agent. */
export interface ApplyWorkspaceDefaultsInput {
    readonly agent: SessionDefaultAgent;
    /** The Host lifecycle source that emitted `agent/created`. */
    readonly source: 'startup' | 'resume' | 'clear' | 'compact';
    /** The Host's current default preset, used to recognize an explicit initial choice. */
    readonly hostDefault: string | undefined;
    readonly store: {
        readonly workspace: (workspaceId: string) => WorkspaceOverride | undefined;
    } | undefined;
    readonly registry?: WorkspaceRegistryLike | undefined;
    readonly permission?: SessionDefaultPermission | undefined;
    readonly preset?: SessionDefaultPreset | undefined;
    readonly warn: (message: string) => void;
}
/** Inputs for enforcing an Agent Preset at the new-conversation boundary. */
export interface ApplyNewConversationPresetInput {
    readonly agent?: SessionDefaultAgent | undefined;
    /** The preset explicitly named by the new-conversation request, if any. */
    readonly requestAgentPreset?: unknown;
    readonly store?: {
        readonly workspace: (workspaceId: string) => WorkspaceOverride | undefined;
    } | undefined;
    readonly registry?: WorkspaceRegistryLike | undefined;
    readonly preset?: SessionDefaultPreset | undefined;
    readonly warn: (message: string) => void;
}
/**
 * Apply workspace-scoped defaults to one newly created root Agent.
 *
 * Runs only for a `startup` root session that has not recorded a request, so an
 * existing or already-started conversation is never rewritten. Invalid stored
 * values are skipped with a warning; failures never block creation.
 * @param input - Agent, configuration store, workspace registry and warning sink.
 */
export declare function applyWorkspaceSessionDefaults(input: ApplyWorkspaceDefaultsInput): Promise<void>;
/**
 * Enforce the Agent Preset at a new-conversation create/reuse boundary.
 *
 * An explicit request preset wins. Otherwise the current workspace layer's
 * valid preset is applied to the still-blank root Session. This runs after the
 * Host has finished its own create/reuse work, so it also covers the case where
 * the Host does nothing because its current preset already equals its default
 * and therefore records no `agent-preset/selected` event.
 * @param input - Live Agent, request preset, configuration store and Host services.
 * @returns the preset committed by WSC, or undefined when nothing was changed.
 */
export declare function applyNewConversationPreset(input: ApplyNewConversationPresetInput): Promise<string | undefined>;
//# sourceMappingURL=session-defaults.d.ts.map