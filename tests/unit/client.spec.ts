import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

// The dynamic Client is a browser artifact, not a Node or React test entry.
// Check its source wiring here; actual DOM rendering is a separate Web check.
const client = readFileSync(new URL('../../client.js', import.meta.url), 'utf8')

describe('Workspace Control Client wiring', () => {
  it('renders the panel only as a settings section and leaves no conversation view or overlay', () => {
    expect(client).toContain("settingsTitle: '工作区控制'")
    expect(client).toMatch(/function WorkspaceSection\(\)[\s\S]*?className: 'dsh-wsc-page dsh-wsc-root'/)
    expect(client).not.toContain('WorkspaceView')
    expect(client).not.toContain('WorkspaceDialog')
    expect(client).not.toContain("'conversation.view'")
    expect(client).not.toContain("'shell.overlay'")
    expect(client).not.toContain('dsh-wsc-overlay')
    expect(client).toContain('dsh-wsc-source-cell')
    expect(client).toContain('sourceLabel(row)')
    expect(client).toContain("ptcNote: '注：dsh@0.2.2-rc.5 仅 PTC 预设可减少工具暴露'")
    expect(client).toContain("className: 'dsh-wsc-popover-foot' }, t('ptcNote')")
    expect(client).toContain("className: 'dsh-wsc-note' }, t('ptcNote')")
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
        slots: { inject: (_key: string, setup: () => unknown) => setup(), register },
      }
      // Activate the factory only; component rendering belongs to the real Web page.
      runInNewContext(client, { window: { __ModuleLoader__: {
        load(entry: { factory(requireReact: () => object): { apply(ctx: unknown): void } }) {
          entry.factory(() => ({})).apply(ctx)
        },
      } } })
      expect(register.mock.calls.map(([options]) => [options.name, options.id])).toEqual([
        ['settings.section', 'dsh-wsc'],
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

  it('reads a Profile-level snapshot and never fabricates session observation', () => {
    expect(client).toContain("snapshot: signal => callRpc({ method: 'snapshot' }, signal)")
    expect(client).not.toContain('sessionId')
    expect(client).not.toContain('sessionToolStatus')
    expect(client).not.toContain('noSessionStatus')
    expect(client).toContain('此页不读取当前会话状态')
  })

  it('renders a distinct read error with a retry action instead of leaving the spinner up', () => {
    expect(client).toMatch(/kind: 'error'/)
    expect(client).toMatch(/role: 'alert'/)
    expect(client).toMatch(/onClick: retry[^\n]*t\('retry'\)/)
    expect(client).toMatch(/retry: '重试'/)
    expect(client).toContain('正在读取工作区配置…')
  })
})
