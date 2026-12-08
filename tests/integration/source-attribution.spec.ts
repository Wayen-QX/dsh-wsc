import { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolsService } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import { installSourceAttribution } from '../../src/source-attribution.ts'

const fixtureTool = (name: string) => defineTool({
  name,
  description: 'Fixture',
  parameters: {},
  output: { schema: { type: 'string' }, render: () => [] },
  execute: async () => '',
})

describe('source attribution with the real Cordis registry', () => {
  it('reads the registering plugin entry through the shadowed service', async () => {
    const root = new Context()
    const prompt = root.plugin(ctx => { ctx.provide('systemPrompt', { tools: () => undefined } as never) })
    const tools = root.plugin(ToolsService)
    try {
      await tools.await()
      let attribution: ReturnType<typeof installSourceAttribution> | undefined
      class Attributor {
        static inject = ['tools']
        constructor(ctx: Context) { attribution = installSourceAttribution(ctx, true) }
      }
      const attributor = root.plugin(Attributor)
      await attributor.await()
      class Registrar {
        static inject = ['tools']
        constructor(ctx: Context) { ctx.tools.register(fixtureTool('attributed_fixture')) }
      }
      const registrar = root.plugin(Registrar)
      try {
        await registrar.await()
        expect(attribution?.sourceOf('attributed_fixture')).toMatchObject({ kind: 'plugin', id: 'Registrar' })
      } finally {
        attribution?.dispose()
      }
    } finally {
      await tools.dispose()
      await prompt.dispose()
    }
  })
})
