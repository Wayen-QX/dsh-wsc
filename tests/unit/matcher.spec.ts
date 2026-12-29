import { afterEach, describe, expect, it, vi } from 'vitest'
import { keywordSearch, rerank, searchCatalog } from '../../src/matcher.ts'
import type { CatalogEntry, RerankMatcherConfig } from '../../src/types.ts'

const MATCHER: RerankMatcherConfig = { endpoint: 'https://example.test/rerank', apiKey: 'sk-test', model: 'reranker', topN: 5 }

const entries: CatalogEntry[] = [
  { name: 'git_status', description: 'shows git status', parameters: { type: 'object', properties: {} } },
  { name: 'web_search', description: 'searches the web', parameters: { type: 'object', properties: {} } },
  { name: 'send_mail', description: 'sends an email', parameters: { type: 'object', properties: {} }, source: { kind: 'plugin', id: 'fixture', confidence: 'verified' } },
]

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('rerank', () => {
  it('posts the rerank request and returns sorted hits', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ index: 2, relevance_score: 0.9 }, { index: 0, relevance_score: 0.4 }] }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const hits = await rerank(MATCHER, 'send an email', ['a', 'b', 'c'], 5000)
    expect(hits).toEqual([{ index: 2, score: 0.9 }, { index: 0, score: 0.4 }])

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(MATCHER.endpoint)
    expect(init.headers).toMatchObject({ authorization: 'Bearer sk-test' })
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(body).toMatchObject({ model: 'reranker', query: 'send an email', documents: ['a', 'b', 'c'], top_n: 5 })
  })

  it('returns empty hits for no documents', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect(await rerank(MATCHER, 'q', [], 5000)).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([401, 500])('returns a safe HTTP category without reading sensitive error bodies (%s)', async status => {
    const text = vi.fn(async () => 'sk-test Authorization: Bearer sk-test private-query https://private.invalid')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status, text }))
    const error = await rerank(MATCHER, 'private-query', ['a'], 5000).catch(error => error as Error)
    expect(error).toMatchObject({ code: 'matcher-http-error' })
    expect(String(error)).toContain(`HTTP ${status}`)
    for (const privateText of ['sk-test', 'private-query', 'Authorization', 'https://']) expect(String(error)).not.toContain(privateText)
    expect(text).not.toHaveBeenCalled()
  })

  it('classifies network errors without publishing message, cause, URL or stack', async () => {
    const error = new Error('sk-test https://private.invalid', { cause: new Error('private-query') })
    error.stack = 'Authorization: Bearer sk-test'
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error))
    const result = await rerank(MATCHER, 'q', ['a'], 5000).catch(error => error as Error)
    expect(result).toMatchObject({ code: 'matcher-network-error' })
    expect(String(result)).not.toMatch(/sk-test|private-query|https:|Authorization/)
  })

  it('classifies its own fetch timeout and clears its timer', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error('sk-test transport detail')), { once: true })
    })))
    const result = rerank(MATCHER, 'q', ['a'], 50).catch(error => error as Error)
    await vi.advanceTimersByTimeAsync(50)
    expect(await result).toMatchObject({ code: 'matcher-timeout' })
    expect(String(await result)).not.toContain('sk-test')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps timeout classification when response body reading is interrupted', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(async (_url, init: RequestInit) => ({ ok: true, json: () => new Promise((_resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error('sk-test body detail')), { once: true })
    }) })))
    const result = rerank(MATCHER, 'q', ['a'], 50).catch(error => error as Error)
    await vi.advanceTimersByTimeAsync(50)
    expect(await result).toMatchObject({ code: 'matcher-timeout' })
    expect(String(await result)).not.toContain('sk-test')
  })

  it('sanitizes JSON decoding failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => { throw new Error('sk-test private response') } }))
    const error = await rerank(MATCHER, 'q', ['a'], 5000).catch(error => error as Error)
    expect(error).toMatchObject({ code: 'matcher-invalid-response' })
    expect(String(error)).not.toContain('sk-test')
  })

  it.each([null, [], {}, { results: null }, { results: 'sk-test' }])('rejects invalid response structure safely (case %#)', async data => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => data }))
    const error = await rerank(MATCHER, 'q', ['a'], 5000).catch(error => error as Error)
    expect(error).toMatchObject({ code: 'matcher-invalid-response' })
    expect(String(error)).not.toContain('sk-test')
  })

  it('filters malformed result items and keeps finite score ordering', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [
      null, 'sk-test', { index: -1 }, { index: 0.5 }, { index: 1, relevance_score: 'sk-test' }, { index: 0, relevance_score: 1 },
    ] }) }))
    expect(await rerank(MATCHER, 'q', ['a', 'b'], 5000)).toEqual([{ index: 0, score: 1 }, { index: 1, score: 0 }])
  })

  it('drops hits with missing indexes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ relevance_score: 1 }] }),
    }))
    expect(await rerank(MATCHER, 'q', ['a'], 5000)).toEqual([])
  })
})

describe('searchCatalog', () => {
  it('maps ranked hits back onto catalog entries, capped at limit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ index: 2, relevance_score: 0.95 }, { index: 1, relevance_score: 0.8 }, { index: 0, relevance_score: 0.7 }] }),
    }))
    const matches = await searchCatalog(MATCHER, 'send mail', entries, 2, 5000)
    expect(matches).toHaveLength(2)
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0]![1]?.body))).toStrictEqual({
      model: 'reranker', query: 'send mail', top_n: 5,
      documents: ['git_status: shows git status', 'web_search: searches the web', 'send_mail: sends an email'],
    })
    for (const match of matches) expect(match).not.toHaveProperty('group')
    expect(matches[0]).toStrictEqual({ name: 'send_mail', description: 'sends an email', source: entries[2]!.source, score: 0.95 })
    expect(matches[1]).toMatchObject({ name: 'web_search', score: 0.8 })
  })

  it('returns [] for an empty catalog', async () => {
    expect(await searchCatalog(MATCHER, 'q', [], 5, 5000)).toEqual([])
  })
})

describe('keywordSearch', () => {
  it('keeps registration order for ties, including similar MCP names, and returns only search fields', () => {
    const rows = ['mcp__z__lookup', 'mcp__a__lookup', 'mcp__a__lookup_id'].map(name => ({ ...entries[2]!, name, description: 'ephemeris' }))
    expect(keywordSearch('ephemeris', rows, 2)).toStrictEqual(rows.slice(0, 2).map(({ name, description, source }) => ({ name, description, score: 1, source })))
    expect(keywordSearch('mcp__a__lookup', rows, 1)[0]?.name).toBe('mcp__a__lookup')
    expect(keywordSearch('fixture', rows, 2)).toEqual([])
  })

  it('ranks exact name matches above name substrings and descriptions', () => {
    const matches = keywordSearch('git_status', entries, 10)
    expect(matches[0]?.name).toBe('git_status')
    expect(matches[0]?.score).toBeGreaterThan(100)
  })

  it('matches name tokens and description tokens, capped at limit', () => {
    const matches = keywordSearch('send email', entries, 1)
    expect(matches).toHaveLength(1)
    expect(matches[0]?.name).toBe('send_mail')
  })

  it('returns no matches for unrelated queries', () => {
    expect(keywordSearch('zzz nothing here', entries, 10)).toEqual([])
  })

  it('returns [] for an empty catalog', () => {
    expect(keywordSearch('q', [], 5)).toEqual([])
  })
})
