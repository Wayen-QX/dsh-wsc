import { describe, expect, it } from 'vitest'
import {
  buildWorkspaceLayers,
  isPathAncestor,
  resolveLayered,
  type ConfigLayer,
  type WorkspaceLayerSource,
} from '../../src/layers.ts'

const workspaces: WorkspaceLayerSource[] = [
  { id: 'ws-parent', path: '/work/repo', title: 'Parent' },
  { id: 'ws-child', path: '/work/repo/app', title: 'Child' },
  { id: 'ws-sibling', path: '/work/repository', title: 'Repository' },
]

const layerIds = (layers: readonly ConfigLayer[]) => layers.map(layer => layer.kind === 'workspace' ? layer.workspaceId : layer.kind)

describe('buildWorkspaceLayers', () => {
  it('orders the deepest workspace first, then the ancestors, the profile and the default', () => {
    expect(layerIds(buildWorkspaceLayers('/work/repo/app/src', workspaces)))
      .toEqual(['ws-child', 'ws-parent', 'profile', 'default'])
  })

  it('treats the owning workspace itself as a layer', () => {
    expect(layerIds(buildWorkspaceLayers('/work/repo/app', workspaces))).toEqual(['ws-child', 'ws-parent', 'profile', 'default'])
  })

  it('never matches a sibling directory that shares a string prefix', () => {
    expect(layerIds(buildWorkspaceLayers('/work/repo/app', workspaces))).not.toContain('ws-sibling')
    expect(isPathAncestor('/work/repository', '/work/repo/app')).toBe(false)
  })

  it('returns profile and default only when no registered workspace owns the path', () => {
    expect(layerIds(buildWorkspaceLayers('/elsewhere/project', workspaces))).toEqual(['profile', 'default'])
  })
})

describe('resolveLayered', () => {
  const layers = buildWorkspaceLayers('/work/repo/app', workspaces)
  const pick = (values: Record<string, string | undefined>) => (layer: ConfigLayer) =>
    layer.kind === 'workspace' ? values[layer.workspaceId] : layer.kind === 'profile' ? values.profile : undefined

  it('prefers the child workspace over the parent and the profile', () => {
    const result = resolveLayered(layers, pick({ 'ws-child': 'child', 'ws-parent': 'parent', profile: 'profile' }), 'default')
    expect(result.value).toBe('child')
    expect(result.layer).toMatchObject({ kind: 'workspace', workspaceId: 'ws-child', title: 'Child' })
  })

  it('falls back to the parent workspace before the profile', () => {
    const result = resolveLayered(layers, pick({ 'ws-parent': 'parent', profile: 'profile' }), 'default')
    expect(result.value).toBe('parent')
    expect(result.layer).toMatchObject({ kind: 'workspace', workspaceId: 'ws-parent' })
  })

  it('falls back to the profile and then to the default', () => {
    expect(resolveLayered(layers, pick({ profile: 'profile' }), 'default')).toMatchObject({ value: 'profile', layer: { kind: 'profile' } })
    expect(resolveLayered(layers, pick({}), 'default')).toMatchObject({ value: 'default', layer: { kind: 'default' } })
  })
})
