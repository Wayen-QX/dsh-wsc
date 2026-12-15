import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'
import type { SkillRegistryLike } from '../../src/skill-inventory.ts'
import type { SkillManagementService } from '../../src/skill-service.ts'
import {
  createSkillEnvironment,
  serviceFor,
  skillDocument,
  writeFlatSkill,
  writeSkillDirectory,
  type SkillTestEnvironment,
} from './skill-test-utils.ts'

const environments: SkillTestEnvironment[] = []
afterEach(async () => {
  for (const env of environments.splice(0)) await env.cleanup()
})

async function envFor(): Promise<SkillTestEnvironment> {
  const env = await createSkillEnvironment()
  environments.push(env)
  return env
}

const emptyRegistry = (): SkillRegistryLike => ({ snapshot: async () => ({ skills: [], complete: true }) })
const signal = (): AbortSignal => new AbortController().signal

async function alphaRow(env: SkillTestEnvironment, service: SkillManagementService) {
  const catalog = await service.catalog(env.store, { signal: signal() })
  const row = catalog.rows.find(candidate => candidate.name === 'alpha')
  expect(row).toBeDefined()
  return row!
}

describe('skill file tree, read, and write', () => {
  it('lists files with node/depth bounds and hides symlinks that escape the skill directory', async () => {
    const env = await envFor()
    const outside = join(env.root, 'outside.txt')
    await writeFile(outside, 'secret')
    const skillDir = join(env.dshHome, 'skills', 'alpha')
    await mkdir(skillDir, { recursive: true })
    await writeFile(join(skillDir, 'SKILL.md'), skillDocument('alpha', 'alpha'))
    await symlink(outside, join(skillDir, 'escape.txt'))
    await symlink(join(env.root), join(skillDir, 'escape-dir'))
    await mkdir(join(skillDir, 'nested'))
    await writeFile(join(skillDir, 'nested', 'inside.txt'), 'ok')
    const service = serviceFor(env, { skills: () => emptyRegistry() })
    const row = await alphaRow(env, service)
    const tree = await service.files(env.store, row.key, signal())
    const names = tree.root.children?.map(child => child.name) ?? []
    expect(names).toContain('SKILL.md')
    expect(names).toContain('nested')
    expect(names).not.toContain('escape.txt')
    expect(names).not.toContain('escape-dir')
    await expect(service.read(env.store, row.key, 'escape.txt', signal())).rejects.toMatchObject({ code: 'skill-path-forbidden' })

    const deepDir = join(skillDir, 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7')
    await mkdir(deepDir, { recursive: true })
    await writeFile(join(deepDir, 'deep.txt'), 'deep')
    const deepTree = await service.files(env.store, row.key, signal())
    expect(deepTree.truncated).toBe(true)
  })

  it('truncates an oversized tree at the node limit', async () => {
    const env = await envFor()
    const skillDir = join(env.dshHome, 'skills', 'alpha')
    await mkdir(join(skillDir, 'many'), { recursive: true })
    await writeFile(join(skillDir, 'SKILL.md'), skillDocument('alpha', 'alpha'))
    await Promise.all(Array.from({ length: 2005 }, (_, index) => writeFile(join(skillDir, 'many', `f-${index}.txt`), 'x')))
    const service = serviceFor(env, { skills: () => emptyRegistry() })
    const row = await alphaRow(env, service)
    const tree = await service.files(env.store, row.key, signal())
    expect(tree.truncated).toBe(true)
    expect(tree.root.children?.[0]?.children?.length ?? 0).toBeLessThanOrEqual(2000)
  })

  it('rejects traversal and absolute paths, rejects oversized text, and returns metadata for binary files', async () => {
    const env = await envFor()
    const skillDir = await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha', 'alpha', {
      'large.txt': 'x'.repeat(1024 * 1024 + 1),
    })
    await writeFile(join(skillDir, 'binary.bin'), new Uint8Array([0, 1, 2, 3]))
    const service = serviceFor(env, { skills: () => emptyRegistry() })
    const row = await alphaRow(env, service)
    await expect(service.read(env.store, row.key, '../outside.txt', signal())).rejects.toMatchObject({ code: 'skill-path-forbidden' })
    await expect(service.read(env.store, row.key, '/etc/passwd', signal())).rejects.toMatchObject({ code: 'skill-path-forbidden' })
    await expect(service.read(env.store, row.key, 'large.txt', signal())).rejects.toMatchObject({ code: 'skill-too-large' })
    await expect(service.read(env.store, row.key, 'binary.bin', signal())).resolves.toMatchObject({ binary: true, size: 4 })
  })

  it('saves valid SKILL.md and refuses invalid YAML, invalid names, and read-only tiers', async () => {
    const env = await envFor()
    const skillDir = await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const systemDir = join(env.root, 'system-skill')
    await mkdir(systemDir, { recursive: true })
    await writeFile(join(systemDir, 'SKILL.md'), skillDocument('builtin', 'builtin'))
    const registry: SkillRegistryLike = {
      snapshot: async () => ({
        skills: [{
          name: 'builtin',
          description: 'builtin',
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'bundled',
          provider: 'filesystem',
          path: join(systemDir, 'SKILL.md'),
          resourceBase: { kind: 'directory' as const, path: systemDir },
        }],
        complete: true,
      }),
    }
    const service = serviceFor(env, { skills: () => registry })
    const row = await alphaRow(env, service)
    const valid = skillDocument('alpha', 'updated description')
    await service.write(env.store, row.key, 'SKILL.md', valid, signal())
    expect(await readFile(join(skillDir, 'SKILL.md'), 'utf8')).toBe(valid)
    await expect(service.write(env.store, row.key, 'SKILL.md', '---\nname: alpha\ndescription: bad: value\n---\n', signal()))
      .rejects.toMatchObject({ code: 'skill-document-invalid' })
    await expect(service.write(env.store, row.key, 'SKILL.md', skillDocument('Bad_Name', 'bad'), signal()))
      .rejects.toMatchObject({ code: 'skill-document-invalid' })
    expect(await readFile(join(skillDir, 'SKILL.md'), 'utf8')).toBe(valid)

    const catalog = await service.catalog(env.store, { signal: signal() })
    const builtin = catalog.rows.find(candidate => candidate.name === 'builtin')
    expect(builtin).toMatchObject({ tier: 'system', readOnly: true })
    await expect(service.write(env.store, builtin!.key, 'SKILL.md', skillDocument('builtin', 'changed'), signal()))
      .rejects.toMatchObject({ code: 'skill-read-only' })
  })
})

