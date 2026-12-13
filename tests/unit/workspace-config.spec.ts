import { describe, expect, it } from 'vitest'
import type { ConfigLayer } from '../../src/layers.ts'
import {
  canOverrideResidentToOnDemand,
  initialProfileConfig,
  resolveToolPolicy,
  resolveToolPolicies,
  withProfileToolPolicy,
  withWorkspaceToolPolicy,
  type ProfileConfig,
  type WorkspaceOverride,
} from '../../src/workspace-config.ts'

const profile: ProfileConfig = {
  ...initialProfileConfig,
  tools: { resident_tool: 'resident' },
  defaults: { agentPreset: 'standard' },
}

const workspace: WorkspaceOverride = {
  schemaVersion: 1,
  workspaceId: 'workspace-1',
  revision: 3,
  tools: { resident_tool: 'on-demand', workspace_tool: 'resident' },
  defaults: {},
  skills: {},
}

const layer = (workspaceId: string): ConfigLayer => ({ kind: 'workspace', workspaceId, path: `/${workspaceId}`, title: workspaceId })
const layers = (workspaceIds: readonly string[]): ConfigLayer[] => [...workspaceIds.map(layer), { kind: 'profile' }, { kind: 'default' }]
const overridesOf = (record: Record<string, WorkspaceOverride>) => (workspaceId: string) => record[workspaceId]

describe('resolveToolPolicy', () => {
  it('uses the workspace explicit policy over the Profile resident policy', () => {
    expect(resolveToolPolicy('resident_tool', layers(['workspace-1']), overridesOf({ 'workspace-1': workspace }), profile)).toMatchObject({
      name: 'resident_tool',
      exposure: 'on-demand',
      source: 'workspace',
      explicit: true,
      layer: { kind: 'workspace', workspaceId: 'workspace-1' },
    })
  })

  it('uses the Profile policy when no workspace layer has an override', () => {
    const resolved = resolveToolPolicy('resident_tool', layers(['workspace-1']), overridesOf({}), profile)
    expect(resolved.source).toBe('profile')
    expect(resolved.exposure).toBe('resident')
    expect(resolved.layer).toEqual({ kind: 'profile' })
  })

  it('prefers the child workspace over the parent workspace', () => {
    const parent: WorkspaceOverride = { ...workspace, workspaceId: 'parent', tools: { resident_tool: 'resident' } }
    const child: WorkspaceOverride = { ...workspace, workspaceId: 'child', tools: { resident_tool: 'on-demand' } }
    const resolved = resolveToolPolicy('resident_tool', layers(['child', 'parent']), overridesOf({ parent, child }), profile)
    expect(resolved.exposure).toBe('on-demand')
    expect(resolved.layer).toMatchObject({ kind: 'workspace', workspaceId: 'child' })
  })

  it('falls back to the parent workspace before the Profile', () => {
    const parent: WorkspaceOverride = { ...workspace, workspaceId: 'parent', tools: { resident_tool: 'resident' } }
    const resolved = resolveToolPolicy('resident_tool', layers(['child', 'parent']), overridesOf({ parent }), profile)
    expect(resolved.source).toBe('workspace')
    expect(resolved.exposure).toBe('resident')
    expect(resolved.layer).toMatchObject({ workspaceId: 'parent' })
  })

  it('defaults unknown tools to on-demand without requiring a group', () => {
    expect(resolveToolPolicy('new_tool', layers(['workspace-1']), overridesOf({ 'workspace-1': workspace }), profile)).toMatchObject({
      name: 'new_tool',
      exposure: 'on-demand',
      source: 'default',
      explicit: false,
      layer: { kind: 'default' },
    })
  })
})

describe('configuration mutations', () => {
  it('stores Profile resident policy and removes it when set to on-demand', () => {
    const resident = withProfileToolPolicy(initialProfileConfig, 'tool_a', 'resident')
    expect(resident.tools.tool_a).toBe('resident')
    const reset = withProfileToolPolicy(resident, 'tool_a', 'on-demand')
    expect(reset.tools.tool_a).toBeUndefined()
    expect(reset.revision).toBe(2)
  })

  it('removes Workspace override to restore follow mode', () => {
    const updated = withWorkspaceToolPolicy(workspace, 'resident_tool', undefined)
    expect(updated.tools.resident_tool).toBeUndefined()
    expect(updated.revision).toBe(4)
  })

  it('keeps group and other fields untouched while changing one policy', () => {
    const grouped = { ...initialProfileConfig, groups: [{ id: 'git', name: 'Git', members: ['git_status'], order: 0 }] }
    const updated = withProfileToolPolicy(grouped, 'git_status', 'resident')
    expect(updated.groups).toEqual(grouped.groups)
  })
})

describe('policy helpers', () => {
  it('identifies the Profile resident-to-on-demand override case', () => {
    expect(canOverrideResidentToOnDemand('resident')).toBe(true)
    expect(canOverrideResidentToOnDemand('on-demand')).toBe(false)
    expect(canOverrideResidentToOnDemand(undefined)).toBe(false)
  })

  it('resolves a stable list without assigning group membership', () => {
    expect(resolveToolPolicies(['resident_tool', 'new_tool'], layers(['workspace-1']), overridesOf({}), profile).map(item => item.exposure))
      .toEqual(['resident', 'on-demand'])
  })
})
