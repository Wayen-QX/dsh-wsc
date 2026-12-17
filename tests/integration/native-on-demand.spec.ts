import { Context } from '@deepseek-ai/cordis'
import type { AgentHandle } from '@deepseek-ai/dsh-agent'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import * as llm from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import { checkSessionLog, SessionId, type SessionHeader } from '@deepseek-ai/dsh-session'
import { ArraySessionData, SessionDataService, type SessionData, type SessionDataCreateOptions } from '@deepseek-ai/dsh-session-data'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as native from '@deepseek-ai/dsh-tool-registry-native'
import { defineTool, ToolsService } from '@deepseek-ai/dsh-tools'
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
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
  enabled: 'on', strictPtcOnDemand: 'auto', nativeOnDemand: true, minCatalogSize: 0,
  thresholdPct: 5, listingMaxTokens: 4000, contextWindow: 128000,
  searchDefaultLimit: 5, maxSearchLimit: 20, configScope: 'user',
  core: [], matcherTimeoutMs: 1000, maxWarmTools: 8, sourceAttribution: 'off',
}

function fixtureDefinition(name: string, execute = vi.fn(async () => 'fixture outcome')) {
  return defineTool({ name, description: name, parameters: {}, output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] }, execute })
}

function toolNames(request: GenerateOptions): string[] {
  return request.tools?.map(tool => tool.name) ?? []
}

it('hides deferred Native tools, exposes warmed tools at the next step, and keeps host execution control', async () => {
  const runTarget = vi.fn(async () => 'fixture outcome')
  const guardObserved: string[] = []
  const requests: { request: GenerateOptions }[] = []
  let index = 0
  class CaptureAdapter extends llm.LlmAdapter {
    async *stream(request: GenerateOptions): AsyncIterable<StreamChunk> {
      request.signal?.throwIfAborted()
      requests.push({ request })
      const current = index
      index += 1
      if (current === 0) {
        const id = llm.ToolCallId('wsc-native-call-1')
        const args = JSON.stringify({ query: target, limit: 1 })
        yield { type: 'block-start', index: 0, blockType: 'tool-call' }
        yield { type: 'tool-call-delta', index: 0, id, name: 'tool_search', argumentsDelta: args }
        yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name: 'tool_search', arguments: args } }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
        return
      }
      if (current === 1) {
        const id = llm.ToolCallId('wsc-native-call-2')
        const args = JSON.stringify({})
        yield { type: 'block-start', index: 0, blockType: 'tool-call' }
        yield { type: 'tool-call-delta', index: 0, id, name: target, argumentsDelta: args }
        yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name: target, arguments: args } }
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
    await mount(root.plugin(native))
    await mount(root.plugin(wsc, wsc.Config(config)))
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
        sessionId: SessionId('wsc-local-native-agent'),
        agentOptions: selection,
        meta: { cwd: process.cwd() },
      })
      const capturedStep = ToolStep.capture(root.tools, handle.agent)
      expect(capturedStep.declarations.map(definition => definition.name)).not.toContain(target)
      const message = llm.createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Find and call the fixture tool.' }] })
      handle.agent.followup(message)
      await handle.agent.whenIdle()
      expect(requests).toHaveLength(3)
      const [initial, warmed, final] = requests
      expect(toolNames(initial!.request)).toEqual(expect.arrayContaining(['tool_search', 'tool_describe']))
      expect(toolNames(initial!.request)).not.toContain(target)
      expect(toolNames(initial!.request)).not.toContain(bystander)
      const manifestMessage = initial!.request.messages.find(message => message.role === 'user' && JSON.stringify(message).includes(target))
      expect(manifestMessage?.role).toBe('user')
      expect(JSON.stringify(manifestMessage)).toContain('dsh-wsc:catalog')
      expect(toolNames(warmed!.request)).toContain(target)
      expect(toolNames(warmed!.request)).not.toContain(bystander)
      expect(JSON.stringify(warmed!.request.messages)).not.toMatch(/tool-addition[\s\S]{0,80}"source":\{"kind":"plugin","id":"dsh-wsc"/)
      expect(JSON.stringify(final!.request.messages)).toContain('fixture outcome')
      expect(capturedStep.declarations.map(definition => definition.name)).not.toContain(target)
      expect(ToolStep.capture(root.tools, handle.agent).declarations.map(definition => definition.name)).toContain(target)
      expect(toolNames(initial!.request)).not.toContain('tool_call')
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
