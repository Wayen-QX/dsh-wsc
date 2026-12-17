import { describe, expect, it, vi } from 'vitest'
import { readWscSessionState } from '../../src/session-state.ts'

interface HeaderEvent {
  readonly type: string
  readonly seq: number
  readonly data?: { readonly header?: { readonly tools?: { readonly name: string }[] } }
}

function fixture() {
  const sessions = new Map<string, HeaderEvent[]>()
  const live = new Map<string, { session: { id: string } }>()
  const warm = new Map<string, string[]>()
  const readSession = vi.fn(async (id: string) => {
    const events = sessions.get(id)
    if (!events) throw Object.assign(new Error('not found'), { code: 'SESSION_QUERY_SESSION_NOT_FOUND' })
    return { session: { id }, events }
  })
  const services = { get: (name: string): unknown => name === 'sessionQuery' ? { readSession } : name === 'agents' ? { get: (id: string) => live.get(id) } : undefined }
  const observe = (id: string) => readWscSessionState(services, agent => warm.get(agent.session.id) ?? [], id, new AbortController().signal)
  return { sessions, live, warm, observe, readSession }
}

const header = (seq: number, tools: string[]): HeaderEvent => ({
  type: 'request/header', seq, data: { header: { tools: tools.map(name => ({ name })) } },
})

describe('read-only Session tool evidence', () => {
  it('separates the last durable direct request from per-Session warm state', async () => {
    const { sessions, live, warm, observe } = fixture()
    sessions.set('a', [{ type: 'turn/start', seq: 0 }, header(1, ['run_code']), { type: 'turn/end', seq: 2 }])
    sessions.set('b', [{ type: 'turn/start', seq: 0 }, header(1, ['run_code'])])
    live.set('a', { session: { id: 'a' } })
    live.set('b', { session: { id: 'b' } })
    warm.set('a', ['fixture_tool'])
    expect(await observe('a')).toEqual({ sessionId: 'a', request: { status: 'observed', directNames: ['run_code'], asOfSeq: 3 }, warm: { status: 'observed', names: ['fixture_tool'] }, sdk: { status: 'unavailable' } })
    expect((await observe('b'))?.warm).toEqual({ status: 'observed', names: [] })
  })

  it('marks a cold Session warm set unavailable even when the last request survives', async () => {
    const { sessions, observe } = fixture()
    sessions.set('restored', [header(0, ['run_code']), { type: 'turn/end', seq: 1 }])
    expect(await observe('restored')).toMatchObject({ request: { status: 'observed', directNames: ['run_code'] }, warm: { status: 'unavailable', names: [] }, sdk: { status: 'unavailable' } })
  })

  it('distinguishes a live Session without a request from an unknown Session', async () => {
    const { sessions, live, observe } = fixture()
    sessions.set('new', [])
    live.set('new', { session: { id: 'new' } })
    expect(await observe('new')).toMatchObject({ request: { status: 'not-sent', directNames: [], asOfSeq: 0 }, warm: { status: 'observed', names: [] } })
    expect(await observe('missing')).toBeUndefined()
  })

  it('propagates failures other than not-found without inventing an empty Session', async () => {
    const query = { readSession: vi.fn().mockRejectedValue(Object.assign(new Error('corrupt'), { code: 'SESSION_QUERY_CORRUPT_SESSION' })) }
    await expect(readWscSessionState({ get: () => query }, () => [], 'bad', new AbortController().signal)).rejects.toThrow('corrupt')
    await expect(readWscSessionState({ get: () => undefined }, () => [], 'bad', new AbortController().signal)).rejects.toThrow('unavailable')
  })
})
