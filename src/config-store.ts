import type { ProfileConfig, WorkspaceOverride } from './workspace-config.ts'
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

  constructor(private readonly domain: WorkspaceConfigDomainHandle) {
    this.workspaces = domain.table('workspace_overrides')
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

  async close(): Promise<void> {
    await this.domain.close()
  }
}

export interface WorkspaceRegistryLike {
  resolveByPath(path: string): Promise<{ readonly id: string } | undefined>
}

export interface AgentWorkspaceLike {
  readonly session?: { readonly header?: { readonly cwd?: string } }
}

/** Reads effective resident policies without mutating the durable store. */
export class StoredWorkspacePolicyProvider {
  constructor(
    private readonly store: WorkspaceConfigStore,
    private readonly workspaceRegistry?: WorkspaceRegistryLike,
  ) {}

  async resolve(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<EffectiveToolPolicy[]> {
    const profile = this.store.profile()
    const workspace = await this.workspaceFor(agent)
    return resolveToolPolicies(names, workspace, profile)
  }

  async residentNames(agent: AgentWorkspaceLike | undefined, names: readonly string[]): Promise<string[]> {
    const policies = await this.resolve(agent, names)
    return policies.filter(policy => policy.exposure === 'resident').map(policy => policy.name)
  }

  private async workspaceFor(agent: AgentWorkspaceLike | undefined): Promise<WorkspaceOverride | undefined> {
    const cwd = agent?.session?.header?.cwd
    if (cwd === undefined || this.workspaceRegistry === undefined) return undefined
    try {
      const workspace = await this.workspaceRegistry.resolveByPath(cwd)
      return workspace === undefined ? undefined : this.store.workspace(workspace.id)
    } catch {
      // An unregistered or temporarily unavailable directory must not change
      // the default on-demand policy or block a model step.
      return undefined
    }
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
  return {
    global: {
      get: () => profile,
      set: async value => { profile = structuredClone(value) },
    },
    table: () => ({
      get: key => overrides.get(key),
      put: async (key, value) => { overrides.set(key, structuredClone(value)) },
      delete: async key => overrides.delete(key),
      entries: () => overrides.entries(),
    }),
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
