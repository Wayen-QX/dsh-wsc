import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isSupportedDshVersion, isSupportedNodeVersion, SUPPORTED_DSH_RANGE, SUPPORTED_NODE_RANGE } from '../../src/host-compatibility.ts'

interface Manifest {
  version?: string
  engines?: { node?: string; dsh?: string }
  peerDependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  dependencies?: Record<string, string>
}

const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as Manifest
const allDependencies = { ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.devDependencies }

function dshDependencies(section: Record<string, string> | undefined): [string, string][] {
  return Object.entries(section ?? {}).filter(([name]) => name.startsWith('@deepseek-ai/dsh-'))
}

describe('declared host line and runtime baseline', () => {
  it('accepts DSH 0.3.0-rc.1 through 0.3.0-rc.3', () => {
    expect(SUPPORTED_DSH_RANGE).toBe('>=0.3.0-rc.1 <=0.3.0-rc.3')
    expect(manifest.engines?.dsh).toBe(SUPPORTED_DSH_RANGE)
    for (const version of ['0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3']) {
      expect(isSupportedDshVersion(version), version).toBe(true)
    }
    for (const version of ['0.2.2-rc.5', '0.3.0-alpha.1', '0.3.0-rc.0', '0.3.0-rc.4', '0.3.0', '0.3.1', '0.4.0', 'not-a-version']) {
      expect(isSupportedDshVersion(version), version).toBe(false)
    }
  })

  it('declares and accepts the Node runtime line', () => {
    expect(manifest.engines?.node).toBe(SUPPORTED_NODE_RANGE)
    expect(manifest.engines?.node).toBe('^24.22.3 || >=26.13.1')
    for (const version of ['v24.22.3', '24.22.4', '26.13.1', '26.14.0', '27.0.0']) {
      expect(isSupportedNodeVersion(version), version).toBe(true)
    }
    for (const version of ['24.22.2', '24.9.0', '25.0.0', '26.13.0', '23.0.0', 'not-a-version']) {
      expect(isSupportedNodeVersion(version), version).toBe(false)
    }
  })

  it('uses the renamed tool-registry packages and the scope dependency', () => {
    for (const [name, range] of dshDependencies(manifest.peerDependencies)) {
      expect(range, name).toBe(SUPPORTED_DSH_RANGE)
    }
    for (const [name, range] of dshDependencies(manifest.dependencies)) {
      expect(range, name).toBe(SUPPORTED_DSH_RANGE)
    }
    for (const [name, range] of dshDependencies(manifest.devDependencies)) {
      expect(range, name).toBe('0.3.0-rc.3')
    }
    expect(manifest.peerDependencies?.['@deepseek-ai/dsh-scope']).toBe(SUPPORTED_DSH_RANGE)
    expect(manifest.peerDependencies?.['@deepseek-ai/dsh-tool-registry-ptc']).toBe(SUPPORTED_DSH_RANGE)
    expect(manifest.devDependencies?.['@deepseek-ai/dsh-tool-registry-native']).toBe('0.3.0-rc.3')
    for (const name of Object.keys(allDependencies)) {
      expect(name, name).not.toContain('tool-executor')
    }
    expect(manifest.version).toBe('0.2.0')
  })
})
