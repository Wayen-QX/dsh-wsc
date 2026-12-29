import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { describe, expect, it, vi } from 'vitest'
import { registerBridgeTools } from '../../src/bridge.ts'
import { SafeRuntimeError } from '../../src/safe-error.ts'

function fixture() {
  const definitions = new Map<string, ToolDefinition>()
  const ctx = { tools: { register: (tool: ToolDefinition) => { definitions.set(tool.name, tool); return () => definitions.delete(tool.name) } } } as unknown as Context
  const search = vi.fn().mockResolvedValue({ matches: [], mode: 'keyword' })
  const describe = vi.fn().mockReturnValue(undefined)
  const warm = vi.fn()
  const dispose = registerBridgeTools(ctx, { search, describe, warm })
  const call = (name: string, input: unknown) => definitions.get(name)!.execute(input, {} as ToolRunContext)
  return { search, describe, warm, call, dispose, definitions }
}

describe('discovery error output boundaries', () => {
  it('does not expose unknown exceptions from search, describe, or warming', async () => {
    const { search, describe, warm, call } = fixture()
    const detail = new Error('fixture-private-key https://private.invalid', { cause: new Error('private-cause') })
    detail.stack = 'private-stack'
    search.mockRejectedValue(detail)
    const searchReply = String(await call('tool_search', { query: 'fixture' }))
    expect(JSON.parse(searchReply)).toMatchObject({ code: 'tool-search-failed' })
    describe.mockImplementation(() => { throw detail })
    const describeReply = String(await call('tool_describe', { name: 'fixture' }))
    expect(JSON.parse(describeReply)).toMatchObject({ code: 'tool-describe-failed' })
    describe.mockReturnValue({ name: 'fixture', description: 'Fixture' })
    warm.mockImplementation(() => { throw detail })
    const warmReply = String(await call('tool_describe', { name: 'fixture' }))
    expect(JSON.parse(warmReply)).toMatchObject({ code: 'tool-describe-failed' })
    for (const output of [searchReply, describeReply, warmReply]) expect(output).not.toMatch(/fixture-private-key|https:|private-cause|private-stack/)
  })

  it('preserves known safe error categories and never echoes an unknown tool name', async () => {
    const { search, call } = fixture()
    search.mockRejectedValue(new SafeRuntimeError('matcher-http-error', 401))
    const result = String(await call('tool_search', { query: 'fixture' }))
    expect(JSON.parse(result)).toMatchObject({ code: 'matcher-http-error' })
    expect(result).toContain('HTTP 401')
    expect(await call('tool_describe', { name: 'fixture-private-key' })).toBe(JSON.stringify({ error: 'unknown tool' }))
  })

  it('preserves a safe diagnostic on keyword fallback after a matcher failure', async () => {
    const { search, call } = fixture()
    const outcome = { matches: [], mode: 'keyword', hint: 'matcher-timeout: Rerank request timed out.' }
    search.mockResolvedValue(outcome)
    expect(JSON.parse(String(await call('tool_search', { query: 'fixture' })))).toStrictEqual(outcome)
  })

  it('keeps normal result schemas, warming, and registration cleanup intact', async () => {
    const { search, describe, warm, call, dispose, definitions } = fixture()
    expect([...definitions.keys()]).toEqual(['tool_search', 'tool_describe'])
    const match = { name: 'fixture', description: 'Fixture', score: 1 }
    search.mockResolvedValue({ matches: [match], mode: 'keyword' })
    expect(JSON.parse(String(await call('tool_search', { query: 'fixture' })))).toEqual({ matches: [match], mode: 'keyword' })
    describe.mockReturnValue({ name: 'fixture', description: 'Fixture', parameters: {} })
    expect(JSON.parse(String(await call('tool_describe', { name: 'fixture' })))).toMatchObject({ name: 'fixture', parameters: {} })
    expect(warm).toHaveBeenCalledTimes(2)
    dispose()
    expect(definitions.size).toBe(0)
  })
})
