/** Stable client-facing failure codes for the skill management surface. */
export type SkillErrorCode = 'unknown-skill' | 'skill-read-only' | 'skill-exists' | 'skill-document-invalid' | 'skill-path-forbidden' | 'skill-too-large' | 'zip-invalid' | 'zip-too-large' | 'tags-invalid' | 'workspace-unavailable';
/** One expected skill-management refusal; the gateway maps it to a stable response. */
export declare class SkillError extends Error {
    readonly code: SkillErrorCode;
    readonly status: number;
    constructor(code: SkillErrorCode, status: number, message?: string);
}
//# sourceMappingURL=skill-errors.d.ts.map