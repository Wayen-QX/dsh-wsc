window.__ModuleLoader__.load({
  id: 'dsh-wsc',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    let open = false
    let preferredTab = 'general'
    const subscribers = new Set()
    const notify = () => subscribers.forEach(listener => listener())
    const setOpen = value => { open = value; notify() }
    const setTab = value => { preferredTab = value; notify() }
    const subscribe = listener => { subscribers.add(listener); return () => subscribers.delete(listener) }

    const css = `
      .dsh-wsc-root { font: 13px/1.4 var(--dsh-font-family, var(--dsw-font-family, system-ui)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-button { width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); background: transparent; display: inline-grid; place-items: center; cursor: pointer; }
      .dsh-wsc-button:hover, .dsh-wsc-button:focus-visible { color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); outline: none; }
      .dsh-wsc-icon { width: 14px; height: 14px; }
      .dsh-wsc-dock { display: flex; align-items: center; gap: 8px; min-height: 22px; padding: 3px 8px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-dock button { border: 0; background: transparent; color: inherit; padding: 0; cursor: pointer; }
      .dsh-wsc-dock button:hover { color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsh-accent, var(--dsw-alias-state-success-primary)); }
      .dsh-wsc-dot.warn { background: var(--dsh-warning, var(--dsw-alias-state-warn-primary)); }
      .dsh-wsc-overlay { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: color-mix(in srgb, var(--dsh-bg-base, var(--dsw-alias-bg-base)) 48%, transparent); }
      .dsh-wsc-modal { width: min(820px, 90vw); height: min(620px, 85vh); display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 10px; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); box-shadow: 0 18px 60px color-mix(in srgb, var(--dsh-bg-base, var(--dsw-alias-bg-base)) 50%, transparent); }
      .dsh-wsc-context { height: 52px; flex: 0 0 52px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 16px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-title { display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 600; }
      .dsh-wsc-pills { display: flex; gap: 6px; min-width: 0; }
      .dsh-wsc-pill, .dsh-wsc-badge { display: inline-flex; align-items: center; gap: 4px; max-width: 210px; padding: 2px 7px; overflow: hidden; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 999px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; text-overflow: ellipsis; }
      .dsh-wsc-close { width: 28px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 20px; cursor: pointer; }
      .dsh-wsc-close:hover { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-body { display: flex; flex: 1; min-height: 0; }
      .dsh-wsc-nav { width: 168px; flex: 0 0 168px; padding: 12px 8px; border-right: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-nav-group { display: grid; gap: 2px; }
      .dsh-wsc-nav-sep { height: 1px; margin: 8px 4px; background: var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-nav button { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 7px 9px; border: 0; border-radius: 6px; background: transparent; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); text-align: left; cursor: pointer; }
      .dsh-wsc-nav button:hover { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-nav button.active { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); font-weight: 600; }
      .dsh-wsc-count { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: var(--dsh-error, var(--dsw-alias-state-error-primary)); color: var(--dsh-bg-base, var(--dsw-alias-bg-base)); font: 11px/16px ui-monospace, monospace; text-align: center; }
      .dsh-wsc-content { flex: 1; min-width: 0; overflow: auto; padding: 20px 24px; }
      .dsh-wsc-toolbar { position: sticky; top: -20px; z-index: 1; display: flex; align-items: center; gap: 8px; margin: -20px -24px 16px; padding: 12px 24px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); }
      .dsh-wsc-input, .dsh-wsc-select { min-height: 30px; padding: 5px 8px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 6px; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); font: inherit; }
      .dsh-wsc-input { flex: 1; min-width: 130px; }
      .dsh-wsc-alert, .dsh-wsc-banner { margin-bottom: 12px; padding: 8px 10px; border-left: 3px solid var(--dsh-warning, var(--dsw-alias-state-warn-primary)); border-radius: 5px; background: color-mix(in srgb, var(--dsh-warning, var(--dsw-alias-state-warn-primary)) 14%, transparent); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-banner.error { border-left-color: var(--dsh-error, var(--dsw-alias-state-error-primary)); background: color-mix(in srgb, var(--dsh-error, var(--dsw-alias-state-error-primary)) 14%, transparent); }
      .dsh-wsc-empty { display: grid; place-items: center; min-height: 220px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); }
      .dsh-wsc-row { display: grid; grid-template-columns: minmax(160px, 1.5fr) 120px 105px 110px; align-items: center; min-height: 42px; gap: 10px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-row:hover { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); }
      .dsh-wsc-row > * { min-width: 0; }
      .dsh-wsc-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 13px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
      .dsh-wsc-sub { overflow: hidden; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
      .dsh-wsc-toggle { display: inline-flex; padding: 2px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 6px; }
      .dsh-wsc-toggle button { padding: 3px 5px; border: 0; border-radius: 4px; background: transparent; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 11px; cursor: pointer; }
      .dsh-wsc-toggle button.active { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-status { display: inline-flex; align-items: center; gap: 5px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-status .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); }
      .dsh-wsc-status.loaded .dot { background: var(--dsh-accent, var(--dsw-alias-state-success-primary)); }
      .dsh-wsc-status.warning .dot { background: var(--dsh-warning, var(--dsw-alias-state-warn-primary)); }
      .dsh-wsc-setting { display: grid; grid-template-columns: minmax(140px, 1fr) minmax(180px, 1.2fr); align-items: center; gap: 20px; min-height: 54px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-setting-label { color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-setting-meta { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
      .dsh-wsc-note { margin-top: 4px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-card { margin-bottom: 10px; padding: 10px 12px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 7px; }
      .dsh-wsc-card-top, .dsh-wsc-card-bottom { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .dsh-wsc-toast { position: fixed; right: 18px; bottom: 18px; padding: 7px 10px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 6px; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); box-shadow: 0 8px 30px color-mix(in srgb, var(--dsh-bg-base, var(--dsw-alias-bg-base)) 35%, transparent); }
    `

    function GearIcon() {
      return h('svg', { className: 'dsh-wsc-icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true },
        h('path', { d: 'M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z' }),
        h('path', { d: 'm19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z' }))
    }

    function useOpen() {
      const [, redraw] = React.useState(0)
      React.useEffect(() => subscribe(() => redraw(value => value + 1)), [])
      return open
    }

    function HeaderButton() {
      const isOpen = useOpen()
      return h('button', { className: 'dsh-wsc-button', type: 'button', title: '工作区控制中心', 'aria-label': '工作区控制中心', 'aria-expanded': isOpen, onClick: event => { event.stopPropagation(); setTab('general'); setOpen(true) } }, h(GearIcon))
    }

    function DockStatus({ host }) {
      const [state, setState] = React.useState({ conflicts: 0, loaded: 0, resident: 0 })
      React.useEffect(() => {
        let live = true
        const remote = host && host.dshWsc
        if (remote && remote.snapshot) remote.snapshot().then(result => {
          if (!live || !result || !result.ok) return
          const tools = result.value.tools || []
          setState({ conflicts: (result.value.diagnostics || []).length, loaded: tools.filter(row => row.loaded).length, resident: tools.filter(row => row.exposure === 'resident').length })
        }).catch(() => undefined)
        return () => { live = false }
      }, [host])
      return h('div', { className: 'dsh-wsc-dock' },
        h('button', { type: 'button', onClick: () => { setTab(state.conflicts ? 'diagnostics' : 'tools'); setOpen(true) } }, h('span', { className: state.conflicts ? 'dsh-wsc-dot warn' : 'dsh-wsc-dot' }), `工具 ${state.resident} 项常驻 · ${state.loaded} 项已加载`),
        state.conflicts > 0 ? h('button', { type: 'button', onClick: () => { setTab('diagnostics'); setOpen(true) } }, `⚠ ${state.conflicts} 个诊断问题`) : null)
    }

    function Pill({ children }) { return h('span', { className: 'dsh-wsc-pill' }, children) }
    function SourceBadge({ source }) { return h('span', { className: 'dsh-wsc-badge' }, source || '宿主默认') }

    function ToolsTab({ snapshot, refresh, showToast, remote }) {
      const [query, setQuery] = React.useState('')
      const [source, setSource] = React.useState('all')
      const rows = (snapshot.tools || []).filter(row => `${row.name} ${row.description} ${row.source.kind}`.toLowerCase().includes(query.toLowerCase())).filter(row => source === 'all' || row.source.kind === source)
      const unknown = (snapshot.tools || []).some(row => row.source.kind === 'unknown')
      const update = async (row, exposure) => {
        const result = remote && remote.setToolPolicy ? await remote.setToolPolicy({ name: row.name, exposure }) : { ok: false, error: 'Host gateway unavailable' }
        if (!result || !result.ok) { showToast(result && result.error ? result.error : '保存失败'); return }
        showToast('已保存，下一步生效')
        await refresh()
      }
      return h(React.Fragment, null,
        h('div', { className: 'dsh-wsc-toolbar' }, h('select', { className: 'dsh-wsc-select', value: source, onChange: event => setSource(event.target.value) }, h('option', { value: 'all' }, '全部来源'), h('option', { value: 'host' }, '内置'), h('option', { value: 'mcp' }, 'MCP'), h('option', { value: 'plugin' }, '插件'), h('option', { value: 'unknown' }, '未识别')), h('input', { className: 'dsh-wsc-input', value: query, onChange: event => setQuery(event.target.value), placeholder: '搜索工具名或来源', 'aria-label': '搜索工具' })),
        unknown ? h('div', { className: 'dsh-wsc-alert' }, '存在未识别来源的工具。来源信息不完整时，建议确认工具归属后再设置常驻策略。') : null,
        rows.length === 0 ? h('div', { className: 'dsh-wsc-empty' }, '没有匹配的工具') : rows.map(row => h('div', { className: 'dsh-wsc-row', key: row.name }, h('div', null, h('div', { className: 'dsh-wsc-name', title: row.name }, row.name), h('div', { className: 'dsh-wsc-sub', title: row.description }, row.description || '无描述')), h('div', { className: 'dsh-wsc-toggle' }, h('button', { className: row.exposure === 'on-demand' ? 'active' : '', type: 'button', onClick: () => update(row, 'on-demand') }, '按需'), h('button', { className: row.exposure === 'resident' ? 'active' : '', type: 'button', onClick: () => update(row, 'resident') }, '常驻')), h(SourceBadge, { source: row.explicit ? `${row.sourceLayer} 覆盖` : '宿主默认' }), h('span', { className: `dsh-wsc-status${row.loaded ? ' loaded' : ''}` }, h('span', { className: 'dot' }), row.loaded ? '已加载' : '待按需触发'))))
    }

    function GeneralTab({ snapshot }) {
      const defaults = snapshot.profile.defaults || {}
      const rows = [['模型', defaults.model ? `${defaults.model.provider}/${defaults.model.model}` : '宿主默认', 'profile'], ['Agent Preset', defaults.agentPreset || '宿主默认', defaults.agentPreset ? 'profile' : 'default'], ['权限模式', defaults.permissionMode || '宿主默认', defaults.permissionMode ? 'profile' : 'default'], ['推理强度', defaults.reasoningEffort || '宿主默认', defaults.reasoningEffort ? 'profile' : 'default']]
      return h(React.Fragment, null, rows.map(row => h('div', { className: 'dsh-wsc-setting', key: row[0] }, h('div', null, h('div', { className: 'dsh-wsc-setting-label' }, row[0]), h('div', { className: 'dsh-wsc-note' }, '仅对新建根会话生效')), h('div', { className: 'dsh-wsc-setting-meta' }, h('span', { className: 'dsh-wsc-badge' }, row[1]), h(SourceBadge, { source: row[2] === 'profile' ? 'Profile' : '宿主默认' })))))
    }

    function SkillsTab({ snapshot }) {
      const [query, setQuery] = React.useState('')
      const rows = (snapshot.skills || []).filter(row => `${row.name} ${row.description} ${row.source}`.toLowerCase().includes(query.toLowerCase()))
      return h(React.Fragment, null, h('div', { className: 'dsh-wsc-toolbar' }, h('input', { className: 'dsh-wsc-input', value: query, onChange: event => setQuery(event.target.value), placeholder: `搜索 Skills（${rows.length}）` })), rows.length === 0 ? h('div', { className: 'dsh-wsc-empty' }, '没有发现 Skill') : rows.map(row => h('div', { className: 'dsh-wsc-row', key: row.name, style: { gridTemplateColumns: 'minmax(180px, 1.6fr) 120px 120px' } }, h('div', null, h('div', { className: 'dsh-wsc-name' }, row.name), h('div', { className: 'dsh-wsc-sub', title: row.description }, row.description)), h(SourceBadge, { source: row.source }), h('div', { className: 'dsh-wsc-sub' }, row.modelInvocable ? '模型可见' : '模型隐藏', ' · ', row.userInvocable ? '允许显式调用' : '受限'))))
    }

    function DiagnosticsTab({ snapshot }) {
      const rows = snapshot.diagnostics || []
      if (!rows.length) return h('div', { className: 'dsh-wsc-empty' }, h('div', null, h('div', { style: { color: 'var(--dsh-accent, var(--dsw-alias-state-success-primary))', textAlign: 'center' } }, '✓'), h('div', null, '配置正常，未发现冲突')))
      return h(React.Fragment, null,
        h('div', { className: 'dsh-wsc-banner error' }, `当前检测到 ${rows.length} 项工具冲突`),
        rows.map(row => h('div', { className: 'dsh-wsc-card', key: `${row.tool}:${row.scope}` },
          h('div', { className: 'dsh-wsc-card-top' },
            h('div', { className: 'dsh-wsc-name' }, row.tool),
            h('div', { className: 'dsh-wsc-sub' }, row.observedAt)),
          h('div', { className: 'dsh-wsc-card-bottom' },
            h('div', { className: 'dsh-wsc-sub' }, row.reason),
            h('span', { className: 'dsh-wsc-badge' }, '冲突')),
        )),
      )
    }

    function Overlay({ host }) {
      const isOpen = useOpen()
      const [tab, setLocalTab] = React.useState(preferredTab)
      const [snapshot, setSnapshot] = React.useState(null)
      const [toast, setToast] = React.useState('')
      const remote = host && host.dshWsc
      const refresh = React.useCallback(async () => { if (!remote || !remote.snapshot) return; const result = await remote.snapshot(); if (result && result.ok) setSnapshot(result.value) }, [remote])
      React.useEffect(() => { if (isOpen) { setLocalTab(preferredTab); void refresh() } }, [isOpen, refresh])
      React.useEffect(() => { if (!isOpen) return undefined; const handler = event => { if (event.key === 'Escape') setOpen(false) }; document.addEventListener('keydown', handler); return () => document.removeEventListener('keydown', handler) }, [isOpen])
      React.useEffect(() => { if (!toast) return undefined; const timer = setTimeout(() => setToast(''), 1800); return () => clearTimeout(timer) }, [toast])
      if (!isOpen) return null
      return h('div', { className: 'dsh-wsc-overlay', role: 'presentation', onMouseDown: event => { if (event.target === event.currentTarget) setOpen(false) } }, h('div', { className: 'dsh-wsc-modal', role: 'dialog', 'aria-modal': true, 'aria-label': '工作区配置', onMouseDown: event => event.stopPropagation() }, h('div', { className: 'dsh-wsc-context' }, h('div', { className: 'dsh-wsc-title' }, '工作区配置', h('div', { className: 'dsh-wsc-pills' }, h(Pill, null, 'Profile: default'), h(Pill, null, 'Workspace: 当前会话')),), h('button', { className: 'dsh-wsc-close', type: 'button', 'aria-label': '关闭', onClick: () => setOpen(false) }, '×')), h('div', { className: 'dsh-wsc-body' }, h('nav', { className: 'dsh-wsc-nav', 'aria-label': '工作区配置导航' }, h('div', { className: 'dsh-wsc-nav-group' }, [['general', '常规'], ['tools', '工具'], ['skills', 'Skills']].map(item => h('button', { type: 'button', className: tab === item[0] ? 'active' : '', key: item[0], onClick: () => setLocalTab(item[0]) }, item[1]))), h('div', { className: 'dsh-wsc-nav-sep' }), h('div', { className: 'dsh-wsc-nav-group' }, h('button', { type: 'button', className: tab === 'diagnostics' ? 'active' : '', onClick: () => setLocalTab('diagnostics') }, '诊断', snapshot && snapshot.diagnostics.length ? h('span', { className: 'dsh-wsc-count' }, snapshot.diagnostics.length) : null))), h('main', { className: 'dsh-wsc-content' }, !snapshot ? h('div', { className: 'dsh-wsc-empty' }, '正在读取工作区配置…') : tab === 'general' ? h(GeneralTab, { snapshot }) : tab === 'tools' ? h(ToolsTab, { snapshot, refresh, showToast: setToast, remote }) : tab === 'skills' ? h(SkillsTab, { snapshot }) : h(DiagnosticsTab, { snapshot })))), toast ? h('div', { className: 'dsh-wsc-toast', role: 'status' }, toast) : null)
    }

    return {
      inject: ['slots', 'remote'],
      apply(ctx) {
        const disposeStyles = styles.insert(css)
        ctx.effect(() => disposeStyles, 'dsh-wsc.styles')
        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({ name: 'conversation.session.header.utilities', id: 'dsh-wsc-header', order: 30 }, HeaderButton))
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({ name: 'conversation.composer.dock', id: 'dsh-wsc-status', order: 20 }, props => h(DockStatus, { ...props, host: ctx.remote })))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'dsh-wsc-overlay', order: 100 }, props => h(Overlay, { ...props, host: ctx.remote })))
      },
    }
  },
})
