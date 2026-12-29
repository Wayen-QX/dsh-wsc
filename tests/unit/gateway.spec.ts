import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryWorkspaceConfigDomain, openWorkspaceConfigStore, WorkspaceConfigStore } from '../../src/config-store.ts'
import { profileConfigSchema, skillTagEntrySchema, workspaceOverrideSchema } from '../../src/workspace-config.ts'
import { DshWscGateway, type WscSessionState } from '../../src/gateway.ts'
import { SessionStateUnavailable } from '../../src/session-state.ts'
import { RuntimeConfigStore } from '../../src/config.ts'
import { UNKNOWN_CATALOG_SOURCE, type CatalogSource } from '../../src/types.ts'

const fixtureTool = 'wsc_fixture_tool'
const row = (name: string, source: CatalogSource = UNKNOWN_CATALOG_SOURCE) => ({ name, description: 'Fixture tool', source })
const plugin = (id: string): CatalogSource => ({ kind: 'plugin', id, label: 'Shared display name', confidence: 'verified' })
const sample = () => [row('alpha', plugin('first')), row('beta', plugin('first')), row('other', plugin('second')), row('unattributed')]

function fixture(
  storage = true,
  rows = [row(fixtureTool)],
  sessionState?: (sessionId: string, signal: AbortSignal) => Promise<WscSessionState | undefined>,
  workspaces?: () => {
    get(id: string): { id: string, path: string, title: string } | undefined
    list(): readonly { id: string, path: string, title: string }[]
  },
  hostDefaults?: () => {
    model?: { provider: string, model: string, reasoningEffort?: string }
    permissionMode?: string
    agentPreset?: string
  },
  store = new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain()),
) {
  const save = vi.spyOn(store, 'saveProfile')
  const gateway = new DshWscGateway(new Context(), {
    store: async () => storage ? store : undefined,
    catalog: () => rows,
    ...(sessionState ? { sessionState } : {}),
    ...(workspaces ? { workspaces } : {}),
    ...(hostDefaults ? { hostDefaults } : {}),
  })
  const call = (payload: unknown) => gateway.handleRequest(new Request('http://localhost/api/dsh-wsc', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  }))
  return { store, save, call }
}

const write = { method: 'setToolPolicy', name: fixtureTool, exposure: 'resident', revision: 0 }

