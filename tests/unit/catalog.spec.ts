import { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolsService } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import { buildCatalogView, profileToolCatalog, registerWscTool, snapshotCatalog, unionToolCatalog } from '../../src/catalog.ts'

describe('catalog source and runtime state', () => {
  const schemas = [
    { name: 'tool_a', description: 'A', parameters: { type: 'object', properties: {} } },
    { name: 'tool_b', description: 'B', parameters: { type: 'object', properties: {} } },
  ]

  it('marks unavailable source attribution as unknown instead of guessing', () => {
    const entries = snapshotCatalog(schemas, [])
    expect(entries[0]?.source).toMatchObject({ kind: 'unknown', confidence: 'unknown' })
  })

  it('keeps deferred and loaded as separate catalog states', () => {
    const entries = snapshotCatalog(schemas, [])
    const view = buildCatalogView(entries, new Set(['tool_b']), new Set(['tool_a']))
    expect(view.tools).toEqual([
      expect.objectContaining({ name: 'tool_a', deferred: false, loaded: true }),
      expect.objectContaining({ name: 'tool_b', deferred: true, loaded: false }),
    ])
  })

  it('preserves verified source metadata supplied by the Host adapter', () => {
    const entries = snapshotCatalog(schemas, [], name => name === 'tool_a'
      ? { kind: 'plugin', id: 'plugin-a', label: 'Plugin A', confidence: 'verified' }
      : undefined)
    expect(entries[0]?.source).toEqual({ kind: 'plugin', id: 'plugin-a', label: 'Plugin A', confidence: 'verified' })
    expect(entries[1]?.source?.kind).toBe('unknown')
  })

  it('unions tools registered in an Agent scope that the global view omits', () => {
    const globalRow = { name: 'global_tool', description: '' }
    const scopedRow = { name: 'scoped_tool', description: '' }
    const tools = {
      definitions: (scope?: object) => scope === undefined ? [globalRow] : [globalRow, scopedRow],
    } as never
    expect(unionToolCatalog(tools, []).map(row => row.name)).toEqual(['global_tool'])
    expect(unionToolCatalog(tools, [{}]).map(row => row.name)).toEqual(['global_tool', 'scoped_tool'])
  })

  it('attributes registered WSC definitions by identity without guessing foreign or MCP-shaped names', async () => {
    const tool = (name: string) => defineTool({
      name, description: 'Fixture', parameters: {}, output: { schema: { type: 'string' }, render: () => [] },
      execute: async () => '',
    })
    const root = new Context()
    const prompt = root.plugin(ctx => { ctx.provide('systemPrompt', { tools: () => undefined } as never) })
    const tools = root.plugin(ToolsService)
    try {
      await tools.await()
      // Cordis hands out the same registered definition from the official registry;
      // a different plugin can reuse the name after WSC unloads, but not its identity.
      const remove = registerWscTool(root, tool('wsc_fixture'))
      root.tools.register(tool('mcp__fixture__action'))
      expect(profileToolCatalog(root.tools)).toEqual([
        expect.objectContaining({ name: 'wsc_fixture', source: { kind: 'plugin', id: 'dsh-wsc', label: 'dsh-wsc', confidence: 'verified' } }),
        expect.objectContaining({ name: 'mcp__fixture__action', source: expect.objectContaining({ kind: 'unknown' }) }),
      ])
      remove()
      root.tools.register(tool('wsc_fixture'))
      expect(profileToolCatalog(root.tools).find(row => row.name === 'wsc_fixture')?.source.kind).toBe('unknown')
    } finally {
      await tools.dispose()
      await prompt.dispose()
    }
  })
})
