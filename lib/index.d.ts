/**
 * dsh-wsc: DSH Workspace Control with on-demand tool exposure.
 *
 * Strict PTC keeps the Host transport and uses a budgeted tool listing.
 * Discovery never grants execution: approvals, guards and events stay on the Host.
 * @module dsh-wsc
 */
import type { Context } from '@deepseek-ai/cordis';
import { ToolSearchEngine } from './engine.ts';
import type { ToolSearchConfig } from './types.ts';
export declare const name = "dsh-wsc";
export declare const inject: string[];
export declare const Config: import("@deepseek-ai/schemastery").default<ToolSearchConfig>;
/**
 * Register Web management and, when unclaimed, the discovery bridge.
 * @param ctx - the plugin context.
 * @param config - validated static tuning from cordis.yml.
 * @returns the engine instance (usable by the runtime and tests).
 */
export declare function apply(ctx: Context, config: ToolSearchConfig): ToolSearchEngine;
//# sourceMappingURL=index.d.ts.map