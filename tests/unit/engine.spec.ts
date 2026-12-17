import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createScope } from '@deepseek-ai/dsh-scope'
import { defineTool, ToolsService, type ToolDefinition, type ToolRegistry } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { RuntimeConfigStore } from '../../src/config.ts'
import { ToolSearchEngine } from '../../src/engine.ts'
import type { RuntimeFileConfig, ToolSearchConfig, UpdateConfigInput } from '../../src/types.ts'

const key = 'fixture-private-matcher-key'
const matcher = { endpoint: 'https://fixture.invalid/rerank?token=fixture-private-matcher-key', apiKey: key, model: 'fixture' }
const config: ToolSearchConfig = {
  enabled: 'on', strictPtcOnDemand: 'auto', thresholdPct: 5, listingMaxTokens: 4000,
  contextWindow: 128000, searchDefaultLimit: 5, maxSearchLimit: 20, minCatalogSize: 0,
  configScope: 'auto', core: [], matcherTimeoutMs: 50, maxWarmTools: 8,
}
const presentation = () => ({ sections: [], contexts: [], variables: {} })
let directory: string
let cleanups: (() => Promise<void> | void)[] = []
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'wsc-engine-hardening-'))
  cleanups = []
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected fixture network access')))
})
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  const resolved = await realpath(directory)
  if (dirname(resolved) !== await realpath(tmpdir()) || !basename(resolved).startsWith('wsc-engine-hardening-')) throw new Error('Unexpected engine fixture cleanup path')
  await rm(resolved, { recursive: true })
})

function fixtureTool(name: string): ToolDefinition {
  return defineTool({
    name, description: name, parameters: {}, output: { schema: { type: 'string' }, render: () => [] },
    execute: async () => name,
  })
}

interface FixtureOptions {
  kind?: 'ptc' | 'native'
  strict?: boolean | 'auto'
  configOverrides?: Partial<ToolSearchConfig>
  resident?: () => readonly string[]
}

async function fixture(runtime: RuntimeFileConfig = {}, legacyProject = false, strict: boolean | 'auto' = 'auto', configOverrides: Partial<ToolSearchConfig> = {}, options: FixtureOptions = {}) {
  const warnings: string[] = []
  const store = new RuntimeConfigStore(message => warnings.push(message))
  vi.spyOn(store, 'userPath').mockReturnValue(join(directory, 'user.json'))
  await store.write('user', undefined, runtime)
  const cwd = join(directory, 'project')
  if (legacyProject) {
    await mkdir(join(cwd, '.dsh'), { recursive: true })
    await writeFile(store.projectPath(cwd), JSON.stringify(runtime))
  }
  const root = new Context()
  const prompt = root.plugin(ctx => { ctx.provide('systemPrompt', { tools: () => () => undefined } as never) })
  const tools = root.plugin(ToolsService)
  await Promise.all([prompt.await(), tools.await()])
  let hostCtx!: Context
  const host = root.plugin({ inject: ['tools'], apply(_ctx) { hostCtx = _ctx } })
  await host.await()
  const definitions = ['tool_search', 'tool_describe', 'fixture_target', 'fixture_other'].map(fixtureTool)
  for (const definition of definitions) root.tools.register(definition)
  const makeAgent = async (id: string, sessionId = id): Promise<Agent> => {
    const agent = {
      id: sessionId,
      session: {
        id: sessionId,
        header: { cwd },
        deriveMessages: () => [{ role: 'user', content: [{ type: 'text', text: 'fixture_target' }] }],
      },
    } as unknown as Agent
    const scope = createScope(hostCtx, agent)
    const withContext = agent as unknown as { ctx: Context }
    withContext.ctx = scope.ctx
    const nativeRoot = new NativeToolRegistry('fixture')
    const disposeRoot = scope.ctx.tools.setRoot(nativeRoot)
    cleanups.push(async () => {
      disposeRoot()
      await scope.dispose()
    })
    return agent
  }
  const agent = await makeAgent('fixture-a')
  const ptcRoot = {
    bindings: (scope: object) => {
      const visible = new Set(root.tools.getAll(scope as never).map(definition => definition.name))
      return definitions.filter(definition => visible.has(definition.name))
    },
  } as unknown as ToolRegistry
  const rootFor = options.kind === 'native' ? undefined : () => ptcRoot
  const workspacePolicy = options.resident === undefined
    ? undefined
    : { residentNames: async () => options.resident!() }
  const engineCtx = {
    logger: { warn: (message: string) => warnings.push(message) },
    tools: root.tools,
    get: (name: string) => root.get(name),
  } as unknown as Context
  const engine = new ToolSearchEngine(engineCtx, { ...config, strictPtcOnDemand: strict, ...configOverrides }, store, workspacePolicy, undefined, rootFor)
  cleanups.push(async () => {
    engine.dispose()
    await host.dispose()
    await tools.dispose()
    await prompt.dispose()
  })
  await engine.mountAgent(agent)
  return {
    store, engine, agent, cwd, warnings, root, definitions, makeAgent,
  }
}

