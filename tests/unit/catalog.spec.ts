import { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolsService, type ToolDefinition, type ToolRegistry } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { describe, expect, it } from 'vitest'
import {
  buildCatalogView,
  profileToolCatalog,
  registerWscTool,
  resolveAgentCatalog,
  snapshotCatalog,
  unionToolCatalog,
  type ToolRootResolver,
} from '../../src/catalog.ts'

const definition = (name: string): ToolDefinition => defineTool({
  name, description: 'Fixture', parameters: {}, output: { schema: { type: 'string' }, render: () => [] },
  execute: async () => '',
})

function toolsService(entries: readonly ToolDefinition[]) {
  return {
    getAll: (scope?: object) => entries.filter(entry => scope !== undefined || entry.name !== 'scope_only'),
  }
}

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

  it('resolves a Native catalog from the host selected registry entries', () => {
    const entries = [definition('native_a'), definition('native_b')]
    const resolution = resolveAgentCatalog(toolsService(entries), undefined, {})
    expect(resolution).toMatchObject({ kind: 'native' })
    expect(resolution.definitions.map(entry => entry.name)).toEqual(['native_a', 'native_b'])
  })

  it('resolves a PTC catalog through the selected root bindings and excludes run_code', () => {
    const root = {
      bindings: () => [definition('run_code'), definition('business_a')],
    } as unknown as ToolRegistry
    const resolution = resolveAgentCatalog(toolsService([definition('wrong')]), () => root, {})
    expect(resolution.kind).toBe('ptc')
    expect(resolution.definitions.map(entry => entry.name)).toEqual(['business_a'])
    expect(resolution.diagnostic).toBeUndefined()
  })

  it('returns a diagnostic instead of guessing when a PTC root was not observable', () => {
    const runCode = definition('run_code')
    const resolution = resolveAgentCatalog(toolsService([runCode]), undefined, {})
    expect(resolution.kind).toBe('ptc')
    expect(resolution.definitions).toEqual([])
    expect(resolution.diagnostic).toContain('not observable')
  })

  it('returns a diagnostic when bindings are absent or throw on a captured PTC root', () => {
    const noBindings = {} as unknown as ToolRegistry
    const missing = resolveAgentCatalog(toolsService([definition('run_code')]), () => noBindings, {})
    expect(missing).toMatchObject({ kind: 'ptc', definitions: [] })
    expect(missing.diagnostic).toContain('not observable')
    const throwing = { bindings: () => { throw new Error('fixture') } } as unknown as ToolRegistry
    const failed = resolveAgentCatalog(toolsService([]), () => throwing, {})
    expect(failed.kind).toBe('ptc')
    expect(failed.definitions).toEqual([])
    expect(failed.diagnostic).toContain('bindings')
  })

  it('unions the unscoped Native view with each live Agent catalog', () => {
    const unscoped = [definition('global_tool')]
    const scoped = [definition('global_tool'), definition('scoped_tool')]
    const service = {
      getAll: (scope?: object) => scope === undefined ? unscoped : scoped,
    }
    const rootFor: ToolRootResolver | undefined = undefined
    expect(unionToolCatalog(service, [], undefined, rootFor).map(row => row.name)).toEqual(['global_tool'])
    expect(unionToolCatalog(service, [{}], undefined, rootFor).map(row => row.name)).toEqual(['global_tool', 'scoped_tool'])
    const ptcRoot = { bindings: () => [definition('ptc_tool')] } as unknown as ToolRegistry
    expect(unionToolCatalog(service, [{}], undefined, () => ptcRoot).map(row => row.name)).toEqual(['global_tool', 'ptc_tool'])
  })

  it('attributes registered WSC definitions by identity without guessing foreign or MCP-shaped names', async () => {
    const root = new Context()
    const prompt = root.plugin(ctx => { ctx.provide('systemPrompt', { tools: () => () => undefined } as never) })
    const tools = root.plugin(ToolsService)
    try {
      await Promise.all([prompt.await(), tools.await()])
      const disposeRoot = root.tools.setRoot(new NativeToolRegistry('fixture'))
      // Cordis hands out the same registered definition from the official registry;
      // a different plugin can reuse the name after WSC unloads, but not its identity.
      const remove = registerWscTool(root, definition('wsc_fixture'))
      root.tools.register(definition('mcp__fixture__action'))
      expect(profileToolCatalog(root.tools)).toEqual([
        expect.objectContaining({ name: 'wsc_fixture', source: { kind: 'plugin', id: 'dsh-wsc', label: 'dsh-wsc', confidence: 'verified' } }),
        expect.objectContaining({ name: 'mcp__fixture__action', source: expect.objectContaining({ kind: 'unknown' }) }),
      ])
      remove()
      root.tools.register(definition('wsc_fixture'))
      expect(profileToolCatalog(root.tools).find(row => row.name === 'wsc_fixture')?.source.kind).toBe('unknown')
      disposeRoot()
    } finally {
      await tools.dispose()
      await prompt.dispose()
    }
  })

  it('keeps the Native unrestricted catalog readable through the selected root', async () => {
    const root = new Context()
    const prompt = root.plugin(ctx => { ctx.provide('systemPrompt', { tools: () => () => undefined } as never) })
    const tools = root.plugin(ToolsService)
    try {
      await Promise.all([prompt.await(), tools.await()])
      const selected = new NativeToolRegistry('fixture')
      const dispose = root.tools.setRoot(selected)
      root.tools.register(definition('selected_tool'))
      expect(profileToolCatalog(root.tools).map(row => row.name)).toEqual(['selected_tool'])
      dispose()
    } finally {
      await tools.dispose()
      await prompt.dispose()
    }
  })
})