describe('zip import and export', () => {
  it('round-trips a directory skill with its files and allows exporting a read-only tier', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha', 'alpha', {
      'references/guide.md': 'guide',
      'scripts/run.sh': 'echo hi',
    })
    const systemDir = join(env.root, 'system-skill')
    await mkdir(systemDir, { recursive: true })
    await writeFile(join(systemDir, 'SKILL.md'), skillDocument('builtin', 'builtin'))
    const registry: SkillRegistryLike = {
      snapshot: async () => ({
        skills: [{
          name: 'builtin',
          description: 'builtin',
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'bundled',
          provider: 'filesystem',
          path: join(systemDir, 'SKILL.md'),
          resourceBase: { kind: 'directory' as const, path: systemDir },
        }],
        complete: true,
      }),
    }
    const service = serviceFor(env, { skills: () => registry })
    const row = await alphaRow(env, service)
    const exported = await service.exportSkill(env.store, row.key, signal())
    expect(exported.fileName).toBe('alpha.zip')
    const files = unzipSync(new Uint8Array(Buffer.from(exported.zipBase64, 'base64')))
    expect(Object.keys(files).sort()).toEqual(['alpha/SKILL.md', 'alpha/references/guide.md', 'alpha/scripts/run.sh'])
    expect(new TextDecoder().decode(files['alpha/references/guide.md'])).toBe('guide')

    const roundTrip = await service.importZip(exported.zipBase64, { tier: 'workspace', workspaceId: 'ws-a' }, signal())
    expect(roundTrip).toMatchObject({ imported: ['alpha'], skipped: [] })
    expect(await readFile(join(env.workspaceA.path, '.dsh', 'skills', 'alpha', 'SKILL.md'), 'utf8')).toContain('name: alpha')
    expect(await readFile(join(env.workspaceA.path, '.dsh', 'skills', 'alpha', 'references', 'guide.md'), 'utf8')).toBe('guide')

    const catalog = await service.catalog(env.store, { signal: signal() })
    const builtin = catalog.rows.find(candidate => candidate.name === 'builtin')
    const readOnlyExport = await service.exportSkill(env.store, builtin!.key, signal())
    expect(Object.keys(unzipSync(new Uint8Array(Buffer.from(readOnlyExport.zipBase64, 'base64'))))).toEqual(['builtin/SKILL.md'])
  })

  function zipPackage(entries: Record<string, string>): string {
    const zipped = zipSync(Object.fromEntries(Object.entries(entries).map(([path, content]) => [path, new TextEncoder().encode(content)])))
    return Buffer.from(zipped).toString('base64')
  }

  it('ignores zip entries inside .skill_disable', async () => {
    const env = await envFor()
    const service = serviceFor(env, { skills: () => emptyRegistry() })
    const imported = await service.importZip(zipPackage({
      'zeta/SKILL.md': skillDocument('zeta', 'zeta'),
      '.skill_disable/hidden/SKILL.md': skillDocument('hidden', 'hidden'),
    }), { tier: 'user' }, signal())
    expect(imported).toMatchObject({ target: 'user', imported: ['zeta'], skipped: [] })
    await expect(readFile(join(env.dshHome, 'skills', '.skill_disable', 'hidden', 'SKILL.md'))).rejects.toThrow()
  })

  it('imports valid skills, skips existing names, and rejects traversal, oversized archives, and invalid documents', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const service = serviceFor(env, { skills: () => emptyRegistry() })

    const valid = zipPackage({
      'beta/SKILL.md': skillDocument('beta', 'beta'),
      'beta/references/a.md': 'a',
    })
    const imported = await service.importZip(valid, { tier: 'user' }, signal())
    expect(imported).toMatchObject({ target: 'user', imported: ['beta'], skipped: [] })
    expect(await readFile(join(env.dshHome, 'skills', 'beta', 'references', 'a.md'), 'utf8')).toBe('a')

    const duplicate = await service.importZip(zipPackage({ 'alpha/SKILL.md': skillDocument('alpha', 'changed') }), { tier: 'user' }, signal())
    expect(duplicate).toMatchObject({ imported: [], skipped: ['alpha'] })
    expect(await readFile(join(env.dshHome, 'skills', 'alpha', 'SKILL.md'), 'utf8')).toContain('alpha description')

    await expect(service.importZip(zipPackage({ '../evil/SKILL.md': skillDocument('evil', 'evil') }), { tier: 'user' }, signal()))
      .rejects.toMatchObject({ code: 'skill-path-forbidden' })
    await expect(service.importZip(zipPackage({ 'bad/SKILL.md': skillDocument('Bad_Name', 'bad') }), { tier: 'user' }, signal()))
      .rejects.toMatchObject({ code: 'skill-document-invalid' })

    const huge = new Uint8Array(21 * 1024 * 1024)
    const hugeZip = zipSync({ 'huge/SKILL.md': huge })
    await expect(service.importZip(Buffer.from(hugeZip).toString('base64'), { tier: 'workspace', workspaceId: 'ws-a' }, signal()))
      .rejects.toMatchObject({ code: 'zip-too-large' })
  })

  it('imports into the workspace .dsh/skills root and rejects malformed archives', async () => {
    const env = await envFor()
    const service = serviceFor(env, { skills: () => emptyRegistry() })
    const imported = await service.importZip(zipPackage({ 'gamma/SKILL.md': skillDocument('gamma', 'gamma') }), { tier: 'workspace', workspaceId: 'ws-a' }, signal())
    expect(imported).toMatchObject({ target: 'workspace', workspaceId: 'ws-a', imported: ['gamma'], skipped: [] })
    expect(await readFile(join(env.workspaceA.path, '.dsh', 'skills', 'gamma', 'SKILL.md'), 'utf8')).toContain('name: gamma')
    await expect(service.importZip('not-base64!!!', { tier: 'user' }, signal())).rejects.toMatchObject({ code: 'zip-invalid' })
  })
})

