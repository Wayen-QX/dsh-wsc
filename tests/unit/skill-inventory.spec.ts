import { chmod, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { SkillRegistryLike, SkillSummaryLike } from '../../src/skill-inventory.ts'
import {
  createSkillEnvironment,
  serviceFor,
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

function summary(overrides: Partial<SkillSummaryLike> & { name: string }): SkillSummaryLike {
  return {
    description: `${overrides.name} description`,
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'custom',
    provider: 'filesystem',
    ...overrides,
  }
}

function emptyRegistry(): SkillRegistryLike {
  return { snapshot: async () => ({ skills: [], complete: true }) }
}

describe('skill inventory scanning', () => {
  it('covers user roots, every workspace root, flat/directory skills, and hidden .skill_disable entries', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    await writeFlatSkill(join(env.dshHome, 'skills'), 'flat-one.md', 'flat-one')
    await writeSkillDirectory(join(env.dshHome, 'skills', '.skill_disable'), 'hidden-alpha', 'hidden-alpha')
    await writeFlatSkill(join(env.dshHome, 'skills', '.skill_disable'), 'hidden-flat.md', 'hidden-flat')
    await writeFlatSkill(join(env.agentsHome, 'skills'), 'beta.md', 'beta')
    await writeSkillDirectory(join(env.workspaceA.path, '.dsh', 'skills'), 'gamma', 'gamma')
    await writeFlatSkill(join(env.workspaceA.path, '.agents', 'skills'), 'delta.md', 'delta')
    await writeSkillDirectory(join(env.workspaceA.path, '.dsh', 'skills', '.skill_disable'), 'hidden-gamma', 'hidden-gamma')
    await writeSkillDirectory(join(env.workspaceB.path, '.dsh', 'skills'), 'epsilon', 'epsilon')

    const catalog = await serviceFor(env, { skills: () => emptyRegistry() }).catalog(env.store, { signal: new AbortController().signal })
    expect(catalog.complete).toBe(true)
    expect(catalog.failures).toEqual([])
    const byName = new Map(catalog.rows.map(row => [row.name, row]))
    expect(byName.get('alpha')).toMatchObject({ tier: 'user', fileMode: 'directory', disabled: false })
    expect(byName.get('flat-one')).toMatchObject({ tier: 'user', fileMode: 'file', disabled: false })
    expect(byName.get('beta')).toMatchObject({ tier: 'user', source: 'user-agents' })
    expect(byName.get('hidden-alpha')).toMatchObject({ tier: 'user', disabled: true })
    expect(byName.get('hidden-flat')).toMatchObject({ tier: 'user', disabled: true, fileMode: 'file' })
    expect(byName.get('gamma')).toMatchObject({ tier: 'workspace', workspaceId: 'ws-a', workspaceTitle: 'Workspace A' })
    expect(byName.get('delta')).toMatchObject({ tier: 'workspace', source: 'project-agents', workspaceId: 'ws-a' })
    expect(byName.get('hidden-gamma')).toMatchObject({ tier: 'workspace', workspaceId: 'ws-a', disabled: true })
    expect(byName.get('epsilon')).toMatchObject({ tier: 'workspace', workspaceId: 'ws-b' })
  })

  it('does not fail on missing roots but isolates an unreadable root', async () => {
    const env = await envFor()
    await rm(join(env.workspaceB.path, '.dsh'), { recursive: true, force: true })
    const unreadable = join(env.workspaceA.path, '.dsh', 'skills')
    await mkdir(unreadable, { recursive: true })
    await chmod(unreadable, 0o000)
    try {
      const catalog = await serviceFor(env, { skills: () => emptyRegistry() }).catalog(env.store, { signal: new AbortController().signal })
      expect(catalog.rows).toEqual([])
      expect(catalog.complete).toBe(false)
      expect(catalog.failures.some(failure => failure.scope === 'skill-root:workspace:ws-a:project-dsh')).toBe(true)
    } finally {
      await chmod(unreadable, 0o755)
    }
  })
})

describe('skill tiers and registry union', () => {
  it('classifies system built-ins separately from plugin-bundled skills and attributes user/workspace rows', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const registry: SkillRegistryLike = {
      snapshot: async () => ({
        skills: [
          summary({ name: 'builtin', source: 'bundled', provider: 'filesystem' }),
          summary({ name: 'badge', source: 'bundled', provider: 'dsh-badge' }),
          summary({ name: 'plugin-skill', source: 'bundled', provider: 'third-party' }),
          summary({ name: 'preset-skill', source: 'custom', provider: 'preset-provider' }),
          summary({ name: 'alpha', source: 'user-dsh', provider: 'filesystem' }),
        ],
        complete: true,
      }),
    }
    const catalog = await serviceFor(env, { skills: () => registry }).catalog(env.store, { signal: new AbortController().signal })
    const byName = new Map(catalog.rows.map(row => [row.name, row]))
    expect(byName.get('builtin')).toMatchObject({ tier: 'system', readOnly: true, readOnlyReason: 'system' })
    expect(byName.get('badge')).toMatchObject({ tier: 'system' })
    expect(byName.get('plugin-skill')).toMatchObject({ tier: 'plugin', readOnly: true, readOnlyReason: 'plugin' })
    expect(byName.get('preset-skill')).toMatchObject({ tier: 'preset', readOnly: true, readOnlyReason: 'preset' })
    expect(byName.get('alpha')).toMatchObject({ tier: 'user', source: 'user-dsh', provider: 'filesystem' })
  })

  it('deduplicates scanned and registry rows while keeping agent-only skills', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const agent = { id: 'agent-1', session: { header: { cwd: env.workspaceA.path } } }
    const registry: SkillRegistryLike = {
      snapshot: async options => {
        if (options.scope !== undefined) {
          return {
            skills: [summary({ name: 'agent-only', source: 'custom', provider: 'filesystem' })],
            complete: true,
          }
        }
        return {
          skills: [
            summary({
              name: 'alpha',
              source: 'user-dsh',
              provider: 'filesystem',
              invocation: { modelInvocable: false, userInvocable: true },
            }),
          ],
          complete: true,
        }
      },
    }
    const catalog = await serviceFor(env, {
      skills: () => registry,
      agents: () => [agent],
    }).catalog(env.store, { signal: new AbortController().signal })
    const alphas = catalog.rows.filter(row => row.name === 'alpha')
    expect(alphas).toHaveLength(1)
    expect(alphas[0]).toMatchObject({ modelInvocable: false, userInvocable: true })
    expect(catalog.rows.find(row => row.name === 'agent-only')).toMatchObject({ tier: 'preset', scope: 'agent' })
  })

  it('isolates one failing scope and reports incomplete discovery', async () => {
    const env = await envFor()
    const agent = { id: 'agent-bad', session: { header: { cwd: env.workspaceA.path } } }
    const registry: SkillRegistryLike = {
      snapshot: async options => {
        if (options.scope !== undefined) throw new Error('provider exploded')
        return { skills: [summary({ name: 'builtin', source: 'bundled', provider: 'filesystem' })], complete: true }
      },
    }
    const catalog = await serviceFor(env, { skills: () => registry, agents: () => [agent] })
      .catalog(env.store, { signal: new AbortController().signal })
    expect(catalog.complete).toBe(false)
    expect(catalog.failures).toContainEqual({ scope: 'agent:agent-bad', message: 'provider exploded' })
    expect(catalog.rows.some(row => row.name === 'builtin')).toBe(true)
  })

  it('attributes a live agent preset by its committed selection instead of the creation header', async () => {
    const env = await envFor()
    const agent = { id: 'agent-selected', session: { header: { cwd: env.workspaceA.path, agentPreset: 'ptc' } } }
    const registry: SkillRegistryLike = {
      snapshot: async options => ({
        skills: options.scope === agent
          ? [summary({ name: 'dsh-doc', source: 'custom', provider: 'filesystem' })]
          : [],
        complete: true,
      }),
    }
    const catalog = await serviceFor(env, {
      skills: () => registry,
      agents: () => [agent],
      presets: () => ({
        defaultId: 'ptc',
        presetForSession: () => 'cordis',
      }),
    }).catalog(env.store, { signal: new AbortController().signal })
    expect(catalog.rows.find(row => row.name === 'dsh-doc')).toMatchObject({ tier: 'preset', preset: 'cordis', source: 'custom' })
  })
})

