import { parse as parseYaml } from 'yaml';
import { isSkillName } from "./skill-identity.js";
function readFrontmatter(content) {
    const lines = content.split('\n');
    if ((lines[0] ?? '').replace(/\r$/, '') !== '---')
        return undefined;
    let closing = -1;
    for (let index = 1; index < lines.length; index += 1) {
        if (lines[index].replace(/\r$/, '') === '---') {
            closing = index;
            break;
        }
    }
    if (closing < 0)
        return undefined;
    let parsed;
    try {
        parsed = parseYaml(lines.slice(1, closing).join('\n'));
    }
    catch (error) {
        const position = error.linePos?.[0];
        const where = position === undefined ? '' : ` (line ${position.line}, column ${position.col})`;
        const reason = error instanceof Error ? error.message.split('\n')[0] : String(error);
        return {
            data: {},
            errors: [
                `frontmatter is not valid YAML${where}: ${reason}`,
                'A common cause is a value containing a colon followed by a space; quote the value in YAML.',
            ],
        };
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return { data: {}, errors: ['frontmatter must be a key-value mapping'] };
    }
    return { data: parsed, errors: [] };
}
function frontmatterBoolean(data, key) {
    if (!Object.hasOwn(data, key))
        return undefined;
    const value = data[key];
    if (typeof value === 'boolean')
        return value;
    if (value === 1 || value === '1')
        return true;
    if (value === 0 || value === '0')
        return false;
    if (typeof value === 'string') {
        switch (value.toLowerCase()) {
            case 'true':
            case 'yes':
            case 'on': return true;
            case 'false':
            case 'no':
            case 'off': return false;
        }
    }
    throw new TypeError(`frontmatter field "${key}" must be a boolean`);
}
/**
 * Parse and validate a skill document with the Host's YAML semantics, so the
 * editor cannot save (or import) a file the Host would silently drop.
 * @param content - full SKILL.md or flat-skill Markdown text.
 * @returns immutable metadata or the concrete validation problems.
 */
export function parseSkillDocument(content) {
    const parts = readFrontmatter(content);
    if (parts === undefined) {
        return {
            ok: false,
            errors: ['frontmatter must start with a standalone `---` line and close with another `---` line'],
        };
    }
    if (parts.errors.length > 0)
        return { ok: false, errors: parts.errors };
    const data = parts.data;
    const errors = [];
    const name = data.name;
    const description = data.description;
    if (typeof name !== 'string' || name.trim() === '') {
        errors.push('missing name (must be a string)');
    }
    else if (!isSkillName(name)) {
        errors.push(`name "${name}" is invalid: use lowercase letters, digits, and hyphens, e.g. writing-skills`);
    }
    if (typeof description !== 'string' || description.trim() === '') {
        errors.push('missing description (must be a string)');
    }
    for (const legacy of ['disableModelInvocation', 'modelInvocable', 'userInvocable']) {
        if (Object.hasOwn(data, legacy)) {
            const canonical = legacy === 'userInvocable' ? 'user-invocable' : 'disable-model-invocation';
            errors.push(`frontmatter field "${legacy}" is unsupported; use "${canonical}"`);
        }
    }
    let disableModelInvocation;
    let userInvocable;
    try {
        disableModelInvocation = frontmatterBoolean(data, 'disable-model-invocation');
        userInvocable = frontmatterBoolean(data, 'user-invocable');
    }
    catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
    }
    const whenToUse = data.whenToUse;
    if (whenToUse !== undefined && typeof whenToUse !== 'string') {
        errors.push('whenToUse must be a string');
    }
    if (errors.length > 0 || typeof name !== 'string' || typeof description !== 'string') {
        return { ok: false, errors };
    }
    return {
        ok: true,
        value: {
            name,
            description,
            ...(typeof whenToUse === 'string' ? { whenToUse } : {}),
            modelInvocable: disableModelInvocation !== true,
            userInvocable: userInvocable !== false,
        },
    };
}
/** Validation helper used by write/import paths; an empty list means acceptable. */
export function validateSkillDocument(content) {
    const result = parseSkillDocument(content);
    return result.ok ? [] : [...result.errors];
}
//# sourceMappingURL=skill-document.js.map