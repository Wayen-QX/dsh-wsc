import { describe, expect, it, vi } from 'vitest'
import type { WorkspaceLayerSource } from '../../src/layers.ts'
import { applyWorkspaceSessionDefaults, reassertWorkspacePreset, resolveWorkspaceDefaults } from '../../src/session-defaults.ts'
import type { WorkspaceOverride } from '../../src/workspace-config.ts'

const workspaces: WorkspaceLayerSource[] = [
  { id: 'parent', path: '/work/repo', title: 'Parent' },
  { id: 'child', path: '/work/repo/app', title: 'Child' },
]

const registry = {
  resolveByPath: async (path: string) => {
    const exact = workspaces.find(workspace => workspace.path === path)
    return exact === undefined ? undefined : { id: exact.id, path: exact.path, title: exact.title }
  },
  list: () => workspaces,
}

const override = (workspaceId: string, defaults: WorkspaceOverride['defaults']): WorkspaceOverride =>
  ({ schemaVersion: 1, workspaceId, revision: 1, tools: {}, defaults, skills: {} })

const storeOf = (record: Record<string, WorkspaceOverride>) => ({ workspace: (id: string) => record[id] })

const agentOf = (options: { cwd?: string, origin?: 'subagent', requestHeader?: unknown } = {}) => {
  const select = vi.fn()
  return {
    select,
    agent: {
      session: {
        header: { ...(options.cwd === undefined ? {} : { cwd: options.cwd }), ...(options.origin === undefined ? {} : { origin: options.origin }) },
        requestHeader: () => options.requestHeader,
      },
      model: { select },
    },
  }
}

const permissionOf = (names: readonly string[]) => {
  const set = vi.fn()
  return { set, permission: { catalog: () => ({ options: names.map(value => ({ value })) }), set } }
}

const presetOf = (
  resolve: (id: string) => Promise<{ id: string, broken?: unknown }> = async id => ({ id }),
) => {
  const select = vi.fn(async () => 'standard')
  const resolveMock = vi.fn(resolve)
  return { select, resolveMock, preset: { resolve: resolveMock, select } }
}

describe('resolveWorkspaceDefaults', () => {
  it('prefers the child workspace model and falls back to the parent permission', async () => {
    const store = storeOf({
      child: override('child', { model: { provider: 'deepseek-account', model: 'deepseek-flash' } }),
      parent: override('parent', { permissionMode: 'danger-full-access' }),
    })
    const layers = [{ kind: 'workspace' as const, workspaceId: 'child', path: '/work/repo/app', title: 'Child' },
      { kind: 'workspace' as const, workspaceId: 'parent', path: '/work/repo', title: 'Parent' },
      { kind: 'profile' as const }, { kind: 'default' as const }]
    const resolved = resolveWorkspaceDefaults(layers, id => store.workspace(id))
    expect(resolved.model?.value).toEqual({ provider: 'deepseek-account', model: 'deepseek-flash' })
    expect(resolved.model?.layer).toMatchObject({ workspaceId: 'child' })
    expect(resolved.permissionMode?.value).toBe('danger-full-access')
    expect(resolved.permissionMode?.layer).toMatchObject({ workspaceId: 'parent' })
  })

  it('returns nothing when no workspace layer configures a default', () => {
    const layers = [{ kind: 'profile' as const }, { kind: 'default' as const }]
    expect(resolveWorkspaceDefaults(layers, () => undefined)).toEqual({})
  })

  it('resolves the Agent Preset from the same layer chain', () => {
    const store = storeOf({
      parent: override('parent', { agentPreset: 'ptc' }),
      child: override('child', { agentPreset: 'review' }),
    })
    const layers = [{ kind: 'workspace' as const, workspaceId: 'child', path: '/work/repo/app', title: 'Child' },
      { kind: 'workspace' as const, workspaceId: 'parent', path: '/work/repo', title: 'Parent' },
      { kind: 'profile' as const }, { kind: 'default' as const }]
    const resolved = resolveWorkspaceDefaults(layers, id => store.workspace(id))
    expect(resolved.agentPreset?.value).toBe('review')
    expect(resolved.agentPreset?.layer).toMatchObject({ workspaceId: 'child' })
    const onlyParent = storeOf({ parent: override('parent', { agentPreset: 'ptc' }) })
    expect(resolveWorkspaceDefaults(layers, id => onlyParent.workspace(id)).agentPreset?.value).toBe('ptc')
  })

  it('ignores an incomplete stored model', () => {
    const store = storeOf({ child: override('child', { model: { provider: 'p', model: '' } as never }) })
    const layers = [{ kind: 'workspace' as const, workspaceId: 'child', path: '/work/repo/app', title: 'Child' }]
    expect(resolveWorkspaceDefaults(layers, id => store.workspace(id)).model).toBeUndefined()
  })
})

