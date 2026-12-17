import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import * as wsc from '../../src/index.ts'

describe('DSH compatibility guard', () => {
  it('rejects a host without the 0.3 tool registry API', async () => {
    const ctx = { tools: { get: () => undefined }, logger: { warn: () => undefined } } as unknown as Context
    await expect(wsc.apply(ctx, wsc.Config({} as never))).rejects.toThrow('requires the DSH 0.3 tool registry API')
  })

  it('keeps internal documentation out of the published file set and declares Node and DSH', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
      files?: string[]
      engines?: { node?: string; dsh?: string }
    }
    expect(manifest.files).not.toContain('docs')
    expect(manifest.engines?.node).toBe('^24.22.3 || >=26.13.1')
    expect(manifest.engines?.dsh).toBe('>=0.3.0-rc.1 <=0.3.0-rc.3')
  })

  it('ships nativeOnDemand enabled in the bundle defaults', () => {
    const patch = parse(readFileSync(new URL('../../cordis.patch.yml', import.meta.url), 'utf8')) as {
      insert?: { id: string; config: { nativeOnDemand?: boolean; strictPtcOnDemand?: string; enabled?: string } }[]
    }[]
    const row = patch.flatMap(entry => entry.insert ?? []).find(entry => entry.id === 'dsh-wsc')
    expect(row?.config.nativeOnDemand).toBe(true)
    expect(row?.config.strictPtcOnDemand).toBe('auto')
    expect(row?.config.enabled).toBe('on')
  })
})
