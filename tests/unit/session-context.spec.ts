import { describe, expect, it, vi } from 'vitest'
import { readSkillSessionContext } from '../../src/session-state.ts'

describe('skill Session context observation', () => {
  it('reads cwd and Agent Preset from the observed header and releases the lease', async () => {
    const dispose = vi.fn()
    const observeSession = vi.fn(async () => ({
      header: { cwd: '/fixture/project', agentPreset: 'fixture-preset' },
      [Symbol.dispose]: dispose,
    }))
    const signal = new AbortController().signal
    await expect(readSkillSessionContext({ observeSession }, 'fixture-session', signal))
      .resolves.toEqual({ cwd: '/fixture/project', agentPreset: 'fixture-preset' })
    expect(observeSession).toHaveBeenCalledWith('fixture-session', { projectionMode: 'none', signal })
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('releases the lease even when reading the header fails', async () => {
    const dispose = vi.fn()
    const observeSession = vi.fn(async () => ({
      get header(): never { throw new Error('fixture header failure') },
      [Symbol.dispose]: dispose,
    }))
    await expect(readSkillSessionContext({ observeSession }, 'fixture-session', new AbortController().signal))
      .rejects.toThrow('fixture header failure')
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('maps a missing Session to undefined and propagates unrelated failures', async () => {
    const missing = { observeSession: vi.fn().mockRejectedValue(Object.assign(new Error('missing'), { code: 'SESSION_QUERY_SESSION_NOT_FOUND' })) }
    await expect(readSkillSessionContext(missing, 'missing', new AbortController().signal)).resolves.toBeUndefined()
    const corrupt = { observeSession: vi.fn().mockRejectedValue(Object.assign(new Error('corrupt'), { code: 'SESSION_QUERY_CORRUPT_SESSION' })) }
    await expect(readSkillSessionContext(corrupt, 'bad', new AbortController().signal)).rejects.toThrow('corrupt')
    await expect(readSkillSessionContext(undefined, 'bad', new AbortController().signal)).resolves.toBeUndefined()
  })
})