describe('applyWorkspaceSessionDefaults', () => {
  const layersStore = () => storeOf({
    child: override('child', {
      model: { provider: 'deepseek-account', model: 'deepseek-flash' },
      permissionMode: 'workspace-write',
    }),
  })

  it('selects the workspace model and permission for a new root session', async () => {
    const { agent, select } = agentOf({ cwd: '/work/repo/app/src' })
    const { permission, set } = permissionOf(['workspace-write'])
    const warn = vi.fn()
    await applyWorkspaceSessionDefaults({ agent, store: layersStore(), registry, permission, warn })
    expect(select).toHaveBeenCalledWith({ provider: 'deepseek-account', model: 'deepseek-flash' })
    expect(set).toHaveBeenCalledWith(agent.session, 'workspace-write')
    expect(warn).not.toHaveBeenCalled()
  })

  it('skips subagents and sessions with a recorded request', async () => {
    const subagent = agentOf({ cwd: '/work/repo/app', origin: 'subagent' })
    await applyWorkspaceSessionDefaults({ agent: subagent.agent, store: layersStore(), registry, permission: permissionOf(['workspace-write']).permission, warn: vi.fn() })
    expect(subagent.select).not.toHaveBeenCalled()
    const started = agentOf({ cwd: '/work/repo/app', requestHeader: { config: {} } })
    await applyWorkspaceSessionDefaults({ agent: started.agent, store: layersStore(), registry, permission: permissionOf(['workspace-write']).permission, warn: vi.fn() })
    expect(started.select).not.toHaveBeenCalled()
  })

  it('rebinds the workspace Agent Preset before the model and permission selections', async () => {
    const order: string[] = []
    const { agent, select } = agentOf({ cwd: '/work/repo/app' })
    select.mockImplementation(() => { order.push('model') })
    const { permission, set } = permissionOf(['workspace-write'])
    set.mockImplementation(() => { order.push('permission') })
    const { select: selectPreset, preset } = presetOf()
    selectPreset.mockImplementation(async () => { order.push('preset'); return 'ptc' })
    const store = storeOf({
      child: override('child', {
        agentPreset: 'ptc',
        model: { provider: 'deepseek-account', model: 'deepseek-flash' },
        permissionMode: 'workspace-write',
      }),
    })
    await applyWorkspaceSessionDefaults({ agent, store, registry, permission, preset, warn: vi.fn() })
    expect(order).toEqual(['preset', 'model', 'permission'])
    expect(selectPreset).toHaveBeenCalledWith(agent, 'ptc')
  })

  it('skips an unknown or broken Agent Preset and still applies the other defaults', async () => {
    const store = storeOf({
      child: override('child', { agentPreset: 'ghost', permissionMode: 'workspace-write' }),
    })
    const missing = presetOf(async id => { throw new Error(`Unknown agent preset: ${id}`) })
    const warnMissing = vi.fn()
    const { agent } = agentOf({ cwd: '/work/repo/app' })
    const { permission, set } = permissionOf(['workspace-write'])
    await applyWorkspaceSessionDefaults({ agent, store, registry, permission, preset: missing.preset, warn: warnMissing })
    expect(missing.select).not.toHaveBeenCalled()
    expect(warnMissing).toHaveBeenCalledWith(expect.stringContaining('not available'))
    expect(set).toHaveBeenCalledWith(agent.session, 'workspace-write')

    const broken = presetOf(async id => ({ id, broken: 'plugin failed to load' }))
    const warnBroken = vi.fn()
    const brokenAgent = agentOf({ cwd: '/work/repo/app' })
    const brokenPermission = permissionOf(['workspace-write'])
    await applyWorkspaceSessionDefaults({
      agent: brokenAgent.agent, store, registry, permission: brokenPermission.permission, preset: broken.preset, warn: warnBroken,
    })
    expect(broken.select).not.toHaveBeenCalled()
    expect(warnBroken).toHaveBeenCalledWith(expect.stringContaining('broken'))
    expect(brokenPermission.set).toHaveBeenCalledWith(brokenAgent.agent.session, 'workspace-write')
  })

  it('keeps the session creatable when the Host refuses the preset rebind', async () => {
    const { agent, select } = agentOf({ cwd: '/work/repo/app' })
    const { select: selectPreset, preset } = presetOf()
    selectPreset.mockRejectedValueOnce(new Error('This session has already started'))
    const warn = vi.fn()
    const store = storeOf({
      child: override('child', { agentPreset: 'ptc', model: { provider: 'deepseek-account', model: 'deepseek-flash' } }),
    })
    await expect(applyWorkspaceSessionDefaults({ agent, store, registry, preset, warn })).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('was not applied'))
    expect(select).toHaveBeenCalled()
  })

  it('skips the Agent Preset when the Host exposes no preset service', async () => {
    const store = storeOf({ child: override('child', { agentPreset: 'ptc' }) })
    const warn = vi.fn()
    await applyWorkspaceSessionDefaults({ agent: agentOf({ cwd: '/work/repo/app' }).agent, store, registry, warn })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('agent preset service unavailable'))
  })

  it('warns and keeps the Host default for an unknown preset', async () => {
    const { agent, select } = agentOf({ cwd: '/work/repo/app' })
    const { permission, set } = permissionOf(['read-only'])
    const warn = vi.fn()
    await applyWorkspaceSessionDefaults({ agent, store: layersStore(), registry, permission, warn })
    expect(select).toHaveBeenCalled()
    expect(set).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('not selectable'))
  })
})

