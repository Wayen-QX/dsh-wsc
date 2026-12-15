/** Stable client-facing failure codes for the skill management surface. */
export type SkillErrorCode =
  | 'unknown-skill'
  | 'skill-read-only'
  | 'skill-exists'
  | 'skill-document-invalid'
  | 'skill-path-forbidden'
  | 'skill-too-large'
  | 'zip-invalid'
  | 'zip-too-large'
  | 'tags-invalid'
  | 'workspace-unavailable'

/** One expected skill-management refusal; the gateway maps it to a stable response. */
export class SkillError extends Error {
  constructor(
    readonly code: SkillErrorCode,
    readonly status: number,
    message?: string,
  ) {
    super(message ?? code)
    this.name = 'SkillError'
  }
}
