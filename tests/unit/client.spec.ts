import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

// The dynamic Client is a browser artifact, not a Node or React test entry.
// Check its source wiring here; actual DOM rendering is a separate Web check.
const client = readFileSync(new URL('../../client.js', import.meta.url), 'utf8')

describe('Workspace Control Client wiring', () => {
  it('renders the panel as the settings section and only adds an overlay for the workspace entry', () => {
    expect(client).toContain("settingsTitle: '工作区控制'")
    expect(client).toMatch(/function WorkspaceSection\([^)]*\)[\s\S]*?className: 'dsh-wsc-page dsh-wsc-root'/)
    expect(client).not.toContain('WorkspaceView')
    expect(client).not.toContain('WorkspaceDialog')
    expect(client).not.toContain("'conversation.view'")
    expect(client).toContain("name: 'shell.overlay', id: 'dsh-wsc.dialog'")
    expect(client).not.toContain('dsh-wsc-overlay')
    expect(client).toContain('dsh-wsc-source-cell')
    expect(client).toContain('sourceLabel(row)')
    expect(client).toContain("ptcNote: '注：dsh@0.2.2-rc.5 仅 PTC 预设可减少工具暴露'")
    expect(client).toContain("className: 'dsh-wsc-popover-foot' }, t('ptcNote')")
    expect(client).toContain("className: 'dsh-wsc-alert' }, t('ptcNote')")
  })

  it('groups tools by source block and submits the complete block membership', () => {
    expect(client).toContain("method: 'setSourceToolPolicy', sourceBlockId: blockId, names: block.names")
    expect(client).toContain("className: 'dsh-wsc-block-head'")
    expect(client).toContain("exposure === 'mixed'")
    expect(client).toContain("blockScope: '整组'")
    expect(client).toContain("toolsSummary: '共 {tools} 个工具 · {sources} 个来源'")
    expect(client).toContain("exposureMixed: '混合'")
    expect(client).toContain("'source-block-changed': 'blockChanged'")
    expect(client).toContain("role: 'switch'")
    expect(client).toContain('dsh-wsc-block-toggle')
    expect(client).toContain("'aria-expanded': open")
    expect(client).toContain("index % 2 === 1 ? ' alt'")
    expect(client).toContain('.dsh-wsc-block.alt')
    expect(client).toContain("className: 'dsh-wsc-savebar'")
    expect(client).toContain("saveChanges: '保存修改'")
    expect(client).toContain("pendingChanges: '{count} 项待保存'")
    expect(client).toContain("className: 'dsh-wsc-primary'")
  })

  it('sizes the settings page fluidly and anchors the dock popover in the viewport', () => {
    expect(/\.dsh-wsc-page\s*\{[^}]*container: dsh-wsc \/ inline-size/.test(client)).toBe(true)
    expect(/\.dsh-wsc-page\s*\{[^}]*max-inline-size: 60rem/.test(client)).toBe(true)
    expect(/@container dsh-wsc \(max-width: 39rem\)\s*\{[\s\S]*?\.dsh-wsc-row \{ grid-template-columns: minmax\(0, 1fr\)/.test(client)).toBe(true)
    expect(/\.dsh-wsc-popover\s*\{[^}]*position: fixed/.test(client)).toBe(true)
  })

  it('shows the gear pill with a hover state and opens a short resident list', () => {
    const start = client.indexOf('function DockStatus')
    const dock = client.slice(start, client.indexOf('function Pill'))
    expect(start).toBeGreaterThan(-1)
    expect(dock).toContain('h(GearIcon)')
    expect(dock).toContain("'aria-haspopup': 'dialog'")
    expect(dock).toContain("'aria-expanded': open")
    expect(dock).toContain('createPortal')
    expect(dock).toContain("event.key !== 'Escape'")
    expect(client).toMatch(/residents\.slice\(0, 12\)/)
    expect(client).toContain("residentTitle: '常驻工具'")
    expect(client).toMatch(/\.dsh-wsc-dock-pill:hover[^}]*interactive-bg-hover/)
    expect(client).not.toContain('dsh-wsc-dot')
  })

  it('wires locale at activation without making it a prerequisite for any slot', () => {
    const bind = vi.fn(() => (key: string) => key)
    const registerLocale = vi.fn(() => () => undefined)
    for (const locale of [undefined, { bind, register: registerLocale }]) {
      const register = vi.fn()
      const ctx = {
        get: (key: string) => key === 'locale' ? locale : undefined,
        effect: (setup: () => unknown) => setup(),
        inject: (_names: string[], setup: (scope: object) => unknown) => setup(ctx),
        slots: { inject: (_key: string, setup: () => unknown) => setup(), register },
      }
      // Activate the factory only; component rendering belongs to the real Web page.
      runInNewContext(client, { window: { __ModuleLoader__: {
        load(entry: { factory(requireReact: () => object): { apply(ctx: unknown): void } }) {
          entry.factory(() => ({})).apply(ctx)
        },
      } } })
      expect(register.mock.calls.map(([options]) => [options.name, options.id ?? options.key])).toEqual([
        ['settings.section', 'dsh-wsc'],
        ['settings.section.icon', 'dsh-wsc'],
        ['contextMenu.icon', 'dsh-wsc.open'],
        ['shell.overlay', 'dsh-wsc.dialog'],
        ['conversation.composer.dock', 'dsh-wsc-status'],
      ])
      expect(register.mock.calls[0]?.[0].order).toBe(55)
      if (!locale) expect(register.mock.calls[0]?.[0].label()).toBe('工作区控制')
    }
    expect(bind).toHaveBeenCalledWith('dsh-wsc')
    expect(registerLocale.mock.calls).toHaveLength(2)
    expect(client).toContain('locale?.getSnapshot()')
    expect(client).toContain('translate ?? translateFallback')
  })

  it('loads and saves Host-owned new-session defaults through revisioned settings', () => {
    expect(client).toContain("'agent-default-model'")
    expect(client).toContain("'agent-preset-registry'")
    expect(client).toContain("'permission'")
    expect(client).toContain('hostRemote.settings.describe()')
    expect(client).toContain('hostRemote.session.modelCatalog()')
    expect(client).toContain('hostRemote.agentPresets.list()')
    expect(client).toContain('hostRemote.permissionPresets.catalog()')
    expect(client).toContain("hostRemote.settings.mutate(ns, ops, revision)")
    expect(client).toContain("{ op: 'unset', path: ['reasoningEffort'] }")
    expect(client).toContain("defaultsConflict: '设置已在别处修改，请重新读取后再保存。'")
    expect(client).toContain("defaultsSaved: '已保存，将在新建的对话中生效'")
    expect(client).toContain('failSave(')
    expect(client).toContain('const fresh = await readHostDefaults()')
    expect(client).toContain('const saved = state.saved')
    expect(client).toContain('const presetDirty = values.preset !== saved.preset')
    expect(client).toContain('const pendingCount = Number(Boolean(modelDirty || follow.model || follow.reasoning)) + Number(Boolean(presetDirty || follow.preset))')
    expect(client).toContain('const saveAll = () => workspaceScope === undefined ? saveProfileDefaults() : saveWorkspaceDefaults()')
    expect(client).toContain("showToast('defaultsSaved')")
    expect(client).toContain("h('div', { className: 'dsh-wsc-savebar' }")
    expect(client).toContain('onClick: discard')
    expect(client).not.toContain('const saveField = async')
    expect(client).toContain('legacy WSC profile.defaults fields are preserved but no longer read or written')
    expect(client).toContain("defaultsTiming: '保存后写入当前 Profile 补丁")
    expect(client).toContain('Agent Preset 与权限模式只对之后新建的会话生效')
    expect(client).toContain('模型与推理强度对尚未产生模型请求的会话在下次请求时生效')
    expect(client).toContain("modelLiveUntilRecorded: '对尚未产生模型请求的会话生效；已产生请求的会话保持不变'")
    expect(client).toContain('t(note)')
    expect(client).toContain("'modelLiveUntilRecorded', state.errors.model")
    expect(client).toContain("'newSessionOnly', state.errors.preset")
    expect(client).toContain("'newSessionOnly', state.errors.permission")
    expect(client).toContain('sessions with no recorded model request')
    expect(client).toContain("inject: ['slots', 'remote']")
    expect(client).toContain("ctx.get('remote.settings')")
    expect(client).toContain("ctx.get('remote.session')")
    expect(client).toContain("ctx.get('remote.agentPresets')")
    expect(client).toContain("ctx.get('remote.permissionPresets')")
    expect(client).not.toContain('hostRemote = ctx.remote')
    expect(client).toContain('hostRemote?.settings')
    expect(client).toContain('badgeLabelOf(model.badge, locale)')
    expect(client).toContain('modelLabelOf(group, model, localeId)')
  })

  it('styles the PTC preset note as a warning box like the unknown-source alert', () => {
    expect(client).toContain("h('div', { className: 'dsh-wsc-alert' }, t('ptcNote'))")
    expect(client).toContain("h('div', { className: 'dsh-wsc-alert' }, t('unknownSource'))")
  })

  it('edits workspace-scoped session defaults from the general tab', () => {
    expect(client).toContain("const workspaceScope = snapshot?.scope?.kind === 'workspace' ? snapshot.scope : undefined")
    expect(client).toContain('readWorkspaceSnapshot')
    expect(client).toContain("method: 'updateWorkspaceDefaults'")
    expect(client).toContain('workspaceRevision: state.scopeRevision')
    expect(client).toContain("defaults?.agentPreset?.value ?? data.presetValue")
    expect(client).toContain("ops.push({ op: 'unset', key: 'agentPreset' })")
    expect(client).toContain("ops.push(values.preset ? { op: 'set', key: 'agentPreset', value: values.preset } : { op: 'unset', key: 'agentPreset' })")
    expect(client).toContain("layerBadge(defaults?.agentPreset?.layer")
    expect(client).toContain("followButton('preset')")
    expect(client).not.toContain('presetProfileOnly')
    expect(client).toContain("h(GeneralTab, { showToast: setToast, snapshot })")
    expect(client).toContain('const ownLayer = layer => workspaceScope !== undefined')
    expect(client).toContain('saveWorkspaceDefaults')
  })

  it('scopes the workspace dialog and shows the effective layer per tool row', () => {
    expect(client).toContain('workspaceScopeNote')
    expect(client).toContain('layerProfile')
    expect(client).toContain('layerDefault')
    expect(client).toContain('followUpper')
    expect(client).toContain('unknownWorkspace')
    expect(client).toContain('const scopePayload = () => workspaceScope === undefined')
    expect(client).toContain("{ workspaceId, workspaceRevision: revision }")
    expect(client).toContain('const ownExposure = row => workspaceScope !== undefined')
    expect(client).toContain("h('option', { value: 'follow' }")
    expect(client).toContain('exposureSelect(exposure, row.name, value => setRowDraft(row, value))')
    expect(client).toContain("h('span', { className: 'dsh-wsc-effective' }, exposureLabel(row.exposure))")
    expect(client).toContain("className: 'dsh-wsc-effective dsh-wsc-effective-inline'")
    expect(client).toContain("contentClassName: 'dsh-wsc-dialog-content'")
    expect(client).toContain('.dsh-wsc-dialog-content { min-block-size: 0; overflow-y: auto; }')
    expect(client).toContain('h(SourceBadge, { source: layerLabel(row) })')
    expect(client).toContain('useSnapshot(wscRemote, version, workspaceId)')
    expect(client).toContain("'unknown-workspace': 'unknownWorkspace'")
  })

  it('reads a Profile-level snapshot and never fabricates session observation', () => {
    expect(client).toContain("snapshot: (signal, workspaceId) => callRpc({ method: 'snapshot', ...(workspaceId ? { workspaceId } : {}) }, signal)")
    expect(client).not.toContain('sessionId')
    expect(client).not.toContain('sessionToolStatus')
    expect(client).not.toContain('noSessionStatus')
    expect(client).toContain('此页不读取当前会话状态')
  })

  it('opens the same control panel from the workspace context menu', () => {
    expect(client).toContain("require('@deepseek-ai/dsh-client-ui-primitives')")
    expect(client).toContain('IconFolderCloseRegular')
    expect(client).toContain("ctx.inject(['contextMenus']")
    expect(client).toContain("target: 'workspace'")
    expect(client).toContain("id: 'dsh-wsc.open'")
    expect(client).toContain("icon: { key: 'dsh-wsc.open' }")
    expect(client).toContain('openConfigDialog(target?.displayTitle, target?.workspaceId)')
    expect(client).toContain("name: 'contextMenu.icon', key: 'dsh-wsc.open'")
    expect(client).toContain("name: 'settings.section.icon', id: 'dsh-wsc'")
    expect(client).toContain("name: 'shell.overlay', id: 'dsh-wsc.dialog'")
    expect(client).toContain("className: 'dsh-wsc-dialog'")
    expect(client).toContain('.dsh-wsc-dialog.dsh-wsc-dialog {')
    expect(client).toContain('inline-size: 800px')
    expect(client).toContain('max-inline-size: calc(100vw - 48px)')
    expect(client).toContain('block-size: min(800px')
    expect(client).toContain('h(Modal, {')
    expect(client).toContain('}, h(WorkspaceSection, { workspaceName: request.workspaceName, workspaceId: request.workspaceId }))')
    expect(client).toContain("workspaceContext: '工作区：{name}'")
    expect(client).not.toContain('未绑定 Workspace')
    expect(client).toContain("menuOpen: '工作区控制…'")
    expect(client).toContain("configContext: '从工作区「{name}」打开；配置仍写入 Profile，不写入工作区覆盖。'")
    expect(client).toContain("configClose: '关闭'")
    expect(client).toContain('}, ConfigDialog))')
  })

  it('renders a distinct read error with a retry action instead of leaving the spinner up', () => {
    expect(client).toMatch(/kind: 'error'/)
    expect(client).toMatch(/role: 'alert'/)
    expect(client).toMatch(/onClick: retry[^\n]*t\('retry'\)/)
    expect(client).toMatch(/retry: '重试'/)
    expect(client).toContain('正在读取工作区配置…')
  })
})
