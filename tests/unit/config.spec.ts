import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { RUNTIME_FILE, RuntimeConfigStore, parseRuntimeFile, projectConfigPath, resolveDshHome, userConfigPath } from '../../src/config.ts'
import type { RuntimeFileConfig } from '../../src/types.ts'

const realDshHome = process.env.DSH_HOME
let home: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'dsh-tool-search-config-'))
  process.env.DSH_HOME = home
})

afterEach(async () => {
  if (realDshHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = realDshHome
  const resolved = await realpath(home)
  if (dirname(resolved) !== await realpath(tmpdir()) || !basename(resolved).startsWith('dsh-tool-search-config-')) {
    throw new Error('Unexpected config fixture cleanup path')
  }
  await rm(resolved, { recursive: true, force: true })
})

function store(): RuntimeConfigStore {
  return new RuntimeConfigStore(() => {})
}

describe('resolveDshHome', () => {
  it('prefers $DSH_HOME', () => {
    expect(resolveDshHome()).toBe(home)
  })

  it('falls back to ~/.dsh when unset', () => {
    delete process.env.DSH_HOME
    expect(resolveDshHome()).toBe(join(homedir(), '.dsh'))
  })
})

describe('parseRuntimeFile', () => {
  it('parses a full valid config', () => {
    const config = parseRuntimeFile(JSON.stringify({
      version: 1,
      scope: 'user',
      groups: [{ name: 'git', tools: ['git_status'] }, { name: 'mcp', prefixes: ['mcp_'] }],
      matcher: { endpoint: 'https://x/rerank', apiKey: 'sk-1', model: 'qwen3-reranker', topN: 10 },
      preload: { enabled: true, topK: 3 },
      core: ['read_file'],
    }), 'path')
    expect(config).not.toHaveProperty('groups')
    expect(config.core).toEqual(['read_file'])
    expect(config.matcher?.model).toBe('qwen3-reranker')
    expect(config.preload?.topK).toBe(3)
  })

  it('accepts a minimal config', () => {
    expect(parseRuntimeFile('{}', 'path')).toEqual({})
  })

  it('rejects invalid JSON', () => {
    expect(() => parseRuntimeFile('{oops', 'path')).toThrow(/not valid JSON/)
  })

  it.each(['null', '[]', 'false'])('still rejects non-object JSON (%s)', text => {
    expect(() => parseRuntimeFile(text, 'p')).toThrow('expected a JSON object')
  })

  it('rejects a matcher missing apiKey', () => {
    expect(() => parseRuntimeFile(JSON.stringify({ matcher: { endpoint: 'e', model: 'm' } }), 'p'))
      .toThrow(/matcher "apiKey" must be a non-empty string/)
  })
})

describe('RuntimeConfigStore', () => {
  it('resolves the user config when no project file exists', async () => {
    const resolved = await store().resolve('auto', join(home, 'proj'))
    expect(resolved.scope).toBe('user')
    expect(resolved.path).toBe(userConfigPath())
  })

  it('selects an old groups-only project as an empty file, not a user matcher overlay', async () => {
    const proj = join(home, 'proj')
    await mkdir(join(proj, '.dsh'), { recursive: true })
    await writeFile(join(proj, '.dsh', RUNTIME_FILE), JSON.stringify({ groups: [{ name: 'p', tools: ['x'] }] }))
    const s = store()
    const matcher = { endpoint: 'https://fixture.invalid', apiKey: 'fixture-key', model: 'fixture' }
    await s.write('user', undefined, { matcher })
    const bytes = await readFile(projectConfigPath(proj))
    for (const scope of ['project', 'auto'] as const) {
      expect(await s.resolve(scope, proj)).toStrictEqual({ scope: 'project', path: projectConfigPath(proj), config: {} })
    }
    expect((await s.resolve('user', proj)).config.matcher).toEqual(matcher)
    expect(await readFile(projectConfigPath(proj))).toEqual(bytes)
  })

  it('uses only the user file under user scope', async () => {
    const proj = join(home, 'proj')
    await mkdir(join(proj, '.dsh'), { recursive: true })
    await writeFile(join(proj, '.dsh', RUNTIME_FILE), JSON.stringify({ groups: [{ name: 'p', tools: ['x'] }] }))
    const resolved = await store().resolve('user', proj)
    expect(resolved.scope).toBe('user')
  })

  it('writes a project config and reloads it', async () => {
    const proj = join(home, 'proj')
    const s = store()
    const data: RuntimeFileConfig = { core: ['git_status'], preload: { enabled: false, topK: 3 } }
    const path = await s.write('project', proj, data)
    expect(path).toBe(projectConfigPath(proj))
    const resolved = await s.resolve('project', proj)
    expect(resolved.scope).toBe('project')
    expect(resolved.config).toMatchObject(data)
    const onDisk = JSON.parse(await readFile(path, 'utf8')) as RuntimeFileConfig
    expect(onDisk.version).toBe(1)
    expect(onDisk.scope).toBe('project')
  })

  it('treats a malformed file as absent with a warning', async () => {
    await writeFile(userConfigPath(), '{broken')
    const warns: string[] = []
    const s = new RuntimeConfigStore(message => warns.push(message))
    const resolved = await s.resolve('user', undefined)
    expect(resolved.config).toEqual({})
    expect(warns.some(message => message.includes('ignoring unreadable runtime config'))).toBe(true)
  })

  it('rejects a project matcher before creating any directory or changing the user file', async () => {
    const matcher = { endpoint: 'https://fixture.invalid/rerank', apiKey: 'fixture-private-key', model: 'fixture' }
    const s = store()
    await s.write('user', undefined, { matcher })
    const userBefore = await readFile(userConfigPath(), 'utf8')
    const proj = join(home, 'not-created')
    const error = await s.write('project', proj, { matcher }).catch(error => error as Error)
    expect(error).toMatchObject({ code: 'project-secret-not-allowed' })
    expect(String(error)).not.toContain(matcher.apiKey)
    expect(String(error)).not.toContain(matcher.endpoint)
    await expect(stat(proj)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(userConfigPath(), 'utf8')).toBe(userBefore)
  })

  it('preserves existing project bytes and cached data when rejecting a matcher write', async () => {
    const s = store()
    const proj = join(home, 'existing')
    await s.write('project', proj, { core: ['retained'] })
    const before = await s.resolve('project', proj)
    const bytes = await readFile(projectConfigPath(proj), 'utf8')
    await expect(s.write('project', proj, { matcher: { endpoint: 'fixture', apiKey: 'fixture-private-key', model: 'fixture' } }))
      .rejects.toMatchObject({ code: 'project-secret-not-allowed' })
    expect(await readFile(projectConfigPath(proj), 'utf8')).toBe(bytes)
    expect((await s.resolve('project', proj)).config).toBe(before.config)
  })

  it('reads legacy project matcher fields without migrating or rewriting either scope', async () => {
    const s = store()
    const proj = join(home, 'legacy')
    const matcher = { endpoint: 'https://fixture.invalid/rerank', apiKey: 'fixture-private-key', model: 'fixture', topN: 2 }
    await s.write('user', undefined, { matcher })
    await mkdir(join(proj, '.dsh'), { recursive: true })
    const legacy = JSON.stringify({ version: 1, scope: 'project', matcher })
    await writeFile(projectConfigPath(proj), legacy)
    const userBefore = await readFile(userConfigPath(), 'utf8')
    const resolved = await s.resolve('auto', proj)
    expect(resolved).toMatchObject({ scope: 'project', config: { matcher } })
    expect(await readFile(projectConfigPath(proj), 'utf8')).toBe(legacy)
    expect(await readFile(userConfigPath(), 'utf8')).toBe(userBefore)
    await expect(s.write('project', proj, resolved.config)).rejects.toMatchObject({ code: 'project-secret-not-allowed' })
    expect(await readFile(projectConfigPath(proj), 'utf8')).toBe(legacy)
  })

  it('does not echo invalid configuration values in read warnings', async () => {
    const warnings: string[] = []
    const secret = 'fixture-private-key'
    await writeFile(userConfigPath(), JSON.stringify({ groups: [{ name: secret, tools: [123] }], matcher: { apiKey: secret } }))
    expect((await new RuntimeConfigStore(message => warnings.push(message)).resolve('user', undefined)).config).toEqual({})
    expect(warnings.join('\n')).toContain('invalid-runtime-config')
    expect(warnings.join('\n')).not.toContain(secret)
  })

  it('sanitizes filesystem read and write failures', async () => {
    const s = store()
    const warnings: string[] = []
    await mkdir(userConfigPath())
    expect((await new RuntimeConfigStore(message => warnings.push(message)).resolve('user', undefined)).config).toEqual({})
    expect(warnings.join('\n')).toContain('config-read-failed')
    await expect(s.write('user', undefined, {})).rejects.toMatchObject({ code: 'config-write-failed' })
  })

  it.each([
    null, 'obsolete', { name: 'bad' }, [{ name: '', tools: [123] }],
    [{ name: 'a', tools: ['x'] }, { name: 'a', tools: ['y'] }],
    [{ name: 'a', tools: ['x'] }, { name: 'b', tools: ['x'] }],
    [{ name: 'a', prefixes: ['mcp_'] }, { name: 'b', prefixes: ['mcp_api_'], tools: ['mcp_api_read'] }],
  ].map(groups => ({ groups })))('ignores legacy groups without blocking other valid settings or migrating files (case %#)', async ({ groups }) => {
    const warnings: string[] = []
    const s = new RuntimeConfigStore(message => warnings.push(message))
    const proj = join(home, 'legacy')
    await mkdir(join(proj, '.dsh'), { recursive: true })
    const settings = {
      matcher: { endpoint: 'https://fixture.invalid', apiKey: 'fixture-key', model: 'fixture' },
      preload: { enabled: true, topK: 2 }, core: ['only_this'], version: 1,
    }
    for (const scope of ['user', 'project'] as const) {
      const path = scope === 'user' ? userConfigPath() : projectConfigPath(proj)
      const bytes = JSON.stringify({ groups, scope, ...settings }, null, 4)
      await writeFile(path, bytes)
      expect(await s.resolve(scope, proj)).toStrictEqual({ scope, path, config: { scope, ...settings } })
      expect(await readFile(path, 'utf8')).toBe(bytes)
    }
    expect(warnings).toEqual([])
  })

  it.each([{ version: '1' }, { scope: 'auto' }, { matcher: { apiKey: '' } }, { preload: { enabled: true, topK: 0 } }, { core: [123] }])('still rejects invalid supported fields and falls back (case %#)', async invalid => {
    const warnings: string[] = []
    const s = new RuntimeConfigStore(message => warnings.push(message))
    const proj = join(home, 'project')
    await s.write('user', undefined, { core: ['retained'] })
    await mkdir(join(proj, '.dsh'), { recursive: true })
    const bytes = JSON.stringify({ groups: 'fixture-private-key', ...invalid })
    await writeFile(projectConfigPath(proj), bytes)
    expect(await s.resolve('auto', proj)).toMatchObject({ scope: 'user', config: { core: ['retained'] } })
    expect(warnings.join('\n')).toContain('invalid-runtime-config')
    expect(warnings.join('\n')).not.toContain('fixture-private-key')
    expect(await readFile(projectConfigPath(proj), 'utf8')).toBe(bytes)
  })

  it('caches reads and invalidates on write', async () => {
    const s = store()
    expect((await s.resolve('user', undefined)).config).toEqual({})
    await s.write('user', undefined, { core: ['a'] })
    expect((await s.resolve('user', undefined)).config.core).toEqual(['a'])
  })
})
