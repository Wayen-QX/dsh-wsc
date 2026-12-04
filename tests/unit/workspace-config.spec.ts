import { describe, expect, it } from 'vitest'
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

describe('resolveToolPolicy', () => {
  it('uses Workspace explicit policy over Profile resident policy', () => {
    expect(resolveToolPolicy('resident_tool', workspace, profile)).toEqual({
      name: 'resident_tool',
      exposure: 'on-demand',
      source: 'workspace',
      explicit: true,
    })
  })

  it('uses Profile policy when Workspace has no override', () => {
    expect(resolveToolPolicy('resident_tool', undefined, profile).source).toBe('profile')
    expect(resolveToolPolicy('resident_tool', undefined, profile).exposure).toBe('resident')
  })

  it('defaults unknown tools to on-demand without requiring a group', () => {
    expect(resolveToolPolicy('new_tool', workspace, profile)).toEqual({
      name: 'new_tool',
      exposure: 'on-demand',
      source: 'default',
      explicit: false,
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
    expect(resolveToolPolicies(['resident_tool', 'new_tool'], undefined, profile).map(item => item.exposure))
      .toEqual(['resident', 'on-demand'])
  })
})
