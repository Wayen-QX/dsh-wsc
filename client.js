window.__ModuleLoader__.load({
  id: 'dsh-wsc',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    let policyVersion = 0
    const getPolicyVersion = () => policyVersion
    const subscribers = new Set()
    const notify = () => subscribers.forEach(listener => listener())
    const subscribe = listener => { subscribers.add(listener); return () => { subscribers.delete(listener) } }

    const css = `
      .dsh-wsc-root { font: 13px/1.4 var(--dsh-font-family, var(--dsw-font-family, system-ui)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-page { container: dsh-wsc / inline-size; --dsh-wsc-gutter: clamp(0.75rem, 3cqi, 1.5rem); display: flex; flex-direction: column; gap: 0.75rem; min-inline-size: 0; max-inline-size: 60rem; box-sizing: border-box; }
      .dsh-wsc-lead { display: flex; flex-direction: column; gap: 0.375rem; min-inline-size: 0; }
      .dsh-wsc-pills { display: flex; flex-wrap: wrap; gap: 0.375rem; min-inline-size: 0; }
      .dsh-wsc-pill { display: inline-block; box-sizing: border-box; max-inline-size: 100%; padding: 2px 7px; overflow: hidden; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 999px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; text-overflow: ellipsis; }
      .dsh-wsc-intro { margin: 0; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-tabs { display: flex; flex-wrap: wrap; gap: 0.25rem; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-tabs button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border: 0; border-radius: 6px 6px 0 0; background: transparent; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font: inherit; cursor: pointer; }
      .dsh-wsc-tabs button:hover { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-tabs button.active { color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); font-weight: 600; box-shadow: inset 0 -2px 0 var(--dsh-accent, var(--dsw-alias-state-success-primary)); }
      .dsh-wsc-tabs button:focus-visible, .dsh-wsc-retry:focus-visible, .dsh-wsc-block-toggle:focus-visible, .dsh-wsc-switch:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      .dsh-wsc-count { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: var(--dsh-error, var(--dsw-alias-state-error-primary)); color: var(--dsh-bg-base, var(--dsw-alias-bg-base)); font: 11px/16px ui-monospace, monospace; text-align: center; }
      .dsh-wsc-panel { display: flex; flex-direction: column; gap: 0.75rem; min-inline-size: 0; }
      .dsh-wsc-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
      .dsh-wsc-filter { display: inline-flex; align-items: center; gap: 6px; }
      .dsh-wsc-toolbar-label { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-summary { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-input, .dsh-wsc-select { box-sizing: border-box; min-inline-size: 0; max-inline-size: 100%; min-height: 30px; padding: 5px 8px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 6px; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); font: inherit; }
      .dsh-wsc-input { flex: 1 1 11rem; }
      .dsh-wsc-alert, .dsh-wsc-banner { padding: 8px 10px; border-left: 3px solid var(--dsh-warning, var(--dsw-alias-state-warn-primary)); border-radius: 5px; background: color-mix(in srgb, var(--dsh-warning, var(--dsw-alias-state-warn-primary)) 14%, transparent); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-banner.error { border-left-color: var(--dsh-error, var(--dsw-alias-state-error-primary)); background: color-mix(in srgb, var(--dsh-error, var(--dsw-alias-state-error-primary)) 14%, transparent); }
      .dsh-wsc-empty { display: grid; place-items: center; min-block-size: clamp(5rem, 24cqi, 10rem); gap: 0.5rem; text-align: center; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); }
      .dsh-wsc-read-error { display: grid; justify-items: center; gap: 10px; text-align: center; }
      .dsh-wsc-retry { padding: 4px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); cursor: pointer; }
      .dsh-wsc-row { display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-items: center; min-height: 44px; gap: 0.75rem; padding-block: 4px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-row:hover { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); }
      .dsh-wsc-row > * { min-inline-size: 0; }
      .dsh-wsc-name-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-inline-size: 0; }
      .dsh-wsc-source-cell { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-inline-size: 0; }
      .dsh-wsc-block { display: flex; flex-direction: column; min-inline-size: 0; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 8px; padding: 2px 12px 4px; }
      .dsh-wsc-block-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; min-inline-size: 0; padding: 8px 0 6px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-block-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 600; }
      .dsh-wsc-block-meta { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-block-actions { display: flex; align-items: center; gap: 8px; margin-inline-start: auto; }
      .dsh-wsc-block-scope { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-block .dsh-wsc-row:last-child { border-bottom: none; }
      .dsh-wsc-cell { display: grid; gap: 1px; min-inline-size: 0; }
      .dsh-wsc-badge { justify-self: start; box-sizing: border-box; max-inline-size: min(100%, 28ch); padding: 1px 8px; overflow: hidden; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 45%, transparent); color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 11px; line-height: 1.6; white-space: nowrap; text-overflow: ellipsis; }
      .dsh-wsc-name { overflow: hidden; font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
      .dsh-wsc-sub { overflow: hidden; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }
      .dsh-wsc-block.alt { background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 35%, transparent); }
      .dsh-wsc-savebar { position: sticky; inset-block-end: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; margin-block-start: 0.25rem; padding: 0.625rem 0; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); border-top: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-savebar-text { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-savebar-actions { display: flex; align-items: center; gap: 8px; }
      .dsh-wsc-primary { padding: 6px 14px; border: 0; border-radius: 6px; background: var(--dsh-accent, var(--dsw-alias-state-success-primary)); color: #ffffff; font: inherit; font-weight: 600; cursor: pointer; }
      .dsh-wsc-primary:disabled { opacity: 0.5; cursor: default; }
      .dsh-wsc-secondary { padding: 6px 10px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 6px; background: transparent; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font: inherit; font-size: 12px; cursor: pointer; }
      .dsh-wsc-block-toggle { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: start; min-inline-size: 0; cursor: pointer; }
      .dsh-wsc-chevron { flex: none; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 11px; }
      .dsh-wsc-switch { display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px 3px 4px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 999px; background: transparent; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font: inherit; font-size: 11px; cursor: pointer; }
      .dsh-wsc-row > .dsh-wsc-switch { justify-self: end; }
      .dsh-wsc-switch.on { border-color: transparent; background: color-mix(in srgb, var(--dsh-accent, var(--dsw-alias-state-success-primary)) 14%, transparent); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-switch:disabled { opacity: 0.55; cursor: default; }
      .dsh-wsc-switch-track { position: relative; flex: none; inline-size: 24px; block-size: 13px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 999px; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-2)); transition: background 120ms ease; }
      .dsh-wsc-switch.on .dsh-wsc-switch-track { background: var(--dsh-accent, var(--dsw-alias-state-success-primary)); border-color: transparent; }
      .dsh-wsc-switch-knob { position: absolute; inset-block-start: 1px; inset-inline-start: 1px; inline-size: 9px; block-size: 9px; border-radius: 50%; background: var(--dsh-bg-surface, #ffffff); transition: transform 120ms ease; }
      .dsh-wsc-switch.on .dsh-wsc-switch-knob { inset-inline-start: 2px; transform: translateX(10px); }
      .dsh-wsc-switch-label { min-inline-size: 2.2em; text-align: start; }
      .dsh-wsc-setting { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); align-items: center; gap: 1rem; min-height: 54px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-setting-label { color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-setting-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.375rem; min-inline-size: 0; }
      .dsh-wsc-note { margin-top: 4px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-card { padding: 10px 12px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 7px; }
      .dsh-wsc-card-top, .dsh-wsc-card-bottom { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.625rem; overflow-wrap: anywhere; }
      .dsh-wsc-toast { align-self: flex-start; padding: 0.375rem 0.625rem; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
      .dsh-wsc-dock { display: flex; align-items: center; gap: 6px; min-inline-size: 0; padding: 0; line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px); }
      .dsh-wsc-dock-pill { display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box; max-inline-size: 100%; padding: 1px 8px; border: none; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit; font-variant-numeric: tabular-nums; line-height: inherit; white-space: nowrap; cursor: pointer; }
      .dsh-wsc-dock-pill svg { flex: none; width: 14px; height: 14px; }
      .dsh-wsc-dock-pill:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      .dsh-wsc-dock-pill[aria-expanded='true'] { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
      @media (hover: hover) {
        .dsh-wsc-dock-pill:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
      }
      .dsh-wsc-status-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dsh-wsc-dock-warn { overflow: hidden; color: var(--dsh-warning, var(--dsw-alias-state-warn-primary)); text-overflow: ellipsis; white-space: nowrap; }
      .dsh-wsc-popover { position: fixed; z-index: 1000; display: flex; flex-direction: column; gap: 6px; box-sizing: border-box; inline-size: min(20rem, calc(100vw - 16px)); max-block-size: min(50vh, 22rem); overflow: auto; padding: 10px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 8px; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); box-shadow: 0 12px 32px color-mix(in srgb, var(--dsw-alias-bg-base) 45%, transparent); }
      .dsh-wsc-popover-head { display: flex; align-items: center; gap: 6px; padding-block-end: 6px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-popover-head svg { flex: none; width: 14px; height: 14px; }
      .dsh-wsc-popover-list { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
      .dsh-wsc-popover-list li { display: grid; gap: 1px; min-inline-size: 0; padding: 4px 2px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-popover-list li:last-child { border-bottom: none; }
      .dsh-wsc-popover-count { font-variant-numeric: tabular-nums; }
      .dsh-wsc-popover-empty, .dsh-wsc-popover-more, .dsh-wsc-popover-foot { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      @container dsh-wsc (max-width: 39rem) {
        .dsh-wsc-row { grid-template-columns: minmax(0, 1fr); padding-block: 0.5rem; gap: 0.375rem; }
        .dsh-wsc-row > .dsh-wsc-cell { grid-column: auto; }
        .dsh-wsc-block-actions { margin-inline-start: 0; }
        .dsh-wsc-setting { grid-template-columns: minmax(0, 1fr); gap: 0.375rem; padding-block: 0.5rem; }
        .dsh-wsc-setting-meta { justify-content: flex-start; }
      }
    `

    function insertStyles(source) {
      if (typeof document === 'undefined') return () => {}
      const element = document.createElement('style')
      element.setAttribute('data-plugin', 'dsh-wsc')
      element.textContent = source
      document.head.append(element)
      return () => element.remove()
    }

    function GearIcon() {
      return h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true, focusable: false },
        h('circle', { cx: 12, cy: 12, r: 3 }),
        h('path', { d: 'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2' }),
        h('circle', { cx: 12, cy: 12, r: 7 }))
    }

    const loading = { kind: 'loading' }
    const labels = {
      zh: {
        settingsTitle: '工作区控制',
        intro: 'Profile 级工具策略、Skill 列表与诊断；此页不读取当前会话状态。',
        profileScope: 'Profile：web', workspaceUnbound: '未绑定 Workspace',
        tabGeneral: '常规', tabTools: '工具', tabSkills: 'Skills', tabDiagnostics: '诊断',
        loading: '正在读取工作区配置…', retry: '重试',
        timeout: '读取工作区配置超时，请重试。', unavailable: '工作区配置服务未加载，请重试。',
        storage: 'Host 的工作区配置存储不可用，请重试。', forbidden: '当前页面无权访问工作区配置。请重新连接后重试。',
        readFailed: '无法读取工作区配置，请重试。', connectionFailed: '无法连接工作区配置服务，请重试。',
        conflict: '配置已被修改，请重新读取后再保存。', unknownTool: '工具已不在目录中，请重新读取。',
        saved: '已保存 Profile', saveFailed: '未能保存工具策略。', saveUnconfirmed: '未能确认保存结果，正在重新读取。',
        dockReady: 'Profile 工具 · {count} 项常驻', dockLoading: '正在加载 dsh-wsc…', dockError: 'dsh-wsc 加载失败',
        dockConflicts: '⚠ {count}', residentTitle: '常驻工具', residentCount: '（{count}）', residentEmpty: '没有常驻工具',
        ptcNote: '注：dsh@0.2.2-rc.5 仅 PTC 预设可减少工具暴露',
        residentMore: '另有 {count} 项未显示', settingsHint: '完整配置见「设置 → 工作区控制」',
        sourceAll: '全部来源', sourceHost: '内置', sourceMcp: 'MCP', sourcePlugin: '插件', sourceUnknown: '未识别',
        sourceFilterAria: '按来源筛选工具', searchTools: '搜索工具名或描述', searchToolsAria: '搜索工具',
        unknownSource: '存在未识别来源的工具。来源信息不完整时，建议确认工具归属后再设置常驻策略。',
        noTools: '没有匹配的工具', noDescription: '无描述',
        onDemand: '按需', resident: '常驻',
        exposureMixed: '混合', blockScope: '整组', blockTools: '{count} 个工具',
        toolsSummary: '共 {tools} 个工具 · {sources} 个来源', sourceFilter: '来源',
        blockChanged: '来源成员已变化，已重新读取。',
        saveChanges: '保存修改', discardChanges: '撤销', pendingChanges: '{count} 项待保存',
        noPendingChanges: '没有待保存的修改',
        profileOverride: 'Profile 覆盖', hostDefault: '宿主默认',
        model: '模型', agentPreset: 'Agent Preset', permissionMode: '权限模式', reasoningEffort: '推理强度',
        newSessionOnly: '仅对新建根会话生效',
        searchSkills: '搜索 Skills（{count}）', noSkills: '没有发现 Skill',
        modelVisible: '模型可见', modelHidden: '模型隐藏', userInvocable: '允许显式调用', userRestricted: '受限',
        diagnosticsOk: '配置正常，未发现冲突', diagnosticsTitle: '当前检测到 {count} 项工具冲突', conflictBadge: '冲突',
      },
      en: {
        settingsTitle: 'Workspace control',
        intro: 'Profile-level tool policy, Skill list, and diagnostics. This page does not read the current Session state.',
        profileScope: 'Profile: web', workspaceUnbound: 'No workspace binding',
        tabGeneral: 'General', tabTools: 'Tools', tabSkills: 'Skills', tabDiagnostics: 'Diagnostics',
        loading: 'Loading workspace configuration…', retry: 'Retry',
        timeout: 'Loading workspace configuration timed out. Try again.', unavailable: 'The workspace configuration service is not loaded. Try again.',
        storage: 'The Host configuration store is unavailable. Try again.', forbidden: 'This page cannot access workspace configuration. Reconnect and try again.',
        readFailed: 'Could not load workspace configuration. Try again.', connectionFailed: 'Could not reach the workspace configuration service. Try again.',
        conflict: 'The configuration has changed. Reload it before saving again.', unknownTool: 'The tool is no longer in the catalog. Reload the list.',
        saved: 'Profile policy saved', saveFailed: 'Could not save the tool policy.', saveUnconfirmed: 'Could not confirm the save. Reloading the policy.',
        dockReady: 'Profile tools · {count} resident', dockLoading: 'Loading dsh-wsc…', dockError: 'dsh-wsc failed to load',
        dockConflicts: '⚠ {count}', residentTitle: 'Resident tools', residentCount: ' ({count})', residentEmpty: 'No resident tools',
        ptcNote: 'Note: dsh@0.2.2-rc.5 only supports tool exposure control in the PTC preset.',
        residentMore: '{count} more not shown', settingsHint: 'Full configuration is in Settings → Workspace control',
        sourceAll: 'All sources', sourceHost: 'Built-in', sourceMcp: 'MCP', sourcePlugin: 'Plugin', sourceUnknown: 'Unknown',
        sourceFilterAria: 'Filter tools by source', searchTools: 'Search tool name or description', searchToolsAria: 'Search tools',
        unknownSource: 'Some tools have an unknown source. Confirm ownership before setting a resident policy.',
        noTools: 'No matching tools', noDescription: 'No description',
        onDemand: 'On demand', resident: 'Resident',
        exposureMixed: 'Mixed', blockScope: 'Whole block', blockTools: '{count} tools',
        toolsSummary: '{tools} tools \u00b7 {sources} sources', sourceFilter: 'Source',
        blockChanged: 'Source membership changed; reloaded.',
        saveChanges: 'Save changes', discardChanges: 'Discard', pendingChanges: '{count} pending',
        noPendingChanges: 'No pending changes',
        profileOverride: 'Profile override', hostDefault: 'Host default',
        model: 'Model', agentPreset: 'Agent preset', permissionMode: 'Permission mode', reasoningEffort: 'Reasoning effort',
        newSessionOnly: 'Applies to new root sessions only',
        searchSkills: 'Search Skills ({count})', noSkills: 'No Skills found',
        modelVisible: 'Visible to model', modelHidden: 'Hidden from model', userInvocable: 'Explicit invocation allowed', userRestricted: 'Restricted',
        diagnosticsOk: 'No conflicts found', diagnosticsTitle: '{count} tool conflicts detected', conflictBadge: 'Conflict',
      },
    }
    let locale
    let translate
    const noSubscription = () => {}
    const subscribeLocale = listener => locale?.subscribe(listener) ?? noSubscription
    const getLocale = () => locale?.getSnapshot() ?? null
    const translateFallback = key => labels.zh[key] ?? key
    function useTranslate() {
      React.useSyncExternalStore(subscribeLocale, getLocale)
      return translate ?? translateFallback
    }
    const rpcMessages = {
      'gateway-unavailable': 'unavailable', 'storage-unavailable': 'storage', 'not-authorized': 'forbidden',
      'revision-conflict': 'conflict', 'unknown-tool': 'unknownTool', 'source-block-changed': 'blockChanged',
    }
    const rpcMessage = (code, fallback) => Object.hasOwn(rpcMessages, code) ? rpcMessages[code] : fallback

    async function callRpc(action, signal) {
      const response = await fetch('api/dsh-wsc', {
        method: 'POST', mode: 'same-origin', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify(action), signal,
      })
      if (response.status === 401 || response.status === 403) return { ok: false, code: 'not-authorized' }
      if (!response.headers.get('content-type')?.startsWith('application/json')) return { ok: false, code: 'gateway-unavailable' }
      const result = await response.json()
      return response.ok && result?.ok === true ? result : { ok: false, code: result?.code }
    }

    const remote = {
      snapshot: signal => callRpc({ method: 'snapshot' }, signal),
      request: (action, signal) => callRpc(action, signal),
    }

    function useSnapshot(remote, version = 0) {
      const [state, setState] = React.useState(loading)
      const [attempt, setAttempt] = React.useState(0)
      React.useEffect(() => {
        const request = new AbortController()
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)])
        const fail = message => {
          if (!request.signal.aborted) setState({ kind: 'error', message })
        }
        const onTimeout = () => fail('timeout')
        setState(loading)
        signal.addEventListener('abort', onTimeout, { once: true })
        void (async () => {
          try {
            if (typeof remote?.snapshot !== 'function') {
              fail('unavailable')
              return
            }
            const result = await remote.snapshot(signal)
            if (signal.aborted) return
            const value = result?.value
            if (!result?.ok || !value?.profile || !Array.isArray(value.tools) || !Array.isArray(value.skills) || !Array.isArray(value.diagnostics)) {
              fail(rpcMessage(result?.code, 'readFailed'))
              return
            }
            setState({ kind: 'ready', value })
          } catch {
            if (!signal.aborted) fail('connectionFailed')
          } finally {
            signal.removeEventListener('abort', onTimeout)
          }
        })()
        return () => request.abort()
      }, [remote, attempt, version])
      const retry = () => { setState(loading); setAttempt(value => value + 1) }
      return { state, retry }
    }

    function SnapshotContent({ state, retry, children }) {
      const t = useTranslate()
      if (state.kind === 'ready') return children(state.value)
      if (state.kind === 'loading') return h('div', { className: 'dsh-wsc-empty', role: 'status' }, t('loading'))
      return h('div', { className: 'dsh-wsc-empty' },
        h('div', { className: 'dsh-wsc-read-error' },
          h('div', { role: 'alert' }, t(state.message)),
          h('button', { className: 'dsh-wsc-retry', type: 'button', onClick: retry }, t('retry'))))
    }

    function usePopoverPosition(open, anchorRef) {
      const [position, setPosition] = React.useState(null)
      React.useEffect(() => {
        if (!open) return undefined
        const update = () => {
          const anchor = anchorRef.current
          if (!anchor) return
          const rect = anchor.getBoundingClientRect()
          const width = Math.min(320, window.innerWidth - 16)
          setPosition({
            left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
            bottom: Math.max(8, window.innerHeight - rect.top + 6),
          })
        }
        update()
        window.addEventListener('resize', update)
        window.addEventListener('scroll', update, true)
        return () => {
          window.removeEventListener('resize', update)
          window.removeEventListener('scroll', update, true)
        }
      }, [open])
      return position
    }

    function DockStatus() {
      const version = React.useSyncExternalStore(subscribe, getPolicyVersion)
      const { state, retry } = useSnapshot(remote, version)
      const t = useTranslate()
      const [open, setOpen] = React.useState(false)
      const anchorRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const position = usePopoverPosition(open, anchorRef)
      React.useEffect(() => {
        if (!open) return undefined
        const onPointerDown = event => {
          if (panelRef.current?.contains(event.target) || anchorRef.current?.contains(event.target)) return
          setOpen(false)
        }
        const onKeyDown = event => {
          if (event.key !== 'Escape') return
          setOpen(false)
          anchorRef.current?.focus()
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])
      const residents = state.kind === 'ready' ? state.value.tools.filter(row => row.exposure === 'resident') : []
      const conflicts = state.kind === 'ready' ? state.value.diagnostics.length : 0
      const label = state.kind === 'ready'
        ? t('dockReady').replace('{count}', String(residents.length))
        : t(state.kind === 'loading' ? 'dockLoading' : 'dockError')
      const panel = open && position && typeof document !== 'undefined'
        ? ReactDOM.createPortal(
          h('div', { ref: panelRef, className: 'dsh-wsc-popover dsh-wsc-root', role: 'dialog', 'aria-label': t('residentTitle'), style: { left: position.left, bottom: position.bottom } },
            h('div', { className: 'dsh-wsc-popover-head' },
              h(GearIcon),
              t('residentTitle'),
              h('span', { className: 'dsh-wsc-popover-count' }, t('residentCount').replace('{count}', String(residents.length)))),
            state.kind === 'ready'
              ? (residents.length === 0
                ? h('div', { className: 'dsh-wsc-popover-empty' }, t('residentEmpty'))
                : h('ul', { className: 'dsh-wsc-popover-list' }, residents.slice(0, 12).map(row => h('li', { key: row.name },
                  h('div', { className: 'dsh-wsc-name' }, row.name),
                  h('div', { className: 'dsh-wsc-sub', title: row.description }, row.description || t('noDescription'))))))
              : (state.kind === 'loading'
                ? h('div', { className: 'dsh-wsc-popover-empty' }, t('dockLoading'))
                : h('div', { className: 'dsh-wsc-popover-empty' },
                  h('span', { role: 'alert' }, t(state.message)),
                  h('button', { className: 'dsh-wsc-retry', type: 'button', onClick: retry }, t('retry')))),
            state.kind === 'ready' && residents.length > 12
              ? h('div', { className: 'dsh-wsc-popover-more' }, t('residentMore').replace('{count}', String(residents.length - 12)))
              : null,
            h('div', { className: 'dsh-wsc-popover-foot' }, t('ptcNote')),
            h('div', { className: 'dsh-wsc-popover-foot' }, t('settingsHint'))),
          document.body)
        : null
      return h(React.Fragment, null,
        h('div', { className: 'dsh-wsc-dock' },
          h('button', { ref: anchorRef, type: 'button', className: 'dsh-wsc-dock-pill', 'aria-expanded': open, 'aria-haspopup': 'dialog', onClick: () => setOpen(value => !value) },
            h(GearIcon),
            h('span', { className: 'dsh-wsc-status-text' }, label),
            conflicts > 0 ? h('span', { className: 'dsh-wsc-dock-warn' }, t('dockConflicts').replace('{count}', String(conflicts))) : null)),
        panel)
    }

    function Pill({ children }) { return h('span', { className: 'dsh-wsc-pill' }, children) }
    function SourceBadge({ source }) { return h('span', { className: 'dsh-wsc-badge' }, source) }

    function ExposureSwitch({ checked, label, disabled, onChange }) {
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked,
        className: `dsh-wsc-switch${checked ? ' on' : ''}`, disabled, onClick: onChange,
      },
        h('span', { className: 'dsh-wsc-switch-track', 'aria-hidden': true }, h('span', { className: 'dsh-wsc-switch-knob' })),
        h('span', { className: 'dsh-wsc-switch-label' }, label))
    }

    function ToolsTab({ snapshot, refresh, showToast }) {
      const [query, setQuery] = React.useState('')
      const [source, setSource] = React.useState('all')
      const [saving, setSaving] = React.useState(false)
      const [expanded, setExpanded] = React.useState(() => new Set())
      const [draftTools, setDraftTools] = React.useState({})
      const [draftBlocks, setDraftBlocks] = React.useState({})
      const t = useTranslate()
      const allRows = snapshot.tools
      const rows = allRows.filter(row => `${row.name} ${row.description} ${row.source.kind}`.toLowerCase().includes(query.toLowerCase())).filter(row => source === 'all' || row.source.kind === source)
      const unknown = allRows.some(row => row.source.kind === 'unknown')
      const sourceLabel = row => {
        const value = row.source
        if (!value || value.kind === 'unknown') return t('sourceUnknown')
        if (value.kind === 'mcp') return `MCP \u00b7 ${value.id || '?'}`
        if (value.kind === 'host') return value.label || value.id || t('sourceHost')
        return value.label || value.id || t('sourcePlugin')
      }
      const blockLabel = block => {
        if (block.id === 'unknown') return t('sourceUnknown')
        if (block.kind === 'mcp') return `MCP \u00b7 ${block.label || block.id}`
        if (block.kind === 'host') return t('sourceHost')
        return block.label || block.id
      }
      const exposureOf = row => Object.hasOwn(draftTools, row.name)
        ? draftTools[row.name]
        : Object.hasOwn(draftBlocks, row.sourceBlockId) ? draftBlocks[row.sourceBlockId] : row.exposure
      const blockExposure = block => {
        if (Object.hasOwn(draftBlocks, block.id)) return draftBlocks[block.id]
        const values = new Set(blockMembers(block.id).map(exposureOf))
        return values.size === 1 ? [...values][0] : 'mixed'
      }
      const blockMembers = blockId => allRows.filter(row => row.sourceBlockId === blockId)
      const setRowDraft = (row, exposure) => {
        const groupExposure = draftBlocks[row.sourceBlockId]
        setDraftBlocks(current => {
          if (!Object.hasOwn(current, row.sourceBlockId)) return current
          const next = { ...current }
          delete next[row.sourceBlockId]
          return next
        })
        setDraftTools(current => {
          const next = { ...current }
          if (groupExposure !== undefined) {
            for (const member of blockMembers(row.sourceBlockId)) {
              if (member.name !== row.name) next[member.name] = groupExposure
            }
          }
          next[row.name] = exposure
          return next
        })
      }
      const setBlockDraft = (block, exposure) => {
        setDraftBlocks(current => ({ ...current, [block.id]: exposure }))
        setDraftTools(current => {
          const next = { ...current }
          for (const name of block.names) delete next[name]
          return next
        })
      }
      const blocks = snapshot.sourceBlocks || []
      const blockPending = Object.keys(draftBlocks).reduce((sum, id) => sum + (blocks.find(block => block.id === id)?.names.length ?? 0), 0)
      const pendingCount = Object.keys(draftTools).length + blockPending
      const dirty = pendingCount > 0
      const discard = () => { setDraftTools({}); setDraftBlocks({}) }
      const saveDrafts = async () => {
        if (!dirty || saving) return
        setSaving(true)
        const request = new AbortController()
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20000)])
        let revision = snapshot.profile.revision
        const refreshRevision = async result => {
          if (typeof result.revision === 'number') { revision = result.revision; return }
          const fresh = await remote.snapshot(signal)
          if (fresh?.ok && typeof fresh.value?.profile?.revision === 'number') revision = fresh.value.profile.revision
        }
        const failed = result => {
          showToast(rpcMessage(result.code, 'saveFailed'))
          if (result.code === 'revision-conflict' || result.code === 'source-block-changed') refresh()
        }
        try {
          for (const [blockId, exposure] of Object.entries(draftBlocks)) {
            const block = blocks.find(candidate => candidate.id === blockId)
            if (block === undefined) continue
            const result = await remote.request({ method: 'setSourceToolPolicy', sourceBlockId: blockId, names: block.names, exposure, revision }, signal)
            if (!result.ok) { failed(result); return }
            await refreshRevision(result)
          }
          for (const [name, exposure] of Object.entries(draftTools)) {
            const result = await remote.request({ method: 'setToolPolicy', name, exposure, revision }, signal)
            if (!result.ok) { failed(result); return }
            await refreshRevision(result)
          }
          discard()
          showToast('saved')
          policyVersion++
          notify()
        } catch {
          showToast('saveUnconfirmed')
          policyVersion++
          notify()
        } finally {
          setSaving(false)
        }
      }
      const visibleByBlock = new Map()
      for (const row of rows) {
        const list = visibleByBlock.get(row.sourceBlockId) ?? []
        list.push(row)
        visibleByBlock.set(row.sourceBlockId, list)
      }
      const renderRow = row => {
        const exposure = exposureOf(row)
        return h('div', { className: 'dsh-wsc-row', key: row.name },
          h('div', { className: 'dsh-wsc-cell' },
            h('div', { className: 'dsh-wsc-name-line' },
              h('span', { className: 'dsh-wsc-name', title: row.name }, row.name),
              h('div', { className: 'dsh-wsc-source-cell' },
                h(SourceBadge, { source: sourceLabel(row) }),
                row.explicit ? h(SourceBadge, { source: t('profileOverride') }) : null)),
            h('div', { className: 'dsh-wsc-sub', title: row.description }, row.description || t('noDescription'))),
          h(ExposureSwitch, {
            checked: exposure === 'resident',
            label: exposure === 'resident' ? t('resident') : t('onDemand'),
            disabled: saving,
            onChange: () => setRowDraft(row, exposure === 'resident' ? 'on-demand' : 'resident'),
          }))
      }
      const filtering = query.trim() !== '' || source !== 'all'
      React.useEffect(() => {
        if (!filtering) return
        const visible = new Set(rows.map(row => row.sourceBlockId))
        setExpanded(current => {
          let changed = false
          const next = new Set(current)
          for (const id of visible) {
            if (!next.has(id)) { next.add(id); changed = true }
          }
          return changed ? next : current
        })
      }, [query, source])
      const toggleBlock = id => setExpanded(current => {
        const next = new Set(current)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
      const renderBlock = (block, index) => {
        const visible = visibleByBlock.get(block.id) ?? []
        const open = expanded.has(block.id)
        const exposure = blockExposure(block)
        const meta = t('blockTools').replace('{count}', String(block.names.length))
          + (exposure === 'mixed' ? ` \u00b7 ${t('exposureMixed')}` : '')
        return h('div', { className: `dsh-wsc-block${index % 2 === 1 ? ' alt' : ''}`, key: block.id },
          h('div', { className: 'dsh-wsc-block-head' },
            h('button', { className: 'dsh-wsc-block-toggle', type: 'button', 'aria-expanded': open, onClick: () => toggleBlock(block.id) },
              h('span', { className: 'dsh-wsc-chevron', 'aria-hidden': true }, open ? '\u25be' : '\u25b8'),
              h('span', { className: 'dsh-wsc-block-title' }, blockLabel(block)),
              h('span', { className: 'dsh-wsc-block-meta' }, meta)),
            h('div', { className: 'dsh-wsc-block-actions' },
              h('span', { className: 'dsh-wsc-block-scope' }, t('blockScope')),
              h(ExposureSwitch, {
                checked: exposure === 'resident',
                label: exposure === 'mixed' ? t('exposureMixed') : exposure === 'resident' ? t('resident') : t('onDemand'),
                disabled: saving,
                onChange: () => setBlockDraft(block, exposure === 'resident' ? 'on-demand' : 'resident'),
              }))),
          open ? visible.map(renderRow) : null)
      }
      const groups = blocks.length === 0
        ? rows.map(renderRow)
        : blocks.map((block, index) => ({ block, index }))
          .filter(({ block }) => (visibleByBlock.get(block.id) ?? []).length > 0)
          .map(({ block, index }) => renderBlock(block, index))
      const summary = t('toolsSummary').replace('{tools}', String(allRows.length)).replace('{sources}', String(blocks.length))
      return h(React.Fragment, null,
        h('div', { className: 'dsh-wsc-toolbar' },
          h('label', { className: 'dsh-wsc-filter' },
            h('span', { className: 'dsh-wsc-toolbar-label' }, t('sourceFilter')),
            h('select', { className: 'dsh-wsc-select', value: source, onChange: event => setSource(event.target.value), 'aria-label': t('sourceFilterAria') },
              h('option', { value: 'all' }, t('sourceAll')), h('option', { value: 'host' }, t('sourceHost')), h('option', { value: 'mcp' }, t('sourceMcp')), h('option', { value: 'plugin' }, t('sourcePlugin')), h('option', { value: 'unknown' }, t('sourceUnknown')))),
          h('input', { className: 'dsh-wsc-input', value: query, onChange: event => setQuery(event.target.value), placeholder: t('searchTools'), 'aria-label': t('searchToolsAria') })),
        h('div', { className: 'dsh-wsc-summary' }, summary),
        h('div', { className: 'dsh-wsc-note' }, t('ptcNote')),
        unknown ? h('div', { className: 'dsh-wsc-alert' }, t('unknownSource')) : null,
        rows.length === 0 ? h('div', { className: 'dsh-wsc-empty' }, t('noTools')) : groups,
        h('div', { className: 'dsh-wsc-savebar' },
          h('span', { className: 'dsh-wsc-savebar-text' }, dirty ? t('pendingChanges').replace('{count}', String(pendingCount)) : t('noPendingChanges')),
          h('div', { className: 'dsh-wsc-savebar-actions' },
            dirty ? h('button', { className: 'dsh-wsc-secondary', type: 'button', disabled: saving, onClick: discard }, t('discardChanges')) : null,
            h('button', { className: 'dsh-wsc-primary', type: 'button', disabled: !dirty || saving, onClick: () => { void saveDrafts() } }, t('saveChanges')))))
    }

    function GeneralTab({ snapshot }) {
      const t = useTranslate()
      const defaults = snapshot.profile.defaults || {}
      const rows = [
        [t('model'), defaults.model ? `${defaults.model.provider}/${defaults.model.model}` : t('hostDefault'), 'profile'],
        [t('agentPreset'), defaults.agentPreset || t('hostDefault'), defaults.agentPreset ? 'profile' : 'default'],
        [t('permissionMode'), defaults.permissionMode || t('hostDefault'), defaults.permissionMode ? 'profile' : 'default'],
        [t('reasoningEffort'), defaults.reasoningEffort || t('hostDefault'), defaults.reasoningEffort ? 'profile' : 'default'],
      ]
      return h(React.Fragment, null, rows.map(row => h('div', { className: 'dsh-wsc-setting', key: row[0] },
        h('div', null,
          h('div', { className: 'dsh-wsc-setting-label' }, row[0]),
          h('div', { className: 'dsh-wsc-note' }, t('newSessionOnly'))),
        h('div', { className: 'dsh-wsc-setting-meta' },
          h('span', { className: 'dsh-wsc-badge' }, row[1]),
          h(SourceBadge, { source: row[2] === 'profile' ? 'Profile' : t('hostDefault') })))))
    }

    function SkillsTab({ snapshot }) {
      const [query, setQuery] = React.useState('')
      const t = useTranslate()
      const rows = (snapshot.skills || []).filter(row => `${row.name} ${row.description} ${row.source}`.toLowerCase().includes(query.toLowerCase()))
      return h(React.Fragment, null,
        h('div', { className: 'dsh-wsc-toolbar' }, h('input', { className: 'dsh-wsc-input', value: query, onChange: event => setQuery(event.target.value), placeholder: t('searchSkills').replace('{count}', String(rows.length)) })),
        rows.length === 0 ? h('div', { className: 'dsh-wsc-empty' }, t('noSkills')) : rows.map(row => h('div', { className: 'dsh-wsc-row', key: row.name },
          h('div', { className: 'dsh-wsc-cell' },
            h('div', { className: 'dsh-wsc-name' }, row.name),
            h('div', { className: 'dsh-wsc-sub', title: row.description }, row.description)),
          h(SourceBadge, { source: row.source }),
          h('div', { className: 'dsh-wsc-sub' }, `${row.modelInvocable ? t('modelVisible') : t('modelHidden')} · ${row.userInvocable ? t('userInvocable') : t('userRestricted')}`))))
    }

    function DiagnosticsTab({ snapshot }) {
      const t = useTranslate()
      const rows = snapshot.diagnostics || []
      if (!rows.length) return h('div', { className: 'dsh-wsc-empty' }, h('div', null, h('div', { style: { color: 'var(--dsh-accent, var(--dsw-alias-state-success-primary))', textAlign: 'center' } }, '✓'), h('div', null, t('diagnosticsOk'))))
      return h(React.Fragment, null,
        h('div', { className: 'dsh-wsc-banner error' }, t('diagnosticsTitle').replace('{count}', String(rows.length))),
        rows.map(row => h('div', { className: 'dsh-wsc-card', key: `${row.tool}:${row.scope}` },
          h('div', { className: 'dsh-wsc-card-top' },
            h('div', { className: 'dsh-wsc-name' }, row.tool),
            h('div', { className: 'dsh-wsc-sub' }, row.observedAt)),
          h('div', { className: 'dsh-wsc-card-bottom' },
            h('div', { className: 'dsh-wsc-sub' }, row.reason),
            h('span', { className: 'dsh-wsc-badge' }, t('conflictBadge'))))))
    }

    function WorkspaceSection() {
      const [tab, setTab] = React.useState('general')
      const [toast, setToast] = React.useState('')
      const version = React.useSyncExternalStore(subscribe, getPolicyVersion)
      const { state, retry } = useSnapshot(remote, version)
      const t = useTranslate()
      const diagnosticCount = state.kind === 'ready' ? state.value.diagnostics.length : 0
      React.useEffect(() => { if (!toast) return undefined; const timer = setTimeout(() => setToast(''), 1800); return () => clearTimeout(timer) }, [toast])
      const renderTab = snapshot => {
        if (tab === 'general') return h(GeneralTab, { snapshot })
        if (tab === 'tools') return h(ToolsTab, { snapshot, refresh: retry, showToast: setToast })
        if (tab === 'skills') return h(SkillsTab, { snapshot })
        return h(DiagnosticsTab, { snapshot })
      }
      const selectTab = (id, label, count = 0) => h('button', {
        type: 'button', key: id, role: 'tab', className: tab === id ? 'active' : '', 'aria-selected': tab === id,
        onClick: () => setTab(id),
      }, label, count > 0 ? h('span', { className: 'dsh-wsc-count' }, count) : null)
      return h('section', { className: 'dsh-wsc-page dsh-wsc-root', 'aria-label': t('settingsTitle') },
        h('div', { className: 'dsh-wsc-lead' },
          h('div', { className: 'dsh-wsc-pills' }, h(Pill, null, t('profileScope')), h(Pill, null, t('workspaceUnbound'))),
          h('p', { className: 'dsh-wsc-intro' }, t('intro'))),
        h('div', { className: 'dsh-wsc-tabs', role: 'tablist', 'aria-label': t('settingsTitle') },
          selectTab('general', t('tabGeneral')), selectTab('tools', t('tabTools')), selectTab('skills', t('tabSkills')), selectTab('diagnostics', t('tabDiagnostics'), diagnosticCount)),
        h('div', { className: 'dsh-wsc-panel' }, h(SnapshotContent, { state, retry }, renderTab)),
        toast ? h('div', { className: 'dsh-wsc-toast', role: toast === 'saved' ? 'status' : 'alert' }, t(toast)) : null)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const localeService = ctx.get('locale')
        locale = localeService
        translate = localeService?.bind('dsh-wsc')
        if (localeService) {
          ctx.effect(() => localeService.register('dsh-wsc', 'zh', labels.zh), 'dsh-wsc.locale.zh')
          ctx.effect(() => localeService.register('dsh-wsc', 'en', labels.en), 'dsh-wsc.locale.en')
        }
        ctx.effect(() => insertStyles(css), 'dsh-wsc.styles')
        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dsh-wsc', order: 55, label: () => (translate ?? translateFallback)('settingsTitle') }, WorkspaceSection))
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({ name: 'conversation.composer.dock', id: 'dsh-wsc-status', order: 20 }, DockStatus))
      },
    }
  },
})