const manifestOf = (assembly: { contexts: readonly { name: string; text: string }[] }) =>
  assembly.contexts.find(context => context.name === 'dsh-wsc:catalog')?.text

describe('strict PTC restriction decisions', () => {
  it('leaves PTC declarations complete when strictPtcOnDemand is false', async () => {
    const { engine, agent } = await fixture({}, false, false, { enabled: 'auto' })
    const assembly = await engine.assemble(presentation(), agent)
    expect(manifestOf(assembly)).toBeUndefined()
  })

  it('hides only deferred business tools and keeps the manifest in step with the restriction', async () => {
    const { root, engine, agent } = await fixture()
    expect(root.tools.getAll(agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe'])
    const assembly = await engine.assemble(presentation(), agent)
    expect(manifestOf(assembly)).toContain('fixture_target')
    expect(manifestOf(assembly)).toContain('fixture_other')
    expect(manifestOf(assembly)).toContain('tool_search')
    engine.unmountAgent(agent)
    expect(root.tools.getAll(agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe', 'fixture_target', 'fixture_other'])
  })

  it('warm changes expose the tool at the next safe step and do not churn an unchanged deny set', async () => {
    const { root, engine, agent } = await fixture()
    const changes = vi.fn()
    root.on('tools/change', changes)
    await engine.search('fixture_target', 1, agent)
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('fixture_target')
    expect(root.tools.getAll(agent).map(tool => tool.name)).not.toContain('fixture_other')
    const afterWarm = changes.mock.calls.length
    await engine.refreshAgentsFromConfig()
    expect(changes.mock.calls.length).toBe(afterWarm)
    const assembly = await engine.assemble(presentation(), agent)
    expect(manifestOf(assembly)).not.toContain('fixture_target')
    expect(manifestOf(assembly)).toContain('fixture_other')
  })

  it('marks its own restriction changes as quiet and treats external changes as external', async () => {
    const { root, engine, agent } = await fixture()
    const quietEvents: boolean[] = []
    root.on('tools/change', () => { quietEvents.push(engine.isQuiet()) })
    await engine.updateConfig({ core: ['fixture_target'] }, agent)
    expect(quietEvents.length).toBeGreaterThan(0)
    expect(quietEvents.every(value => value)).toBe(true)
    quietEvents.length = 0
    agent.ctx.tools.restrict({ deny: ['fixture_other'] })
    expect(quietEvents).toEqual([false])
    expect(engine.isQuiet()).toBe(false)
  })

  it('refreshes the restriction after configuration and workspace-policy writes', async () => {
    let resident: readonly string[] = []
    const { root, engine, agent, store } = await fixture({}, false, 'auto', {}, { resident: () => resident })
    expect(root.tools.getAll(agent).map(tool => tool.name)).not.toContain('fixture_target')
    await engine.updateConfig({ core: ['fixture_target'] }, agent)
    expect((await store.resolve('auto', agent.session.header.cwd)).config.core).toEqual(['fixture_target'])
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('fixture_target')
    resident = ['fixture_other']
    await engine.refreshAgentsFromConfig()
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('fixture_other')
  })

  it('rejects strict PTC mode on a Native Agent instead of exposing the full table', async () => {
    const { engine, agent, root } = await fixture({}, false, true, {}, { kind: 'native' })
    await expect(engine.assemble(presentation(), agent)).rejects.toThrow('requires a strict PTC executor')
    expect(root.tools.getAll(agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe', 'fixture_target', 'fixture_other'])
  })

  it('withholds deferred Native tools and keeps the manifest and restriction aligned', async () => {
    const { engine, agent, root } = await fixture({}, false, 'auto', {}, { kind: 'native' })
    const assembly = await engine.assemble(presentation(), agent)
    expect(root.tools.getAll(agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe'])
    expect(manifestOf(assembly)).toContain('fixture_target')
    expect(manifestOf(assembly)).toContain('fixture_other')
  })

  it('keeps Native declarations complete when nativeOnDemand is disabled', async () => {
    const { engine, agent, root } = await fixture({}, false, 'auto', { nativeOnDemand: false }, { kind: 'native' })
    const assembly = await engine.assemble(presentation(), agent)
    expect(manifestOf(assembly)).toBeUndefined()
    expect(root.tools.getAll(agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe', 'fixture_target', 'fixture_other'])
  })

  it('keeps small non-forced Native catalogs complete and removes an existing restriction', async () => {
    const { engine, agent, root } = await fixture({}, false, 'auto', { enabled: 'auto', minCatalogSize: 100 }, { kind: 'native' })
    await engine.assemble(presentation(), agent)
    expect(root.tools.getAll(agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe', 'fixture_target', 'fixture_other'])
    const forced = await fixture({}, false, 'auto', { enabled: 'on', minCatalogSize: 100 }, { kind: 'native' })
    expect(forced.root.tools.getAll(forced.agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe'])
    await forced.engine.updateConfig({ core: ['fixture_target', 'fixture_other'] }, forced.agent)
    expect(forced.root.tools.getAll(forced.agent).map(tool => tool.name)).toEqual(['tool_search', 'tool_describe', 'fixture_target', 'fixture_other'])
    expect(manifestOf(await forced.engine.assemble(presentation(), forced.agent))).toBeUndefined()
  })

  it('warms Native tools at the next step and keeps Agent-owned tools visible', async () => {
    const { engine, agent, root } = await fixture({}, false, 'auto', {}, { kind: 'native' })
    agent.ctx.tools.register(fixtureTool('agent_local'))
    await engine.refreshAgents()
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('agent_local')
    const restriction = vi.spyOn(agent.ctx.tools, 'restrict')
    await engine.refreshAgents()
    const deny = restriction.mock.calls.map(call => call[0].deny)
    expect(deny.some(names => names !== undefined && names.includes('fixture_target') && names.includes('fixture_other') && !names.includes('agent_local'))).toBe(true)
    restriction.mockRestore()
    await engine.search('fixture_target', 1, agent)
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('fixture_target')
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('agent_local')
    expect(root.tools.getAll(agent).map(tool => tool.name)).not.toContain('fixture_other')
    const assembly = await engine.assemble(presentation(), agent)
    expect(manifestOf(assembly)).not.toContain('fixture_target')
    expect(manifestOf(assembly)).not.toContain('agent_local')
    expect(manifestOf(assembly)).toContain('fixture_other')
  })

  it('refreshes Native restrictions after configuration and workspace-policy writes', async () => {
    let resident: readonly string[] = []
    const { engine, agent, root } = await fixture({}, false, 'auto', {}, { kind: 'native', resident: () => resident })
    expect(root.tools.getAll(agent).map(tool => tool.name)).not.toContain('fixture_target')
    await engine.updateConfig({ core: ['fixture_target'] }, agent)
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('fixture_target')
    resident = ['fixture_other']
    await engine.refreshAgentsFromConfig()
    expect(root.tools.getAll(agent).map(tool => tool.name)).toContain('fixture_other')
  })

  it('keeps bridge, management, skill, and core tools visible for Native Agents', async () => {
    const { engine, agent, root } = await fixture({}, false, 'auto', { core: ['fixture_target'] }, { kind: 'native' })
    for (const name of ['skill', 'tool_slimmer_catalog', 'tool_slimmer_update_config']) root.tools.register(fixtureTool(name))
    await engine.refreshAgents()
    const visible = root.tools.getAll(agent).map(tool => tool.name)
    expect(visible).toEqual(expect.arrayContaining([
      'tool_search', 'tool_describe', 'skill', 'tool_slimmer_catalog', 'tool_slimmer_update_config', 'fixture_target',
    ]))
    expect(visible).not.toContain('fixture_other')
  })

  it('re-reads a late external tool registration into the Native catalog', async () => {
    const { engine, agent, root } = await fixture({}, false, 'auto', {}, { kind: 'native' })
    root.tools.register(fixtureTool('fixture_late'))
    await engine.refreshAgents()
    expect(root.tools.getAll(agent).map(tool => tool.name)).not.toContain('fixture_late')
    expect(manifestOf(await engine.assemble(presentation(), agent))).toContain('fixture_late')
  })
})

describe('preload path and failure boundaries', () => {
  it.each([true, false])('runs configured strict PTC preload once per Session independently of matcher presence (%s)', async configured => {
    const remote = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }] }) })
    vi.stubGlobal('fetch', remote)
    const { engine, agent, warnings } = await fixture({ ...(configured ? { matcher } : {}), preload: { enabled: true, topK: 1 } })
    await engine.assemble(presentation(), agent)
    await engine.assemble(presentation(), agent)
    if (configured) {
      expect(remote).toHaveBeenCalledTimes(1)
      expect(engine.warmNamesFor(agent)).toEqual(['fixture_target'])
      expect(warnings).toEqual([])
    } else {
      expect(remote).not.toHaveBeenCalled()
      expect(engine.warmNamesFor(agent)).toEqual([])
      expect(warnings.join('\n')).toContain('preload-matcher-missing')
      expect(warnings.join('\n')).not.toContain(key)
    }
  })

  it('retains top-K and once-per-Session preload with independent Session warm sets', async () => {
    const remote = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }, { index: 3, relevance_score: 0.5 }] }) })
    vi.stubGlobal('fetch', remote)
    const { engine, agent, warnings, makeAgent } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    const second = await makeAgent('fixture-b')
    await engine.mountAgent(second)
    await engine.assemble(presentation(), agent)
    await engine.assemble(presentation(), agent)
    expect(remote).toHaveBeenCalledTimes(1)
    expect(engine.warmNamesFor(agent)).toEqual(['fixture_target'])
    expect(engine.warmNamesFor(second)).toEqual([])
    await engine.assemble(presentation(), second)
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
    const { engine, agent, warnings } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    await engine.assemble(presentation(), agent)
    await engine.assemble(presentation(), agent)
    const code = failure === 'http' ? 'matcher-http-error' : failure === 'network' ? 'matcher-network-error'
      : failure === 'timeout' ? 'matcher-timeout' : 'matcher-invalid-response'
    expect(warnings.join('\n')).toContain(code)
    expect(warnings.join('\n')).not.toMatch(/fixture-private-matcher-key|https:|Authorization/)
    expect(engine.warmNamesFor(agent)).toEqual([])
    expect(remote).toHaveBeenCalledTimes(1)
  })

  it('does not preload without an eligible user query', async () => {
    const { engine, agent } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    Object.assign(agent.session, { deriveMessages: () => [] })
    await engine.assemble(presentation(), agent)
    expect(fetch).not.toHaveBeenCalled()
    expect(engine.warmNamesFor(agent)).toEqual([])
  })

  it('ignores invalid matcher files with a safe diagnostic and no semantic preload', async () => {
    const invalid = { matcher: { endpoint: key, apiKey: key }, preload: { enabled: true, topK: 1 } } as RuntimeFileConfig
    const { engine, agent, warnings } = await fixture(invalid)
    await engine.assemble(presentation(), agent)
    expect(warnings.join('\n')).toContain('invalid-runtime-config')
    expect(warnings.join('\n')).not.toContain(key)
    expect(fetch).not.toHaveBeenCalled()
    expect(engine.warmNamesFor(agent)).toEqual([])
  })
})

describe('missing-matcher preload runtime diagnostics', () => {
  it('keeps disclosure on-demand and deduplicates warnings per Session and config cycle', async () => {
    const { engine, agent, warnings, makeAgent } = await fixture({ preload: { enabled: true, topK: 1 } })
    const result = await engine.assemble(presentation(), agent)
    expect(manifestOf(result)).toContain('fixture_target')
    await engine.assemble(presentation(), agent)
    await engine.catalogView(agent)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(1)
    const second = await makeAgent('fixture-b')
    await engine.mountAgent(second)
    await engine.assemble(presentation(), second)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(2)
    await engine.updateConfig({ core: [] }, agent)
    await engine.assemble(presentation(), agent)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(3)
    expect(engine.warmNamesFor(agent)).toEqual([])
    expect(engine.warmNamesFor(second)).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not warn for disabled preload', async () => {
    const { engine, agent, warnings } = await fixture({ preload: { enabled: false, topK: 1 } })
    await engine.assemble(presentation(), agent)
    await engine.catalogView(agent)
    expect(warnings).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not mark missing matcher as completed preload and detects a newly effective config', async () => {
    const { engine, agent, warnings, store } = await fixture({ preload: { enabled: true, topK: 1 } })
    await engine.assemble(presentation(), agent)
    const remote = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }] }) })
    vi.stubGlobal('fetch', remote)
    await store.write('user', undefined, { matcher, preload: { enabled: true, topK: 1 } })
    await engine.assemble(presentation(), agent)
    expect(remote).toHaveBeenCalledTimes(1)
    expect(engine.warmNamesFor(agent)).toEqual(['fixture_target'])
    await store.write('user', undefined, { preload: { enabled: true, topK: 2 } })
    await engine.assemble(presentation(), agent)
    expect(warnings.filter(message => message.includes('preload-matcher-missing'))).toHaveLength(2)
  })
})