describe('delete, toggle, and one-click import', () => {
  it('deletes writable and disabled skills but refuses system tiers', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    await writeSkillDirectory(join(env.dshHome, 'skills', '.skill_disable'), 'hidden', 'hidden')
    const systemDir = join(env.root, 'system-skill')
    await mkdir(systemDir, { recursive: true })
    await writeFile(join(systemDir, 'SKILL.md'), skillDocument('builtin', 'builtin'))
    const registry: SkillRegistryLike = {
      snapshot: async () => ({
        skills: [{
          name: 'builtin', description: 'builtin',
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'bundled', provider: 'filesystem',
          path: join(systemDir, 'SKILL.md'),
          resourceBase: { kind: 'directory' as const, path: systemDir },
        }],
        complete: true,
      }),
    }
    const service = serviceFor(env, { skills: () => registry })
    const catalog = await service.catalog(env.store, { signal: signal() })
    const alpha = catalog.rows.find(row => row.name === 'alpha')!
    const hidden = catalog.rows.find(row => row.name === 'hidden')!
    const builtin = catalog.rows.find(row => row.name === 'builtin')!
    expect(hidden.disabled).toBe(true)
    await expect(service.delete(env.store, builtin.key, signal())).rejects.toMatchObject({ code: 'skill-read-only' })
    await service.delete(env.store, hidden.key, signal())
    await expect(readFile(join(env.dshHome, 'skills', '.skill_disable', 'hidden', 'SKILL.md'))).rejects.toThrow()
    await service.delete(env.store, alpha.key, signal())
    await expect(readFile(join(env.dshHome, 'skills', 'alpha', 'SKILL.md'))).rejects.toThrow()
  })

  it('disables, enables, refuses collisions, and refuses read-only toggles', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const systemDir = join(env.root, 'system-skill')
    await mkdir(systemDir, { recursive: true })
    await writeFile(join(systemDir, 'SKILL.md'), skillDocument('builtin', 'builtin'))
    const registry: SkillRegistryLike = {
      snapshot: async () => ({
        skills: [{
          name: 'builtin', description: 'builtin',
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'bundled', provider: 'filesystem',
          path: join(systemDir, 'SKILL.md'),
          resourceBase: { kind: 'directory' as const, path: systemDir },
        }],
        complete: true,
      }),
    }
    const service = serviceFor(env, { skills: () => registry })
    const alpha = await alphaRow(env, service)
    await service.toggle(env.store, alpha.key, false, signal())
    expect(await readFile(join(env.dshHome, 'skills', '.skill_disable', 'alpha', 'SKILL.md'), 'utf8')).toContain('name: alpha')
    const disabledCatalog = await service.catalog(env.store, { signal: signal() })
    const disabled = disabledCatalog.rows.find(row => row.name === 'alpha')
    expect(disabled).toMatchObject({ disabled: true })
    await service.toggle(env.store, disabled!.key, true, signal())
    expect(await readFile(join(env.dshHome, 'skills', 'alpha', 'SKILL.md'), 'utf8')).toContain('name: alpha')

    const collisionDir = await writeSkillDirectory(join(env.dshHome, 'skills'), 'collision', 'visible-skill')
    expect(collisionDir).toContain('collision')
    await writeFile(join(env.dshHome, 'skills', 'collision', 'SKILL.md'), skillDocument('visible-skill', 'visible'))
    await writeSkillDirectory(join(env.dshHome, 'skills', '.skill_disable'), 'collision', 'hidden-skill')
    const collisionCatalog = await service.catalog(env.store, { signal: signal() })
    const hiddenCollision = collisionCatalog.rows.find(row => row.name === 'hidden-skill')!
    await expect(service.toggle(env.store, hiddenCollision.key, true, signal())).rejects.toMatchObject({ code: 'skill-exists' })
    const visibleCollision = collisionCatalog.rows.find(row => row.name === 'visible-skill')!
    await expect(service.toggle(env.store, visibleCollision.key, false, signal())).rejects.toMatchObject({ code: 'skill-exists' })

    const builtin = collisionCatalog.rows.find(row => row.name === 'builtin')!
    await expect(service.toggle(env.store, builtin.key, false, signal())).rejects.toMatchObject({ code: 'skill-read-only' })
  })

  it('copies user and other-workspace skills into the target workspace and refuses duplicates/system sources', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha', 'alpha', { 'references/a.md': 'a' })
    await writeFlatSkill(join(env.workspaceB.path, '.dsh', 'skills'), 'beta.md', 'beta')
    const systemDir = join(env.root, 'system-skill')
    await mkdir(systemDir, { recursive: true })
    await writeFile(join(systemDir, 'SKILL.md'), skillDocument('builtin', 'builtin'))
    const registry: SkillRegistryLike = {
      snapshot: async () => ({
        skills: [{
          name: 'builtin', description: 'builtin',
          invocation: { modelInvocable: true, userInvocable: true },
          source: 'bundled', provider: 'filesystem',
          path: join(systemDir, 'SKILL.md'),
          resourceBase: { kind: 'directory' as const, path: systemDir },
        }],
        complete: true,
      }),
    }
    const service = serviceFor(env, { skills: () => registry })
    const catalog = await service.catalog(env.store, { signal: signal() })
    const alpha = catalog.rows.find(row => row.name === 'alpha')!
    const beta = catalog.rows.find(row => row.name === 'beta')!
    const builtin = catalog.rows.find(row => row.name === 'builtin')!
    await expect(service.importIntoWorkspace(env.store, alpha.key, 'ws-a', signal()))
      .resolves.toMatchObject({ imported: ['alpha'] })
    expect(await readFile(join(env.workspaceA.path, '.dsh', 'skills', 'alpha', 'references', 'a.md'), 'utf8')).toBe('a')
    await expect(service.importIntoWorkspace(env.store, beta.key, 'ws-a', signal()))
      .resolves.toMatchObject({ imported: ['beta'] })
    expect(await readFile(join(env.workspaceA.path, '.dsh', 'skills', 'beta.md'), 'utf8')).toContain('name: beta')
    await expect(service.importIntoWorkspace(env.store, alpha.key, 'ws-a', signal()))
      .rejects.toMatchObject({ code: 'skill-exists' })
    await expect(service.importIntoWorkspace(env.store, builtin.key, 'ws-a', signal()))
      .rejects.toMatchObject({ code: 'skill-read-only' })
  })
})

describe('tag writes through the service', () => {
  it('adds and removes tags, reloads from storage, and rejects unknown skills and oversized lists', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const service = serviceFor(env, { skills: () => emptyRegistry() })
    const alpha = await alphaRow(env, service)
    await expect(service.setTags(env.store, alpha.key, ['one', 'two'], signal())).resolves.toMatchObject({ tags: ['one', 'two'] })
    await expect(service.setTags(env.store, alpha.key, ['one'], signal())).resolves.toMatchObject({ tags: ['one'] })
    const reloaded = await service.catalog(env.store, { signal: signal() })
    expect(reloaded.rows.find(row => row.key === alpha.key)?.tags).toEqual(['one'])
    await expect(service.setTags(env.store, 'user||user-dsh|filesystem|absent', ['x'], signal()))
      .rejects.toMatchObject({ code: 'unknown-skill' })
    await expect(service.setTags(env.store, alpha.key, Array.from({ length: 21 }, (_, index) => `t${index}`), signal()))
      .rejects.toMatchObject({ code: 'tags-invalid' })
    await expect(service.setTags(env.store, alpha.key, [''], signal())).resolves.toMatchObject({ tags: [] })
    expect(env.store.skillTags(alpha.key)).toEqual([])
  })
})
