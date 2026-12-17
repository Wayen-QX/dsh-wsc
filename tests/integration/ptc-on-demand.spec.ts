import { Context } from '@deepseek-ai/cordis'
import type { AgentHandle } from '@deepseek-ai/dsh-agent'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import * as llm from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { PtcRuntime, type PtcRunRequest, type PtcRunResult, type PtcRunSpec } from '@deepseek-ai/dsh-ptc-runtime'
import { checkSessionLog, SessionId, type SessionHeader } from '@deepseek-ai/dsh-session'
import { ArraySessionData, SessionDataService, type SessionData, type SessionDataCreateOptions } from '@deepseek-ai/dsh-session-data'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as ptc from '@deepseek-ai/dsh-tool-registry-ptc'
import * as native from '@deepseek-ai/dsh-tool-registry-native'
import { defineTool, ToolsService } from '@deepseek-ai/dsh-tools'
import { expect, it, vi } from 'vitest'
import { RuntimeConfigStore } from '../../src/config.ts'
import * as wsc from '../../src/index.ts'
import type { ToolSearchConfig } from '../../src/types.ts'

class MemorySessionData extends SessionDataService {
  protected override async createData(header: SessionHeader, options: SessionDataCreateOptions): Promise<SessionData> {
    const log = checkSessionLog(header.id, header, options.seed, options.inheritedEventCount, 'detached')
    return new ArraySessionData(log, this)
  }
  override async open(): Promise<never> {
    throw new Error('fixture does not open stored sessions')
  }
}

const target = 'fixture_mcp_lookup'
const bystander = 'fixture_plugin_lookup'
const selection = { provider: 'fixture', model: 'fixture' }
const config: ToolSearchConfig = {
  enabled: 'on', strictPtcOnDemand: 'auto', minCatalogSize: 0,
  thresholdPct: 5, listingMaxTokens: 4000, contextWindow: 128000,
  searchDefaultLimit: 5, maxSearchLimit: 20, configScope: 'user',
  core: [], matcherTimeoutMs: 1000, maxWarmTools: 8, sourceAttribution: 'off',
}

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
      if (spec.program === 'discover') return { output: [], value: await tools!.tool_search!({ query: target, limit: 1 }) }
      if (spec.program === 'invoke') {
        const value = await tools![target]!({})
        return { output: [{ type: 'text' as const, text: String(value) }], value: value as never }
      }
      throw new Error('unexpected fixture input')
    } catch (error) {
      return { output: [], error: { kind: 'exception', message: error instanceof Error ? error.message : String(error) } }
    }
  }
}

function fixtureDefinition(name: string, execute = vi.fn(async () => 'fixture outcome')) {
  return defineTool({ name, description: name, parameters: {}, output: { schema: { type: 'string' }, render: () => [] }, execute })
}

function systemText(request: GenerateOptions): string {
  return request.messages.flatMap(message => message.role === 'system'
    ? message.content.flatMap(block => block.type === 'text' ? [block.text] : []) : []).join('\n')
}

function sdkNames(prompt: string): string[] {
  const matches = Array.from(prompt.matchAll(/^interface ToolArgsMap \{\n([\s\S]*?)^\}/gm))
  const argsMap = matches.at(-1)?.[1] ?? ''
  return Array.from(argsMap.matchAll(/^ {2}([A-Za-z_]\w*):/gm), match => match[1]!)
}

