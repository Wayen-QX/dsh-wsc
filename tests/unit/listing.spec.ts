import { describe, expect, it } from 'vitest'
import { snapshotCatalog } from '../../src/catalog.ts'
import { computeDisclosure, listingBodies, MANIFEST_HEADER } from '../../src/disclosure.ts'
import { keywordSearch } from '../../src/matcher.ts'

const schemas = [
  { name: 'mcp__maps__lookup_id', description: 'Resolve an ID.\r\n  Keep  internal spacing.\n\n末行。' },
  { name: 'mcp__maps__lookup', description: 'Find a place.\u2028Return coordinates.' },
  { name: 'Z_tool', description: '  ' },
  { name: 'a_tool', description: '' },
  { name: 'A_tool', description: 'Long: ' + '原始描述'.repeat(100) },
].map(tool => ({ ...tool, parameters: { type: 'object', properties: { private_parameter: { type: 'string' } } } }))
const entries = Object.freeze(snapshotCatalog(schemas, () => ({ kind: 'mcp', id: 'source-block', confidence: 'verified' })))

describe('flat capability listing', () => {
  it('uses case-sensitive registry names, not locale, source or registration order', () => {
    const expected = {
      full: [
        `- A_tool: ${schemas[4]!.description}`,
        '- Z_tool', '- a_tool',
        '- mcp__maps__lookup: Find a place. Return coordinates.',
        '- mcp__maps__lookup_id: Resolve an ID. Keep  internal spacing. 末行。',
      ].join('\n'),
      names: '- A_tool\n- Z_tool\n- a_tool\n- mcp__maps__lookup\n- mcp__maps__lookup_id',
    }
    expect(listingBodies(entries)).toStrictEqual(expected)
    expect(listingBodies(entries.toReversed())).toStrictEqual(expected)
    expect(entries.map(entry => entry.name)).toEqual(schemas.map(schema => schema.name))
    expect(entries[0]?.description).toBe(schemas[0]!.description)
    expect(keywordSearch('lookup', entries, 2).map(match => match.name)).toEqual(['mcp__maps__lookup_id', 'mcp__maps__lookup'])
  })

  it('never discloses group or source headers, summaries or parameter schemas', () => {
    const { full, names } = listingBodies(entries)
    for (const [budget, body] of [[4000, full], [50, names], [1, '5 deferred tools']] as const) {
      const { manifest, tools } = computeDisclosure(entries, new Set(), new Set(), { budget, forced: true, minCatalogSize: 100 })
      expect(tools).toEqual([])
      expect(manifest).toBe(`${MANIFEST_HEADER}\n\n${body}`)
      expect(manifest).not.toMatch(/##|ungrouped|source-block|private_parameter/)
      expect(manifest).toMatch(/tool_search.*tool_describe/)
    }
  })

  it('renders no rows for an empty catalog', () => {
    expect(listingBodies([])).toStrictEqual({ full: '', names: '' })
  })
})
