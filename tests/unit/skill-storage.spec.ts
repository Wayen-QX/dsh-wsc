import { describe, expect, it } from 'vitest'
import { WorkspaceConfigStore, createMemoryWorkspaceConfigDomain } from '../../src/config-store.ts'
import { initialProfileConfig, type WorkspaceOverride } from '../../src/workspace-config.ts'

function override(revision: number): WorkspaceOverride {
  return { schemaVersion: 1, workspaceId: 'ws-1', revision, tools: { tool_a: 'resident' }, defaults: {}, skills: {} }
}

describe('skill tag storage', () => {
  it('round-trips tags through the skill_tags table without advancing policy revisions', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    await store.saveProfile({ ...initialProfileConfig, revision: 1, tools: { tool_a: 'resident' } }, 0)
    await store.saveWorkspace(override(1), 0)
    const key = 'user||user-dsh|filesystem|alpha'
    expect(store.skillTags(key)).toEqual([])
    await store.saveSkillTags(key, ['one', 'two'])
    expect(store.skillTags(key)).toEqual(['one', 'two'])
    expect(store.profile().revision).toBe(1)
    expect(store.workspace('ws-1')).toMatchObject({ revision: 1, tools: { tool_a: 'resident' } })
    await store.saveSkillTags(key, [])
    expect(store.skillTags(key)).toEqual([])
    expect(store.allSkillTags().has(key)).toBe(false)
  })

  it('keeps stale entries readable until a skill reappears', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    await store.saveSkillTags('preset||custom|filesystem|gone', ['keep'])
    expect(store.allSkillTags().get('preset||custom|filesystem|gone')).toEqual(['keep'])
    expect(new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain()).skillTags('preset||custom|filesystem|gone')).toEqual([])
  })
})
