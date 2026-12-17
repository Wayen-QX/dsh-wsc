import { Context } from '@deepseek-ai/cordis'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import ToolsService from '@deepseek-ai/dsh-tools'
import { createScope, scopeParentOf } from '@deepseek-ai/dsh-scope'
import { describe, expect, it } from 'vitest'
import { installToolRootCapture } from '../../src/roots.ts'

const ORIGINAL = Symbol.for('cordis.original')

async function fixture() {
  const root = new Context()
  const prompt = root.plugin(ctx => { ctx.provide('systemPrompt', { tools: () => () => undefined } as never) })
  const tools = root.plugin(ToolsService)
  await Promise.all([prompt.await(), tools.await()])
  let hostCtx!: Context
  const host = root.plugin({ inject: ['tools'], apply(ctx) { hostCtx = ctx } })
  await host.await()
  return { root, prompt, tools, hostCtx, host }
}

describe('host tool root capture', () => {
  it('resolves the nearest captured root along the scope chain with an unscoped fallback', async () => {
    const { root, prompt, tools, hostCtx, host } = await fixture()
    const capture = installToolRootCapture(root)
    const keyA = { name: 'preset-a' }
    const keyB = { name: 'agent-b' }
    const child = { name: 'agent-child' }
    const globalRoot = new NativeToolRegistry('global')
    const presetRoot = new NativeToolRegistry('preset')
    const agentRoot = new NativeToolRegistry('agent')
    const scopeGlobal = root.tools.setRoot(globalRoot)
    const scopeA = createScope(hostCtx, keyA)
    const scopeB = createScope(hostCtx, keyB, { parent: keyA })
    const scopeChild = createScope(hostCtx, child, { parent: keyB })
    try {
      expect(capture.rootFor(undefined)).toBe(globalRoot)
      const disposeA = scopeA.ctx.tools.setRoot(presetRoot)
      expect(capture.rootFor(keyA)).toBe(presetRoot)
      expect(capture.rootFor(keyB)).toBe(presetRoot)
      const disposeB = scopeB.ctx.tools.setRoot(agentRoot)
      expect(scopeParentOf(keyB)).toBe(keyA)
      expect(capture.rootFor(keyB)).toBe(agentRoot)
      expect(capture.rootFor(child)).toBe(agentRoot)
      expect(capture.rootFor(keyA)).toBe(presetRoot)
      disposeB()
      expect(capture.rootFor(keyB)).toBe(presetRoot)
      expect(capture.rootFor(child)).toBe(presetRoot)
      disposeA()
      expect(capture.rootFor(keyA)).toBe(globalRoot)
      expect(capture.rootFor(keyB)).toBe(globalRoot)
      scopeGlobal()
    } finally {
      await scopeChild.dispose()
      await scopeB.dispose()
      await scopeA.dispose()
      capture.dispose()
      await host.dispose()
      await tools.dispose()
      await prompt.dispose()
    }
  })

  it('shares one wrapper across installations and restores it after the last handle disposes', async () => {
    const { root, prompt, tools, host } = await fixture()
    const raw = (root.get('tools') as { [ORIGINAL]?: { setRoot: unknown } })[ORIGINAL]!
    const before = raw.setRoot
    const first = installToolRootCapture(root)
    const wrapped = raw.setRoot
    const second = installToolRootCapture(root)
    expect(raw.setRoot).toBe(wrapped)
    expect(wrapped).not.toBe(before)
    first.dispose()
    expect(raw.setRoot).toBe(wrapped)
    second.dispose()
    expect(raw.setRoot).toBe(before)
    await host.dispose()
    await tools.dispose()
    await prompt.dispose()
  })

  it('removes only the entry its exact disposer installed', async () => {
    const { root, prompt, tools, hostCtx, host } = await fixture()
    const capture = installToolRootCapture(root)
    const key = { name: 'agent-c' }
    const scope = createScope(hostCtx, key)
    const first = new NativeToolRegistry('first')
    const second = new NativeToolRegistry('second')
    try {
      const disposeFirst = scope.ctx.tools.setRoot(first)
      expect(capture.rootFor(key)).toBe(first)
      expect(() => scope.ctx.tools.setRoot(second)).toThrow('Only one root tool registry')
      expect(capture.rootFor(key)).toBe(first)
      disposeFirst()
      expect(capture.rootFor(key)).toBeUndefined()
      const disposeSecond = scope.ctx.tools.setRoot(second)
      disposeFirst()
      expect(capture.rootFor(key)).toBe(second)
      disposeSecond()
      expect(capture.rootFor(key)).toBeUndefined()
    } finally {
      await scope.dispose()
      capture.dispose()
      await host.dispose()
      await tools.dispose()
      await prompt.dispose()
    }
  })
})
