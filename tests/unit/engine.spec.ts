import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { RuntimeConfigStore } from '../../src/config.ts'
import { estimateTokens } from '../../src/catalog.ts'
import { MANIFEST_CONTEXT } from '../../src/disclosure.ts'
import { PTC_MANIFEST_HEADER } from '../../src/sdk.ts'
import { ToolSearchEngine } from '../../src/engine.ts'
import type { RuntimeFileConfig, ToolSearchConfig } from '../../src/types.ts'

const key = 'fixture-private-matcher-key'
const matcher = { endpoint: 'https://fixture.invalid/rerank?token=fixture-private-matcher-key', apiKey: key, model: 'fixture' }
const schemas = ['tool_search', 'tool_describe', 'fixture_target', 'fixture_other'].map(name => ({
  name, description: name, parameters: { type: 'object', properties: {} },
}))
const config: ToolSearchConfig = {
  enabled: 'on', strictPtcOnDemand: false, thresholdPct: 5, listingMaxTokens: 4000,
  contextWindow: 128000, searchDefaultLimit: 5, maxSearchLimit: 20, minCatalogSize: 0,
  configScope: 'auto', core: [], matcherTimeoutMs: 50, maxWarmTools: 8,
}
let directory: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'wsc-engine-hardening-'))
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected fixture network access')))
})
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  const resolved = await realpath(directory)
  if (dirname(resolved) !== await realpath(tmpdir()) || !basename(resolved).startsWith('wsc-engine-hardening-')) throw new Error('Unexpected engine fixture cleanup path')
  await rm(resolved, { recursive: true })
})

async function fixture(runtime: RuntimeFileConfig = {}, legacyProject = false, strict: boolean | 'auto' = false, configOverrides: Partial<ToolSearchConfig> = {}) {
  const warnings: string[] = []
  const store = new RuntimeConfigStore(message => warnings.push(message))
  vi.spyOn(store, 'userPath').mockReturnValue(join(directory, 'user.json'))
  await store.write('user', undefined, runtime)
  const cwd = join(directory, 'project')
  if (legacyProject) {
    await mkdir(join(cwd, '.dsh'), { recursive: true })
    await writeFile(store.projectPath(cwd), JSON.stringify(runtime))
  }
  const ctx = {
    logger: { warn: (message: string) => warnings.push(message) },
    tools: { schemas: vi.fn(() => schemas), get: vi.fn(() => ({ output: { schema: { type: 'string' } } })) },
    get: vi.fn(() => undefined),
  } as unknown as Context
  const engine = new ToolSearchEngine(ctx, { ...config, strictPtcOnDemand: strict, ...configOverrides }, store)
  const agent = {
    ctx, session: { id: 'fixture-a', header: { cwd }, deriveMessages: () => [{ role: 'user', content: [{ type: 'text', text: 'fixture_target' }] }] },
  } as unknown as Agent
  const native = () => ({ sections: [], contexts: [], tools: [...schemas], variables: {} })
  const ptc = () => ({ sections: [{ name: 'tools:ptc-only', text: 'Strict PTC' }, { name: 'tools:sdk', text: 'interface ToolArgsMap {\n}' }], contexts: [], tools: [{ name: 'run_code', description: 'Transport', parameters: {} }], variables: {} })
  return { store, engine, agent, cwd, warnings, ctx, native, ptc }
}

