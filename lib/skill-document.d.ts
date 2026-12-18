/** Invocation-relevant fields read from a skill document. */
export interface ParsedSkillDocument {
    readonly name: string;
    readonly description: string;
    readonly whenToUse?: string;
    readonly modelInvocable: boolean;
    readonly userInvocable: boolean;
}
export type SkillDocumentResult = {
    readonly ok: true;
    readonly value: ParsedSkillDocument;
} | {
    readonly ok: false;
    readonly errors: readonly string[];
};
/**
 * Parse and validate a skill document with the Host's YAML semantics, so the
 * editor cannot save (or import) a file the Host would silently drop.
 * @param content - full SKILL.md or flat-skill Markdown text.
 * @returns immutable metadata or the concrete validation problems.
 */
export declare function parseSkillDocument(content: string): SkillDocumentResult;
/** Validation helper used by write/import paths; an empty list means acceptable. */
export declare function validateSkillDocument(content: string): string[];
//# sourceMappingURL=skill-document.d.ts.map