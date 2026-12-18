/** One expected skill-management refusal; the gateway maps it to a stable response. */
export class SkillError extends Error {
    code;
    status;
    constructor(code, status, message) {
        super(message ?? code);
        this.code = code;
        this.status = status;
        this.name = 'SkillError';
    }
}
//# sourceMappingURL=skill-errors.js.map