describe('preload management diagnostics', () => {
  it('saves missing-matcher preload intent with a safe additive diagnostic', async () => {
    const { engine, agent, store, cwd } = await fixture()
    const result = await engine.updateConfig({ scope: 'project', preload: { enabled: true, topK: 1 } }, agent)
    expect(result).toMatchObject({ scope: 'project', matcherConfigured: false, preloadEnabled: true, diagnostics: [{ code: 'preload-matcher-missing' }] })
    expect((await store.resolve('auto', cwd)).config.preload?.enabled).toBe(true)
    expect(JSON.stringify(result)).not.toContain(key)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('does not add a missing-matcher diagnostic to disabled preload or a configured user matcher', async () => {
    const { engine, agent } = await fixture()
    expect(await engine.updateConfig({ preload: { enabled: false, topK: 1 } }, agent)).not.toHaveProperty('diagnostics')
    expect(await engine.updateConfig({ matcher, preload: { enabled: true, topK: 1 } }, agent)).not.toHaveProperty('diagnostics')
  })
})

describe('safe matcher failure outputs', () => {
  it('keeps keyword-only discovery local and exposes no matcher configuration in the catalog', async () => {
    const { engine, agent } = await fixture()
    const result = await engine.search('fixture_target', 1, agent)
    expect(result).toMatchObject({ mode: 'keyword', matches: [{ name: 'fixture_target' }] })
    expect(fetch).not.toHaveBeenCalled()
    expect(await engine.catalogView(agent)).not.toHaveProperty('matcher')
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
    expect(JSON.stringify({ result, warnings, catalog: await engine.catalogView(agent) })).not.toMatch(/fixture-private-matcher-key|https:|Authorization|private-cause/)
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
    const { engine, agent, warnings } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    await engine.assemble(presentation(), agent)
    expect(warnings.join('\n')).toContain('matcher-network-error')
    expect(warnings.join('\n')).not.toMatch(/fixture-private-matcher-key|https:/)
    expect(engine.warmNamesFor(agent)).toEqual([])
  })
})

describe('merged configuration write safety', () => {
  it.each<UpdateConfigInput>([
    { scope: 'project', matcher },
    { scope: 'project', groups: [{ name: 'fixture', tools: ['fixture_target'] }] },
    { scope: 'project', core: ['fixture_other'] },
    { scope: 'project', preload: { enabled: true, topK: 1 } },
  ])('rejects explicit or implicit matcher copies without changing user bytes or warm state (case %#)', async update => {
    const { store, engine, agent, cwd } = await fixture({ matcher })
    engine.warmTools(agent, ['fixture_other'])
    const before = await store.resolve('user', undefined)
    const bytes = await readFile(store.userPath(), 'utf8')
    await expect(engine.updateConfig(update, agent)).rejects.toMatchObject({ code: 'project-secret-not-allowed' })
    expect(await readFile(store.userPath(), 'utf8')).toBe(bytes)
    expect((await store.resolve('user', undefined)).config).toBe(before.config)
    expect(engine.warmNamesFor(agent)).toEqual(['fixture_other'])
    await expect(stat(cwd)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a legacy project rewrite and preserves preload completion as well as warm state', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }] }) })
    vi.stubGlobal('fetch', fetch)
    const { store, engine, agent, cwd } = await fixture({ matcher, preload: { enabled: true, topK: 1 } }, true)
    const bytes = await readFile(store.projectPath(cwd), 'utf8')
    const userBytes = await readFile(store.userPath(), 'utf8')
    await engine.assemble(presentation(), agent)
    expect(fetch).toHaveBeenCalledTimes(1)
    const before = [...engine.warmNamesFor(agent)]
    await expect(engine.updateConfig({ core: ['fixture_other'] }, agent)).rejects.toMatchObject({ code: 'project-secret-not-allowed' })
    expect(await readFile(store.projectPath(cwd), 'utf8')).toBe(bytes)
    expect(await readFile(store.userPath(), 'utf8')).toBe(userBytes)
    expect(engine.warmNamesFor(agent)).toEqual(before)
    await engine.assemble(presentation(), agent)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('rejects duplicate group updates without losing configuration, warm state or preload completion', async () => {
    const remote = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [{ index: 2, relevance_score: 1 }] }) })
    vi.stubGlobal('fetch', remote)
    const { store, engine, agent } = await fixture({ matcher, preload: { enabled: true, topK: 1 } })
    await engine.assemble(presentation(), agent)
    const before = await store.resolve('user', undefined)
    const bytes = await readFile(store.userPath(), 'utf8')
    const warm = [...engine.warmNamesFor(agent)]
    await expect(engine.updateConfig({ groups: [{ name: 'a', tools: ['fixture_target'] }, { name: 'b', tools: ['fixture_target'] }] }, agent))
      .rejects.toMatchObject({ code: 'invalid-groups' })
    expect(await readFile(store.userPath(), 'utf8')).toBe(bytes)
    expect((await store.resolve('user', undefined)).config).toBe(before.config)
    expect(engine.warmNamesFor(agent)).toEqual(warm)
    await engine.assemble(presentation(), agent)
    expect(remote).toHaveBeenCalledTimes(1)
  })

  it('still saves non-sensitive project settings and reports only non-secret matcher state', async () => {
    const { store, engine, agent, cwd } = await fixture()
    const result = await engine.updateConfig({ scope: 'project', groups: [{ name: 'fixture', tools: ['fixture_target'] }], core: ['fixture_other'] }, agent)
    expect(result).toMatchObject({ scope: 'project', matcherConfigured: false })
    expect((await store.resolve('auto', cwd)).config.core).toEqual(['fixture_other'])
    const userResult = await engine.updateConfig({ scope: 'user', matcher }, agent)
    expect(userResult.matcherConfigured).toBe(true)
    expect(JSON.stringify(userResult)).not.toContain(key)
    expect(userResult).not.toHaveProperty('matcher')
  })
})

describe('catalog fallback', () => {
  it('does not install a restriction when a PTC or Native catalog is unavailable', async () => {
    const warnings: string[] = []
    const store = new RuntimeConfigStore(message => warnings.push(message))
    vi.spyOn(store, 'resolve').mockResolvedValue({ config: {}, scope: 'user', path: 'fixture-only' })
    const makeAgent = (restrict: ReturnType<typeof vi.fn>) => ({
      id: 'fallback-agent',
      session: { id: 'fallback-agent', header: { cwd: process.cwd() }, deriveMessages: () => [] },
      ctx: { tools: { restrict } },
    }) as unknown as Agent
    const ptcRestrict = vi.fn(() => () => undefined)
    const ptcAgent = makeAgent(ptcRestrict)
    const ptcCtx = {
      logger: { warn: (message: string) => warnings.push(message) },
      tools: { getAll: () => [{ name: 'run_code' }] },
    } as unknown as Context
    const ptcEngine = new ToolSearchEngine(ptcCtx, config, store, undefined, undefined, undefined)
    await ptcEngine.mountAgent(ptcAgent)
    expect(ptcRestrict).not.toHaveBeenCalled()
    expect(warnings.join('\n')).toContain('not observable')
    const ptcAssembly = presentation()
    await expect(ptcEngine.assemble(ptcAssembly, ptcAgent)).resolves.toBe(ptcAssembly)
    ptcEngine.dispose()

    const nativeRestrict = vi.fn(() => () => undefined)
    const nativeAgent = makeAgent(nativeRestrict)
    const nativeCtx = {
      logger: { warn: (message: string) => warnings.push(message) },
      tools: { getAll: () => { throw new Error('fixture root unavailable') } },
    } as unknown as Context
    const nativeEngine = new ToolSearchEngine(nativeCtx, config, store, undefined, undefined, undefined)
    await nativeEngine.mountAgent(nativeAgent)
    expect(nativeRestrict).not.toHaveBeenCalled()
    expect(warnings.join('\n')).toContain('complete tool catalog is unavailable')
    nativeEngine.dispose()
  })
})
