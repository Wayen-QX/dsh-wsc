import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { zipSync } from 'fflate'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { WorkspaceConfigStore } from '../../src/config-store.ts'
import { DshWscGateway } from '../../src/gateway.ts'
import { MAX_SKILL_ZIP_BASE64_LENGTH } from '../../src/skill-limits.ts'
import type { SkillRegistryLike, SkillSummaryLike } from '../../src/skill-inventory.ts'
import {
  createSkillEnvironment,
  skillDocument,
  writeFlatSkill,
  writeSkillDirectory,
  type SkillTestEnvironment,
} from './skill-test-utils.ts'

const environments: SkillTestEnvironment[] = []
afterEach(async () => {
  for (const env of environments.splice(0)) await env.cleanup()
})

function summary(overrides: Partial<SkillSummaryLike> & { name: string }): SkillSummaryLike {
  return {
    description: `${overrides.name} description`,
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'custom',
    provider: 'filesystem',
    ...overrides,
  }
}

async function gatewayFixture(registryRows: SkillSummaryLike[] = []) {
  const env = await createSkillEnvironment()
  environments.push(env)
  const store: WorkspaceConfigStore = env.store
  const registry: SkillRegistryLike = { snapshot: async () => ({ skills: registryRows, complete: true }) }
  const gateway = new DshWscGateway(new Context(), {
    catalog: () => [],
    store: async () => store,
    workspaces: () => ({
      get: id => [env.workspaceA, env.workspaceB].find(workspace => workspace.id === id),
      list: () => [env.workspaceA, env.workspaceB],
    }),
    skills: () => registry,
    liveAgents: () => [],
    homeRoots: () => ({ dshHome: env.dshHome, agentsHome: env.agentsHome }),
    sessionContext: async () => ({ cwd: env.workspaceA.path }),
    hostDefaultPreset: () => '',
  })
  const call = async (payload: unknown) => {
    const response = await gateway.handleRequest(new Request('http://localhost/api/dsh-wsc', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
    }))
    return { response, body: await response.json() }
  }
  return { env, store, gateway, call }
}

function zipPackage(entries: Record<string, string>): string {
  const zipped = zipSync(Object.fromEntries(Object.entries(entries).map(([path, content]) => [path, new TextEncoder().encode(content)])))
  return Buffer.from(zipped).toString('base64')
}