describe('Workspace Control Host RPC', () => {
  it('reads the persisted Profile, sets a policy and resets it through the same store', async () => {
    const { store, call } = fixture()
    const before = await call({ method: 'snapshot' })
    expect(before.headers.get('cache-control')).toBe('no-store')
    expect(await before.json()).toMatchObject({ ok: true, value: { profile: { revision: 0 }, tools: [{ name: fixtureTool, exposure: 'on-demand' }] } })
    expect(await (await call(write)).json()).toMatchObject({ ok: true })
    expect(store.profile()).toMatchObject({ revision: 1, tools: { [fixtureTool]: 'resident' } })
    expect(await (await call({ method: 'snapshot' })).json()).toMatchObject({ ok: true, value: { profile: { revision: 1 }, tools: [{ exposure: 'resident' }] } })
    const reset = await call({ method: 'resetToolPolicy', name: fixtureTool, revision: 1 })
    expect(await reset.json()).toMatchObject({ ok: true })
    expect(store.profile()).toMatchObject({ revision: 2, tools: {} })
  })

  it('rejects illegal fields, methods and unknown tools without persisting them', async () => {
    const { store, call } = fixture()
    expect((await call({ ...write, workspaceId: 'another-workspace' })).status).toBe(400)
    expect((await call({ ...write, exposure: 'arbitrary' })).status).toBe(400)
    expect((await call({ method: 'constructor' })).status).toBe(400)
    expect((await call({ ...write, name: 'not-in-the-catalog' })).status).toBe(404)
    expect(store.profile().revision).toBe(0)
  })

  it('rejects a racing write from the same revision', async () => {
    const { store, call } = fixture()
    const responses = await Promise.all([call(write), call(write)])
    expect(responses.map(response => response.status).sort()).toEqual([200, 409])
    const conflict = responses.find(response => response.status === 409)
    expect(await conflict?.json()).toMatchObject({ ok: false, code: 'revision-conflict' })
    expect(store.profile().revision).toBe(1)
  })

  it('groups by verified identity rather than label and marks session load state unavailable', async () => {
    const { call } = fixture(true, [
      ...sample(), row('host_tool', { kind: 'host', confidence: 'verified' }),
      row('server_tool', { kind: 'mcp', id: 'server-a', confidence: 'verified' }),
      row('unproven_plugin', { ...plugin('first'), confidence: 'unknown' }),
      row('plugin_without_id', { kind: 'plugin', confidence: 'verified' }),
    ])
    const reply = await (await call({ method: 'snapshot' })).json()
    const { sourceBlocks, tools, workspace } = reply.value
    expect(workspace).toBeNull()
    expect(sourceBlocks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'plugin:first', kind: 'plugin', names: ['alpha', 'beta'], exposure: 'on-demand' }),
      expect.objectContaining({ id: 'plugin:second', kind: 'plugin', names: ['other'] }),
      expect.objectContaining({ id: 'host', kind: 'host', names: ['host_tool'] }),
      expect.objectContaining({ id: 'mcp:server-a', kind: 'mcp', names: ['server_tool'] }),
      expect.objectContaining({ id: 'unknown', kind: 'unknown', names: ['plugin_without_id', 'unattributed', 'unproven_plugin'] }),
    ]))
    expect(tools.find((tool: { name: string }) => tool.name === 'unproven_plugin').source.kind).toBe('unknown')
    expect(tools[0]).toMatchObject({ sourceBlockId: 'plugin:first', loadState: 'unavailable', sourceLayer: 'default' })
    expect(tools[0]).not.toHaveProperty('loaded')
  })

  const batch = { method: 'setSourceToolPolicy', sourceBlockId: 'plugin:first', names: ['beta', 'alpha'], exposure: 'resident', revision: 0 }

  it('applies the whole source block in one write, reports mixed policy and can restore the defaults', async () => {
    const { store, save, call } = fixture(true, sample())
    expect(await (await call({ ...write, name: 'alpha' })).json()).toEqual({ ok: true, revision: 1, changedCount: 1 })
    const before = await (await call({ method: 'snapshot' })).json()
    expect(before.value.sourceBlocks).toContainEqual(expect.objectContaining({ id: 'plugin:first', exposure: 'mixed' }))
    save.mockClear()
    expect(await (await call({ ...batch, revision: 1 })).json()).toEqual({ ok: true, revision: 2, changedCount: 1 })
    expect(save).toHaveBeenCalledTimes(1)
    expect(store.profile().tools).toEqual({ alpha: 'resident', beta: 'resident' })
    expect(await (await call({ ...batch, revision: 2 })).json()).toEqual({ ok: true, revision: 2, changedCount: 0 })
    expect(save).toHaveBeenCalledTimes(1)
    expect(await (await call({ ...batch, exposure: 'on-demand', revision: 2 })).json()).toEqual({ ok: true, revision: 3, changedCount: 2 })
    expect(save).toHaveBeenCalledTimes(2)
    expect(store.profile().tools).toEqual({})
  })

  it('rejects a partial, stale, moved, or forged block selection without saving any member', async () => {
    const rows = sample()
    const { save, call, store } = fixture(true, rows)
    for (const invalid of [
      { ...batch, names: [] }, { ...batch, names: ['alpha', 'alpha'] },
      { ...batch, names: ['alpha', 'constructor'] }, { ...batch, workspaceId: 'wrong-scope' },
    ]) expect((await call(invalid)).status).toBe(400)
    for (const wrong of [
      { ...batch, names: ['alpha'] }, { ...batch, names: ['alpha', 'other'] },
      { ...batch, sourceBlockId: 'plugin:missing' },
    ]) {
      const reply = await call(wrong)
      expect(reply.status).toBe(409)
      expect(await reply.json()).toEqual({ ok: false, code: 'source-block-changed' })
    }
    const stale = await call({ ...batch, revision: 1 })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ ok: false, code: 'revision-conflict' })
    rows.push(row('late_tool', plugin('first')))
    const changed = await call(batch)
    expect(changed.status).toBe(409)
    expect(await changed.json()).toEqual({ ok: false, code: 'source-block-changed' })
    expect(save).not.toHaveBeenCalled()
    expect(store.profile()).toMatchObject({ revision: 0, tools: {} })
  })

  it('opens populated V1 records unchanged and keeps legacy groups independent of source policies', async () => {
    const profile = {
      schemaVersion: 1, revision: 17, tools: { beta: 'resident' }, skills: { alpha: false },
      defaults: { model: { provider: 'fixture', model: 'original' } },
      groups: [{ id: 'old', name: 'Legacy', members: ['alpha', 'other'], order: 0 }],
    }
    const parent = {
      schemaVersion: 1, workspaceId: 'parent', revision: 8, tools: { alpha: 'resident' },
      defaults: { agentPreset: 'ptc' }, skills: { alpha: true },
    }
    const child = {
      schemaVersion: 1, workspaceId: 'child', revision: 12, tools: { alpha: 'on-demand' },
      defaults: { reasoningEffort: 'high' }, skills: { beta: false },
    }
    const tagKey = 'user||user-dsh|filesystem|alpha'
    const domain = createMemoryWorkspaceConfigDomain()
    const overrides = domain.table('workspace_overrides')
    const tags = domain.table('skill_tags')
    await domain.global.set(profileConfigSchema.parse(profile))
    for (const record of [parent, child]) await overrides.put(record.workspaceId, workspaceOverrideSchema.parse(record))
    await tags.put(tagKey, skillTagEntrySchema.parse({ schemaVersion: 1, tags: ['legacy'] }))
    const writes = [vi.spyOn(domain.global, 'set'), vi.spyOn(overrides, 'put'), vi.spyOn(overrides, 'delete'), vi.spyOn(tags, 'put'), vi.spyOn(tags, 'delete')]
    const store = await openWorkspaceConfigStore({ open: async spec => {
      expect(spec.version).toBe(1)
      expect(spec.name).toBe('dsh_wsc_config')
      return domain
    } })
    const dirs = [{ id: 'parent', title: 'Parent', path: '/repo' }, { id: 'child', title: 'Child', path: '/repo/app' }]
    const { call } = fixture(true, sample(), undefined, () => ({ get: id => dirs.find(dir => dir.id === id), list: () => dirs }), undefined, store)
    const snapshot = async () => (await (await call({ method: 'snapshot', workspaceId: 'child' })).json()).value
    const initial = await snapshot()
    expect(initial.sourceBlocks).toContainEqual(expect.objectContaining({ id: 'plugin:first', names: ['alpha', 'beta'], exposure: 'mixed' }))
    expect(initial.defaults).toMatchObject({ agentPreset: { value: 'ptc' }, reasoningEffort: { value: 'high' } })
    expect(store.profile()).toStrictEqual(profile)
    expect(store.workspace('parent')).toStrictEqual(parent)
    expect(store.workspace('child')).toStrictEqual(child)
    expect(store.skillTags(tagKey)).toEqual(['legacy'])
    for (const write of writes) expect(write).not.toHaveBeenCalled()

    const block = { method: 'setSourceToolPolicy', workspaceId: 'child', sourceBlockId: 'plugin:first', names: ['alpha', 'beta'] }
    expect((await call({ ...block, workspaceRevision: 12, exposure: 'resident' })).status).toBe(200)
    expect(store.workspace('child')).toStrictEqual({ ...child, revision: 13, tools: { alpha: 'resident', beta: 'resident' } })
    expect((await call({ ...block, workspaceRevision: 13, exposure: 'follow' })).status).toBe(200)
    expect(store.workspace('child')).toStrictEqual({ ...child, revision: 14, tools: {} })
    expect((await snapshot()).tools).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'alpha', exposure: 'resident', layer: expect.objectContaining({ workspaceId: 'parent' }) }),
      expect.objectContaining({ name: 'beta', exposure: 'resident', sourceLayer: 'profile' }),
    ]))
    expect(store.profile()).toStrictEqual(profile)
    expect(store.workspace('parent')).toStrictEqual(parent)
    expect(store.skillTags(tagKey)).toEqual(['legacy'])
  })

  it('serves the workspace scope with its ancestor chain and per-tool layers', async () => {
    const directories = [
      { id: 'parent', path: '/work/repo', title: 'Parent' },
      { id: 'child', path: '/work/repo/app', title: 'Child' },
    ]
    const directory = {
      get: (id: string) => directories.find(candidate => candidate.id === id),
      list: () => directories,
    }
    const { store, call } = fixture(true, [row(fixtureTool)], undefined, () => directory)
    const override = (workspaceId: string, revision: number, tools: Record<string, 'resident' | 'on-demand'>) =>
      ({ schemaVersion: 1 as const, workspaceId, revision, tools, defaults: {}, skills: {} })
    await store.saveWorkspace(override('parent', 1, { [fixtureTool]: 'resident' }), 0)
    await store.saveWorkspace(override('child', 1, { [fixtureTool]: 'on-demand' }), 0)
    const reply = await (await call({ method: 'snapshot', workspaceId: 'child' })).json()
    expect(reply.value.scope).toMatchObject({
      kind: 'workspace', workspaceId: 'child', title: 'Child', revision: 1,
      chain: [{ workspaceId: 'child', title: 'Child' }, { workspaceId: 'parent', title: 'Parent' }],
    })
    expect(reply.value.tools[0]).toMatchObject({
      exposure: 'on-demand', sourceLayer: 'workspace',
      layer: { kind: 'workspace', workspaceId: 'child', title: 'Child' },
    })
    expect(store.profile().revision).toBe(0)
  })

  it('writes and resets only the target workspace override and protects its revision', async () => {
    const directories = [
      { id: 'parent', path: '/work/repo', title: 'Parent' },
      { id: 'child', path: '/work/repo/app', title: 'Child' },
    ]
    const directory = {
      get: (id: string) => directories.find(candidate => candidate.id === id),
      list: () => directories,
    }
    const { store, call } = fixture(true, [row(fixtureTool)], undefined, () => directory)
    const override = (workspaceId: string, revision: number, tools: Record<string, 'resident' | 'on-demand'>) =>
      ({ schemaVersion: 1 as const, workspaceId, revision, tools, defaults: {}, skills: {} })
    await store.saveWorkspace(override('parent', 1, { [fixtureTool]: 'resident' }), 0)
    await store.saveWorkspace(override('child', 1, { [fixtureTool]: 'on-demand' }), 0)

    const write = await call({ method: 'setToolPolicy', name: fixtureTool, exposure: 'resident', workspaceId: 'child', workspaceRevision: 1 })
    expect(await write.json()).toMatchObject({ ok: true, revision: 2, workspaceId: 'child' })
    expect(store.workspace('child')?.tools[fixtureTool]).toBe('resident')
    expect(store.workspace('parent')?.revision).toBe(1)
    expect(store.profile().revision).toBe(0)

    const stale = await call({ method: 'setToolPolicy', name: fixtureTool, exposure: 'follow', workspaceId: 'child', workspaceRevision: 1 })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ ok: false, code: 'revision-conflict' })

    const reset = await call({ method: 'setToolPolicy', name: fixtureTool, exposure: 'follow', workspaceId: 'child', workspaceRevision: 2 })
    expect(await reset.json()).toMatchObject({ ok: true, revision: 3, changedCount: 1 })
    expect(store.workspace('child')?.tools[fixtureTool]).toBeUndefined()
    const follow = await (await call({ method: 'snapshot', workspaceId: 'child' })).json()
    expect(follow.value.tools[0]).toMatchObject({ exposure: 'resident', layer: { kind: 'workspace', workspaceId: 'parent' } })

    expect((await call({ method: 'snapshot', workspaceId: 'missing' })).status).toBe(404)
    expect(await (await call({ method: 'snapshot', workspaceId: 'missing' })).json()).toEqual({ ok: false, code: 'unknown-workspace' })
  })

  it('disambiguates duplicate workspace titles with the path tail', async () => {
    const directories = [
      { id: 'a', path: '/work/shared', title: 'Shared' },
      { id: 'b', path: '/work/shared/app', title: 'Shared' },
    ]
    const directory = {
      get: (id: string) => directories.find(candidate => candidate.id === id),
      list: () => directories,
    }
    const { call } = fixture(true, [row(fixtureTool)], undefined, () => directory)
    const reply = await (await call({ method: 'snapshot', workspaceId: 'b' })).json()
    expect(reply.value.scope.chain.map((entry: { title: string }) => entry.title)).toEqual(['Shared · app', 'Shared · shared'])
  })

  it('serves layered workspace defaults and writes or resets them by workspace revision', async () => {
    const directories = [
      { id: 'parent', path: '/work/repo', title: 'Parent' },
      { id: 'child', path: '/work/repo/app', title: 'Child' },
    ]
    const directory = {
      get: (id: string) => directories.find(candidate => candidate.id === id),
      list: () => directories,
    }
    const { store, call } = fixture(true, [row(fixtureTool)], undefined, () => directory, () => ({
      model: { provider: 'host-provider', model: 'host-model', reasoningEffort: 'medium' },
      permissionMode: 'read-only',
    }))
    const override = (workspaceId: string, revision: number, defaults: Record<string, unknown>) =>
      ({ schemaVersion: 1 as const, workspaceId, revision, tools: {}, defaults, skills: {} })
    await store.saveWorkspace(override('parent', 1, { permissionMode: 'workspace-write' }), 0)
    await store.saveWorkspace(override('child', 1, { model: { provider: 'deepseek-account', model: 'deepseek-flash' } }), 0)

    const before = await (await call({ method: 'snapshot', workspaceId: 'child' })).json()
    expect(before.value.defaults.model).toMatchObject({
      value: { provider: 'deepseek-account', model: 'deepseek-flash' },
      layer: { kind: 'workspace', workspaceId: 'child' },
    })
    expect(before.value.defaults.permissionMode).toMatchObject({
      value: 'workspace-write', layer: { kind: 'workspace', workspaceId: 'parent' },
    })
    expect(before.value.defaults.reasoningEffort).toMatchObject({ layer: { kind: 'profile' } })

    const saved = await call({
      method: 'updateWorkspaceDefaults', workspaceId: 'child', workspaceRevision: 1,
      ops: [
        { op: 'set', key: 'model', value: { provider: 'deepseek-account', model: 'deepseek-pro' } },
        { op: 'set', key: 'reasoningEffort', value: 'high' },
        { op: 'set', key: 'permissionMode', value: 'danger-full-access' },
      ],
    })
    expect(await saved.json()).toMatchObject({ ok: true, revision: 2 })
    expect(store.workspace('child')?.defaults).toMatchObject({
      model: { provider: 'deepseek-account', model: 'deepseek-pro' }, reasoningEffort: 'high', permissionMode: 'danger-full-access',
    })
    expect(store.workspace('parent')?.revision).toBe(1)

    const reset = await call({
      method: 'updateWorkspaceDefaults', workspaceId: 'child', workspaceRevision: 2,
      ops: [{ op: 'unset', key: 'permissionMode' }, { op: 'unset', key: 'model' }],
    })
    expect(await reset.json()).toMatchObject({ ok: true, revision: 3 })
    const after = await (await call({ method: 'snapshot', workspaceId: 'child' })).json()
    expect(after.value.defaults.permissionMode).toMatchObject({ value: 'workspace-write', layer: { kind: 'workspace', workspaceId: 'parent' } })
    expect(after.value.defaults.model).toMatchObject({ value: { provider: 'host-provider', model: 'host-model' }, layer: { kind: 'profile' } })

    const stale = await call({ method: 'updateWorkspaceDefaults', workspaceId: 'child', workspaceRevision: 1, ops: [{ op: 'unset', key: 'reasoningEffort' }] })
    expect(stale.status).toBe(409)
    const invalid = await call({ method: 'updateWorkspaceDefaults', workspaceId: 'child', workspaceRevision: 3, ops: [{ op: 'set', key: 'model', value: { provider: 'only' } }] })
    expect(invalid.status).toBe(400)
    expect((await call({ method: 'updateWorkspaceDefaults', workspaceId: 'missing', workspaceRevision: 0, ops: [{ op: 'unset', key: 'model' }] })).status).toBe(404)
  })

  it('serves the Agent Preset layer and writes or resets it per workspace', async () => {
    const directories = [
      { id: 'parent', path: '/work/repo', title: 'Parent' },
      { id: 'child', path: '/work/repo/app', title: 'Child' },
    ]
    const directory = {
      get: (id: string) => directories.find(candidate => candidate.id === id),
      list: () => directories,
    }
    const { store, call } = fixture(true, [row(fixtureTool)], undefined, () => directory, () => ({ agentPreset: 'standard' }))
    const override = (workspaceId: string, revision: number, defaults: Record<string, unknown>) =>
      ({ schemaVersion: 1 as const, workspaceId, revision, tools: {}, defaults, skills: {} })

    const inherited = await (await call({ method: 'snapshot', workspaceId: 'child' })).json()
    expect(inherited.value.defaults.agentPreset).toEqual({ value: 'standard', layer: { kind: 'profile' } })

    await store.saveWorkspace(override('parent', 1, { agentPreset: 'ptc' }), 0)
    const fromParent = await (await call({ method: 'snapshot', workspaceId: 'child' })).json()
    expect(fromParent.value.defaults.agentPreset).toMatchObject({ value: 'ptc', layer: { kind: 'workspace', workspaceId: 'parent' } })

    await store.saveWorkspace(override('child', 1, {}), 0)
    const saved = await call({ method: 'updateWorkspaceDefaults', workspaceId: 'child', workspaceRevision: 1, ops: [{ op: 'set', key: 'agentPreset', value: 'review' }] })
    expect(await saved.json()).toMatchObject({ ok: true, revision: 2 })
    expect(store.workspace('child')?.defaults).toMatchObject({ agentPreset: 'review' })
    expect((await (await call({ method: 'snapshot', workspaceId: 'child' })).json()).value.defaults.agentPreset)
      .toMatchObject({ value: 'review', layer: { kind: 'workspace', workspaceId: 'child' } })

    const reset = await call({ method: 'updateWorkspaceDefaults', workspaceId: 'child', workspaceRevision: 2, ops: [{ op: 'unset', key: 'agentPreset' }] })
    expect(await reset.json()).toMatchObject({ ok: true, revision: 3 })
    expect((await (await call({ method: 'snapshot', workspaceId: 'child' })).json()).value.defaults.agentPreset)
      .toMatchObject({ value: 'ptc', layer: { kind: 'workspace', workspaceId: 'parent' } })
    expect((await call({ method: 'updateWorkspaceDefaults', workspaceId: 'child', workspaceRevision: 3, ops: [{ op: 'set', key: 'agentPreset', value: 7 }] })).status).toBe(400)
  })

  it('preserves Profile snapshots and isolates read-only Session observation by requested id', async () => {
    const lookup = vi.fn(async (sessionId: string): Promise<WscSessionState | undefined> => sessionId === 'known'
      ? { sessionId, request: { status: 'observed', directNames: ['run_code'], asOfSeq: 9 }, warm: { status: 'observed', names: [fixtureTool] }, sdk: { status: 'unavailable' } }
      : undefined)
    const { call, save } = fixture(true, [row(fixtureTool)], lookup)
    expect((await (await call({ method: 'snapshot' })).json() as { value: { session?: unknown } }).value.session).toBeUndefined()
    const observed = await call({ method: 'snapshot', sessionId: 'known' })
    expect(observed.status).toBe(200)
    expect(await observed.json()).toMatchObject({ ok: true, value: { session: { sessionId: 'known', request: { directNames: ['run_code'] }, warm: { names: [fixtureTool] }, sdk: { status: 'unavailable' } } } })
    expect((await call({ method: 'snapshot', sessionId: 'other' })).status).toBe(404)
    expect(await (await call({ method: 'snapshot', sessionId: 'other' })).json()).toEqual({ ok: false, code: 'session-not-found' })
    expect((await call({ method: 'snapshot', sessionId: '' })).status).toBe(400)
    expect((await call({ method: 'snapshot', sessionId: 'known', extra: true })).status).toBe(400)
    expect(lookup.mock.calls.map(args => args[0])).toEqual(['known', 'other', 'other'])
    expect(save).not.toHaveBeenCalled()
  })

  it('does not consult or expose runtime matcher credentials in Profile or Session snapshots', async () => {
    const secret = 'fixture-private-matcher-key'
    const runtime = vi.spyOn(RuntimeConfigStore.prototype, 'resolve').mockResolvedValue({
      scope: 'user', path: 'fixture-only', config: { matcher: { endpoint: 'https://private.invalid', apiKey: secret, model: 'fixture' } },
    })
    try {
      const { call } = fixture(true, [row(fixtureTool)], async sessionId => ({
        sessionId, request: { status: 'observed', directNames: ['run_code'], asOfSeq: 1 },
        warm: { status: 'unavailable', names: [] }, sdk: { status: 'unavailable' },
      }))
      for (const action of [{ method: 'snapshot' }, { method: 'snapshot', sessionId: 'fixture-session' }]) {
        const response = await call(action)
        expect(response.status).toBe(200)
        const body = await response.json()
        expect(body.value).toHaveProperty('profile')
        expect(JSON.stringify(body)).not.toMatch(/fixture-private-matcher-key|apiKey|matcher|authorization|private\.invalid/i)
      }
      expect(runtime).not.toHaveBeenCalled()
    } finally {
      runtime.mockRestore()
    }
  })

  it('does not fabricate Session status when the observer is unavailable', async () => {
    const { call } = fixture()
    const response = await call({ method: 'snapshot', sessionId: 'known' })
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ ok: false, code: 'session-state-unavailable' })
  })

  it('returns a distinct error when the optional Session query service is absent', async () => {
    const { call } = fixture(true, [row(fixtureTool)], async () => { throw new SessionStateUnavailable('not mounted') })
    const response = await call({ method: 'snapshot', sessionId: 'known' })
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ ok: false, code: 'session-state-unavailable' })
  })

  it('does not fabricate a default snapshot when durable storage is unavailable', async () => {
    const { call } = fixture(false)
    const response = await call({ method: 'snapshot' })
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ ok: false, code: 'storage-unavailable' })
  })
})
