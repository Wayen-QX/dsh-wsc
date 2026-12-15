import { Context, Service } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { installSessionCreateGuard } from '../../src/new-conversation-preset.ts'

interface FixtureRequest {
  readonly sessionId?: string
  readonly agentPreset?: string
}

class SessionControllerFixture extends Service {
  readonly calls: FixtureRequest[] = []

  constructor(ctx: Context) {
    super(ctx, 'sessionController')
  }

  async create(request: FixtureRequest): Promise<{ sessionId: string; agentPreset?: string; seen: number }> {
    this.calls.push(request)
    if (request.sessionId === 'reject') throw new Error('create failed')
    return {
      sessionId: request.sessionId ?? 'created',
      ...(request.agentPreset === undefined ? {} : { agentPreset: request.agentPreset }),
      seen: this.calls.length,
    }
  }
}

async function withFixture(run: (service: SessionControllerFixture, root: Context) => Promise<void>): Promise<void> {
  const root = new Context()
  const fiber = root.plugin(SessionControllerFixture)
  try {
    await fiber.await()
    await run(root.get('sessionController') as SessionControllerFixture, root)
  } finally {
    await fiber.dispose()
  }
}

const originalOf = (service: object): object => {
  const original: unknown = Reflect.get(service, Symbol.for('cordis.original'))
  return original !== null && (typeof original === 'object' || typeof original === 'function')
    ? original as object
    : service
}

describe('installSessionCreateGuard', () => {
  it('wraps create through a real Cordis service view and restores the prototype method', async () => {
    await withFixture(async (service) => {
      const original = originalOf(service)
      const after = vi.fn(async () => undefined)
      expect(Object.hasOwn(original, 'create')).toBe(false)

      const handle = installSessionCreateGuard(service, { afterCreate: after })
      expect(handle.installed).toBe(true)
      expect(Object.hasOwn(original, 'create')).toBe(true)

      const first = await service.create({ sessionId: 'first', agentPreset: 'standard' })
      expect(first).toEqual({ sessionId: 'first', agentPreset: 'standard', seen: 1 })
      expect(after).toHaveBeenCalledWith(
        { sessionId: 'first', agentPreset: 'standard' },
        { sessionId: 'first', agentPreset: 'standard', seen: 1 },
      )

      const second = await service.create({ sessionId: 'second' })
      expect(second.seen).toBe(2)
      expect(after).toHaveBeenCalledTimes(2)

      handle.dispose()
      expect(Object.hasOwn(original, 'create')).toBe(false)
      const third = await service.create({ sessionId: 'third' })
      expect(third.seen).toBe(3)
      expect(after).toHaveBeenCalledTimes(2)
    })
  })

  it('preserves the original rejection and skips the post-create callback', async () => {
    await withFixture(async (service) => {
      const after = vi.fn(async () => undefined)
      const handle = installSessionCreateGuard(service, { afterCreate: after })
      try {
        await expect(service.create({ sessionId: 'reject' })).rejects.toThrow('create failed')
        expect(after).not.toHaveBeenCalled()
      } finally {
        handle.dispose()
      }
    })
  })

  it('does not block the create result when the post-create callback fails', async () => {
    await withFixture(async (service) => {
      const after = vi.fn(async () => { throw new Error('guard failed') })
      const onError = vi.fn()
      const handle = installSessionCreateGuard(service, { afterCreate: after, onError })
      try {
        const result = await service.create({ sessionId: 'survives' })
        expect(result).toMatchObject({ sessionId: 'survives' })
        expect(after).toHaveBeenCalledTimes(1)
        expect(onError).toHaveBeenCalledWith(expect.any(Error))
      } finally {
        handle.dispose()
      }
    })
  })

  it('reports unavailable services and services without a create method', () => {
    const after = vi.fn(async () => undefined)
    const unavailable = installSessionCreateGuard(undefined, { afterCreate: after })
    expect(unavailable.installed).toBe(false)
    expect(unavailable.reason).toContain('service is unavailable')
    unavailable.dispose()

    const missingMethod = installSessionCreateGuard({}, { afterCreate: after })
    expect(missingMethod.installed).toBe(false)
    expect(missingMethod.reason).toContain('no callable create method')
    missingMethod.dispose()
  })
})
