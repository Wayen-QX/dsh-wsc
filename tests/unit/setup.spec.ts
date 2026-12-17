import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { ToolSearchEngine } from '../../src/engine.ts'
import { registerManagementTools, SETUP_SKILL_CONTENT } from '../../src/setup.ts'
import { SafeRuntimeError } from '../../src/safe-error.ts'

function fixture() {
  const tools = new Map<string, ToolDefinition>()
  const updateConfig = vi.fn().mockResolvedValue({ path: 'fixture-only', scope: 'user', groups: [], matcherConfigured: true, preloadEnabled: false })
  const catalogView = vi.fn().mockResolvedValue({ count: 0, groups: [], tools: [] })
  const ctx = { tools: { register: (definition: ToolDefinition) => { tools.set(definition.name, definition); return () => tools.delete(definition.name) } } } as unknown as Context
  const engine = { updateConfig, catalogView } as unknown as ToolSearchEngine
  registerManagementTools(ctx, engine)
  const call = (name: string, input: unknown) => tools.get(name)!.execute(input, {} as ToolRunContext)
  return { tools, updateConfig, catalogView, call }
}

const matcher = { endpoint: 'https://fixture.invalid/rerank', apiKey: 'fixture-private-key', model: 'fixture', topN: 3 }

describe('management matcher schema compatibility', () => {
  it('keeps apiKey in the tool input schema and passes the existing matcher fields unchanged', async () => {
    const { tools, updateConfig, call } = fixture()
    const properties = tools.get('tool_slimmer_update_config')!.parameters.properties as Record<string, unknown>
    expect(properties.matcher).toMatchObject({ properties: {
      endpoint: { type: 'string' }, apiKey: { type: 'string' }, model: { type: 'string' }, topN: { type: 'integer' },
    } })
    const result = await call('tool_slimmer_update_config', { scope: 'user', matcher })
    expect(updateConfig).toHaveBeenCalledWith({ scope: 'user', matcher }, undefined)
    expect(JSON.parse(String(result))).toMatchObject({ matcherConfigured: true })
    expect(String(result)).not.toContain(matcher.apiKey)
    expect(String(result)).not.toContain('apiKeyEnv')
    expect(String(result)).not.toContain('credentialRef')
  })

  it.each([undefined, ''])('continues to reject a matcher without a nonempty apiKey (%s)', async apiKey => {
    const { updateConfig, call } = fixture()
    const result = await call('tool_slimmer_update_config', { matcher: { endpoint: 'fixture', model: 'fixture', ...(apiKey === undefined ? {} : { apiKey }) } })
    expect(JSON.parse(String(result))).toHaveProperty('error')
    expect(updateConfig).not.toHaveBeenCalled()
  })

  it('passes additive preload diagnostics through the existing management result', async () => {
    const { updateConfig, call } = fixture()
    updateConfig.mockResolvedValue({ path: 'fixture-only', scope: 'project', groups: [], matcherConfigured: false, preloadEnabled: true,
      diagnostics: [{ code: 'preload-matcher-missing', message: 'Preload is inactive without a matcher.' }] })
    expect(JSON.parse(String(await call('tool_slimmer_update_config', { scope: 'project', preload: { enabled: true, topK: 1 } })))).toMatchObject({
      matcherConfigured: false, preloadEnabled: true, diagnostics: [{ code: 'preload-matcher-missing' }],
    })
  })

  it('publishes only safe diagnostics for storage and catalog failures', async () => {
    const { updateConfig, catalogView, call } = fixture()
    const detail = new Error(`${matcher.apiKey} ${matcher.endpoint}`, { cause: new Error('private-cause') })
    detail.stack = 'private-stack'
    updateConfig.mockRejectedValue(detail)
    const write = String(await call('tool_slimmer_update_config', { matcher }))
    expect(JSON.parse(write)).toMatchObject({ code: 'config-write-failed' })
    catalogView.mockRejectedValue({ code: 'matcher-http-error', status: matcher.apiKey, message: matcher.apiKey })
    const catalog = String(await call('tool_slimmer_catalog', {}))
    expect(JSON.parse(catalog)).toMatchObject({ code: 'tool-catalog-failed' })
    for (const output of [write, catalog]) expect(output).not.toMatch(/fixture-private-key|https:|private-cause|private-stack/)
    updateConfig.mockRejectedValue(new SafeRuntimeError('project-secret-not-allowed'))
    expect(JSON.parse(String(await call('tool_slimmer_update_config', { scope: 'project', matcher })))).toMatchObject({ code: 'project-secret-not-allowed' })
  })

  it('sanitizes validation failures without sending invalid values to the engine', async () => {
    const { updateConfig, call } = fixture()
    const output = String(await call('tool_slimmer_update_config', { groups: [{ name: '', tools: [matcher.apiKey] }] }))
    expect(JSON.parse(output)).toMatchObject({ code: 'invalid-update' })
    expect(output).not.toContain(matcher.apiKey)
    expect(updateConfig).not.toHaveBeenCalled()
  })

  it('documents explicit membership and prefix first-match without claiming policy or ownership', () => {
    expect(SETUP_SKILL_CONTENT).toContain('must not repeat across groups')
    expect(SETUP_SKILL_CONTENT).toContain('an earlier prefix can win over a later exact-name entry')
    expect(SETUP_SKILL_CONTENT).toContain('neither exposure policy nor verified source attribution')
  })

  it('documents optional network payloads and current capabilities without requesting keys in chat', () => {
    expect(SETUP_SKILL_CONTENT).toContain('Do not ask the user to paste real keys into chat')
    expect(SETUP_SKILL_CONTENT).not.toContain('skipped in strict PTC')
    expect(SETUP_SKILL_CONTENT).toContain('Eligible preload sends the last available user text block')
    expect(SETUP_SKILL_CONTENT).toContain('query plus tool names/descriptions/groups')
    expect(SETUP_SKILL_CONTENT).toContain("The Web panel writes Profile policy or the selected workspace's own tool-policy override")
  })

  it('states current skill and workspace-default boundaries without stale read-only claims', () => {
    expect(SETUP_SKILL_CONTENT).not.toContain('Skills are read-only')
    expect(SETUP_SKILL_CONTENT).not.toContain('Do not claim workspace-scoped Host defaults')
    expect(SETUP_SKILL_CONTENT).toContain('edits workspace Session defaults')
    expect(SETUP_SKILL_CONTENT).toContain('manages Skill files')
    expect(SETUP_SKILL_CONTENT).toContain('Skill file changes can wait for the Host directory watcher')
    expect(SETUP_SKILL_CONTENT).toContain('use `tool_search` to discover them')
  })

  it('documents Native on-demand semantics and the Agent-owned-tool boundary', () => {
    expect(SETUP_SKILL_CONTENT).toContain('nativeOnDemand')
    expect(SETUP_SKILL_CONTENT).toContain('strictPtcOnDemand')
    expect(SETUP_SKILL_CONTENT).toContain('registered directly in an Agent')
    expect(SETUP_SKILL_CONTENT).not.toContain('Native on-demand exposure')
  })

  it('documents the project write rejection instead of deleting apiKey or migrating scopes', () => {
    expect(SETUP_SKILL_CONTENT).toContain('BREAKING')
    expect(SETUP_SKILL_CONTENT).toContain('matcher.apiKey')
    expect(SETUP_SKILL_CONTENT).toContain('including implicit copies')
    expect(SETUP_SKILL_CONTENT).toContain('historical keys are not automatically cleaned up')
  })
})
