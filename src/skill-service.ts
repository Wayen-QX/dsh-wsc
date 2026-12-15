import { realpath } from 'node:fs/promises'
import { join } from 'node:path'
import type { WorkspaceConfigStore } from './config-store.ts'
import {
  buildSkillCatalog,
  type SkillCatalog,
  type SkillCatalogInput,
  type SkillInventoryDeps,
  type SkillRow,
} from './skill-inventory.ts'
import {
  copySkillIntoWorkspace,
  deleteSkill,
  exportSkillZip,
  importSkillZip,
  listSkillTree,
  readSkillFile,
  skillNamesAtRoot,
  toggleSkill,
  writeSkillFile,
  type SkillReadResult,
  type SkillTree,
} from './skill-files.ts'
import { normalizeSkillTags } from './skill-identity.ts'
import { SkillError } from './skill-errors.ts'

export type SkillZipTarget = { readonly tier: 'user' } | { readonly tier: 'workspace'; readonly workspaceId: string }

/** Orchestrates inventory resolution, tag storage, and bounded file operations. */
export class SkillManagementService {
  constructor(private readonly deps: SkillInventoryDeps) {}

  catalog(store: WorkspaceConfigStore, input: SkillCatalogInput): Promise<SkillCatalog> {
    return buildSkillCatalog(this.deps, store, input)
  }

  private async rows(store: WorkspaceConfigStore, signal: AbortSignal): Promise<readonly SkillRow[]> {
    const catalog = await buildSkillCatalog(this.deps, store, { signal })
    return catalog.rows
  }

  private async rowOf(store: WorkspaceConfigStore, key: string, signal: AbortSignal): Promise<SkillRow> {
    const row = (await this.rows(store, signal)).find(candidate => candidate.key === key)
    if (row === undefined) throw new SkillError('unknown-skill', 404, 'skill key is not in the current inventory')
    return row
  }

  async files(store: WorkspaceConfigStore, key: string, signal: AbortSignal): Promise<SkillTree> {
    return listSkillTree(await this.rowOf(store, key, signal))
  }

  async read(store: WorkspaceConfigStore, key: string, path: string, signal: AbortSignal): Promise<SkillReadResult> {
    return readSkillFile(await this.rowOf(store, key, signal), path)
  }

  async write(
    store: WorkspaceConfigStore, key: string, path: string, content: string, signal: AbortSignal,
  ): Promise<{ path: string; size: number }> {
    return writeSkillFile(await this.rowOf(store, key, signal), path, content)
  }

  async exportSkill(store: WorkspaceConfigStore, key: string, signal: AbortSignal): Promise<{ zipBase64: string; fileName: string }> {
    return exportSkillZip(await this.rowOf(store, key, signal))
  }

  private workspaceDirectory() {
    return this.deps.workspaces?.()
  }

  private async writableRoots(): Promise<string[]> {
    const home = this.deps.homeRoots()
    const workspaces = this.workspaceDirectory()?.list() ?? []
    const roots = [
      join(home.dshHome, 'skills'),
      join(home.agentsHome, 'skills'),
      ...workspaces.flatMap(workspace => [
        join(workspace.path, '.dsh', 'skills'),
        join(workspace.path, '.agents', 'skills'),
      ]),
    ]
    const canonical: string[] = []
    for (const root of roots) {
      try {
        canonical.push(await realpath(root))
      } catch {
        // A missing root cannot host a managed skill.
      }
    }
    return canonical
  }

  async delete(store: WorkspaceConfigStore, key: string, signal: AbortSignal): Promise<{ deleted: true }> {
    const row = await this.rowOf(store, key, signal)
    return deleteSkill(row, await this.writableRoots())
  }

  async toggle(store: WorkspaceConfigStore, key: string, enable: boolean, signal: AbortSignal): Promise<{ enabled: boolean }> {
    const row = await this.rowOf(store, key, signal)
    return toggleSkill(row, enable, await this.writableRoots())
  }

  async importIntoWorkspace(
    store: WorkspaceConfigStore,
    key: string,
    workspaceId: string,
    signal: AbortSignal,
  ): Promise<{ workspaceId: string; imported: string[]; skipped: string[] }> {
    const catalog = await this.catalog(store, { workspaceId, signal })
    const row = catalog.rows.find(candidate => candidate.key === key)
    if (row === undefined) throw new SkillError('unknown-skill', 404, 'skill key is not in the current inventory')
    if (row.tier !== 'user' && row.tier !== 'workspace') {
      throw new SkillError('skill-read-only', 403, `${row.tier} skills cannot be copied into a workspace`)
    }
    const workspace = this.workspaceDirectory()?.get(workspaceId)
    if (workspace === undefined) throw new SkillError('workspace-unavailable', 404, 'workspace is not registered')
    const existing = new Set<string>()
    for (const root of [join(workspace.path, '.dsh', 'skills'), join(workspace.path, '.agents', 'skills')]) {
      for (const name of await skillNamesAtRoot(root)) existing.add(name)
    }
    for (const candidate of catalog.rows) {
      if (candidate.workspaceId === workspaceId && candidate.name === row.name) existing.add(row.name)
    }
    const copied = await copySkillIntoWorkspace(row, workspace.path, existing)
    return { workspaceId, ...copied }
  }

  async importZip(
    zipBase64: string,
    target: SkillZipTarget,
    signal: AbortSignal,
  ): Promise<{ target: 'user' | 'workspace'; workspaceId?: string; imported: string[]; skipped: string[] }> {
    signal.throwIfAborted()
    const home = this.deps.homeRoots()
    let targetRoot: string
    const roots: string[] = []
    if (target.tier === 'user') {
      targetRoot = join(home.dshHome, 'skills')
      roots.push(join(home.dshHome, 'skills'), join(home.agentsHome, 'skills'))
    } else {
      const workspace = this.workspaceDirectory()?.get(target.workspaceId)
      if (workspace === undefined) throw new SkillError('workspace-unavailable', 404, 'workspace is not registered')
      targetRoot = join(workspace.path, '.dsh', 'skills')
      roots.push(join(workspace.path, '.dsh', 'skills'), join(workspace.path, '.agents', 'skills'))
    }
    const existing = new Set<string>()
    for (const root of roots) {
      for (const name of await skillNamesAtRoot(root)) existing.add(name)
    }
    const imported = await importSkillZip(zipBase64, targetRoot, existing)
    return {
      target: target.tier,
      ...(target.tier === 'workspace' ? { workspaceId: target.workspaceId } : {}),
      ...imported,
    }
  }

  async setTags(
    store: WorkspaceConfigStore,
    key: string,
    input: unknown,
    signal: AbortSignal,
  ): Promise<{ key: string; tags: readonly string[] }> {
    const tags = normalizeSkillTags(input)
    await this.rowOf(store, key, signal)
    signal.throwIfAborted()
    await store.saveSkillTags(key, tags)
    return { key, tags }
  }
}