describe('skill management RPC', () => {
  it('serves catalog, files, read, export, write, tags, toggle, delete, and import with stable refusals', async () => {
    const { env, call } = await gatewayFixture()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha', 'alpha', { 'references/a.md': 'a' })
    await writeFlatSkill(join(env.dshHome, 'skills'), 'beta.md', 'beta')

    const catalog = await call({ method: 'skillCatalog' })
    expect(catalog.response.status).toBe(200)
    const rows = catalog.body.value.rows as { key: string; name: string }[]
    const alpha = rows.find(row => row.name === 'alpha')!
    const beta = rows.find(row => row.name === 'beta')!

    const files = await call({ method: 'skillFiles', skillKey: alpha.key })
    expect(files.body.value.root.children.map((child: { name: string }) => child.name)).toEqual(expect.arrayContaining(['SKILL.md', 'references']))
    const read = await call({ method: 'skillRead', skillKey: alpha.key, path: 'SKILL.md' })
    expect(read.body.value.content).toContain('name: alpha')
    const exported = await call({ method: 'skillExport', skillKey: alpha.key })
    expect(exported.body.value.fileName).toBe('alpha.zip')
    expect(exported.body.value.zipBase64.length).toBeGreaterThan(0)

    const written = await call({ method: 'skillWrite', skillKey: alpha.key, path: 'SKILL.md', content: skillDocument('alpha', 'changed') })
    expect(written.body).toMatchObject({ ok: true, value: { path: 'SKILL.md' } })
    const invalidWrite = await call({ method: 'skillWrite', skillKey: alpha.key, path: 'SKILL.md', content: '---\nname: alpha\ndescription: bad: value\n---\n' })
    expect(invalidWrite.response.status).toBe(422)
    expect(invalidWrite.body).toMatchObject({ ok: false, code: 'skill-document-invalid' })
    const refusedWrite = await call({ method: 'skillWrite', skillKey: 'not-a-key', path: 'SKILL.md', content: 'x' })
    expect(refusedWrite.body).toMatchObject({ ok: false, code: 'unknown-skill' })

    const tags = await call({ method: 'skillSetTags', skillKey: alpha.key, tags: ['one', 'two'] })
    expect(tags.body).toMatchObject({ ok: true, value: { tags: ['one', 'two'] } })
    const badTags = await call({ method: 'skillSetTags', skillKey: alpha.key, tags: Array.from({ length: 21 }, (_, index) => `t${index}`) })
    expect(badTags.response.status).toBe(400)
    expect(badTags.body).toMatchObject({ ok: false, code: 'tags-invalid' })

    const disabled = await call({ method: 'skillToggle', skillKey: alpha.key, enable: false })
    expect(disabled.body).toMatchObject({ ok: true, value: { enabled: false } })
    const enabled = await call({ method: 'skillToggle', skillKey: alpha.key, enable: true })
    expect(enabled.body).toMatchObject({ ok: true, value: { enabled: true } })

    const imported = await call({ method: 'skillImport', skillKey: beta.key, workspaceId: 'ws-a' })
    expect(imported.body).toMatchObject({ ok: true, value: { workspaceId: 'ws-a', imported: ['beta'] } })
    const zip = zipPackage({ 'gamma/SKILL.md': skillDocument('gamma', 'gamma') })
    const zipImport = await call({ method: 'skillImportZip', zipBase64: zip, target: 'workspace', workspaceId: 'ws-a' })
    expect(zipImport.body).toMatchObject({ ok: true, value: { imported: ['gamma'], skipped: [] } })
    const userZipImport = await call({ method: 'skillImportZip', zipBase64: zipPackage({ 'delta/SKILL.md': skillDocument('delta', 'delta') }), target: 'user' })
    expect(userZipImport.body).toMatchObject({ ok: true, value: { target: 'user', imported: ['delta'] } })

    const refreshed = await call({ method: 'skillCatalog' })
    const betaRow = (refreshed.body.value.rows as { key: string; name: string }[]).find(row => row.name === 'beta')!
    const deleted = await call({ method: 'skillDelete', skillKey: betaRow.key })
    expect(deleted.body).toMatchObject({ ok: true, value: { deleted: true } })
  })

  it('resolves the current workspace from workspaceId or sessionId and refuses missing or conflicting context', async () => {
    const { env, call } = await gatewayFixture()
    await writeSkillDirectory(join(env.workspaceA.path, '.dsh', 'skills'), 'gamma', 'gamma')
    const byWorkspace = await call({ method: 'skillCatalog', workspaceId: 'ws-a' })
    expect(byWorkspace.body.value.currentWorkspace).toMatchObject({ id: 'ws-a', title: 'Workspace A' })
    const bySession = await call({ method: 'skillCatalog', sessionId: 'session-1' })
    expect(bySession.body.value.currentWorkspace).toMatchObject({ id: 'ws-a' })
    const none = await call({ method: 'skillCatalog' })
    expect(none.body.value.currentWorkspace).toBeUndefined()
    const missing = await call({ method: 'skillCatalog', workspaceId: 'missing' })
    expect(missing.response.status).toBe(404)
    expect(missing.body).toMatchObject({ ok: false, code: 'workspace-unavailable' })
    const both = await call({ method: 'skillCatalog', workspaceId: 'ws-a', sessionId: 'session-1' })
    expect(both.body).toMatchObject({ ok: false, code: 'invalid-request' })
  })

  it('rejects an oversized skill response with a stable code', async () => {
    const { gateway, call } = await gatewayFixture()
    const manager = (gateway as unknown as {
      skillManager: { exportSkill: (store: unknown, key: string, signal: AbortSignal) => Promise<{ zipBase64: string; fileName: string }> }
    }).skillManager
    manager.exportSkill = async () => ({ zipBase64: 'A'.repeat(32 * 1024 * 1024), fileName: 'huge.zip' })
    const response = await call({ method: 'skillExport', skillKey: 'k' })
    expect(response.response.status).toBe(413)
    expect(response.body).toMatchObject({ ok: false, code: 'skill-too-large' })
  })

  it('rejects an oversized zip body with a stable code', async () => {
    const { call } = await gatewayFixture()
    const oversized = await call({
      method: 'skillImportZip',
      zipBase64: 'A'.repeat(MAX_SKILL_ZIP_BASE64_LENGTH + 1),
      target: 'user',
    })
    expect(oversized.response.status).toBe(413)
    expect(oversized.body).toMatchObject({ ok: false, code: 'zip-too-large' })
  })

  it('serializes skill mutations through the shared write queue', async () => {
    const { gateway, call } = await gatewayFixture()
    const manager = (gateway as unknown as {
      skillManager: {
        write: (store: unknown, key: string, path: string, content: string, signal: AbortSignal) => Promise<{ path: string; size: number }>
      }
    }).skillManager
    const events: string[] = []
    let releaseFirst: () => void = () => {}
    let startedFirst: () => void = () => {}
    const firstGate = new Promise<void>(resolve => { releaseFirst = resolve })
    const firstStarted = new Promise<void>(resolve => { startedFirst = resolve })
    manager.write = async (_store, _key, path, content) => {
      events.push(`start:${content}`)
      if (content === 'first') {
        startedFirst()
        await firstGate
      }
      events.push(`end:${content}`)
      return { path, size: content.length }
    }
    const first = call({ method: 'skillWrite', skillKey: 'k', path: 'SKILL.md', content: 'first' })
    await firstStarted
    const second = call({ method: 'skillWrite', skillKey: 'k', path: 'SKILL.md', content: 'second' })
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(events).toEqual(['start:first'])
    releaseFirst()
    await Promise.all([first, second])
    expect(events).toEqual(['start:first', 'end:first', 'start:second', 'end:second'])
  })

  it('refuses system-skill mutations through the RPC boundary', async () => {
    const fixture = await gatewayFixture()
    const { env } = fixture
    const systemDir = join(env.root, 'system-skill')
    await mkdir(systemDir, { recursive: true })
    await writeFile(join(systemDir, 'SKILL.md'), skillDocument('builtin', 'builtin'))
    const registry: SkillRegistryLike = {
      snapshot: async () => ({
        skills: [summary({
          name: 'builtin',
          source: 'bundled',
          provider: 'filesystem',
          path: join(systemDir, 'SKILL.md'),
          resourceBase: { kind: 'directory', path: systemDir },
        })],
        complete: true,
      }),
    }
    const second = new DshWscGateway(new Context(), {
      catalog: () => [],
      store: async () => fixture.store,
      workspaces: () => ({
        get: id => [env.workspaceA, env.workspaceB].find(workspace => workspace.id === id),
        list: () => [env.workspaceA, env.workspaceB],
      }),
      skills: () => registry,
      liveAgents: () => [],
      homeRoots: () => ({ dshHome: env.dshHome, agentsHome: env.agentsHome }),
    })
    const call = async (payload: unknown) => {
      const response = await second.handleRequest(new Request('http://localhost/api/dsh-wsc', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      }))
      return { response, body: await response.json() }
    }
    const catalog = await call({ method: 'skillCatalog' })
    const builtin = (catalog.body.value.rows as { key: string; name: string }[]).find(row => row.name === 'builtin')!
    const write = await call({ method: 'skillWrite', skillKey: builtin.key, path: 'SKILL.md', content: skillDocument('builtin', 'changed') })
    expect(write.response.status).toBe(403)
    expect(write.body).toMatchObject({ ok: false, code: 'skill-read-only' })
    const del = await call({ method: 'skillDelete', skillKey: builtin.key })
    expect(del.body).toMatchObject({ ok: false, code: 'skill-read-only' })
  })
})
