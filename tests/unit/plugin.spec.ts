import { readFileSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import * as wsc from '../../src/index.ts'

describe('DSH compatibility guard', () => {
  it('fails clearly when the supported tool catalog API is absent', () => {
    const ctx = { tools: { get: () => undefined } } as unknown as Context
    expect(() => wsc.apply(ctx, wsc.Config({} as never))).toThrow('requires the DSH 0.2.2-rc.5 tool catalog API')
  })

  it('keeps internal documentation out of the published file set and declares Node', () => {
    const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
      files?: string[]
      engines?: { node?: string }
    }
    expect(manifest.files).not.toContain('docs')
    expect(manifest.engines?.node).toBe('>=24.9.0')
  })
})