describe('listing budget and direct presentation', () => {
  const rows = Array.from({ length: 24 }, (_, i) => ({
    name: `mcp__rare__lookup_${String(i).padStart(2, '0')}`,
    description: 'Lookup\n  星历', parameters: { type: 'object', properties: { hidden_arg: { type: 'string' } } },
  }))
  const names = rows.map(row => `- ${row.name}`).join('\n')
  const full = rows.map(row => `- ${row.name}: Lookup 星历`).join('\n')
  it.each([
    [estimateTokens(full), full], [estimateTokens(full) - 1, names],
    [estimateTokens(names), names], [estimateTokens(names) - 1, '24 deferred tools'],
  ] as const)('uses the exact rendered body at a budget of %i', async (listingMaxTokens, expected) => {
    const { ctx, agent, engine, ptc } = await fixture({}, false, true, { listingMaxTokens, enabled: 'auto', minCatalogSize: 100 })
    const admitted = vi.mocked(ctx.tools.schemas)
    admitted.mockReturnValue([...schemas.slice(0, 2), ...rows.toReversed()])
    const result = await engine.assemble(ptc(), agent)
    expect(result.contexts).toStrictEqual([{ name: MANIFEST_CONTEXT, text: `${PTC_MANIFEST_HEADER}\n\n${expected}` }])
    expect(result.tools?.map(tool => tool.name)).toEqual(['run_code'])
    expect(JSON.stringify(result.sections)).not.toMatch(/mcp__rare|hidden_arg/)
    admitted.mockReturnValue([...schemas.slice(0, 2), ...rows])
    expect((await engine.assemble(ptc(), agent)).contexts).toStrictEqual(result.contexts)
  })

  it.each([['auto', 4, false], ['auto', 3, true], ['on', 100, true]] as const)('uses admitted size for %s with floor %i', async (enabled, minCatalogSize, deferred) => {
    const { engine, agent, native } = await fixture({}, false, false, { enabled, minCatalogSize })
    const original = native()
    const result = await engine.assemble(original, agent)
    if (!deferred) expect(result).toBe(original)
    else {
      expect(result.tools?.map(tool => tool.name)).toEqual(['tool_search', 'tool_describe'])
      expect(result.contexts[0]?.text).toContain('fixture_target: fixture_target')
    }
  })

  it('leaves disabled PTC and unsupported Native presentations alone without reading runtime settings', async () => {
    for (const enabled of ['off', 'on'] as const) {
      const { engine, agent, store, ptc, native } = await fixture({}, false, 'auto', { enabled })
      const read = vi.spyOn(store, 'resolve')
      const original = enabled === 'off' ? ptc() : native()
      expect(await engine.assemble(original, agent)).toBe(original)
      expect(read).not.toHaveBeenCalled()
    }
  })

  it('preserves the original assembly with no deferred tools or an empty registry', async () => {
    const { engine, agent, ctx, native } = await fixture()
    for (const tools of [[], schemas.slice(0, 2)]) {
      vi.mocked(ctx.tools.schemas).mockReturnValue(tools)
      const original = { ...native(), tools }
      expect(await engine.assemble(original, agent)).toBe(original)
    }
  })
})

describe('non-forced deferred disclosure', () => {
  it('retains discovery, skill, transport and both core lists outside strict mode', async () => {
    const { engine, ctx, agent, native } = await fixture({ core: ['fixture_other'] }, false, false, { core: ['static_core'] })
    const tools = [...schemas, ...['skill', 'run_code', 'static_core'].map(name => ({ name, description: name, parameters: {} }))]
    vi.mocked(ctx.tools.schemas).mockReturnValue(tools)
    const result = await engine.assemble({ ...native(), tools }, agent)
    expect(result.tools?.map(tool => tool.name)).toEqual(['tool_search', 'tool_describe', 'fixture_other', 'skill', 'run_code', 'static_core'])
  })

  it('slims the PTC SDK section when the catalog exceeds the size floor', async () => {
    const { engine, agent, ptc } = await fixture({}, false, false, { enabled: 'auto' })
    const result = await engine.assemble(ptc(), agent)
    const sdk = result.sections.find(section => section.name === 'tools:sdk')?.text ?? ''
    expect(sdk).not.toContain('fixture_target:')
  })
})

