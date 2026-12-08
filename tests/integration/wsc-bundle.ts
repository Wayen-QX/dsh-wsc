import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ToolSearchConfig } from '../../src/types.ts'

/** Read the delivered package and Loader patch, not a hand-written test config. */
export async function readWscBundle(install: string, packageDir?: string) {
  const root = packageDir ? pathToFileURL(resolve(packageDir) + sep) : new URL('../../', import.meta.url)
  const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8')) as {
    name: string
    exports: { '.': { default: string } }
    dsh: { bundle: { patch: string } }
    dependencies?: Record<string, string>
    peerDependencies?: Record<string, string>
  }
  if (manifest.dependencies?.['dsh-tool-search'] || manifest.peerDependencies?.['dsh-tool-search']) {
    throw new Error('WSC must not require dsh-tool-search')
  }
  const { load } = createRequire(join(install, 'package.json'))('js-yaml') as { load(text: string): unknown }
  const patches = load(await readFile(new URL(manifest.dsh.bundle.patch, root), 'utf8')) as {
    insert?: { id: string; name: string; config: ToolSearchConfig }[]
  }[]
  const row = patches.flatMap(patch => patch.insert ?? []).find(entry => entry.id === 'dsh-wsc' && entry.name === manifest.name)
  if (!row) throw new Error('Bundle patch does not insert the WSC Host row')
  return { config: row.config, entry: new URL(manifest.exports['.'].default, root), root }
}
