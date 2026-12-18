/** Five management tiers; system built-ins never mix with user-added skills. */
export declare const SKILL_TIERS: readonly ["system", "user", "workspace", "preset", "plugin"];
export type SkillTier = typeof SKILL_TIERS[number];
/** The public kebab-case skill-name grammar (`isSkillName` in `@deepseek-ai/dsh-skill`). */
export declare const SKILL_NAME_PATTERN: RegExp;
export declare function isSkillName(value: string): boolean;
export interface SkillIdentity {
    readonly tier: SkillTier;
    readonly workspaceId?: string;
    readonly source: string;
    readonly provider: string;
    readonly name: string;
}
/**
 * Stable identity for tags and file allowlists. Every variable field is
 * URI-encoded, so a provider or workspace id containing `|` cannot forge
 * another tuple.
 */
export declare function skillIdentityKey(identity: SkillIdentity): string;
/** Parse a key produced by {@link skillIdentityKey}; malformed keys are refused. */
export declare function parseSkillIdentityKey(key: string): SkillIdentity | undefined;
export declare const MAX_TAGS_PER_SKILL = 20;
export declare const MAX_TAG_LENGTH = 32;
/**
 * Trim, drop blanks, reject oversized entries/lists, and deduplicate while
 * preserving the user's order. Invalid input is a stable `tags-invalid`.
 */
export declare function normalizeSkillTags(input: unknown): string[];
//# sourceMappingURL=skill-identity.d.ts.map