import { describe, expect, it } from 'vitest'
import {
  MAX_TAGS_PER_SKILL,
  normalizeSkillTags,
  parseSkillIdentityKey,
  skillIdentityKey,
} from '../../src/skill-identity.ts'
import { parseSkillDocument, validateSkillDocument } from '../../src/skill-document.ts'

describe('skill identity keys', () => {
  it('round-trips every identity field and refuses invalid keys', () => {
    const identity = {
      tier: 'workspace' as const,
      workspaceId: 'ws|weird',
      source: 'project-dsh',
      provider: 'filesystem',
      name: 'writing-skills',
    }
    const key = skillIdentityKey(identity)
    expect(parseSkillIdentityKey(key)).toEqual(identity)
    expect(key.split('|')).toHaveLength(5)
    expect(parseSkillIdentityKey('user||user-dsh|filesystem|UPPER')).toBeUndefined()
    expect(parseSkillIdentityKey('bogus||user-dsh|filesystem|abc')).toBeUndefined()
    expect(parseSkillIdentityKey('workspace||project-dsh|filesystem|abc')).toBeUndefined()
    expect(parseSkillIdentityKey('user||user-dsh|filesystem')).toBeUndefined()
    expect(parseSkillIdentityKey('user|not-allowed|user-dsh|filesystem|abc')).toBeUndefined()
  })
})

describe('skill tag normalization', () => {
  it('trims, drops blanks, and deduplicates while preserving order', () => {
    expect(normalizeSkillTags(['  alpha ', 'beta', 'alpha', '', '  '])).toEqual(['alpha', 'beta'])
  })

  it('rejects oversized tags, non-string tags, and oversized tag lists', () => {
    expect(() => normalizeSkillTags(['x'.repeat(33)])).toThrowError(expect.objectContaining({ code: 'tags-invalid' }))
    expect(() => normalizeSkillTags([42])).toThrowError(expect.objectContaining({ code: 'tags-invalid' }))
    expect(() => normalizeSkillTags('alpha')).toThrowError(expect.objectContaining({ code: 'tags-invalid' }))
    const tooMany = Array.from({ length: MAX_TAGS_PER_SKILL + 1 }, (_, index) => `t${index}`)
    expect(() => normalizeSkillTags(tooMany)).toThrowError(expect.objectContaining({ code: 'tags-invalid' }))
  })
})

describe('skill document validation', () => {
  it('accepts valid frontmatter and reads invocation flags', () => {
    const result = parseSkillDocument('---\nname: my-skill\ndescription: A skill\ndisable-model-invocation: true\nuser-invocable: false\n---\nbody\n')
    expect(result).toMatchObject({ ok: true, value: { name: 'my-skill', description: 'A skill', modelInvocable: false, userInvocable: false } })
  })

  it('rejects invalid YAML, invalid names, and missing descriptions', () => {
    expect(validateSkillDocument('---\nname: my-skill\ndescription: github: oops\n---\n')).not.toEqual([])
    expect(validateSkillDocument('---\nname: Bad_Name\ndescription: A skill\n---\n')).not.toEqual([])
    expect(validateSkillDocument('---\nname: my-skill\n---\n')).toContain('missing description (must be a string)')
    expect(validateSkillDocument('no frontmatter')).not.toEqual([])
  })
})
