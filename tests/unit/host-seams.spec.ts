import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const currentFile = fileURLToPath(import.meta.url)

function filesUnder(directory: string): string[] {
  const result: string[] = []
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) result.push(...filesUnder(path))
    else if (path.endsWith('.ts') || path.endsWith('.js')) result.push(path)
  }
  return result
}

describe('DSH 0.3 host seams', () => {
  it('no longer ships a WSC-owned PTC SDK renderer or assembly-table helper', () => {
    expect(existsSync(join(repoRoot, 'src/sdk.ts'))).toBe(false)
    expect(existsSync(join(repoRoot, 'src/ptc.ts'))).toBe(false)
  })

  it('does not reference removed 0.2.2 APIs or executor package names in source or tests', () => {
    const banned = [
      /tools\s*\.\s*definitions\s*\(/,
      /tools\s*\.\s*schemas\s*\(/,
      /\binspectSession\s*\(/,
      /\bResolvedToolSet\b/,
      /\.\s*toolSet\b/,
      /\bapplySdkSection\b/,
      /\bsdkSchemas\b/,
      /\bloadSdkRenderers\b/,
      /dsh-tool-executor-/,
      /from\s+['"][^'"]*\/sdk\.ts['"]/,
      /from\s+['"][^'"]*\/ptc\.ts['"]/,
    ]
    const failures: string[] = []
    for (const file of [...filesUnder(join(repoRoot, 'src')), ...filesUnder(join(repoRoot, 'tests'))]) {
      if (file === currentFile) continue
      const text = readFileSync(file, 'utf8')
      for (const pattern of banned) {
        if (pattern.test(text)) failures.push(`${file}: ${pattern}`)
      }
    }
    expect(failures).toEqual([])
  })
})
