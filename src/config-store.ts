import { buildWorkspaceLayers, type ConfigLayer } from './layers.ts'
import type { ProfileConfig, SkillTagEntry, WorkspaceOverride } from './workspace-config.ts'
import { initialProfileConfig, resolveToolPolicies, workspaceConfigDomain, type EffectiveToolPolicy } from './workspace-config.ts'

/** A stale write must never replace a newer Profile or Workspace revision. */
export class ConfigRevisionConflict extends Error {
  readonly code = 'revision-conflict'

  constructor(
    readonly scope: 'profile' | 'workspace',
    readonly expectedRevision: number,
    readonly actualRevision: number,
    readonly workspaceId?: string,
  ) {
    super(`${scope} configuration revision conflict: expected ${expectedRevision}, actual ${actualRevision}`)
    this.name = 'ConfigRevisionConflict'
  }
}

/** Invalid revision transitions are rejected before reaching the durable domain. */
export class InvalidConfigRevision extends Error {
  readonly code = 'invalid-revision'

  constructor(message: string) {
    super(message)
    this.name = 'InvalidConfigRevision'
  }
}

export interface WorkspaceConfigDomainHandle {
  readonly global: {
    get(): ProfileConfig
    set(value: ProfileConfig): Promise<void>
  }
  table(name: 'workspace_overrides'): {
    get(key: string): WorkspaceOverride | undefined
    put(key: string, value: WorkspaceOverride): Promise<void>
    delete(key: string): Promise<boolean>
    entries(): IterableIterator<[string, WorkspaceOverride]>
  }
  table(name: 'skill_tags'): {
    get(key: string): SkillTagEntry | undefined
    put(key: string, value: SkillTagEntry): Promise<void>
    delete(key: string): Promise<boolean>
    entries(): IterableIterator<[string, SkillTagEntry]>
  }
  close(): Promise<void>
}

export interface StorageDomainLike {
  open(spec: typeof workspaceConfigDomain): Promise<WorkspaceConfigDomainHandle>
}

/**
 * Profile/Workspace configuration facade. It owns no policy merging logic
 * beyond revision-safe persistence; callers use the pure resolvers in
 * workspace-config.ts for effective values.
 */
export class WorkspaceConfigStore {
  private readonly workspaces
  private readonly skillTagTable

  constructor(private readonly domain: WorkspaceConfigDomainHandle) {
    this.workspaces = domain.table('workspace_overrides')
    this.skillTagTable = domain.table('skill_tags')
  }

  profile(): ProfileConfig {
    return this.domain.global.get()
  }

  workspace(workspaceId: string): WorkspaceOverride | undefined {
    return this.workspaces.get(workspaceId)
  }

  listWorkspaces(): WorkspaceOverride[] {
    return [...this.workspaces.entries()].map(([, value]) => value)
  }

  async saveProfile(next: ProfileConfig, expectedRevision: number): Promise<ProfileConfig> {
    const current = this.profile()
    assertExpectedRevision('profile', expectedRevision, current.revision)
    assertNextRevision(next.revision, current.revision, 'profile')
    await this.domain.global.set(next)
    return next
  }

  async saveWorkspace(next: WorkspaceOverride, expectedRevision: number): Promise<WorkspaceOverride> {
    const current = this.workspace(next.workspaceId)
    const actualRevision = current?.revision ?? 0
    assertExpectedRevision('workspace', expectedRevision, actualRevision, next.workspaceId)
    assertNextRevision(next.revision, actualRevision, `workspace ${next.workspaceId}`)
    await this.workspaces.put(next.workspaceId, next)
    return next
  }

  async deleteWorkspace(workspaceId: string, expectedRevision: number): Promise<boolean> {
    const current = this.workspace(workspaceId)
    const actualRevision = current?.revision ?? 0
    assertExpectedRevision('workspace', expectedRevision, actualRevision, workspaceId)
    if (current === undefined) return false
    return this.workspaces.delete(workspaceId)
  }

  /** Tags for one exact skill identity; an absent skill reveals no tags to callers. */
  skillTags(key: string): readonly string[] {
    return this.skillTagTable.get(key)?.tags ?? []
  }

  /** Every stored tag entry, including stale keys whose skill is currently absent. */
  allSkillTags(): ReadonlyMap<string, readonly string[]> {
    return new Map([...this.skillTagTable.entries()].map(([key, entry]) => [key, entry.tags]))
  }

  /** Replace one skill's tags with last-write-wins semantics; no policy revision advances. */
  async saveSkillTags(key: string, tags: readonly string[]): Promise<readonly string[]> {
    if (tags.length === 0) {
      await this.skillTagTable.delete(key)
      return []
    }
    await this.skillTagTable.put(key, { schemaVersion: 1, tags: [...tags] })
    return [...tags]
  }

  async close(): Promise<void> {
    await this.domain.close()
  }
}

/** One registered workspace directory, as the Host registry exposes it. */
export interface WorkspaceDirectoryEntry {
  readonly id: string
  readonly path: string
  readonly title: string
}

export interface WorkspaceRegistryLike {
  /** Exact canonical-directory lookup; the Host implementation canonicalizes the path. */
  resolveByPath(path: string): Promise<{ readonly id: string; readonly path?: string; readonly title?: string } | undefined>
  /** Every registered workspace; omitted in minimal stubs that only support exact lookup. */
  list?(): readonly WorkspaceDirectoryEntry[]
}