describe('preload path and failure boundaries', () => {
  it.each([true, false])('keeps strict PTC preload inactive independently of matcher presence (%s)', async configured => {
    const { engine, agent, warnings, ptc } = await fixture({ ...(configured ? { matcher } : {}), preload: { enabled: true, topK: 1 } }, false, 'auto')
    const result = await engine.assemble(ptc(), agent)
    await engine.assemble(ptc(), agent)
    expect(result.tools?.map(tool => tool.name)).toEqual(['run_code'])
    const sdk = result.sections.find(section => section.name === 'tools:sdk')?.text
    expect(sdk).toContain('tool_search:')
    expect(sdk).not.toContain('fixture_target:')
    expect(warnings.filter(message => message.includes('preload-disabled-strict-ptc'))).toHaveLength(1)
    expect(warnings.join('\n')).not.toContain('preload-matcher-missing')
    expect(warnings.join('\n')).not.toContain(key)
    expect(engine.warmNamesFor(agent)).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('retains top-K and once-per-Session preload with independent Session warm sets', async () => {
    const remote = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }, { index: 3, relevance_score: 0.5 }] }) })
    vi.stubGlobal('fetch', remote)
    const { engine, agent, warnings, native } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    const second = { ...agent, session: { ...agent.session, id: 'fixture-b' } } as unknown as Agent
    await engine.assemble(native(), agent)
    await engine.assemble(native(), agent)
    expect(remote).toHaveBeenCalledTimes(1)
    expect(engine.warmNamesFor(agent)).toEqual(['fixture_target'])
    expect(engine.warmNamesFor(second)).toEqual([])
    await engine.assemble(native(), second)
    expect(remote).toHaveBeenCalledTimes(2)
    expect(engine.warmNamesFor(second)).toEqual(['fixture_target'])
    expect(warnings).toEqual([])
  })

  it.each(['http', 'network', 'json', 'timeout'])('keeps failed preload bounded with a safe reason (%s)', async failure => {
    const detail = new Error(`${key} https://private.invalid Authorization`)
    const remote = failure === 'timeout' ? vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(detail), { once: true })
    })) : failure === 'network' ? vi.fn().mockRejectedValue(detail) : vi.fn().mockResolvedValue(failure === 'http'
      ? { ok: false, status: 500, text: async () => detail.message }
      : { ok: true, json: async () => { throw detail } })
    vi.stubGlobal('fetch', remote)
    const { engine, agent, warnings, native } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    await engine.assemble(native(), agent)
    await engine.assemble(native(), agent)
    const code = failure === 'http' ? 'matcher-http-error' : failure === 'network' ? 'matcher-network-error'
      : failure === 'timeout' ? 'matcher-timeout' : 'matcher-invalid-response'
    expect(warnings.join('\n')).toContain(code)
    expect(warnings.join('\n')).not.toMatch(/fixture-private-matcher-key|https:|Authorization/)
    expect(engine.warmNamesFor(agent)).toEqual([])
    expect(remote).toHaveBeenCalledTimes(1)
  })

  it('does not preload without an eligible user query', async () => {
    const { engine, agent, native } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    Object.assign(agent.session, { deriveMessages: () => [] })
    await engine.assemble(native(), agent)
    expect(fetch).not.toHaveBeenCalled()
    expect(engine.warmNamesFor(agent)).toEqual([])
  })

  it('ignores invalid matcher files with a safe diagnostic and no semantic preload', async () => {
    const invalid = { matcher: { endpoint: key, apiKey: key }, preload: { enabled: true, topK: 1 } } as RuntimeFileConfig
    const { engine, agent, warnings, native } = await fixture(invalid)
    await engine.assemble(native(), agent)
    expect(warnings.join('\n')).toContain('invalid-runtime-config')
    expect(warnings.join('\n')).not.toContain(key)
    expect(fetch).not.toHaveBeenCalled()
    expect(engine.warmNamesFor(agent)).toEqual([])
  })
})

describe('missing-matcher preload runtime diagnostics', () => {
  it('keeps disclosure on-demand and deduplicates warnings per Session and config cycle', async () => {
    const { engine, agent, warnings, native, store } = await fixture({ preload: { enabled: true, topK: 1 } })
    const result = await engine.assemble(native(), agent)
    expect(result.tools?.map(tool => tool.name)).not.toContain('fixture_target')
    await engine.assemble(native(), agent)
    await engine.search('absent', 1, agent)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(1)
    const second = { ...agent, session: { ...agent.session, id: 'fixture-b' } } as unknown as Agent
    await engine.assemble(native(), second)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(2)
    await store.write('user', undefined, { core: [], preload: { enabled: true, topK: 1 } })
    await engine.assemble(native(), agent)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(3)
    expect(engine.warmNamesFor(agent)).toEqual([])
    expect(engine.warmNamesFor(second)).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not warn for disabled preload', async () => {
    const { engine, agent, warnings, native } = await fixture({ preload: { enabled: false, topK: 1 } })
    await engine.assemble(native(), agent)
    await engine.search('absent', 1, agent)
    expect(warnings).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not mark missing matcher as completed preload and detects a newly effective config', async () => {
    const { engine, agent, warnings, store, native } = await fixture({ preload: { enabled: true, topK: 1 } })
    await engine.assemble(native(), agent)
    const remote = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }] }) })
    vi.stubGlobal('fetch', remote)
    // Store-level write invalidates its config cache, without clearing engine Session state.
    await store.write('user', undefined, { matcher, preload: { enabled: true, topK: 1 } })
    await engine.assemble(native(), agent)
    expect(remote).toHaveBeenCalledTimes(1)
    expect(engine.warmNamesFor(agent)).toEqual(['fixture_target'])
    await store.write('user', undefined, { preload: { enabled: true, topK: 2 } })
    await engine.assemble(native(), agent)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(2)
  })
})

