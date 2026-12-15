import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { SkillInventoryDeps, SkillRegistryLike, SkillWorkspaceEntry } from '../../src/skill-inventory.ts'
import { SkillManagementService } from '../../src/skill-service.ts'
import { WorkspaceConfigStore, createMemoryWorkspaceConfigDomain } from '../../src/config-store.ts'

export interface SkillTestEnvironment {
  readonly root: string
  readonly dshHome: string
  readonly agentsHome: string
  readonly workspaceA: SkillWorkspaceEntry
  readonly workspaceB: SkillWorkspaceEntry
  readonly store: WorkspaceConfigStore
  cleanup(): Promise<void>
}

export async function createSkillEnvironment(): Promise<SkillTestEnvironment> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-wsc-skill-'))
  const dshHome = join(root, 'dsh-home')
  const agentsHome = join(root, 'agents-home')
  const workspaceA: SkillWorkspaceEntry = { id: 'ws-a', path: join(root, 'workspace-a'), title: 'Workspace A' }
  const workspaceB: SkillWorkspaceEntry = { id: 'ws-b', path: join(root, 'workspace-b'), title: 'Workspace B' }
  await Promise.all([
    mkdir(join(dshHome, 'skills'), { recursive: true }),
    mkdir(join(agentsHome, 'skills'), { recursive: true }),
    mkdir(workspaceA.path, { recursive: true }),
    mkdir(workspaceB.path, { recursive: true }),
  ])
  return {
    root,
    dshHome,
    agentsHome,
    workspaceA,
    workspaceB,
    store: new WorkspaceConfigStore(createMemoryWorkspaceConfigDomain()),
    cleanup: () => rm(root, { recursive: true, force: true }),
  }
}

export function skillDocument(name: string, description: string, extra = ''): string {
  return `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n# ${name}\n`
}

export async function writeSkillDirectory(
  root: string,
  folder: string,
  name: string,
  description = `${name} description`,
  files: Record<string, string> = {},
): Promise<string> {
  const skillDir = join(root, folder)
  await mkdir(skillDir, { recursive: true })
  await writeFile(join(skillDir, 'SKILL.md'), skillDocument(name, description))
  for (const [relative, content] of Object.entries(files)) {
    const path = join(skillDir, ...relative.split('/'))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  return skillDir
}

export async function writeFlatSkill(
  root: string,
  fileName: string,
  name: string,
  description = `${name} description`,
): Promise<string> {
  await mkdir(root, { recursive: true })
  const path = join(root, fileName)
  await writeFile(path, skillDocument(name, description))
  return path
}

export function defaultDeps(env: SkillTestEnvironment, overrides: Partial<SkillInventoryDeps> = {}): SkillInventoryDeps {
  return {
    skills: () => undefined,
    agents: () => [],
    workspaces: () => ({
      get: id => [env.workspaceA, env.workspaceB].find(workspace => workspace.id === id),
      list: () => [env.workspaceA, env.workspaceB],
    }),
    homeRoots: () => ({ dshHome: env.dshHome, agentsHome: env.agentsHome }),
    ...overrides,
  }
}

export function serviceFor(env: SkillTestEnvironment, deps: Partial<SkillInventoryDeps> = {}): SkillManagementService {
  return new SkillManagementService(defaultDeps(env, deps))
}

export function registryOf(snapshot: SkillRegistryLike['snapshot']): SkillRegistryLike {
  return { snapshot }
}
