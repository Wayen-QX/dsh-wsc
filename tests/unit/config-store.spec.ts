import { describe, expect, it } from 'vitest'
import {
  ConfigRevisionConflict,
  InvalidConfigRevision,
  StoredWorkspacePolicyProvider,
  WorkspaceConfigStore,
  createMemoryWorkspaceConfigDomain,
} from '../../src/config-store.ts'
import { initialProfileConfig, type WorkspaceOverride } from '../../src/workspace-config.ts'

function override(revision: number, tools: WorkspaceOverride['tools'] = {}): WorkspaceOverride {
  return {
    schemaVersion: 1,
    workspaceId: 'ws-1',
    revision,
    tools,
    defaults: {},
    skills: {},
  }
}

describe('WorkspaceConfigStore', () => {
  it('starts with an empty Profile and no Workspace overrides', () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    expect(store.profile()).toEqual(initialProfileConfig)
    expect(store.workspace('ws-1')).toBeUndefined()
  })

  it('persists Profile changes only with the expected revision', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    const next = { ...initialProfileConfig, revision: 1, tools: { tool_a: 'resident' as const } }
    await store.saveProfile(next, 0)
    expect(store.profile()).toEqual(next)
    await expect(store.saveProfile({ ...next, revision: 2 }, 0)).rejects.toBeInstanceOf(ConfigRevisionConflict)
  })

  it('requires monotonically increasing revisions', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    await expect(store.saveProfile({ ...initialProfileConfig, revision: 2 }, 0)).rejects.toBeInstanceOf(InvalidConfigRevision)
  })

  it('creates and updates a Workspace override', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    await store.saveWorkspace(override(1, { tool_a: 'on-demand' }), 0)
    expect(store.workspace('ws-1')?.tools.tool_a).toBe('on-demand')
    await store.saveWorkspace(override(2, { tool_a: 'resident' }), 1)
    expect(store.workspace('ws-1')?.revision).toBe(2)
  })

  it('rejects stale Workspace writes and preserves the newer value', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    await store.saveWorkspace(override(1, { tool_a: 'resident' }), 0)
    await expect(store.saveWorkspace(override(2, { tool_a: 'on-demand' }), 0)).rejects.toMatchObject({ code: 'revision-conflict' })
    expect(store.workspace('ws-1')?.tools.tool_a).toBe('resident')
  })

  it('deletes an override only with its current revision', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    await store.saveWorkspace(override(1), 0)
    expect(await store.deleteWorkspace('ws-1', 1)).toBe(true)
    expect(await store.deleteWorkspace('ws-1', 0)).toBe(false)
  })
})

describe('StoredWorkspacePolicyProvider', () => {
  it('resolves Workspace on-demand over Profile resident', async () => {
    const store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain())
    await store.saveProfile({ ...initialProfileConfig, revision: 1, tools: { tool_a: 'resident' } }, 0)
    await store.saveWorkspace(override(1, { tool_a: 'on-demand' }), 0)
    const provider = new StoredWorkspacePolicyProvider(store, {
      resolveByPath: async path => path === '/workspace' ? { id: 'ws-1' } : undefined,
    })
    await expect(provider.residentNames({ session: { header: { cwd: '/workspace' } } }, ['tool_a'])).resolves.toEqual([])
  })
})