export interface AgentWorkspaceLike {
  readonly session?: { readonly header?: { readonly cwd?: string } }
}

/** Layers for a directory with no workspace scope at all. */
export function profileOnlyLayers(): ConfigLayer[] {
  return [{ kind: 'profile' }, { kind: 'default' }]
}

/**
 * Build the layer chain for one session directory.
 *
 * An exact registered lookup canonicalizes the path first; when only an
 * ancestor owns the directory, the raw cwd is used so the prefix chain can
 * still be built. An unavailable registry or a failed canonicalization leaves
 * the Profile and the default only, so a temporary failure never changes the
 * effective policy or blocks a model step.
 * @param registry - Host workspace registry, when available.
 * @param cwd - session working directory.
 * @returns ordered layers, deepest workspace first.
 */
export async function workspaceLayersForPath(
  registry: WorkspaceRegistryLike | undefined,
  cwd: string,
): Promise<ConfigLayer[]> {
  if (registry === undefined) return profileOnlyLayers()
  try {
    const exact = await registry.resolveByPath(cwd)
    const listed = registry.list?.()
    if (listed !== undefined) {
      const sources = listed.map(workspace => ({ id: workspace.id, path: workspace.path, title: workspace.title }))
      return buildWorkspaceLayers(exact?.path ?? cwd, sources)
    }
    if (exact === undefined) return profileOnlyLayers()
    const path = exact.path ?? cwd
    return buildWorkspaceLayers(path, [{ id: exact.id, path, title: exact.title ?? path }])
  } catch {
    return profileOnlyLayers()
  }
}

/** Reads effective resident policies without mutating the durable store. */
export class StoredWorkspacePolicyProvider {
  constructor(
    private readonly store: WorkspaceConfigStore,
    private readonly workspaceRegistry?: WorkspaceRegistryLike,
  ) {}

  async resolve(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<EffectiveToolPolicy[]> {
    const profile = this.store.profile()
    const layers = await this.layersFor(agent)
    return resolveToolPolicies(names, layers, workspaceId => this.store.workspace(workspaceId), profile)
  }

  async residentNames(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<string[]> {
    const policies = await this.resolve(agent, names)
    return policies.filter(policy => policy.exposure === 'resident').map(policy => policy.name)
  }

  /**
   * Build the layer chain for one Agent from its workspace directory.
   *
   * The exact registered lookup canonicalizes the path first; when the
   * directory is only owned by an ancestor workspace, the raw cwd is used so
   * the prefix chain can still be built. An unavailable registry or a failed
   * canonicalization leaves the Profile and the default only, so a temporary
   * failure never changes the effective policy or blocks a model step.
   * @param agent - Agent whose current directory is resolved.
   * @returns ordered layers, deepest workspace first.
   */
  private async layersFor(agent: AgentWorkspaceLike | undefined): Promise<ConfigLayer[]> {
    const cwd = agent?.session?.header?.cwd
    if (cwd === undefined) return profileOnlyLayers()
    return workspaceLayersForPath(this.workspaceRegistry, cwd)
  }
}

/** Open the versioned domain through the Host storage service. */
export async function openWorkspaceConfigStore(storageDomain: StorageDomainLike): Promise<WorkspaceConfigStore> {
  return new WorkspaceConfigStore(await storageDomain.open(workspaceConfigDomain))
}

/** Create an isolated in-memory domain handle for unit tests and offline adapters. */
export function createMemoryWorkspaceConfigDomain(): WorkspaceConfigDomainHandle {
  let profile = structuredClone(initialProfileConfig)
  const overrides = new Map<string, WorkspaceOverride>()
  const tags = new Map<string, SkillTagEntry>()
  const overridesTable = {
    get: (key: string) => overrides.get(key),
    put: async (key: string, value: WorkspaceOverride) => { overrides.set(key, structuredClone(value)) },
    delete: async (key: string) => overrides.delete(key),
    entries: () => overrides.entries(),
  }
  const tagsTable = {
    get: (key: string) => tags.get(key),
    put: async (key: string, value: SkillTagEntry) => { tags.set(key, structuredClone(value)) },
    delete: async (key: string) => tags.delete(key),
    entries: () => tags.entries(),
  }
  function table(name: 'workspace_overrides'): typeof overridesTable
  function table(name: 'skill_tags'): typeof tagsTable
  function table(name: 'workspace_overrides' | 'skill_tags') {
    return name === 'workspace_overrides' ? overridesTable : tagsTable
  }
  return {
    global: {
      get: () => profile,
      set: async value => { profile = structuredClone(value) },
    },
    table,
    close: async () => undefined,
  }
}

function assertExpectedRevision(
  scope: 'profile' | 'workspace',
  expected: number,
  actual: number,
  workspaceId?: string,
): void {
  if (expected !== actual) throw new ConfigRevisionConflict(scope, expected, actual, workspaceId)
}

function assertNextRevision(next: number, current: number, label: string): void {
  if (next !== current + 1) {
    throw new InvalidConfigRevision(`${label} revision must advance from ${current} to ${current + 1}, got ${next}`)
  }
}
