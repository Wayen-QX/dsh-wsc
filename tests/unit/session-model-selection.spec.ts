import { Context, Service } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { installSessionModelSelectionGuard } from '../../src/session-model-selection.ts'

interface ModelSelection {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

class SessionControllerFixture extends Service {
  constructor(ctx: Context) {
    super(ctx, 'sessionController')
  }

  async selectModel(request: ModelSelection & { readonly sessionId: string }): Promise<{ selected: ModelSelection }> {
    if (request.sessionId === 'reject') throw new Error('model unavailable')
    await Promise.resolve()
    const { sessionId: _sessionId, ...selected } = request
    const defaults = this.ctx.get('agentDefaultModel') as AgentDefaultModelFixture
    defaults.recordSelected(selected)
    void defaults.saveSelection(selected)
    return { selected }
  }
}

class AgentDefaultModelFixture extends Service {
  readonly saved: ModelSelection[] = []

  constructor(ctx: Context) {
    super(ctx, 'agentDefaultModel')
  }

  recordSelected(selection: ModelSelection): void {
    this.saved.push({ ...selection, provider: `selected:${selection.provider}` })
  }

  async saveSelection(selection: ModelSelection): Promise<void> {
    // Delayed to mimic background profile persistence.
    await Promise.resolve()
    this.saved.push({ ...selection, provider: `saved:${selection.provider}` })
  }
}

async function withFixture(run: (
  controller: SessionControllerFixture,
  defaults: AgentDefaultModelFixture,
  root: Context,
) => Promise<void>): Promise<void> {
  const root = new Context()
  const controllerFiber = root.plugin(SessionControllerFixture)
  const defaultsFiber = root.plugin(AgentDefaultModelFixture)
  try {
    await Promise.all([controllerFiber.await(), defaultsFiber.await()])
    await run(
      root.get('sessionController') as SessionControllerFixture,
      root.get('agentDefaultModel') as AgentDefaultModelFixture,
      root,
    )
  } finally {
    await controllerFiber.dispose()
    await defaultsFiber.dispose()
  }
}

const selection: ModelSelection = { provider: 'fixture', model: 'model-a', reasoningEffort: 'high' }

describe('installSessionModelSelectionGuard', () => {
  it('suppresses the background default save from session model selection only', async () => {
    await withFixture(async (controller, defaults) => {
      const handle = installSessionModelSelectionGuard(
        controller,
        defaults,
      )
      try {
        expect(handle.installed).toBe(true)
        const result = await controller.selectModel({ sessionId: 'session-a', ...selection })
        expect(result).toEqual({ selected: selection })
        expect(defaults.saved).toEqual([{ ...selection, provider: 'selected:fixture' }])

        await defaults.saveSelection({ provider: 'settings', model: 'model-b' })
        expect(defaults.saved).toEqual([
          { ...selection, provider: 'selected:fixture' },
          { provider: 'saved:settings', model: 'model-b' },
        ])
      } finally {
        handle.dispose()
      }
    })
  })

  it('does not suppress concurrent direct default saves', async () => {
    await withFixture(async (controller, defaults) => {
      const handle = installSessionModelSelectionGuard(
        controller,
        defaults,
      )
      try {
        const sessionSelect = controller.selectModel({ sessionId: 'session-a', ...selection })
        const directSave = defaults.saveSelection({ provider: 'settings', model: 'model-b' })
        await Promise.all([sessionSelect, directSave])
        expect(defaults.saved).toEqual([
          { ...selection, provider: 'selected:fixture' },
          { provider: 'saved:settings', model: 'model-b' },
        ])
      } finally {
        handle.dispose()
      }
    })
  })

  it('preserves rejections and restores the original methods on dispose', async () => {
    await withFixture(async (controller, defaults) => {
      const handle = installSessionModelSelectionGuard(controller, defaults)
      try {
        await expect(controller.selectModel({ sessionId: 'reject', ...selection })).rejects.toThrow('model unavailable')
      } finally {
        handle.dispose()
      }
      handle.dispose()
      await controller.selectModel({ sessionId: 'session-a', ...selection })
      expect(defaults.saved.map(row => row.provider)).toEqual(['selected:fixture', 'saved:fixture'])
    })
  })

  it('reports unavailable services and missing methods without throwing', () => {
    expect(installSessionModelSelectionGuard(undefined, {}).reason).toContain('sessionController')
    expect(installSessionModelSelectionGuard({}, {}).reason).toContain('selectModel')
    expect(installSessionModelSelectionGuard({ selectModel: async () => undefined }, {}).reason)
      .toContain('saveSelection')
    expect(installSessionModelSelectionGuard({}, { saveSelection: async () => undefined }).reason)
      .toContain('selectModel')
  })
})
