import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Context, Service } from '@deepseek-ai/cordis'
import type { AgentHandle } from '@deepseek-ai/dsh-agent'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { PtcRunRequest, PtcRunResult, PtcRunSpec } from '@deepseek-ai/dsh-ptc-runtime'
import type z from '@deepseek-ai/schemastery'
import { expect, it, vi } from 'vitest'
import { RuntimeConfigStore as SourceRuntimeConfigStore } from '../../src/config.ts'
import { createMemoryWorkspaceConfigDomain } from '../../src/config-store.ts'
import * as sourceWsc from '../../src/index.ts'
import { readWscBundle } from './wsc-bundle.ts'

const install = process.env.DSH_INSTALL_DIR
const runNodePtc = process.env.DSH_WSC_TEST_REAL_PTC === '1'
const candidateDir = process.env.DSH_WSC_TEST_BUNDLE_DIR
const target = 'fixture_mcp_find_record'
const other = 'fixture_plugin_list'
const selection = { provider: 'wsc-fixture', model: 'fixture-model' }

type HostService = new (ctx: Context) => Service
type ConfiguredHostService<Options> = (new (ctx: Context, config: unknown) => Service) & { Config: z<Options, unknown> }
type AgentLoopClass = ConfiguredHostService<{ maxParallelToolCalls?: number }>

function systemText(request: GenerateOptions): string {
  return request.messages.flatMap(message => message.role === 'system'
    ? message.content.flatMap(block => block.type === 'text' ? [block.text] : []) : []).join('\n')
}

function sdkNames(prompt: string): string[] {
  const argsMap = /^interface ToolArgsMap \{\n([\s\S]*?)^\}/m.exec(prompt)?.[1] ?? ''
  return Array.from(argsMap.matchAll(/^ {2}([A-Za-z_]\w*):/gm), match => match[1]!)
}