it('shrinks the host-generated PTC SDK and exposes warmed bindings at the next step', async () => {
  const runTarget = vi.fn(async () => 'fixture outcome')
  const guardObserved: string[] = []
  const requests: { request: GenerateOptions; promptAtDispatch: string }[] = []
  let index = 0
  class CaptureAdapter extends llm.LlmAdapter {
    async *stream(request: GenerateOptions): AsyncIterable<StreamChunk> {
      request.signal?.throwIfAborted()
      requests.push({ request, promptAtDispatch: systemText(request) })
      const program = index === 0 ? 'discover' : index === 1 ? 'invoke' : undefined
      index += 1
      if (program !== undefined) {
        const id = llm.ToolCallId(`wsc-fixture-call-${index}`)
        const args = JSON.stringify({ code: program, description: 'Run a fixture binding' })
        yield { type: 'block-start', index: 0, blockType: 'tool-call' }
        yield { type: 'tool-call-delta', index: 0, id, name: 'run_code', argumentsDelta: args }
        yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name: 'run_code', arguments: args } }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
        return
      }
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: 'done' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: 'done' } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  const resolve = vi.spyOn(RuntimeConfigStore.prototype, 'resolve').mockResolvedValue({
    config: {}, scope: 'user', path: 'fixture-only',
  })
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network forbidden in fixture'))
  const root = new Context()
  const fibers: { await(): Promise<unknown>; dispose(): Promise<void> }[] = []
  const mount = async (...plugins: typeof fibers) => {
    fibers.push(...plugins)
    await Promise.all(plugins.map(fiber => fiber.await()))
  }
  let handle: AgentHandle | undefined
  try {
    await mount(
      root.plugin(MemorySessionData), root.plugin(SessionProjectionRegistry), root.plugin(SessionStore),
      root.plugin(AgentRegistry), root.plugin(llm.LlmRuntime), root.plugin(SystemPrompt),
      root.plugin(ToolsService), root.plugin(SkillRegistry),
      root.plugin(ctx => {
        ctx.provide('workingDirectory', { ensure: async () => process.cwd() } as never)
      }),
    )
    await mount(root.plugin(FixtureRuntime), root.plugin(native), root.plugin(wsc, wsc.Config(config)))
    await mount(root.plugin(AgentLoop, { maxParallelToolCalls: 1 }))
    const fixture = root.plugin({
      inject: ['llm', 'tools'],
      apply(ctx: Context) {
        ctx.llm.registerAdapter([selection.provider], new CaptureAdapter())
        ctx.tools.register(fixtureDefinition(target, runTarget))
        ctx.tools.register(fixtureDefinition(bystander))
        ctx.tools.guard(exec => {
          if (exec.name === target) guardObserved.push(exec.name)
          return undefined
        })
      },
    })
    try {
      await fixture.await()
      handle = await root.agents.create({
        sessionId: SessionId('wsc-local-ptc-agent'),
        agentOptions: selection,
        meta: { cwd: process.cwd() },
        setup: async agentCtx => { await agentCtx.plugin(ptc, ptc.Config({})).await() },
      })
      const message = llm.createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Find and call the fixture tool.' }] })
      handle.agent.followup(message)
      await handle.agent.whenIdle()
      expect(requests).toHaveLength(3)
      const [initial, discovered, result] = requests
      expect(initial!.request.tools?.map(tool => tool.name)).toEqual(['run_code'])
      expect(sdkNames(initial!.promptAtDispatch)).toEqual(expect.arrayContaining(['tool_describe', 'tool_search']))
      expect(sdkNames(initial!.promptAtDispatch)).not.toContain(target)
      expect(sdkNames(initial!.promptAtDispatch)).not.toContain(bystander)
      expect(JSON.stringify(initial!.request.messages)).toContain(target)
      expect(sdkNames(discovered!.promptAtDispatch)).toContain(target)
      expect(sdkNames(discovered!.promptAtDispatch)).not.toContain(bystander)
      expect(systemText(initial!.request)).toBe(initial!.promptAtDispatch)
      expect(JSON.stringify(result!.request.messages)).toContain('fixture outcome')
      expect(guardObserved).toEqual([target])
      expect(runTarget).toHaveBeenCalledTimes(1)
      expect(network).not.toHaveBeenCalled()
    } finally {
      try { await handle?.dispose() } finally { await fixture.dispose() }
    }
  } finally {
    try {
      for (const fiber of fibers.reverse()) await fiber.dispose()
    } finally {
      resolve.mockRestore()
      network.mockRestore()
    }
  }
}, 15_000)
