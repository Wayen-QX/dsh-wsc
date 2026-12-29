import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { PtcRuntime, type PtcRunRequest, type PtcRunResult, type PtcRunSpec } from '@deepseek-ai/dsh-ptc-runtime'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as nativeExecutor from '@deepseek-ai/dsh-tool-executor-native'
import * as ptcExecutor from '@deepseek-ai/dsh-tool-executor-ptc'
import { defineTool, ToolsService } from '@deepseek-ai/dsh-tools'
import { expect, it, vi } from 'vitest'
import { RuntimeConfigStore } from '../../src/config.ts'
import { createMemoryWorkspaceConfigDomain, WorkspaceConfigStore } from '../../src/config-store.ts'
import { MANIFEST_CONTEXT } from '../../src/disclosure.ts'
import * as wsc from '../../src/index.ts'
import type { ToolSearchConfig } from '../../src/types.ts'

const config: ToolSearchConfig = {
  enabled: 'auto', strictPtcOnDemand: true, minCatalogSize: 100,
  thresholdPct: 5, listingMaxTokens: 4000, contextWindow: 128000,
  searchDefaultLimit: 5, maxSearchLimit: 20, configScope: 'user',
  core: ['todo_write'], matcherTimeoutMs: 1000, maxWarmTools: 8,
}
const target = 'fixture_mcp_lookup'
const bystander = 'fixture_plugin_lookup'
const unadmitted = 'locked_hidden_nebula'
const selection = { provider: 'fixture', model: 'fixture' }

// Exercise real PTC dispatch without running programs or spawning a process. The
// fake runtime calls exactly one registered binding for each known test input.
class FixtureRuntime extends PtcRuntime {
  readonly language = 'typescript'
  readonly isolation = 'fixture'
  override get programFormat() { return 'repl' as const }

  resolve(request: PtcRunRequest): PtcRunSpec {
    return { ...request, cwd: request.cwd ?? process.cwd(), timeoutMs: null }
  }

  async run(spec: PtcRunSpec): Promise<PtcRunResult> {
    const tools = spec.bindings.find(binding => binding.global === 'tools')?.functions
    try {
      if (spec.program === 'search-fixture') return { logs: [], value: await tools!.tool_search!({ query: target, limit: 1 }) }
      if (spec.program === 'describe-fixture') return { logs: [], value: await tools!.tool_describe!({ name: target }) }
      if (spec.program === 'describe-other') return { logs: [], value: await tools!.tool_describe!({ name: bystander }) }
      if (spec.program === 'call-fixture') return { logs: [], value: await tools![target]!({}) }
      if (spec.program === 'search-unadmitted') return { logs: [], value: await tools!.tool_search!({ query: unadmitted, limit: 1 }) }
      if (spec.program === 'describe-unadmitted') return { logs: [], value: await tools!.tool_describe!({ name: unadmitted }) }
      throw new Error('unexpected fixture input')
    } catch (error) {
      return { logs: [], error: { kind: 'exception', message: error instanceof Error ? error.message : String(error) } }
    }
  }
}

function fixtureDefinition(name: string, execute = vi.fn(async () => 'fixture outcome')) {
  return defineTool({ name, description: name, parameters: {}, output: { schema: { type: 'string' }, render: () => [] }, execute })
}

async function withWsc(
  test: (root: Context, invokeTool: ReturnType<typeof vi.fn>, store: WorkspaceConfigStore, engine: ReturnType<typeof wsc.apply>) => Promise<void>,
  mode: 'ptc' | 'native' = 'ptc',
  configOverrides: Partial<ToolSearchConfig> = {},
) {
  const originalResolve = vi.spyOn(RuntimeConfigStore.prototype, 'resolve').mockResolvedValue({
    config: { core: [bystander] }, scope: 'user', path: 'fixture-only',
  })
  const root = new Context()
  const domain = createMemoryWorkspaceConfigDomain()
  const invokeTool = vi.fn(async () => 'fixture outcome')
  const prompt = root.plugin(SystemPrompt)
  const tools = root.plugin(ToolsService)
  const skills = root.plugin(SkillRegistry)
  const runtime = root.plugin(FixtureRuntime)
  const services = root.plugin(ctx => {
    ctx.provide('workingDirectory', { ensure: async () => process.cwd() } as never)
    ctx.provide('storageDomain', { open: async () => domain } as never)
  })
  const executor = mode === 'ptc' ? root.plugin(ptcExecutor, ptcExecutor.Config({})) : root.plugin(nativeExecutor)
  let engine!: ReturnType<typeof wsc.apply>
  const plugin = root.plugin({
    name: wsc.name, inject: wsc.inject,
    apply(ctx: Context) {
      engine = wsc.apply(ctx, wsc.Config({ ...config, ...configOverrides }))
    },
  })
  try {
    await Promise.all([prompt, tools, skills, runtime, services, executor, plugin].map(fiber => fiber.await()))
    root.tools.register(fixtureDefinition(target, invokeTool))
    for (const name of [bystander, 'todo_write', 'skill']) root.tools.register(fixtureDefinition(name))
    root.tools.register(fixtureDefinition(unadmitted), { when: () => false })
    await test(root, invokeTool, new WorkspaceConfigStore(domain), engine)
  } finally {
    try {
      for (const fiber of [plugin, executor, services, runtime, skills, tools, prompt]) await fiber.dispose()
    } finally {
      originalResolve.mockRestore()
    }
  }
}

