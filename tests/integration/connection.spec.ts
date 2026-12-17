import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { expect, it, vi } from 'vitest'
import * as wsc from '../../src/index.ts'
import { createMemoryWorkspaceConfigDomain } from '../../src/config-store.ts'
import { wscRpcPath } from '../../src/gateway.ts'
import { readWscBundle } from './wsc-bundle.ts'

// Intentionally use the installed DSH Connection, not a local copy of its
// dispatcher. No listening socket or real profile/authentication is touched.
const install = process.env.DSH_INSTALL_DIR
const credential = 'fixture-only'
const tool = 'wsc_fixture_tool'

type Admission = { rejection: number } | { peer: object }
interface Connection {
  admit(request: Request): Admission
  createSharedFetchHandler(channel: '/api'): {
    fetch(request: Request, peer: object): Promise<Response>
  }
}

it.skipIf(!install)('keeps the installed bundle RPC in coexistence without registering duplicate bridges', async () => {
  const bundle = await readWscBundle(install!)
  const resolve = createRequire(join(install!, 'package.json')).resolve
  const entry = resolve('@deepseek-ai/dsh-client-connection')
  const { HostConnectionService } = await import(pathToFileURL(entry).href) as {
    HostConnectionService: new (ctx: Context, hosts: readonly string[], auth: object) => Connection
  }
  const root = new Context()
  const domain = createMemoryWorkspaceConfigDomain()
  const close = vi.spyOn(domain, 'close')
  const open = vi.fn(async () => {
    if (open.mock.calls.length > 1) throw new Error('test domain is already open')
    return domain
  })
  const services = root.plugin(ctx => {
    ctx.provide('storageDomain', { open } as never)
    ctx.provide('tools', {
      get: (name: string) => name === 'tool_search' ? {} : undefined,
      getAll: () => [{ name: tool, description: 'Fixture tool' }],
    } as never)
    ctx.provide('skills', { list: async () => [] } as never)
    ctx.provide('sessionQuery', {
      readSession: async (id: string) => {
        if (id !== 'live-session' && id !== 'cold-session') throw Object.assign(new Error('missing'), { code: 'SESSION_QUERY_SESSION_NOT_FOUND' })
        return { events: [
          { type: 'request/header', seq: 0, data: { header: { tools: [{ name: 'run_code' }] } } },
          { type: 'turn/start', seq: 1 }, { type: 'turn/end', seq: 2 }, { type: 'turn/start', seq: 3 }, { type: 'turn/end', seq: 4 },
        ] }
      },
    } as never)
    ctx.provide('agents', { get: (id: string) => id === 'live-session' ? { session: { id } } : undefined } as never)
  })
  let connection!: Connection
  const transport = root.plugin(ctx => {
    connection = new HostConnectionService(ctx, [], {
      isAuthenticated: (request: Request) => request.headers.get('authorization') === credential,
      authenticateApi: () => undefined,
    })
  })
  const plugin = root.plugin(wsc, bundle.config)
  try {
    await plugin.await()
    const dispatch = connection.createSharedFetchHandler('/api')
    const rpc = async (payload: unknown, origin = 'http://127.0.0.1:3080', authorized = true) => {
      const request = new Request(`http://127.0.0.1:3080${wscRpcPath}`, {
        method: 'POST',
        headers: {
          host: '127.0.0.1:3080', origin, 'content-type': 'application/json',
          ...(authorized ? { authorization: credential } : {}),
        },
        body: JSON.stringify(payload),
      })
      const admission = connection.admit(request)
      return 'rejection' in admission ? new Response(null, { status: admission.rejection }) : dispatch.fetch(request, admission.peer)
    }
    const read = { method: 'snapshot' }
    expect((await rpc(read, undefined, false)).status).toBe(401)
    expect((await rpc(read, 'https://foreign.invalid')).status).toBe(403)
    await expect.poll(async () => (await rpc(read)).status).toBe(200)
    expect(await (await rpc(read)).json()).toMatchObject({ ok: true, value: { profile: { revision: 0 }, tools: [{ name: tool, exposure: 'on-demand' }] } })
    const sessionRead = { method: 'snapshot', sessionId: 'live-session' }
    expect((await rpc(sessionRead, undefined, false)).status).toBe(401)
    expect((await rpc(sessionRead, 'https://foreign.invalid')).status).toBe(403)
    expect(await (await rpc(sessionRead)).json()).toMatchObject({ ok: true, value: { session: {
      sessionId: 'live-session', request: { status: 'observed', directNames: ['run_code'], asOfSeq: 5 },
      warm: { status: 'observed', names: [] }, sdk: { status: 'unavailable' },
    } } })
    expect(await (await rpc({ method: 'snapshot', sessionId: 'cold-session' })).json()).toMatchObject({ value: { session: { warm: { status: 'unavailable', names: [] } } } })
    expect(await (await rpc({ method: 'snapshot', sessionId: 'missing' })).json()).toEqual({ ok: false, code: 'session-not-found' })
    expect((await rpc({ method: 'setToolPolicy', name: tool, exposure: 'resident', revision: 0 })).status).toBe(200)
    expect(domain.global.get().tools[tool]).toBe('resident')
    expect(await (await rpc(read)).json()).toMatchObject({ value: { profile: { revision: 1 }, tools: [{ name: tool, exposure: 'resident' }] } })
    expect((await rpc({ method: 'resetToolPolicy', name: tool, revision: 0 })).status).toBe(409)
    expect((await rpc({ method: 'resetToolPolicy', name: tool, revision: 1 })).status).toBe(200)
    expect(domain.global.get().tools[tool]).toBeUndefined()
    const batch = { method: 'setSourceToolPolicy', sourceBlockId: 'unknown', names: [tool], exposure: 'resident', revision: 2 }
    expect((await rpc(batch, undefined, false)).status).toBe(401)
    expect((await rpc(batch, 'https://foreign.invalid')).status).toBe(403)
    expect(domain.global.get().revision).toBe(2)
    expect(await (await rpc(batch)).json()).toEqual({ ok: true, revision: 3, changedCount: 1 })
    expect(await (await rpc(read)).json()).toMatchObject({
      ok: true, value: { profile: { revision: 3 }, sourceBlocks: [{ id: 'unknown', names: [tool], exposure: 'resident' }] },
    })
    expect(await (await rpc({ ...batch, revision: 3, exposure: 'on-demand' })).json()).toEqual({ ok: true, revision: 4, changedCount: 1 })
    expect(domain.global.get()).toMatchObject({ revision: 4, tools: {} })
    expect(open).toHaveBeenCalledTimes(1)
    await plugin.dispose()
    expect((await rpc(read)).status).toBe(404)
    expect(close).toHaveBeenCalledTimes(1)
  } finally {
    await plugin.dispose()
    await transport.dispose()
    await services.dispose()
  }
})