const runtimeCases = runNodePtc ? ['fixture', 'node'] as const : ['fixture'] as const
it.skipIf(!install && !runNodePtc).each(runtimeCases)('delivers and executes on-demand declarations through the %s PTC runtime', async runtime => {
  if (!install) throw new Error('DSH_INSTALL_DIR is required to test the installed Node PTC runtime')
  const resolve = createRequire(join(install, 'package.json')).resolve
  const bundle = await readWscBundle(install, candidateDir)
  const wsc = candidateDir ? await import(bundle.entry.href) as typeof sourceWsc : sourceWsc
  const RuntimeConfigStore = candidateDir
    ? (await import(new URL('./lib/config.js', bundle.root).href) as { RuntimeConfigStore: typeof SourceRuntimeConfigStore }).RuntimeConfigStore
    : SourceRuntimeConfigStore
  // Load the whole Host stack from one installation, so scoped registries and
  // the Agent Loop share the same Cordis / DSH service identities.
  const host = <T>(packageName: string): Promise<T> => import(pathToFileURL(resolve(`@deepseek-ai/${packageName}`)).href) as Promise<T>
  const [{ Context: InstalledContext }, { default: Agents }, { default: AgentLoop }, llm,
    { default: Sessions, SessionId }, { default: Projections }, { default: Prompt }, { ToolsService, defineTool },
    { default: Skills }, { PtcRuntime }, ptc, native] = await Promise.all([
    host<typeof import('@deepseek-ai/cordis')>('cordis'),
    host<typeof import('@deepseek-ai/dsh-agent')>('dsh-agent'),
    host<{ default: AgentLoopClass }>('dsh-agent-loop'),
    host<typeof import('@deepseek-ai/dsh-llm')>('dsh-llm'),
    host<typeof import('@deepseek-ai/dsh-session')>('dsh-session'),
    host<typeof import('@deepseek-ai/dsh-session-projection')>('dsh-session-projection'),
    host<typeof import('@deepseek-ai/dsh-system-prompt')>('dsh-system-prompt'),
    host<typeof import('@deepseek-ai/dsh-tools')>('dsh-tools'),
    host<typeof import('@deepseek-ai/dsh-skill')>('dsh-skill'),
    host<typeof import('@deepseek-ai/dsh-ptc-runtime')>('dsh-ptc-runtime'),
    host<typeof import('@deepseek-ai/dsh-tool-executor-ptc')>('dsh-tool-executor-ptc'),
    host<typeof import('@deepseek-ai/dsh-tool-executor-native')>('dsh-tool-executor-native'),
  ])

  const nodeRuntime = runtime === 'node' ? await Promise.all([
    host<{ default: HostService }>('dsh-fs-local'),
    host<{ default: HostService }>('dsh-subprocess-local'),
    host<{ default: HostService }>('dsh-sandbox-local'),
    host<{ default: ConfiguredHostService<{ mode: 'read-only'; workspaceRoot: string }> }>('dsh-sandbox-policy'),
    host<{ default: ConfiguredHostService<{ executionMode: 'per-call'; timeoutMs: number; maxTimeoutMs: number; graceMs: number }> }>('dsh-ptc-runtime-node'),
  ]) : undefined
  const snapshots: string[] = []
  const programOutput = 'wsc-fixture-business-result'
  // The standard test remains subprocess-free. The opt-in Node case sends fixed
  // TypeScript bodies with no file, process, or network operations.
  const describeProgram = (name: string) => `return await tools.tool_describe(${JSON.stringify({ name })});`
  const programs = nodeRuntime
    ? [describeProgram(other), `return await tools.tool_search(${JSON.stringify({ query: target, limit: 1 })});`,
      describeProgram(target), describeProgram(target),
      `const value: string = await tools.${target}({}); return 'node-program:' + value;`]
    : ['direct', 'discover', 'describe', 'describe', 'invoke']
  class FixtureRuntime extends PtcRuntime {
    readonly language = 'typescript'
    readonly isolation = 'fixture'
    resolve(request: PtcRunRequest): PtcRunSpec {
      return { ...request, cwd: request.cwd ?? process.cwd(), timeoutMs: null }
    }
    async run(spec: PtcRunSpec): Promise<PtcRunResult> {
      const tools = spec.bindings.find(binding => binding.global === 'tools')?.functions
      if (spec.program === 'direct') return { logs: [], value: await tools!.tool_describe!({ name: other }) }
      if (spec.program === 'describe') return { logs: [], value: await tools!.tool_describe!({ name: target }) }
      if (spec.program === 'discover') return { logs: [], value: await tools!.tool_search!({ query: target, limit: 1 }) }
      if (spec.program === 'invoke') return { logs: [], value: await tools![target]!({}) }
      return { logs: [], error: { kind: 'exception', message: 'unexpected fixture program' } }
    }
  }

  const nativeId = SessionId('wsc-native-request-fixture')
  const nativeRequests: GenerateOptions[] = []
  const requests: { request: GenerateOptions; promptAtDispatch: string }[] = []
  class CaptureAdapter extends llm.LlmAdapter {
    override async resolveModel(provider: string, model: string) {
      return { provider, id: model, name: model, systemPromptUpdate: 'in-history' as const }
    }

    async *stream(request: GenerateOptions): AsyncIterable<StreamChunk> {
      request.signal?.throwIfAborted()
      const isNative = request.sessionId === nativeId
      const index = requests.length
      if (isNative) nativeRequests.push(request)
      else requests.push({ request, promptAtDispatch: systemText(request) })
      const program = isNative ? undefined : programs[index]
      if (program !== undefined) {
        const id = llm.ToolCallId(`wsc-fixture-call-${index}`)
        const args = JSON.stringify({ code: program, description: 'Run a fixture binding' })
        yield { type: 'block-start', index: 0, blockType: 'tool-call' }
        yield { type: 'tool-call-delta', index: 0, id, name: 'run_code', argumentsDelta: args }
        yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name: 'run_code', arguments: args } }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
        return
      }
      if (!isNative && index !== programs.length) throw new Error('unexpected extra request in fixture')
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: 'done' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }

  const root = new InstalledContext()
  const domain = createMemoryWorkspaceConfigDomain()
  const tempParent = nodeRuntime ? await realpath(tmpdir()) : undefined
  const temp = tempParent === undefined ? undefined : await mkdtemp(join(tempParent, 'dsh-wsc-ptc-'))
  const cwd = temp ?? process.cwd()
  const runTarget = vi.fn(async () => programOutput)
  const guardObserved: string[] = []
  const config = vi.spyOn(RuntimeConfigStore.prototype, 'resolve').mockResolvedValue({
    config: { core: [target, other] }, scope: 'user', path: 'fixture-only',
  })
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network forbidden in fixture'))
  const fibers: { await(): Promise<unknown>; dispose(): Promise<void> }[] = []
  const mount = async (...plugins: typeof fibers) => {
    fibers.push(...plugins)
    await Promise.all(plugins.map(fiber => fiber.await()))
  }
  let handle: AgentHandle | undefined
  let nativeHandle: AgentHandle | undefined
  try {
    await mount(
      root.plugin(Sessions), root.plugin(Projections), root.plugin(Agents), root.plugin(llm.LlmRuntime),
      root.plugin(Prompt), root.plugin(ToolsService), root.plugin(Skills),
      root.plugin(ctx => {
        ctx.provide('workingDirectory', { ensure: async () => cwd } as never)
        ctx.provide('storageDomain', { open: async () => domain } as never)
      }),
    )
    if (nodeRuntime) {
      const [{ default: Fs }, { default: Subprocess }, { default: Sandbox }, { default: SandboxPolicy }, { default: NodeRuntime }] = nodeRuntime
      await mount(root.plugin(Fs), root.plugin(Subprocess), root.plugin(Sandbox),
        root.plugin(SandboxPolicy, { mode: 'read-only', workspaceRoot: cwd }))
      await mount(root.plugin(NodeRuntime, { executionMode: 'per-call', timeoutMs: 4000, maxTimeoutMs: 4000, graceMs: 1000 }))
    } else {
      await mount(root.plugin(FixtureRuntime))
    }
    // Shipped Web topology: Native at the Host, and strict PTC in a selected
    // Agent scope. Use the actual WSC bundle defaults with no config override.
    await mount(root.plugin(native), root.plugin(wsc, bundle.config))
    await mount(root.plugin(AgentLoop, { maxParallelToolCalls: 1 }))
    const fixture = root.plugin({
      inject: ['llm', 'tools'],
      apply(ctx: Context) {
        ctx.on('session/event', (session, event) => {
          if (session.id === nativeId) return
          if (event.type === 'system/message') snapshots.push('system')
          if (event.type === 'user/message' && String(event.data.source.kind) === 'runtime-context') snapshots.push('runtime-context')
        })
        ctx.llm.registerAdapter([selection.provider], new CaptureAdapter())
        for (const name of [target, other, 'todo_write']) {
          ctx.tools.register(defineTool({
            name, description: name, parameters: {},
            output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
            execute: name === target ? runTarget : async () => 'unexpected bystander invocation',
          }))
        }
        ctx.tools.guard(exec => {
          if (exec.name === target) guardObserved.push(exec.name)
          return undefined
        })
      },
    })
    try {
      await fixture.await()
      handle = await root.agents.create({
        sessionId: SessionId('wsc-ptc-request-fixture'), agentOptions: selection, meta: { cwd },
        setup: async agentCtx => { await agentCtx.plugin(ptc, ptc.Config({})).await() },
      })
      nativeHandle = await root.agents.create({ sessionId: nativeId, agentOptions: selection, meta: { cwd } })
      const prompt = () => llm.createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Find and call the fixture tool.' }] })
      const { agent } = handle
      agent.followup(prompt())
      nativeHandle.agent.followup(prompt())
      await Promise.all([agent.whenIdle(), nativeHandle.agent.whenIdle()])
      expect(requests).toHaveLength(6)
      expect(nativeRequests).toHaveLength(1)
      expect(nativeRequests[0]!.tools?.map(tool => tool.name)).toEqual(expect.arrayContaining([target, other, 'tool_search']))
      expect(nativeRequests[0]!.tools?.map(tool => tool.name)).not.toContain('run_code')
      expect(sdkNames(systemText(nativeRequests[0]!))).toEqual([])
      const initial = requests[0]!
      // The installed Agent Loop adds this source kind; its type augmentation is not a local dependency.
      const contextOf = (request: GenerateOptions) => request.messages.filter(message =>
        message.role === 'user' && String(message.source?.kind) === 'runtime-context')
      const initialContext = contextOf(initial.request)
      expect(initialContext).toHaveLength(1)
      expect(JSON.stringify(initialContext)).toContain('- ' + target + ':')
      expect(JSON.stringify(initialContext)).not.toMatch(/ungrouped|tool_slimmer_|dsh-wsc-setup/)
      for (const { request, promptAtDispatch } of requests) {
        expect(request.tools?.map(tool => tool.name)).toEqual(['run_code'])
        expect(sdkNames(promptAtDispatch)).toEqual(['tool_describe', 'tool_search'])
        expect(promptAtDispatch).toBe(initial.promptAtDispatch)
        expect(systemText(request)).toBe(initial.promptAtDispatch)
        expect(request.messages.filter(message => message.role === 'system')).toHaveLength(1)
        expect(contextOf(request)).toStrictEqual(initialContext)
      }
      expect(snapshots).toEqual(['system', 'runtime-context'])
      const lastResult = (step: number) => JSON.stringify(requests[step]!.request.messages.filter(message => message.role === 'tool').at(-1))
      expect(lastResult(1)).toContain('parameters')
      expect(lastResult(2)).toContain('matches')
      expect(lastResult(3)).toContain('parameters')
      expect(lastResult(4)).toContain('parameters')
      expect(lastResult(5)).toContain(nodeRuntime ? `node-program:${programOutput}` : programOutput)
      expect(agent.session.requestHeader()?.tools?.map(tool => tool.name)).toEqual(['run_code'])
      expect(guardObserved).toEqual([target])
      expect(runTarget).toHaveBeenCalledTimes(1)
      expect(network).not.toHaveBeenCalled()
    } finally {
      try { await Promise.all([handle?.dispose(), nativeHandle?.dispose()]) } finally { await fixture.dispose() }
    }
  } finally {
    try {
      for (const fiber of fibers.reverse()) await fiber.dispose()
    } finally {
      network.mockRestore()
      config.mockRestore()
      if (temp !== undefined) {
        const resolved = await realpath(temp)
        if (resolved !== temp || dirname(resolved) !== tempParent) throw new Error('unexpected PTC fixture directory')
        await rm(resolved, { recursive: true })
      }
    }
  }
}, 15_000)