const sdkText = (assembly: Awaited<ReturnType<SystemPrompt['assemble']>>) => assembly.sections.find(section => section.name === 'tools:sdk')?.text

it('keeps only discovery declarations at cold start and uses the real guarded PTC pipeline after discovery', async () => {
  await withWsc(async (root, invokeTool, _store, engine) => {
    const first = { ctx: root, session: { id: 'fixture-agent', header: {}, append: vi.fn() } } as unknown as Agent
    const signal = new AbortController().signal
    let id = 0
    const second = { ...first, session: { ...first.session, id: 'fixture-second' } } as unknown as Agent
    const step = async (program?: string, agent = first) => {
      const toolSet = await root.tools.resolve({ agent, modelSelection: selection, signal })
      try {
        const assembly = await root.systemPrompt.assemble({ scope: agent, modelSelection: selection, signal, toolSet })
        if (program === undefined) return { assembly }
        const batch = await root.tools.execute({ agent, signal, toolSet, maxParallelToolCalls: 1, calls: [{
          type: 'tool-call', id: ToolCallId(`fixture-${++id}`), name: 'run_code',
          arguments: JSON.stringify({ code: program, description: 'Run a test-only binding' }),
        }] })
        return { assembly, result: batch.results[0]?.result }
      } finally {
        toolSet.dispose()
      }
    }

    // Check the host-owned tool table as well as the model-visible SDK.
    const initial = (await step()).assembly
    expect(initial.tools.map(tool => tool.name)).toEqual(['run_code'])
    const initialSdk = sdkText(initial)
    const initialManifest = initial.contexts.find(context => context.name === MANIFEST_CONTEXT)?.text
    expect(initialSdk).toContain('tool_describe:')
    expect(initialSdk).toContain('tool_search:')
    for (const name of [target, bystander, 'todo_write', 'skill', 'tool_slimmer_catalog', 'tool_slimmer_update_config', 'tool_call']) {
      expect(initialSdk, name).not.toContain(`${name}:`)
    }
    expect(initialManifest).toContain(target)
    expect(initialManifest).not.toMatch(/## |ungrouped|tool_slimmer_/)
    for (const name of ['tool_slimmer_catalog', 'tool_slimmer_update_config']) expect(root.tools.get(name)).toBeUndefined()
    const expectStable = (assembly: typeof initial) => {
      expect(assembly.tools.map(tool => tool.name)).toEqual(['run_code'])
      expect(sdkText(assembly)).toBe(initialSdk)
      expect(assembly.contexts.filter(context => context.name === MANIFEST_CONTEXT)).toEqual([{ name: MANIFEST_CONTEXT, text: initialManifest }])
    }
    expect(root.tools.get('tool_call')).toBeUndefined()
    expect(JSON.stringify(initial)).not.toContain(unadmitted)
    const hiddenSearch = (await step('search-unadmitted')).result
    expect(hiddenSearch).toMatchObject({ isError: false })
    expect(JSON.stringify(hiddenSearch)).not.toContain(unadmitted)
    const hiddenDescribe = (await step('describe-unadmitted')).result
    expect(hiddenDescribe).toMatchObject({ isError: false })
    expect(JSON.stringify(hiddenDescribe)).toContain(`unknown tool`)
    expect(engine.warmNamesFor(first)).toEqual([])
    const direct = await step('describe-fixture', second)
    expectStable(direct.assembly)
    expect(direct.result).toMatchObject({ isError: false })
    expect(JSON.stringify(direct.result)).toContain('parameters')
    expect(engine.warmNamesFor(second)).toEqual([target])
    expect(engine.warmNamesFor(first)).toEqual([])
    const searched = await step('search-fixture')
    expect(searched.result).toMatchObject({ isError: false })
    expectStable(searched.assembly)
    expect(engine.warmNamesFor(first)).toEqual([target])
    const described = await step('describe-fixture')
    expect(described.result).toMatchObject({ isError: false })

    expectStable(described.assembly)
    expect(JSON.stringify(described.result)).toContain('parameters')
    expectStable((await step('describe-fixture')).assembly)
    expect(engine.warmNamesFor(first)).toEqual([target])
    const eviction = await step('describe-other')
    expect(eviction.result).toMatchObject({ isError: false })
    expectStable(eviction.assembly)
    expect(engine.warmNamesFor(first)).toEqual([bystander])
    expect(engine.warmNamesFor(second)).toEqual([target])
    expectStable((await step(undefined, second)).assembly)

    let deny = true
    const observed: string[] = []
    root.tools.guard(exec => {
      if (exec.name !== target) return
      observed.push(exec.name)
      return deny ? 'fixture denial' : undefined
    })
    const blocked = await step('call-fixture')
    expect(blocked.assembly.tools.map(tool => tool.name)).toEqual(['run_code'])
    // Warm discovery must not rewrite tools:sdk or the manifest: DSH appends
    // changed system sections and runtime contexts into history, so repeated
    // warm would stack them. The model uses the describe result and calls the
    // admitted binding directly from run_code.
    expect(sdkText(blocked.assembly)).toBe(initialSdk)
    expect(sdkText(blocked.assembly)).not.toContain(`${target}:`)
    expect(sdkText(blocked.assembly)).not.toContain(`${bystander}:`)
    expect(blocked.assembly.contexts.find(context => context.name === MANIFEST_CONTEXT)?.text).toBe(initialManifest)
    expect(described.result).toMatchObject({ isError: false })
    expect(JSON.stringify(described.result)).toContain(target)
    expect(blocked.result).toMatchObject({ isError: true })
    expect(observed).toEqual([target])
    expect(invokeTool).not.toHaveBeenCalled()

    deny = false
    const allowed = await step('call-fixture')
    expectStable(allowed.assembly)
    expect(allowed.result).toMatchObject({ isError: false, value: { result: 'fixture outcome' } })
    expect(observed).toEqual([target, target])
    expect(invokeTool).toHaveBeenCalledTimes(1)
  }, 'ptc', { maxWarmTools: 1 })
})

it('reads explicit Profile policy at each new assembly and will not take over an existing bridge', async () => {
  await withWsc(async (root, _invokeTool, store) => {
    const initial = await root.systemPrompt.assemble()
    const originalProfile = store.profile()
    expect(sdkText(initial)).not.toContain(`${bystander}:`)
    await store.saveProfile({ ...originalProfile, revision: 1, tools: { [bystander]: 'resident' } }, 0)
    const resident = await root.systemPrompt.assemble()
    expect(sdkText(resident)).toContain(`${bystander}:`)
    expect(sdkText(initial)).not.toContain(`${bystander}:`)
    await store.saveProfile({ ...originalProfile, revision: 2 }, 1)
    const restored = await root.systemPrompt.assemble()
    expect(sdkText(restored)).not.toContain(`${bystander}:`)
    expect(sdkText(resident)).toContain(`${bystander}:`)
    expect([initial, resident, restored].map(assembly => assembly.tools.map(tool => tool.name))).toEqual([
      ['run_code'], ['run_code'], ['run_code'],
    ])
    const existing = root.tools.get('tool_search')
    expect(existing).toBeDefined()
    expect(() => wsc.apply(root, wsc.Config(config))).toThrow('only tool search bridge')
    expect(root.tools.get('tool_search')).toBe(existing)
  })
})

it('rejects strict PTC mode on a Native executor instead of exposing the full table', async () => {
  await withWsc(async root => {
    await expect(root.systemPrompt.assemble()).rejects.toThrow('requires a strict PTC executor')
  }, 'native')
})

it('falls back to the complete Native declaration when auto lacks a verified tool-update producer', async () => {
  await withWsc(async root => {
    const assembly = await root.systemPrompt.assemble()
    const names = assembly.tools.map(tool => tool.name)
    expect(names).toEqual(expect.arrayContaining([target, bystander, 'todo_write', 'skill', 'tool_search', 'tool_describe']))
    expect(assembly.contexts.some(context => context.name === MANIFEST_CONTEXT)).toBe(false)
  }, 'native', { strictPtcOnDemand: 'auto' })
})

it('preserves the PTC runtime program format when re-rendering declarations', async () => {
  await withWsc(async root => {
    const assembly = await root.systemPrompt.assemble()
    expect(sdkText(assembly)).toContain('Only values emitted as program output enter the conversation.')
    expect(sdkText(assembly)).not.toContain('the body of an async TypeScript function')
  })
})