describe('current workspace and effective set', () => {
  it('resolves a workspace by id or session context and marks shadowed rows', async () => {
    const env = await envFor()
    const userDir = await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const workspaceDir = await writeSkillDirectory(join(env.workspaceA.path, '.dsh', 'skills'), 'alpha', 'alpha')
    const registry: SkillRegistryLike = {
      snapshot: async options => {
        if (options.cwd === env.workspaceA.path) {
          return {
            skills: [summary({
              name: 'alpha',
              source: 'project-dsh',
              provider: 'filesystem',
              path: join(workspaceDir, 'SKILL.md'),
              resourceBase: { kind: 'directory', path: workspaceDir },
            })],
            complete: true,
          }
        }
        return {
          skills: [summary({
            name: 'alpha',
            source: 'user-dsh',
            provider: 'filesystem',
            path: join(userDir, 'SKILL.md'),
            resourceBase: { kind: 'directory', path: userDir },
          })],
          complete: true,
        }
      },
    }
    const service = serviceFor(env, {
      skills: () => registry,
      sessionContext: async () => ({ cwd: env.workspaceA.path }),
    })
    const byWorkspace = await service.catalog(env.store, { workspaceId: 'ws-a', signal: new AbortController().signal })
    expect(byWorkspace.currentWorkspace).toMatchObject({ id: 'ws-a', title: 'Workspace A' })
    const effective = byWorkspace.rows.find(row => row.effective)
    const shadowed = byWorkspace.rows.find(row => row.name === 'alpha' && !row.effective)
    expect(effective).toMatchObject({ tier: 'workspace', workspaceId: 'ws-a' })
    expect(shadowed).toMatchObject({ tier: 'user', shadowedBy: effective?.key })
    expect(byWorkspace.effectiveKeys).toContain(effective?.key)

    const bySession = await service.catalog(env.store, { sessionId: 'session-1', signal: new AbortController().signal })
    expect(bySession.currentWorkspace).toMatchObject({ id: 'ws-a' })
    expect(bySession.rows.find(row => row.effective)).toMatchObject({ tier: 'workspace' })
  })

  it('omits the top section without context and refuses an unresolvable explicit context', async () => {
    const env = await envFor()
    const service = serviceFor(env, {
      skills: () => emptyRegistry(),
      sessionContext: async () => undefined,
    })
    const noContext = await service.catalog(env.store, { signal: new AbortController().signal })
    expect(noContext.currentWorkspace).toBeUndefined()
    expect(noContext.presetScope).toBe('none')
    await expect(service.catalog(env.store, { workspaceId: 'missing', signal: new AbortController().signal }))
      .rejects.toMatchObject({ code: 'workspace-unavailable' })
    await expect(service.catalog(env.store, { sessionId: 'missing', signal: new AbortController().signal }))
      .rejects.toMatchObject({ code: 'workspace-unavailable' })
  })

  it('acquires the effective preset scope lease, disposes it after reading, and marks it unavailable when enumeration fails', async () => {
    const env = await envFor()
    await env.store.saveWorkspace({
      schemaVersion: 1, workspaceId: 'ws-a', revision: 1, tools: {}, defaults: { agentPreset: 'preset-a' }, skills: {},
    }, 0)
    const standing = { marker: 'standing-a' }
    const registry: SkillRegistryLike = {
      snapshot: async options => ({
        skills: options.scope === standing
          ? [summary({ name: 'preset-skill', source: 'custom', provider: 'filesystem' })]
          : [],
        complete: true,
      }),
    }
    let released = 0
    const withPreset = serviceFor(env, {
      skills: () => registry,
      presets: () => ({
        acquireScope: async (id: string) => {
          expect(id).toBe('preset-a')
          return {
            key: standing,
            async [Symbol.asyncDispose]() { released += 1 },
          }
        },
        defaultId: 'preset-a',
      }),
    })
    const resolved = await withPreset.catalog(env.store, { workspaceId: 'ws-a', signal: new AbortController().signal })
    expect(resolved.presetScope).toBe('standing-preset')
    expect(resolved.rows.find(row => row.name === 'preset-skill')).toMatchObject({ preset: 'preset-a' })
    expect(released).toBe(1)

    const failing = serviceFor(env, {
      skills: () => ({
        snapshot: async options => {
          if (options.scope === standing) throw new Error('preset mount failed')
          return { skills: [], complete: true }
        },
      }),
      presets: () => ({
        acquireScope: async () => ({
          key: standing,
          async [Symbol.asyncDispose]() { released += 1 },
        }),
        defaultId: 'preset-a',
      }),
    })
    const fallback = await failing.catalog(env.store, { workspaceId: 'ws-a', signal: new AbortController().signal })
    expect(fallback.presetScope).toBe('unavailable')
    expect(fallback.failures.some(failure => failure.scope === 'workspace:ws-a')).toBe(true)
    expect(released).toBe(2)

    const unavailable = serviceFor(env, { skills: () => emptyRegistry() })
    const noService = await unavailable.catalog(env.store, { workspaceId: 'ws-a', signal: new AbortController().signal })
    expect(noService.presetScope).toBe('unavailable')
    expect(noService.failures.some(failure => failure.scope === 'preset:ws-a')).toBe(true)
  })
})

describe('skill tags on inventory rows', () => {
  it('attaches tags only to matching rows and withholds stale entries after deletion', async () => {
    const env = await envFor()
    await writeSkillDirectory(join(env.dshHome, 'skills'), 'alpha', 'alpha')
    const service = serviceFor(env, { skills: () => emptyRegistry() })
    const initial = await service.catalog(env.store, { signal: new AbortController().signal })
    const alpha = initial.rows.find(row => row.name === 'alpha')
    expect(alpha).toBeDefined()
    await env.store.saveSkillTags(alpha!.key, ['keep'])
    await env.store.saveSkillTags('user||user-dsh|filesystem|absent', ['keep'])
    const tagged = await service.catalog(env.store, { signal: new AbortController().signal })
    expect(tagged.rows.find(row => row.name === 'alpha')?.tags).toEqual(['keep'])
    expect(tagged.rows.some(row => row.tags.includes('keep') && row.name === 'absent')).toBe(false)
    await rm(alpha!.path!, { recursive: true, force: true })
    const afterDelete = await service.catalog(env.store, { signal: new AbortController().signal })
    expect(afterDelete.rows).toEqual([])
    expect(afterDelete.rows.some(row => row.tags.includes('keep'))).toBe(false)
  })
})