describe('safe matcher failure outputs', () => {
  it('keeps keyword-only discovery local and exposes no matcher configuration in search or schema results', async () => {
    const { engine, agent } = await fixture()
    const result = await engine.search('fixture_target', 1, agent)
    expect(result).toMatchObject({ mode: 'keyword', matches: [{ name: 'fixture_target' }] })
    expect(result).not.toHaveProperty('hint')
    expect(result.matches[0]).not.toHaveProperty('group')
    expect(await engine.search('unrelated', 1, agent)).toStrictEqual({ matches: [], mode: 'keyword' })
    expect(fetch).not.toHaveBeenCalled()
    expect(engine.describe('fixture_target', agent)).not.toHaveProperty('matcher')
  })

  it('never inherits a user matcher through a groups-only project or treats it as a failure', async () => {
    const { engine, agent, store, cwd, warnings } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    await mkdir(join(cwd, '.dsh'), { recursive: true })
    const bytes = JSON.stringify({ groups: [{ name: 'old', prefixes: ['fixture_'] }] })
    await writeFile(store.projectPath(cwd), bytes)
    expect(await engine.search('old', 1, agent)).toStrictEqual({ mode: 'keyword', matches: [] })
    const outcome = await engine.search('fixture', 1, agent)
    expect(outcome).toMatchObject({ mode: 'keyword', matches: [{ name: 'fixture_target' }] })
    expect(outcome).not.toHaveProperty('hint')
    expect(warnings).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
    expect(await readFile(store.projectPath(cwd), 'utf8')).toBe(bytes)
  })

  it('uses a valid matcher previously blocked by duplicate groups only on explicit strict PTC search', async () => {
    const { engine, agent, store, ptc, warnings } = await fixture({}, false, true, { maxSearchLimit: 1 })
    const groups = ['first', 'second'].map(name => ({ name, tools: ['fixture_target'], prefixes: ['fixture_'] }))
    const bytes = JSON.stringify({ groups, matcher, preload: { enabled: true, topK: 1 } })
    await writeFile(store.userPath(), bytes)
    const remote = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 1, relevance_score: 1 }, { index: 0, relevance_score: 0.5 }] }) })
    vi.stubGlobal('fetch', remote)
    const initial = await engine.assemble(ptc(), agent)
    expect(remote).not.toHaveBeenCalled()
    const outcome = await engine.search('fixture', 20, agent)
    expect(outcome).toMatchObject({ mode: 'rerank', matches: [{ name: 'fixture_other', score: 1 }] })
    expect(outcome.matches[0]).not.toHaveProperty('group')
    expect(JSON.parse(remote.mock.calls[0]![1].body).documents).toEqual(['fixture_target: fixture_target', 'fixture_other: fixture_other'])
    expect(await engine.assemble(ptc(), agent)).toEqual(initial)
    expect(remote).toHaveBeenCalledTimes(1)
    expect(warnings.join('\n')).toContain('preload-disabled-strict-ptc')
    expect(JSON.stringify({ outcome, warnings, initial })).not.toMatch(/fixture-private-matcher-key|https:|Authorization|\[first\]|\[second\]/)
    expect(await readFile(store.userPath(), 'utf8')).toBe(bytes)
  })

  it.each(['http', 'network', 'json'])('falls back safely after matcher failure (%s)', async failure => {
    const detail = new Error(`${key} https://private.invalid Authorization: Bearer ${key}`, { cause: new Error('private-cause') })
    const remote = failure === 'network' ? vi.fn().mockRejectedValue(detail) : vi.fn().mockResolvedValue(failure === 'http'
      ? { ok: false, status: 401, text: async () => detail.message }
      : { ok: true, json: async () => { throw detail } })
    vi.stubGlobal('fetch', remote)
    const { engine, agent, warnings } = await fixture({ matcher })
    const result = await engine.search('fixture_target', 1, agent)
    expect(result).toMatchObject({ mode: 'keyword', matches: [{ name: 'fixture_target' }] })
    const expected = failure === 'http' ? 'matcher-http-error' : failure === 'network' ? 'matcher-network-error' : 'matcher-invalid-response'
    expect(result.hint).toContain(expected)
    expect(warnings.join('\n')).toContain(expected)
    expect(JSON.stringify({ result, warnings, schema: engine.describe('fixture_target', agent) })).not.toMatch(/fixture-private-matcher-key|https:|Authorization|private-cause/)
    expect(engine.warmNamesFor(agent)).toEqual(['fixture_target'])
  })

  it('falls back to keyword results after an actual matcher timeout', async () => {
    vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error(`${key} timeout detail`)), { once: true })
    })))
    const { engine, agent, warnings } = await fixture({ matcher })
    const result = await engine.search('fixture_target', 1, agent)
    expect(result).toMatchObject({ mode: 'keyword', matches: [{ name: 'fixture_target' }] })
    expect(result.hint).toContain('matcher-timeout')
    expect(warnings.join('\n')).toContain('matcher-timeout')
    expect(JSON.stringify({ result, warnings })).not.toContain(key)
  })

  it('sanitizes preload failure logs without warming a whole catalog', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(`${key} https://private.invalid`)))
    const { engine, agent, warnings, native } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    await engine.assemble(native(), agent)
    expect(warnings.join('\n')).toContain('matcher-network-error')
    expect(warnings.join('\n')).not.toMatch(/fixture-private-matcher-key|https:/)
    expect(engine.warmNamesFor(agent)).toEqual([])
  })
})

