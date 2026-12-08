import { describe, expect, it, vi } from 'vitest'
import { readWscSessionState } from '../../src/session-state.ts'

function fixture() {
  const sessions = new Map<string, { seq: number; requestHeader(): { tools: { name: string }[] } | undefined }>()
  const live = new Map<string, { session: { id: string } }>()
  const warm = new Map<string, string[]>()
  const inspectSession = vi.fn(async (id: string, read: (session: unknown) => unknown) => {
    const session = sessions.get(id)
    if (!session) throw Object.assign(new Error('not found'), { code: 'SESSION_QUERY_SESSION_NOT_FOUND' })
    return read(session)
  })
  const services = { get: (name: string): unknown => name === 'sessionQuery' ? { inspectSession } : name === 'agents' ? { get: (id: string) => live.get(id) } : undefined }
  const observe = (id: string) => readWscSessionState(services, agent => warm.get(agent.session.id) ?? [], id, new AbortController().signal)
  return { sessions, live, warm, observe, inspectSession }
}

describe('read-only Session tool evidence', () => {
  it('separates last durable direct request from per-Session warm state', async () => {
    const { sessions, live, warm, observe } = fixture()
    sessions.set('a', { seq: 7, requestHeader: () => ({ tools: [{ name: 'run_code' }] }) })
    sessions.set('b', { seq: 3, requestHeader: () => ({ tools: [{ name: 'run_code' }] }) })
    live.set('a', { session: { id: 'a' } })
    live.set('b', { session: { id: 'b' } })
    warm.set('a', ['fixture_tool'])
    expect(await observe('a')).toEqual({ sessionId: 'a', request: { status: 'observed', directNames: ['run_code'], asOfSeq: 7 }, warm: { status: 'observed', names: ['fixture_tool'] }, sdk: { status: 'unavailable' } })
    expect((await observe('b'))?.warm).toEqual({ status: 'observed', names: [] })
  })

  it('marks a cold Session warm set unavailable even when the last request survives', async () => {
    const { sessions, observe } = fixture()
    sessions.set('restored', { seq: 17, requestHeader: () => ({ tools: [{ name: 'run_code' }] }) })
    expect(await observe('restored')).toMatchObject({ request: { status: 'observed', directNames: ['run_code'] }, warm: { status: 'unavailable', names: [] }, sdk: { status: 'unavailable' } })
  })

  it('distinguishes a live Session without a request from an unknown Session', async () => {
    const { sessions, live, observe } = fixture()
    sessions.set('new', { seq: 0, requestHeader: () => undefined })
    live.set('new', { session: { id: 'new' } })
    expect(await observe('new')).toMatchObject({ request: { status: 'not-sent', directNames: [] }, warm: { status: 'observed', names: [] } })
    expect(await observe('missing')).toBeUndefined()
  })

  it('propagates failures other than not-found without inventing an empty Session', async () => {
    const query = { inspectSession: vi.fn().mockRejectedValue(Object.assign(new Error('corrupt'), { code: 'SESSION_QUERY_CORRUPT_SESSION' })) }
    await expect(readWscSessionState({ get: () => query }, () => [], 'bad', new AbortController().signal)).rejects.toThrow('corrupt')
    await expect(readWscSessionState({ get: () => undefined }, () => [], 'bad', new AbortController().signal)).rejects.toThrow('unavailable')
  })
})
