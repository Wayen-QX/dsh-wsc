import { SkillError } from "./skill-errors.js";
/** Five management tiers; system built-ins never mix with user-added skills. */
export const SKILL_TIERS = ['system', 'user', 'workspace', 'preset', 'plugin'];
/** The public kebab-case skill-name grammar (`isSkillName` in `@deepseek-ai/dsh-skill`). */
export const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function isSkillName(value) {
    return SKILL_NAME_PATTERN.test(value);
}
/**
 * Stable identity for tags and file allowlists. Every variable field is
 * URI-encoded, so a provider or workspace id containing `|` cannot forge
 * another tuple.
 */
export function skillIdentityKey(identity) {
    return [
        identity.tier,
        encodeURIComponent(identity.workspaceId ?? ''),
        encodeURIComponent(identity.source),
        encodeURIComponent(identity.provider),
        encodeURIComponent(identity.name),
    ].join('|');
}
/** Parse a key produced by {@link skillIdentityKey}; malformed keys are refused. */
export function parseSkillIdentityKey(key) {
    if (key.length > 1024)
        return undefined;
    const parts = key.split('|');
    if (parts.length !== 5)
        return undefined;
    const [tier, workspaceRaw, sourceRaw, providerRaw, nameRaw] = parts;
    if (!SKILL_TIERS.includes(tier ?? ''))
        return undefined;
    let workspaceId;
    let source;
    let provider;
    let name;
    try {
        workspaceId = decodeURIComponent(workspaceRaw ?? '');
        source = decodeURIComponent(sourceRaw ?? '');
        provider = decodeURIComponent(providerRaw ?? '');
        name = decodeURIComponent(nameRaw ?? '');
    }
    catch {
        return undefined;
    }
    if (name === '' || !isSkillName(name))
        return undefined;
    if (source === '' || provider === '')
        return undefined;
    if (workspaceId === '' && (tier === 'workspace'))
        return undefined;
    if (workspaceId !== '' && tier !== 'workspace')
        return undefined;
    return {
        tier: tier,
        ...(workspaceId === '' ? {} : { workspaceId }),
        source,
        provider,
        name,
    };
}
export const MAX_TAGS_PER_SKILL = 20;
export const MAX_TAG_LENGTH = 32;
/**
 * Trim, drop blanks, reject oversized entries/lists, and deduplicate while
 * preserving the user's order. Invalid input is a stable `tags-invalid`.
 */
export function normalizeSkillTags(input) {
    if (!Array.isArray(input))
        throw new SkillError('tags-invalid', 400, 'tags must be an array');
    if (input.length > 100)
        throw new SkillError('tags-invalid', 400, 'too many tag entries');
    const tags = [];
    const seen = new Set();
    for (const raw of input) {
        if (typeof raw !== 'string')
            throw new SkillError('tags-invalid', 400, 'each tag must be a string');
        const tag = raw.trim();
        if (tag === '')
            continue;
        if (tag.length > MAX_TAG_LENGTH)
            throw new SkillError('tags-invalid', 400, `a tag exceeds ${MAX_TAG_LENGTH} characters`);
        if (/[\u0000-\u001f\u007f]/.test(tag))
            throw new SkillError('tags-invalid', 400, 'tags cannot contain control characters');
        if (seen.has(tag))
            continue;
        seen.add(tag);
        tags.push(tag);
    }
    if (tags.length > MAX_TAGS_PER_SKILL)
        throw new SkillError('tags-invalid', 400, `a skill may have at most ${MAX_TAGS_PER_SKILL} tags`);
    return tags;
}
//# sourceMappingURL=skill-identity.js.map