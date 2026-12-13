import { describe, expect, it } from 'vitest'
import { ToolSearchConfigSchema } from '../../src/config.ts'
import { profileToolCatalog } from '../../src/catalog.ts'
import { installSourceAttribution, sourceFromRegistration } from '../../src/source-attribution.ts'

const ORIGINAL = Symbol.for('cordis.original')

interface FiberLike {
  name?: string
  entry?: { options?: { id?: string; name?: string } }
}

interface RawRegistry {
  register: (this: { ctx?: { fiber?: FiberLike } }, definition: { name: string; plugin?: string }) => () => void
}

/** A raw registry behind a Cordis-style shadow, matching `ctx.get('tools')`. */
function fixture() {
  const registered: string[] = []
  const raw: RawRegistry = {
    register(definition) { registered.push(definition.name); return () => {} },
  }
  const ctx = { get: () => ({ [ORIGINAL]: raw }) } as never
  return { ctx, raw, registered }
}

const caller = (fiber: FiberLike) => ({ ctx: { fiber } })

describe('source attribution', () => {
  it('classifies a shipped tool package as host through its loader entry', () => {
    const { ctx, raw } = fixture()
    const attribution = installSourceAttribution(ctx, true)
    raw.register.call(caller({ name: 'tool-fs', entry: { options: { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' } } }), { name: 'read' })
    expect(attribution.sourceOf('read')).toEqual({
      kind: 'host', id: '@deepseek-ai/dsh-tool-fs', label: 'dsh-tool-fs', confidence: 'verified', reason: 'observed-registration',
    })
    attribution.dispose()
  })

  it('classifies an MCP client entry as mcp with its server row id', () => {
    const { ctx, raw } = fixture()
    const attribution = installSourceAttribution(ctx, true)
    raw.register.call(caller({ name: 'mcp-client', entry: { options: { id: 'mcp-markitdown', name: '@deepseek-ai/dsh-mcp-client' } } }), { name: 'mcp__markitdown__convert_to_markdown' })
    expect(attribution.sourceOf('mcp__markitdown__convert_to_markdown')).toMatchObject({ kind: 'mcp', id: 'mcp-markitdown' })
    attribution.dispose()
  })

  it('classifies a third-party bundle as plugin with its package name', () => {
    const { ctx, raw } = fixture()
    const attribution = installSourceAttribution(ctx, true)
    raw.register.call(caller({ name: 'dsh-knowledge', entry: { options: { id: 'knowledge', name: 'dsh-knowledge' } } }), { name: 'knowledge_search' })
    expect(attribution.sourceOf('knowledge_search')).toMatchObject({ kind: 'plugin', id: 'dsh-knowledge' })
    attribution.dispose()
  })

  it('prefers a future definition-level owner field', () => {
    const { ctx, raw } = fixture()
    const attribution = installSourceAttribution(ctx, true)
    raw.register.call(caller({ name: 'wrapper-entry' }), { name: 'future_tool', plugin: '@scope/declared-plugin' })
    expect(attribution.sourceOf('future_tool')).toMatchObject({ kind: 'plugin', id: '@scope/declared-plugin' })
    attribution.dispose()
  })

  it('keeps root and pre-install registrations unknown', () => {
    const { ctx, raw } = fixture()
    raw.register.call(caller({ name: 'tool-fs', entry: { options: { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' } } }), { name: 'before_install' })
    const attribution = installSourceAttribution(ctx, true)
    raw.register.call(caller({ name: 'root' }), { name: 'from_root' })
    raw.register.call({}, { name: 'no_context' })
    expect(attribution.sourceOf('before_install')).toBeUndefined()
    expect(attribution.sourceOf('from_root')).toBeUndefined()
    expect(attribution.sourceOf('no_context')).toBeUndefined()
    attribution.dispose()
  })

  it('restores the registry method and keeps observed sources for the next activation', () => {
    const { ctx, raw } = fixture()
    const attribution = installSourceAttribution(ctx, true)
    const wrapped = raw.register
    raw.register.call(caller({ name: 'dsh-knowledge', entry: { options: { id: 'knowledge', name: 'dsh-knowledge' } } }), { name: 'tool_a' })
    expect(attribution.count()).toBe(1)
    attribution.dispose()
    expect(raw.register).not.toBe(wrapped)
    // A Hot reload re-applies the plugin after the other tools already registered;
    // the map lives on the registry, so verified sources survive the re-apply.
    expect(attribution.sourceOf('tool_a')).toMatchObject({ kind: 'plugin', id: 'dsh-knowledge' })
    const again = installSourceAttribution(ctx, true)
    expect(again.sourceOf('tool_a')).toMatchObject({ kind: 'plugin', id: 'dsh-knowledge' })
    expect(again.count()).toBe(1)
    raw.register.call(caller({ name: 'dsh-tool-fs', entry: { options: { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' } } }), { name: 'read' })
    expect(again.sourceOf('read')).toMatchObject({ kind: 'host', id: '@deepseek-ai/dsh-tool-fs' })
    expect(again.count()).toBe(2)
    again.dispose()
  })

  it('does not install when disabled', () => {
    const { ctx, raw } = fixture()
    const attribution = installSourceAttribution(ctx, false)
    const original = raw.register
    expect(raw.register).toBe(original)
    expect(attribution.sourceOf('anything')).toBeUndefined()
    expect(attribution.count()).toBe(0)
  })

  it('maps observed registrations by package and entry namespace only', () => {
    expect(sourceFromRegistration({ packageName: '@deepseek-ai/dsh-tool-bash' })).toMatchObject({ kind: 'host', id: '@deepseek-ai/dsh-tool-bash', label: 'dsh-tool-bash' })
    expect(sourceFromRegistration({ entryId: 'knowledge', packageName: 'dsh-knowledge' })).toMatchObject({ kind: 'plugin', id: 'dsh-knowledge' })
    expect(sourceFromRegistration({ entryId: 'mcp-zotero', packageName: '@deepseek-ai/dsh-mcp-client' })).toMatchObject({ kind: 'mcp', id: 'mcp-zotero' })
    expect(sourceFromRegistration({ fiberName: 'local-helper' })).toMatchObject({ kind: 'plugin', id: 'local-helper' })
    expect(sourceFromRegistration({})).toBeUndefined()
  })

  it('annotates foreign catalog rows with the observed source and leaves others unknown', () => {
    const tools = {
      definitions: () => [
        { name: 'knowledge_search', description: 'K' },
        { name: 'mystery_tool', description: 'M' },
      ],
    } as never
    const rows = profileToolCatalog(tools, name => name === 'knowledge_search' ? sourceFromRegistration({ packageName: 'dsh-knowledge' }) : undefined)
    expect(rows[0]?.source).toMatchObject({ kind: 'plugin', id: 'dsh-knowledge' })
    expect(rows[1]?.source).toMatchObject({ kind: 'unknown', confidence: 'unknown' })
  })

  it('defaults the config switch to auto and accepts off', () => {
    expect(ToolSearchConfigSchema({} as never).sourceAttribution).toBe('auto')
    expect(ToolSearchConfigSchema({ sourceAttribution: 'off' } as never).sourceAttribution).toBe('off')
  })
})