describe('reassertWorkspacePreset', () => {
  const presetStore = () => storeOf({ child: override('child', { agentPreset: 'cordis' }) })

  it('restores the workspace preset after the Host re-applied its default', async () => {
    const { agent } = agentOf({ cwd: '/work/repo/app' })
    const { select, preset } = presetOf()
    const warn = vi.fn()
    const applied = await reassertWorkspacePreset({
      session: agent.session, agent, value: 'ptc', store: presetStore(), registry, hostDefault: 'ptc', preset, warn,
    })
    expect(applied).toBe('cordis')
    expect(select).toHaveBeenCalledWith(agent, 'cordis')
    expect(warn).not.toHaveBeenCalled()
  })

  it('leaves a deliberate pick of another preset alone', async () => {
    const { agent } = agentOf({ cwd: '/work/repo/app' })
    const { select, preset } = presetOf()
    const applied = await reassertWorkspacePreset({
      session: agent.session, agent, value: 'standard', store: presetStore(), registry, hostDefault: 'ptc', preset, warn: vi.fn(),
    })
    expect(applied).toBeUndefined()
    expect(select).not.toHaveBeenCalled()
  })

  it('ignores a started session, a subagent, and a directory without a workspace preset', async () => {
    const started = agentOf({ cwd: '/work/repo/app', requestHeader: { config: {} } })
    const subagent = agentOf({ cwd: '/work/repo/app', origin: 'subagent' })
    const outside = agentOf({ cwd: '/work/elsewhere' })
    const { select, preset } = presetOf()
    for (const { agent } of [started, subagent, outside]) {
      expect(await reassertWorkspacePreset({
        session: agent.session, agent, value: 'ptc', store: presetStore(), registry, hostDefault: 'ptc', preset, warn: vi.fn(),
      })).toBeUndefined()
    }
    expect(select).not.toHaveBeenCalled()
  })

  it('warns instead of throwing when the Host refuses the correction', async () => {
    const { agent } = agentOf({ cwd: '/work/repo/app' })
    const { select, preset } = presetOf()
    select.mockRejectedValueOnce(new Error('This session has already started'))
    const warn = vi.fn()
    expect(await reassertWorkspacePreset({
      session: agent.session, agent, value: 'ptc', store: presetStore(), registry, hostDefault: 'ptc', preset, warn,
    })).toBeUndefined()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('was not re-applied'))
  })
})