describe('merged configuration write safety', () => {
  it.each<RuntimeFileConfig>([
    { matcher },
    { core: ['fixture_other'] },
    { preload: { enabled: true, topK: 1 } },
  ])('rejects explicit or implicit matcher copies without changing user bytes or warm state (case %#)', async update => {
    const { store, engine, agent, cwd } = await fixture({ matcher })
    engine.warmTools(agent, ['fixture_other'])
    const before = await store.resolve('user', undefined)
    const bytes = await readFile(store.userPath(), 'utf8')
    await expect(store.write('project', cwd, update.matcher ? update : { ...before.config, ...update })).rejects.toMatchObject({ code: 'project-secret-not-allowed' })
    expect(await readFile(store.userPath(), 'utf8')).toBe(bytes)
    expect((await store.resolve('user', undefined)).config).toBe(before.config)
    expect(engine.warmNamesFor(agent)).toEqual(['fixture_other'])
    await expect(stat(cwd)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a legacy project rewrite and preserves preload completion as well as warm state', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }] }) })
    vi.stubGlobal('fetch', fetch)
    const { store, engine, agent, cwd, native } = await fixture({ matcher, preload: { enabled: true, topK: 1 } }, true)
    const bytes = await readFile(store.projectPath(cwd), 'utf8')
    const userBytes = await readFile(store.userPath(), 'utf8')
    await engine.assemble(native(), agent)
    expect(fetch).toHaveBeenCalledTimes(1)
    const before = [...engine.warmNamesFor(agent)]
    const selected = await store.resolve('auto', cwd)
    expect(selected.scope).toBe('project')
    await expect(store.write('project', cwd, { ...selected.config, core: ['fixture_other'] })).rejects.toMatchObject({ code: 'project-secret-not-allowed' })
    expect(await readFile(store.projectPath(cwd), 'utf8')).toBe(bytes)
    expect(await readFile(store.userPath(), 'utf8')).toBe(userBytes)
    expect(engine.warmNamesFor(agent)).toEqual(before)
    await engine.assemble(native(), agent)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('still saves non-sensitive project settings separately from the user matcher', async () => {
    const { store, cwd } = await fixture({ matcher })
    await store.write('project', cwd, { core: ['fixture_other'] })
    const selected = await store.resolve('auto', cwd)
    expect(selected.scope).toBe('project')
    expect(selected.config.core).toEqual(['fixture_other'])
    expect(selected.config).not.toHaveProperty('matcher')
    expect(await readFile(selected.path, 'utf8')).not.toContain(key)
    expect((await store.resolve('user', cwd)).config.matcher).toEqual(matcher)
  })
})
