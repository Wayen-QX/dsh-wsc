import { readFileSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { DshWscGateway } from '../../src/gateway.ts'
import * as wsc from '../../src/index.ts'

function host(existing: string[]) {
  const skill = { name: 'skill', execute: () => 'host skill' }
  const skills = { register: vi.fn() }
  const definitions = new Map<string, { name: string }>([skill, ...existing.map(name => ({ name }))].map(tool => [tool.name, tool]))
  const register = vi.fn((tool: { name: string }) => {
    definitions.set(tool.name, tool)
    return () => definitions.delete(tool.name)
  })
  const plugin = vi.fn()
  const on = vi.fn()
  const ctx = {
    tools: { register, get: (name: string) => definitions.get(name), schemas: () => [], definitions: () => [...definitions.values()] },
    skills, get: (name: string) => name === 'skills' ? skills : undefined,
    plugin, on, inject: vi.fn(), effect: vi.fn(), logger: { warn: vi.fn() },
  } as unknown as Context
  return { ctx, skill, skills, definitions, register, plugin, on }
}

describe('WSC registration boundaries', () => {
  it.each([[], ['tool_search'], ['tool_describe'], ['tool_search', 'tool_describe']].map(existing => ({ existing })))('preserves Host and Web services with existing $existing', ({ existing }) => {
    const { ctx, skill, skills, definitions, register, plugin, on } = host(existing)
    const before = new Map(definitions)
    const engine = wsc.apply(ctx, { ...wsc.Config(), strictPtcOnDemand: 'auto', sourceAttribution: 'off' })
    expect(register.mock.calls.map(([tool]) => tool.name)).toEqual(existing.length ? [] : ['tool_search', 'tool_describe'])
    expect(on.mock.calls.some(([event]) => event === 'system-prompt/assemble')).toBe(!existing.length)
    for (const [name, definition] of before) expect(definitions.get(name)).toBe(definition)
    expect(skill.execute()).toBe('host skill')
    expect(skills.register).not.toHaveBeenCalled()
    expect(engine).not.toHaveProperty('catalogView')
    expect(engine).not.toHaveProperty('updateConfig')
    const gateway = plugin.mock.calls.find(([service]) => service === DshWscGateway)?.[1]
    expect(gateway.skills()).toBe(skills)
    expect(gateway.catalog().map((row: { name: string }) => row.name)).toEqual([...definitions.keys()])
  })
})

describe('DSH compatibility guard', () => {
  it('rejects strict mode conflicts before registering anything', () => {
    for (const name of ['tool_search', 'tool_describe']) {
      const { ctx, register } = host([name])
      expect(() => wsc.apply(ctx, { ...wsc.Config(), strictPtcOnDemand: true })).toThrow('only tool search bridge')
      expect(register).not.toHaveBeenCalled()
    }
    const { ctx, register } = host([])
    expect(() => wsc.apply(ctx, { ...wsc.Config(), strictPtcOnDemand: true, enabled: 'off' })).toThrow('disclosure off')
    expect(register).not.toHaveBeenCalled()
  })

  it('fails clearly when the supported tool catalog API is absent', () => {
    const ctx = { tools: { get: () => undefined } } as unknown as Context
    expect(() => wsc.apply(ctx, wsc.Config({} as never))).toThrow('requires the DSH 0.2.2-rc.5 tool catalog API')
  })

  it('keeps internal documentation out of the published file set and declares Node', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
      files?: string[]
      engines?: { node?: string }
    }
    expect(manifest.files).not.toContain('docs')
    expect(manifest.engines?.node).toBe('>=24.9.0')
  })
})
