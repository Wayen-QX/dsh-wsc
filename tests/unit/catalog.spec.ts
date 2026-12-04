import { describe, expect, it } from 'vitest'
import { buildCatalogView, snapshotCatalog } from '../../src/catalog.ts'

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
})
