window.__ModuleLoader__.load({
  id: 'dsh-wsc',
  factory(require) {
    const React = require('react')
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
      .dsh-wsc-root button:focus-visible, .dsh-wsc-root input:focus-visible, .dsh-wsc-root select:focus-visible, .dsh-wsc-root textarea:focus-visible, .dsh-wsc-modal button:focus-visible, .dsh-wsc-modal input:focus-visible, .dsh-wsc-modal select:focus-visible, .dsh-wsc-modal textarea:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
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
      .dsh-wsc-effective { margin-inline-start: auto; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; white-space: nowrap; }
      .dsh-wsc-effective-inline { margin-inline-start: 0; }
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
      .dsh-wsc-inline { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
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
      .dsh-wsc-popover { pointer-events: auto; }
      .dsh-wsc-popover-head { display: flex; align-items: center; gap: 6px; padding-block-end: 6px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-popover-head svg { flex: none; width: 14px; height: 14px; }
      .dsh-wsc-popover-open { display: inline-flex; align-items: center; gap: 6px; min-inline-size: 0; padding: 0; border: 0; border-radius: 4px; background: transparent; color: inherit; font: inherit; text-align: start; cursor: pointer; }
      .dsh-wsc-popover-open:hover { text-decoration: underline; }
      .dsh-wsc-popover-open:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      .dsh-wsc-popover-list { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
      .dsh-wsc-popover-list li { display: grid; gap: 1px; min-inline-size: 0; padding: 4px 2px; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-popover-list li:last-child { border-bottom: none; }
      .dsh-wsc-popover-count { margin-inline-start: auto; font-variant-numeric: tabular-nums; }
      .dsh-wsc-popover-empty, .dsh-wsc-popover-more, .dsh-wsc-popover-foot { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      @container dsh-wsc (max-width: 39rem) {
        .dsh-wsc-row { grid-template-columns: minmax(0, 1fr); padding-block: 0.5rem; gap: 0.375rem; }
        .dsh-wsc-row > .dsh-wsc-cell { grid-column: auto; }
        .dsh-wsc-block-actions { margin-inline-start: 0; }
        .dsh-wsc-setting { grid-template-columns: minmax(0, 1fr); gap: 0.375rem; padding-block: 0.5rem; }
        .dsh-wsc-setting-meta { justify-content: flex-start; }
      }
      .dsh-wsc-skill-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
      .dsh-wsc-toolbar, .dsh-wsc-skill-toolbar { position: sticky; inset-block-start: 0; z-index: 2; padding-block: 0.375rem; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); border-block-end: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-skill-toolbar .dsh-wsc-input { flex: 1 1 12rem; }
      .dsh-wsc-skill-section { display: flex; flex-direction: column; gap: 0.375rem; min-inline-size: 0; }
      .dsh-wsc-skill-section-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
      .dsh-wsc-skill-section-title { font-size: 13px; font-weight: 600; }
      .dsh-wsc-skill-divider { inline-size: 100%; margin: 0.25rem 0; border: 0; border-top: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-skill-top { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.5rem 0.625rem; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 30%, transparent); }
      .dsh-wsc-skill-row { display: flex; flex-direction: column; gap: 0.25rem; min-inline-size: 0; padding: 0.5rem 0; border-bottom: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); }
      .dsh-wsc-skill-row:last-child { border-bottom: none; }
      .dsh-wsc-skill-main { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-inline-size: 0; }
      .dsh-wsc-skill-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; min-inline-size: 0; overflow-wrap: anywhere; }
      .dsh-wsc-skill-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .dsh-wsc-skill-badge { display: inline-block; padding: 1px 6px; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 999px; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 11px; line-height: 1.5; }
      .dsh-wsc-skill-badge.effective { border-color: transparent; background: color-mix(in srgb, var(--dsh-accent, var(--dsw-alias-state-success-primary)) 16%, transparent); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); }
      .dsh-wsc-skill-badge.warn { border-color: transparent; background: color-mix(in srgb, var(--dsh-warning, var(--dsw-alias-state-warn-primary)) 16%, transparent); }
      .dsh-wsc-skill-tag { display: inline-flex; align-items: center; gap: 4px; padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, var(--dsh-accent, var(--dsw-alias-state-success-primary)) 12%, transparent); font-size: 11px; }
      .dsh-wsc-tag-remove { padding: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; line-height: 1; }
      .dsh-wsc-skill-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
      .dsh-wsc-tree { display: flex; flex-direction: column; gap: 2px; margin: 0.5rem 0; max-block-size: 14rem; overflow: auto; padding: 0.375rem; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 6px; }
      .dsh-wsc-tree-node { display: flex; flex-direction: column; gap: 2px; }
      .dsh-wsc-tree-children { margin-inline-start: 1rem; }
      .dsh-wsc-tree-button { align-self: flex-start; padding: 2px 6px; border: 0; border-radius: 4px; background: transparent; color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); font: inherit; cursor: pointer; text-align: start; }
      .dsh-wsc-tree-button:hover { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); }
      .dsh-wsc-editor { display: flex; flex-direction: column; gap: 0.5rem; }
      .dsh-wsc-editor-area { box-sizing: border-box; inline-size: 100%; min-block-size: 18rem; padding: 0.5rem; border: 1px solid var(--dsh-border-subtle, var(--dsw-alias-border-l1)); border-radius: 6px; background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-1)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; resize: vertical; }
      .dsh-wsc-skill-failure { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      .dsh-wsc-skill-footer { color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 12px; }
      @container dsh-wsc (max-width: 39rem) {
        .dsh-wsc-skill-row { gap: 0.25rem; }
        .dsh-wsc-skill-actions { gap: 4px; }
      }
      .dsh-wsc-modal-layer { pointer-events: auto; position: fixed; inset: 0; z-index: 1100; display: flex; align-items: center; justify-content: center; padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px; }
      .dsh-wsc-modal-mask { position: absolute; inset: var(--dsh-frame-chrome-top, 0px) 0 0; background: var(--dsw-alias-bg-mask-1, color-mix(in srgb, var(--dsh-bg-base, var(--dsw-alias-bg-base)) 55%, transparent)); backdrop-filter: var(--dsw-mask-blur, blur(4px)); }
      .dsh-wsc-modal { position: relative; z-index: 1; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; border-radius: var(--dsw-radius-panel, 10px); background: var(--dsh-bg-surface, var(--dsw-alias-bg-layer-2)); color: var(--dsh-text-primary, var(--dsw-alias-label-primary)); box-shadow: var(--dsw-elevation-prominent, 0 16px 48px color-mix(in srgb, var(--dsh-bg-base, var(--dsw-alias-bg-base)) 45%, transparent)); }
      .dsh-wsc-modal-head { flex: none; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 20px 24px 8px; }
      .dsh-wsc-modal-heading { min-inline-size: 0; }
      .dsh-wsc-modal:focus { outline: none; }
      .dsh-wsc-modal-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; }
      .dsh-wsc-modal-description { margin: 4px 0 0; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); font-size: 13px; line-height: 1.5; }
      .dsh-wsc-modal-close { flex: none; display: inline-flex; align-items: center; justify-content: center; inline-size: 28px; block-size: 28px; padding: 0; border: none; border-radius: var(--dsw-radius-sm, 6px); background: transparent; color: var(--dsh-text-secondary, var(--dsw-alias-label-secondary)); cursor: pointer; }
      .dsh-wsc-modal-close:hover { background: var(--dsh-surface-hover, var(--dsw-alias-bg-layer-2)); }
      .dsh-wsc-modal-close:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      .dsh-wsc-dialog-content { flex: 1; min-block-size: 0; overflow-y: auto; padding: 8px 24px 24px; }
      .dsh-wsc-dialog.dsh-wsc-dialog { box-sizing: border-box; overflow: hidden; inline-size: 800px; max-inline-size: calc(100vw - 48px); block-size: min(800px, calc(100vh - 2 * max(24px, var(--dsh-frame-overlay-top, 24px)))); max-block-size: calc(100vh - 2 * max(24px, var(--dsh-frame-overlay-top, 24px))); }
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

    function WorkspaceIcon({ size = 16 }) {
      return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false },
        h('path', { d: 'M4 7.5A1.5 1.5 0 0 1 5.5 6h4l2 2h7A1.5 1.5 0 0 1 20 9.5v7A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5z' }),
        h('path', { d: 'M4 10h16' }))
    }

    function CloseIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', 'aria-hidden': true, focusable: false },
        h('path', { d: 'M6 6l12 12M18 6L6 18' }))
    }

    const modalStack = []
    const MODAL_FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]'

    function Modal({ open, title, description, closeLabel, onClose, className, contentClassName, children }) {
      const dialogRef = React.useRef(null)
      const onCloseRef = React.useRef(onClose)
      onCloseRef.current = onClose
      React.useEffect(() => {
        if (!open) return undefined
        const dialog = dialogRef.current
        if (dialog === null) return undefined
        modalStack.push(dialog)
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
        const focusable = () => [...dialog.querySelectorAll(MODAL_FOCUSABLE)].filter(node => !node.closest('[inert], [hidden]'))
        const initial = dialog.querySelector('[data-modal-autofocus]') || focusable()[0] || dialog
        initial.focus({ preventScroll: true })
        const onKeyDown = event => {
          if (modalStack[modalStack.length - 1] !== dialog) return
          if (event.isComposing || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return
          if (event.key === 'Escape' && !event.shiftKey) {
            event.preventDefault()
            if (!event.repeat) onCloseRef.current?.()
            return
          }
          if (event.key !== 'Tab') return
          const items = focusable()
          const first = items[0] || dialog
          const last = items[items.length - 1] || dialog
          const active = document.activeElement
          if (items.length === 0 || !dialog.contains(active)) {
            event.preventDefault()
            const target = event.shiftKey ? last : first
            target.focus({ preventScroll: true })
            return
          }
          if (event.shiftKey && active === first) {
            event.preventDefault()
            last.focus({ preventScroll: true })
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            first.focus({ preventScroll: true })
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          const index = modalStack.indexOf(dialog)
          if (index !== -1) modalStack.splice(index, 1)
          if (previous?.isConnected && !previous.closest('[inert], [hidden]')) previous.focus({ preventScroll: true })
        }
      }, [open])
      if (!open) return null
      return h('div', { className: 'dsh-wsc-modal-layer', role: 'presentation' },
        h('div', { className: 'dsh-wsc-modal-mask', 'aria-hidden': true, onClick: () => onCloseRef.current?.() }),
        h('div', {
          ref: dialogRef,
          className: `dsh-wsc-modal${className ? ` ${className}` : ''}`,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': title,
          tabIndex: -1,
        },
          h('div', { className: 'dsh-wsc-modal-head' },
            h('div', { className: 'dsh-wsc-modal-heading' },
              h('h2', { className: 'dsh-wsc-modal-title' }, title),
              description ? h('p', { className: 'dsh-wsc-modal-description' }, description) : null),
            h('button', { type: 'button', className: 'dsh-wsc-modal-close', 'aria-label': closeLabel, 'data-modal-autofocus': true, onClick: () => onCloseRef.current?.() }, h(CloseIcon))),
          h('div', { className: contentClassName || 'dsh-wsc-dialog-content' }, children)))
    }

    const loading = { kind: 'loading' }
    const labels = {
      zh: {
        settingsTitle: '工作区控制',
        intro: 'Profile 级工具策略、技能管理与诊断；技能页只读取当前会话的工作区归属，不在本页展示会话内容。',
        introWorkspace: '当前工作区的工具策略、新会话默认值与诊断；技能页只读取该工作区的归属，不在本页展示会话内容。',
        profileScope: 'Profile：web', workspaceContext: '工作区：{name}', workspaceUnnamed: '未命名工作区', hostDefaultsUnavailable: '宿主未提供默认值接口',
        layerProfile: 'Profile', layerDefault: '默认', followUpper: '跟随上级', unknownWorkspace: '该工作区未登记或不可用',
        workspaceScopeNote: '工具策略按工作区保存；选择「跟随上级」即删除本层覆盖，回落到父工作区或 Profile。',
        tabGeneral: '常规', tabTools: '工具', tabSkills: 'Skills', tabDiagnostics: '诊断',
        loading: '正在读取工作区配置…', retry: '重试',
        timeout: '读取工作区配置超时，请重试。', unavailable: '工作区配置服务未加载，请重试。',
        storage: 'Host 的工作区配置存储不可用，请重试。', forbidden: '当前页面无权访问工作区配置。请重新连接后重试。',
        readFailed: '无法读取工作区配置，请重试。', connectionFailed: '无法连接工作区配置服务，请重试。',
        conflict: '配置已被修改，请重新读取后再保存。', unknownTool: '工具已不在目录中，请重新读取。',
        saved: '已保存 Profile', savedWorkspace: '已保存工作区覆盖', saveFailed: '未能保存工具策略。', saveUnconfirmed: '未能确认保存结果，正在重新读取。',
        dockReady: 'Profile 工具 · {count} 项常驻', dockLoading: '正在加载 dsh-wsc…', dockError: 'dsh-wsc 加载失败',
        dockConflicts: '⚠ {count}', residentTitle: '常驻工具', residentCount: '（{count}）', residentEmpty: '没有常驻工具',
        openWorkspaceControl: '打开工作区控制',
        ptcNote: '注：按需展示同时适用于 Native 与 PTC；Native 由 nativeOnDemand 控制（默认开启），严格 PTC 由 strictPtcOnDemand 控制。发现的工具在下一安全步骤生效。',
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
        profileOverride: 'Profile 覆盖', hostDefault: '宿主默认', staleValue: '已失效', defaultsLoading: '正在读取宿主默认设置…', defaultsLoadFailed: '无法读取宿主默认设置：{message}', defaultsConflict: '设置已在别处修改，请重新读取后再保存。', defaultsSaveFailed: '未能保存：{message}', defaultsTiming: '保存后写入当前 Profile 补丁，经宿主热重载生效。Agent Preset 与权限模式只对之后新建的会话生效；模型与推理强度对尚未产生模型请求的会话在下次请求时生效，已产生请求的会话保持原设置。', defaultsTimingWorkspace: '保存后写入当前工作区覆盖，不改动 Profile 或祖先工作区。模型、推理强度与权限模式只在新建根会话时应用；Agent Preset 在每次新对话开始时应用（含复用空白会话；请求显式指定预设时保留请求值）。', defaultsReserved: '兼容提示：WSC 旧版 profile.defaults 字段保留但不再读取或写入。', defaultsSaved: '已保存，将在新建的对话中生效', defaultsSavedWorkspace: '工作区默认值已保存', workspaceNewConversation: '每次新对话开始时生效（含复用空白会话）',
        model: '模型', agentPreset: 'Agent Preset', permissionMode: '权限模式', reasoningEffort: '推理强度', reasoningDefault: '模型默认',
        newSessionOnly: '仅对之后新建的会话生效', modelLiveUntilRecorded: '对尚未产生模型请求的会话生效；已产生请求的会话保持不变',
        searchSkills: '搜索 Skills（{count}）', searchSkillsAria: '搜索技能', noSkills: '没有发现 Skill',
        skillIntro: '管理用户技能、全部已登记工作区的技能、系统内置、预设与插件技能。文件级改动会改变宿主实际发现的技能目录；不存在运行时按工作区隐藏技能的能力。',
        skillTierSystem: '系统内置', skillTierUser: '用户', skillTierWorkspace: '工作区', skillTierPreset: '预设', skillTierPlugin: '插件',
        skillCurrentWorkspace: '当前工作区：{name}', skillTopSection: '当前工作区生效技能',
        skillNoCurrentWorkspace: '未解析到当前工作区；请从工作区入口打开，或从存在会话的设置页重试。', skillChooseWorkspace: '请选择工作区',
        skillTopEmpty: '当前工作区没有生效技能', skillAllSkills: '全部技能', skillRefresh: '刷新',
        skillLoading: '正在读取技能清单…', skillLoadFailed: '无法读取技能清单，请重试。', skillConnectionFailed: '无法连接技能管理服务，请重试。',
        skillNoMatch: '没有匹配的技能', skillNoSkills: '没有发现技能', skillCount: '{count} 项',
        skillIncomplete: '技能清单不完整：部分来源读取失败。', skillFailureScope: '{scope}：{message}', skillPresetUnavailable: '预设作用域无法枚举；仅显示全局、用户与项目层技能。',
        skillProvider: 'Provider：{value}', skillSource: '来源：{value}', skillWorkspaceAttribution: '工作区：{name}', skillPresetAttribution: '预设：{name}',
        skillPath: '正文路径：{path}', skillResourceBase: '资源基底：{path}', skillDisabled: '已禁用', skillReadOnly: '只读',
        skillReadOnlySystem: '系统内置只读', skillReadOnlyPreset: '预设只读', skillReadOnlyPlugin: '插件只读', skillReadOnlyProvider: '该来源只读',
        skillEffective: '当前工作区生效', skillShadowed: '被同名技能覆盖',
        skillInvocationModel: '模型{state}', skillInvocationUser: '用户{state}', skillInvocationAllowed: '可用', skillInvocationDisabled: '不可用',
        skillTags: '标签', skillTagFilter: '按标签筛选', skillTagAll: '全部标签', skillTagEdit: '编辑标签', skillTagAdd: '添加',
        skillTagRemove: '移除标签', skillTagPlaceholder: '输入标签后添加', skillTagsSaved: '标签已保存', skillTagsFailed: '标签保存失败',
        skillTagsInvalid: '标签不合法：单个标签最多 32 个字符，每个技能最多 20 个标签。',
        skillFiles: '文件', skillFilesTitle: '技能文件：{name}', skillLoadingFiles: '正在读取文件树…', skillFilesFailed: '无法读取技能文件树。',
        skillBinaryFile: '二进制文件（{size} 字节），仅显示元数据。', skillFileTooLarge: '文件超过 1 MiB 文本查看上限。',
        skillEditorTitle: '编辑技能文件：{name}', skillSaving: '正在保存…', skillSave: '保存', skillSaved: '已保存', skillSaveFailed: '保存失败',
        skillReadOnlyFile: '只读文件，不能保存', skillEditorLoadFailed: '无法读取该文件。', skillClose: '关闭',
        skillImportWorkspace: '导入到当前工作区', skillImporting: '正在导入…', skillImported: '已导入：{name}',
        skillImportSkipped: '已跳过同名技能：{name}', skillImportFailed: '导入失败',
        skillExists: '目标工作区已有同名技能，已跳过。', skillNeedWorkspace: '缺少当前工作区，无法导入。',
        skillExport: '导出 zip', skillExporting: '正在导出…', skillExportFailed: '导出失败', skillExportDone: '已生成 {name}',
        skillDelete: '删除', skillDeleteConfirm: '确认删除', skillDeleting: '正在删除…', skillDeleted: '已删除：{name}',
        skillDeleteFailed: '删除失败', skillDeleteCancel: '取消',
        skillDisable: '禁用', skillEnable: '启用', skillToggling: '正在切换…', skillToggleFailed: '切换失败',
        skillDisabledDone: '已禁用：{name}', skillEnabledDone: '已启用：{name}',
        skillImportZip: '导入 zip', skillImportZipWorkspace: '导入 zip 到当前工作区', skillImportZipUser: '导入 zip 到用户根',
        skillZipImporting: '正在导入 zip…', skillZipDone: 'zip 导入完成', skillZipFailed: 'zip 导入失败',
        skillEffectNote: '注意：没有运行时“按工作区隐藏技能”的能力。这里的变化作用于宿主实际发现的文件目录；修改后目录可能延迟重建，请刷新并等待稳定后新建会话观察。导入到工作区的技能由该工作区之后新建的会话看到；禁用的技能不再被宿主目录列出。',
        skillActionFailed: '操作失败', skillUnknown: '技能已不在清单中，请刷新。', skillReadOnlyError: '该技能为只读，服务端拒绝修改。',
        skillDocumentInvalid: '技能文档校验失败，未保存。', skillPathForbidden: '路径不在技能目录内或不允许访问。',
        skillTooLarge: '文件或技能超过大小上限。', zipInvalid: 'zip 包无效。', zipTooLarge: 'zip 包超过大小或条目上限。',
        skillTagsInvalidError: '标签不合法。', workspaceUnavailable: '当前工作区不可用，请重新选择。',
        modelVisible: '模型可见', modelHidden: '模型隐藏', userInvocable: '允许显式调用', userRestricted: '受限',
        diagnosticsOk: '配置正常，未发现冲突', diagnosticsTitle: '当前检测到 {count} 项工具冲突', conflictBadge: '冲突',
        menuOpen: '工作区控制…', configTitle: '工作区控制',
        configContext: '从工作区「{name}」打开。', configClose: '关闭',
      },
      en: {
        settingsTitle: 'Workspace control',
        intro: 'Profile-level tool policy, skill management, and diagnostics. The Skills tab reads only the current Session workspace attribution, never Session content.',
        introWorkspace: 'Tool policy, new-session defaults, and diagnostics for this workspace. The Skills tab reads only the current workspace attribution, never Session content.',
        profileScope: 'Profile: web', workspaceContext: 'Workspace: {name}', workspaceUnnamed: 'Unnamed workspace', hostDefaultsUnavailable: 'This Host exposes no defaults interface',
        layerProfile: 'Profile', layerDefault: 'Default', followUpper: 'Follow upper layer', unknownWorkspace: 'This workspace is unknown or unavailable',
        workspaceScopeNote: 'Tool policy is saved for this workspace; “Follow upper layer” removes this layer’s override and falls back to a parent workspace or the Profile.',
        tabGeneral: 'General', tabTools: 'Tools', tabSkills: 'Skills', tabDiagnostics: 'Diagnostics',
        loading: 'Loading workspace configuration…', retry: 'Retry',
        timeout: 'Loading workspace configuration timed out. Try again.', unavailable: 'The workspace configuration service is not loaded. Try again.',
        storage: 'The Host configuration store is unavailable. Try again.', forbidden: 'This page cannot access workspace configuration. Reconnect and try again.',
        readFailed: 'Could not load workspace configuration. Try again.', connectionFailed: 'Could not reach the workspace configuration service. Try again.',
        conflict: 'The configuration has changed. Reload it before saving again.', unknownTool: 'The tool is no longer in the catalog. Reload the list.',
        saved: 'Profile policy saved', savedWorkspace: 'Workspace override saved', saveFailed: 'Could not save the tool policy.', saveUnconfirmed: 'Could not confirm the save. Reloading the policy.',
        dockReady: 'Profile tools · {count} resident', dockLoading: 'Loading dsh-wsc…', dockError: 'dsh-wsc failed to load',
        dockConflicts: '⚠ {count}', residentTitle: 'Resident tools', residentCount: ' ({count})', residentEmpty: 'No resident tools',
        openWorkspaceControl: 'Open workspace control',
        ptcNote: 'Note: on-demand exposure applies to Native and PTC Agents. Native is controlled by nativeOnDemand (default on) and strict PTC by strictPtcOnDemand. Discovered tools take effect at the next safe step.',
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
        profileOverride: 'Profile override', hostDefault: 'Host default', staleValue: 'stale', defaultsLoading: 'Loading Host defaults…', defaultsLoadFailed: 'Could not load Host defaults: {message}', defaultsConflict: 'These settings changed elsewhere. Reload before saving again.', defaultsSaveFailed: 'Could not save: {message}', defaultsTiming: 'Saved changes write the active Profile patch and take effect after Host hot reload. Agent preset and permission mode apply only to sessions created afterwards; model and reasoning effort apply to sessions with no recorded model request at their next request, and sessions with a recorded request keep their current settings.', defaultsTimingWorkspace: 'Saved changes write the current workspace override without changing the Profile or ancestor workspaces. Model, reasoning effort, and permission mode apply only when a new root Session is created; the Agent preset applies at the start of each new conversation, including blank-Session reuse, while an explicitly requested preset is preserved.', defaultsReserved: 'Compatibility note: the legacy WSC profile.defaults fields are preserved but no longer read or written.', defaultsSaved: 'Saved; applies to new conversations', defaultsSavedWorkspace: 'Workspace defaults saved', workspaceNewConversation: 'Applies at the start of each new conversation, including blank-Session reuse',
        model: 'Model', agentPreset: 'Agent preset', permissionMode: 'Permission mode', reasoningEffort: 'Reasoning effort', reasoningDefault: 'Model default',
        newSessionOnly: 'Applies to sessions created afterwards only', modelLiveUntilRecorded: 'Applies to sessions with no recorded model request; sessions with a recorded request keep theirs',
        searchSkills: 'Search Skills ({count})', searchSkillsAria: 'Search skills', noSkills: 'No Skills found',
        skillIntro: 'Manage user skills, every registered workspace, system built-ins, presets, and plugin skills. File-level changes alter the directories the Host actually discovers; there is no runtime per-workspace skill hiding.',
        skillTierSystem: 'System built-in', skillTierUser: 'User', skillTierWorkspace: 'Workspace', skillTierPreset: 'Preset', skillTierPlugin: 'Plugin',
        skillCurrentWorkspace: 'Current workspace: {name}', skillTopSection: 'Skills effective in this workspace',
        skillNoCurrentWorkspace: 'No current workspace resolved. Open from a workspace entry or retry from Settings while a Session exists.', skillChooseWorkspace: 'Select a workspace',
        skillTopEmpty: 'No effective skills in this workspace', skillAllSkills: 'All skills', skillRefresh: 'Refresh',
        skillLoading: 'Loading skill inventory…', skillLoadFailed: 'Could not load the skill inventory. Try again.', skillConnectionFailed: 'Could not reach the skill service. Try again.',
        skillNoMatch: 'No matching skills', skillNoSkills: 'No skills found', skillCount: '{count} items',
        skillIncomplete: 'The skill inventory is incomplete: some sources failed to load.', skillFailureScope: '{scope}: {message}', skillPresetUnavailable: 'The preset scope cannot be enumerated; only global, user, and project skills are shown.',
        skillProvider: 'Provider: {value}', skillSource: 'Source: {value}', skillWorkspaceAttribution: 'Workspace: {name}', skillPresetAttribution: 'Preset: {name}',
        skillPath: 'Document: {path}', skillResourceBase: 'Resource base: {path}', skillDisabled: 'Disabled', skillReadOnly: 'Read only',
        skillReadOnlySystem: 'Read-only system built-in', skillReadOnlyPreset: 'Read-only preset', skillReadOnlyPlugin: 'Read-only plugin', skillReadOnlyProvider: 'Read-only source',
        skillEffective: 'Effective in current workspace', skillShadowed: 'Shadowed by a same-name skill',
        skillInvocationModel: 'Model {state}', skillInvocationUser: 'User {state}', skillInvocationAllowed: 'allowed', skillInvocationDisabled: 'disabled',
        skillTags: 'Tags', skillTagFilter: 'Filter by tag', skillTagAll: 'All tags', skillTagEdit: 'Edit tags', skillTagAdd: 'Add',
        skillTagRemove: 'Remove tag', skillTagPlaceholder: 'Enter a tag to add', skillTagsSaved: 'Tags saved', skillTagsFailed: 'Could not save tags',
        skillTagsInvalid: 'Invalid tags: at most 32 characters per tag and 20 tags per skill.',
        skillFiles: 'Files', skillFilesTitle: 'Skill files: {name}', skillLoadingFiles: 'Loading the file tree…', skillFilesFailed: 'Could not load the skill file tree.',
        skillBinaryFile: 'Binary file ({size} bytes); showing metadata only.', skillFileTooLarge: 'The file exceeds the 1 MiB text viewing limit.',
        skillEditorTitle: 'Edit skill file: {name}', skillSaving: 'Saving…', skillSave: 'Save', skillSaved: 'Saved', skillSaveFailed: 'Save failed',
        skillReadOnlyFile: 'Read-only file; it cannot be saved', skillEditorLoadFailed: 'Could not read this file.', skillClose: 'Close',
        skillImportWorkspace: 'Import to current workspace', skillImporting: 'Importing…', skillImported: 'Imported: {name}',
        skillImportSkipped: 'Skipped existing name: {name}', skillImportFailed: 'Import failed',
        skillExists: 'The target workspace already has a skill with this name; skipped.', skillNeedWorkspace: 'No current workspace; import is unavailable.',
        skillExport: 'Export zip', skillExporting: 'Exporting…', skillExportFailed: 'Export failed', skillExportDone: 'Created {name}',
        skillDelete: 'Delete', skillDeleteConfirm: 'Confirm delete', skillDeleting: 'Deleting…', skillDeleted: 'Deleted: {name}',
        skillDeleteFailed: 'Delete failed', skillDeleteCancel: 'Cancel',
        skillDisable: 'Disable', skillEnable: 'Enable', skillToggling: 'Switching…', skillToggleFailed: 'Switch failed',
        skillDisabledDone: 'Disabled: {name}', skillEnabledDone: 'Enabled: {name}',
        skillImportZip: 'Import zip', skillImportZipWorkspace: 'Import zip into current workspace', skillImportZipUser: 'Import zip into user root',
        skillZipImporting: 'Importing zip…', skillZipDone: 'Zip import finished', skillZipFailed: 'Zip import failed',
        skillEffectNote: 'Note: there is no runtime per-workspace skill hiding. Changes here act on the directories the Host actually discovers; the directory may rebuild after a delay, so refresh and wait before checking a new session. A skill imported into a workspace is seen by sessions created afterwards in that workspace; a disabled skill is no longer listed by the Host catalog.',
        skillActionFailed: 'Action failed', skillUnknown: 'The skill is no longer in the inventory; refresh.', skillReadOnlyError: 'The skill is read-only; the server refused the change.',
        skillDocumentInvalid: 'The skill document failed validation and was not saved.', skillPathForbidden: 'The path is outside the skill directory or is not accessible.',
        skillTooLarge: 'The file or skill exceeds a size limit.', zipInvalid: 'The zip package is invalid.', zipTooLarge: 'The zip package exceeds a size or entry limit.',
        skillTagsInvalidError: 'Tags are invalid.', workspaceUnavailable: 'The current workspace is unavailable; select it again.',
        modelVisible: 'Visible to model', modelHidden: 'Hidden from model', userInvocable: 'Explicit invocation allowed', userRestricted: 'Restricted',
        diagnosticsOk: 'No conflicts found', diagnosticsTitle: '{count} tool conflicts detected', conflictBadge: 'Conflict',
        menuOpen: 'Workspace control…', configTitle: 'Workspace control',
        configContext: 'Opened from workspace “{name}”.', configClose: 'Close',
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
      'unknown-workspace': 'unknownWorkspace', 'workspace-unavailable': 'workspaceUnavailable',
      'unknown-skill': 'skillUnknown', 'skill-read-only': 'skillReadOnlyError', 'skill-exists': 'skillExists',
      'skill-document-invalid': 'skillDocumentInvalid', 'skill-path-forbidden': 'skillPathForbidden',
      'skill-too-large': 'skillTooLarge', 'zip-invalid': 'zipInvalid', 'zip-too-large': 'zipTooLarge',
      'tags-invalid': 'skillTagsInvalidError',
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

    const wscRemote = {
      snapshot: (signal, workspaceId) => callRpc({ method: 'snapshot', ...(workspaceId ? { workspaceId } : {}) }, signal),
      request: (action, signal) => callRpc(action, signal),
    }
    let hostRemote

    const HOST_DEFAULTS = Object.freeze({
      model: 'agent-default-model',
      preset: 'agent-preset-registry',
      permission: 'permission',
    })
    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function namespaceOf(describe, ns) {
      return describe?.namespaces?.find(candidate => candidate.ns === ns)
    }

    function userHas(view, field) {
      return Boolean(view?.user && Object.hasOwn(view.user, field))
    }

    function modelKey(provider, model) {
      return `${provider}\u0000${model}`
    }

    function findModel(catalog, provider, model) {
      for (const group of catalog?.groups || []) {
        if (group.id !== provider) continue
        const candidate = (group.models || []).find(item => item.id === model)
        if (candidate) return { group, model: candidate }
      }
      return undefined
    }

    function selectedModelOf(modelView, catalog) {
      const value = modelView?.value || {}
      const fallback = catalog?.default || {}
      return {
        provider: typeof value.provider === 'string' ? value.provider : fallback.provider || '',
        model: typeof value.model === 'string' ? value.model : fallback.model || '',
        reasoningEffort: typeof value.reasoningEffort === 'string' ? value.reasoningEffort : '',
      }
    }

    function badgeLabelOf(badge, locale) {
      const text = badge?.text
      if (typeof text === 'string') return text
      if (!text || typeof text !== 'object') return ''
      const localized = text[locale] ?? text.en ?? text.zh
      if (typeof localized === 'string') return localized
      return Object.values(text).find(value => typeof value === 'string') ?? ''
    }

    function modelLabelOf(group, model, locale) {
      const badge = badgeLabelOf(model.badge, locale)
      return `${group.name} · ${model.name}${badge === '' ? '' : ` · ${badge}`}`
    }

    async function readHostDefaults() {
      if (!hostRemote?.settings || !hostRemote.session || !hostRemote.agentPresets || !hostRemote.permissionPresets) {
        throw new Error('host-defaults-remote-unavailable')
      }
      const [settingsResult, modelResult, presetResult, permissionResult] = await Promise.all([
        hostRemote.settings.describe(),
        hostRemote.session.modelCatalog(),
        hostRemote.agentPresets.list(),
        hostRemote.permissionPresets.catalog(),
      ])
      for (const result of [settingsResult, modelResult, presetResult, permissionResult]) {
        if (!result?.ok) throw new Error(result?.error?.message || 'host defaults read failed')
      }
      const modelView = namespaceOf(settingsResult.value, HOST_DEFAULTS.model)
      const presetView = namespaceOf(settingsResult.value, HOST_DEFAULTS.preset)
      const permissionView = namespaceOf(settingsResult.value, HOST_DEFAULTS.permission)
      if (!modelView || !presetView || !permissionView) throw new Error('host defaults namespace missing')
      const model = selectedModelOf(modelView, modelResult.value)
      const presetRows = presetResult.value.presets || []
      const presetValue = typeof presetView.value?.selectedDefault === 'string'
        ? presetView.value.selectedDefault
        : presetRows.find(row => row.isDefault)?.id || ''
      const permissionValue = typeof permissionView.value?.defaultPreset === 'string'
        ? permissionView.value.defaultPreset
        : permissionResult.value.defaultPreset || ''
      return {
        writable: settingsResult.value.writable === true,
        modelView, presetView, permissionView,
        modelCatalog: modelResult.value,
        presets: presetRows,
        permissionCatalog: permissionResult.value,
        model,
        presetValue,
        permissionValue,
      }
    }

    function hostWriteError(result) {
      if (result?.ok) return undefined
      const code = String(result?.error?.code || '').toLowerCase()
      return { conflict: code.includes('conflict'), message: result?.error?.message || 'settings write failed' }
    }

    async function mutateHostDefault(ns, ops, revision) {
      const result = await hostRemote.settings.mutate(ns, ops, revision)
      const failure = hostWriteError(result)
      if (failure) return { ok: false, ...failure }
      return { ok: true, view: result.value }
    }

    function useSnapshot(remote, version = 0, workspaceId = undefined) {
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
            const result = await wscRemote.snapshot(signal, workspaceId)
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
      }, [remote, attempt, version, workspaceId])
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

    const dialogState = { value: null, listeners: new Set() }
    let dialogSequence = 0
    let workspaceSectionSequence = 0
    const subscribeDialog = listener => { dialogState.listeners.add(listener); return () => { dialogState.listeners.delete(listener) } }
    const getDialogRequest = () => dialogState.value
    function setDialogRequest(next) {
      dialogState.value = next
      for (const listener of [...dialogState.listeners]) listener()
    }
    const dockPopoverState = { value: null, listeners: new Set() }
    let dockPopoverSequence = 0
    const subscribeDockPopover = listener => {
      dockPopoverState.listeners.add(listener)
      return () => { dockPopoverState.listeners.delete(listener) }
    }
    const getDockPopover = () => dockPopoverState.value
    function setDockPopover(next) {
      dockPopoverState.value = next
      for (const listener of [...dockPopoverState.listeners]) listener()
    }
    function openConfigDialog(workspaceName, workspaceId) {
      setDockPopover(null)
      setDialogRequest({
        token: ++dialogSequence,
        workspaceName: typeof workspaceName === 'string' ? workspaceName : '',
        workspaceId: typeof workspaceId === 'string' && workspaceId !== '' ? workspaceId : undefined,
      })
    }
    function closeConfigDialog() { setDialogRequest(null) }

    function WorkspaceEntryIcon() { return h(WorkspaceIcon, { size: 16 }) }
    function SettingsSectionIcon({ size }) { return h(WorkspaceIcon, { size: size ?? 16 }) }

    function ConfigDialog() {
      const request = React.useSyncExternalStore(subscribeDialog, getDialogRequest)
      const t = useTranslate()
      if (request === null) return null
      return h(Modal, {
        open: true,
        className: 'dsh-wsc-dialog',
        contentClassName: 'dsh-wsc-dialog-content',
        title: t('configTitle'),
        ...(request.workspaceName === '' ? {} : { description: t('configContext').replace('{name}', request.workspaceName) }),
        closeLabel: t('configClose'),
        onClose: closeConfigDialog,
      }, h(WorkspaceSection, { workspaceName: request.workspaceName, workspaceId: request.workspaceId }))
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

    function DockPopover({ request }) {
      const version = React.useSyncExternalStore(subscribe, getPolicyVersion)
      const { state, retry } = useSnapshot(wscRemote, version)
      const t = useTranslate()
      const anchorRef = React.useRef(null)
      anchorRef.current = request.anchor
      const position = usePopoverPosition(true, anchorRef)
      const panelRef = React.useRef(null)
      const openRef = React.useRef(null)
      const focusedRef = React.useRef(false)
      React.useEffect(() => {
        if (position === null || focusedRef.current) return
        focusedRef.current = true
        openRef.current?.focus({ preventScroll: true })
      }, [position])
      React.useEffect(() => {
        const onPointerDown = event => {
          if (panelRef.current?.contains(event.target) || request.anchor?.contains(event.target)) return
          setDockPopover(null)
        }
        const onKeyDown = event => {
          if (event.key !== 'Escape') return
          setDockPopover(null)
          request.anchor?.focus()
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [request.anchor])
      if (position === null) return null
      const residents = state.kind === 'ready' ? state.value.tools.filter(row => row.exposure === 'resident') : []
      const openWorkspaceControl = () => openConfigDialog(request.workspaceName ?? '', request.workspaceId)
      return h('div', { ref: panelRef, className: 'dsh-wsc-popover dsh-wsc-root', role: 'dialog', 'aria-label': t('residentTitle'), style: { left: position.left, bottom: position.bottom } },
        h('div', { className: 'dsh-wsc-popover-head' },
          h('button', { ref: openRef, type: 'button', className: 'dsh-wsc-popover-open', title: t('openWorkspaceControl'), 'aria-label': t('openWorkspaceControl'), 'aria-haspopup': 'dialog', onClick: openWorkspaceControl },
            h(GearIcon),
            h('span', null, t('residentTitle'))),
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
        h('div', { className: 'dsh-wsc-popover-foot' }, t('settingsHint')))
    }

    function DockPopoverOverlay() {
      const request = React.useSyncExternalStore(subscribeDockPopover, getDockPopover)
      return request === null ? null : h(DockPopover, { request, key: request.token })
    }

    function DockStatus({ sessionId, useWorkspaces }) {
      const version = React.useSyncExternalStore(subscribe, getPolicyVersion)
      const { state } = useSnapshot(wscRemote, version)
      const t = useTranslate()
      const anchorRef = React.useRef(null)
      const ownerRef = React.useRef(null)
      if (ownerRef.current === null) ownerRef.current = {}
      const popover = React.useSyncExternalStore(subscribeDockPopover, getDockPopover)
      const open = popover !== null && popover.owner === ownerRef.current
      const workspace = useWorkspaces(snapshot => sessionId === undefined ? undefined : snapshot.items.find(item => item.sessionIds.includes(sessionId)))
      const sessionRef = React.useRef(sessionId)
      React.useEffect(() => {
        if (sessionRef.current === sessionId) return
        sessionRef.current = sessionId
        const current = getDockPopover()
        if (current?.owner === ownerRef.current) setDockPopover(null)
      }, [sessionId])
      React.useEffect(() => () => {
        const current = getDockPopover()
        if (current?.owner === ownerRef.current) setDockPopover(null)
      }, [])
      const residents = state.kind === 'ready' ? state.value.tools.filter(row => row.exposure === 'resident') : []
      const conflicts = state.kind === 'ready' ? state.value.diagnostics.length : 0
      const label = state.kind === 'ready'
        ? t('dockReady').replace('{count}', String(residents.length))
        : t(state.kind === 'loading' ? 'dockLoading' : 'dockError')
      const toggle = () => {
        if (open) {
          setDockPopover(null)
          return
        }
        setDockPopover({
          anchor: anchorRef.current,
          owner: ownerRef.current,
          token: ++dockPopoverSequence,
          workspaceName: workspace?.title,
          workspaceId: workspace?.workspaceId,
        })
      }
      return h('div', { className: 'dsh-wsc-dock' },
        h('button', { ref: anchorRef, type: 'button', className: 'dsh-wsc-dock-pill', 'aria-expanded': open, 'aria-haspopup': 'dialog', onClick: toggle },
          h(GearIcon),
          h('span', { className: 'dsh-wsc-status-text' }, label),
          conflicts > 0 ? h('span', { className: 'dsh-wsc-dock-warn' }, t('dockConflicts').replace('{count}', String(conflicts))) : null))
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
      const scope = snapshot.scope
      const workspaceScope = scope && scope.kind === 'workspace' ? scope : undefined
      const workspaceId = workspaceScope?.workspaceId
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
      const ownExposure = row => workspaceScope !== undefined
        ? (row.layer && row.layer.kind === 'workspace' && row.layer.workspaceId === workspaceId ? row.exposure : 'follow')
        : row.exposure
      const exposureOf = row => Object.hasOwn(draftTools, row.name)
        ? draftTools[row.name]
        : Object.hasOwn(draftBlocks, row.sourceBlockId) ? draftBlocks[row.sourceBlockId] : ownExposure(row)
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
        let revision = workspaceScope === undefined ? snapshot.profile.revision : workspaceScope.revision
        const scopePayload = () => workspaceScope === undefined
          ? { revision }
          : { workspaceId, workspaceRevision: revision }
        const refreshRevision = async result => {
          if (typeof result.revision === 'number') { revision = result.revision; return }
          const fresh = await wscRemote.snapshot(signal, workspaceId)
          const next = workspaceScope === undefined ? fresh?.value?.profile?.revision : fresh?.value?.scope?.revision
          if (fresh?.ok && typeof next === 'number') revision = next
        }
        const failed = result => {
          showToast(rpcMessage(result.code, 'saveFailed'))
          if (result.code === 'revision-conflict' || result.code === 'source-block-changed') refresh()
        }
        try {
          for (const [blockId, exposure] of Object.entries(draftBlocks)) {
            const block = blocks.find(candidate => candidate.id === blockId)
            if (block === undefined) continue
            const result = await wscRemote.request({ method: 'setSourceToolPolicy', sourceBlockId: blockId, names: block.names, exposure, ...scopePayload() }, signal)
            if (!result.ok) { failed(result); return }
            await refreshRevision(result)
          }
          for (const [name, exposure] of Object.entries(draftTools)) {
            const result = await wscRemote.request({ method: 'setToolPolicy', name, exposure, ...scopePayload() }, signal)
            if (!result.ok) { failed(result); return }
            await refreshRevision(result)
          }
          discard()
          showToast(workspaceScope === undefined ? 'saved' : 'savedWorkspace')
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
      const layerLabel = row => {
        const layer = row.layer
        if (layer && layer.kind === 'workspace') return layer.title
        if (layer && layer.kind === 'profile') return t('layerProfile')
        return t('layerDefault')
      }
      const exposureLabel = value => value === 'resident' ? t('resident') : value === 'mixed' ? t('exposureMixed') : t('onDemand')
      const exposureSelect = (value, label, onChange) => h('select', {
        className: 'dsh-wsc-select', value, disabled: saving, 'aria-label': label, onChange: event => onChange(event.target.value),
      },
        value === 'mixed' ? h('option', { value: 'mixed', disabled: true }, t('exposureMixed')) : null,
        h('option', { value: 'follow' }, t('followUpper')),
        h('option', { value: 'on-demand' }, t('onDemand')),
        h('option', { value: 'resident' }, t('resident')))
      const renderRow = row => {
        const exposure = exposureOf(row)
        const control = workspaceScope === undefined
          ? h(ExposureSwitch, {
            checked: exposure === 'resident',
            label: exposure === 'resident' ? t('resident') : t('onDemand'),
            disabled: saving,
            onChange: () => setRowDraft(row, exposure === 'resident' ? 'on-demand' : 'resident'),
          })
          : exposureSelect(exposure, row.name, value => setRowDraft(row, value))
        return h('div', { className: 'dsh-wsc-row', key: row.name },
          h('div', { className: 'dsh-wsc-cell' },
            h('div', { className: 'dsh-wsc-name-line' },
              h('span', { className: 'dsh-wsc-name', title: row.name }, row.name),
              h('div', { className: 'dsh-wsc-source-cell' },
                h(SourceBadge, { source: sourceLabel(row) }),
                workspaceScope === undefined
                  ? row.explicit ? h(SourceBadge, { source: t('profileOverride') }) : null
                  : h(SourceBadge, { source: layerLabel(row) }),
                workspaceScope === undefined ? null : h('span', { className: 'dsh-wsc-effective' }, exposureLabel(row.exposure)))),
            h('div', { className: 'dsh-wsc-sub', title: row.description }, row.description || t('noDescription'))),
          control)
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
            workspaceScope === undefined ? null : h('span', { className: 'dsh-wsc-effective dsh-wsc-effective-inline' },
              (() => {
                const values = new Set(blockMembers(block.id).map(member => member.exposure))
                return values.size === 1 ? exposureLabel([...values][0]) : t('exposureMixed')
              })()),
            h('div', { className: 'dsh-wsc-block-actions' },
              h('span', { className: 'dsh-wsc-block-scope' }, t('blockScope')),
              workspaceScope === undefined
                ? h(ExposureSwitch, {
                  checked: exposure === 'resident',
                  label: exposure === 'mixed' ? t('exposureMixed') : exposure === 'resident' ? t('resident') : t('onDemand'),
                  disabled: saving,
                  onChange: () => setBlockDraft(block, exposure === 'resident' ? 'on-demand' : 'resident'),
                })
                : exposureSelect(exposure, blockLabel(block), value => setBlockDraft(block, value)))),
          open ? visible.map(renderRow) : null)
      }
      const groups = blocks.length === 0
        ? rows.map(renderRow)
        : blocks.map((block, index) => ({ block, index }))
          .filter(({ block }) => (visibleByBlock.get(block.id) ?? []).length > 0)
          .map(({ block, index }) => renderBlock(block, index))
      const summary = t('toolsSummary').replace('{tools}', String(allRows.length)).replace('{sources}', String(blocks.length))
      return h(React.Fragment, null,
        workspaceScope === undefined ? null : h('div', { className: 'dsh-wsc-banner' }, t('workspaceScopeNote')),
        h('div', { className: 'dsh-wsc-toolbar' },
          h('label', { className: 'dsh-wsc-filter' },
            h('span', { className: 'dsh-wsc-toolbar-label' }, t('sourceFilter')),
            h('select', { className: 'dsh-wsc-select', value: source, onChange: event => setSource(event.target.value), 'aria-label': t('sourceFilterAria') },
              h('option', { value: 'all' }, t('sourceAll')), h('option', { value: 'host' }, t('sourceHost')), h('option', { value: 'mcp' }, t('sourceMcp')), h('option', { value: 'plugin' }, t('sourcePlugin')), h('option', { value: 'unknown' }, t('sourceUnknown')))),
          h('input', { className: 'dsh-wsc-input', value: query, onChange: event => setQuery(event.target.value), placeholder: t('searchTools'), 'aria-label': t('searchToolsAria') })),
        h('div', { className: 'dsh-wsc-summary' }, summary),
        h('div', { className: 'dsh-wsc-alert' }, t('ptcNote')),
        unknown ? h('div', { className: 'dsh-wsc-alert' }, t('unknownSource')) : null,
        rows.length === 0 ? h('div', { className: 'dsh-wsc-empty' }, t('noTools')) : groups,
        h('div', { className: 'dsh-wsc-savebar' },
          h('span', { className: 'dsh-wsc-savebar-text' }, dirty ? t('pendingChanges').replace('{count}', String(pendingCount)) : t('noPendingChanges')),
          h('div', { className: 'dsh-wsc-savebar-actions' },
            dirty ? h('button', { className: 'dsh-wsc-secondary', type: 'button', disabled: saving, onClick: discard }, t('discardChanges')) : null,
            h('button', { className: 'dsh-wsc-primary', type: 'button', disabled: !dirty || saving, onClick: () => { void saveDrafts() } }, t('saveChanges')))))
    }

    function GeneralTab({ showToast, snapshot }) {
      const t = useTranslate()
      const localeId = getLocale()?.active ?? 'zh'
      const workspaceScope = snapshot?.scope?.kind === 'workspace' ? snapshot.scope : undefined
      const workspaceId = workspaceScope?.workspaceId
      const [attempt, setAttempt] = React.useState(0)
      const [state, setState] = React.useState({ kind: 'loading' })

      const readWorkspaceSnapshot = React.useCallback(async signal => {
        if (workspaceId === undefined) return undefined
        const result = await wscRemote.snapshot(signal, workspaceId)
        return result?.ok ? result.value : undefined
      }, [workspaceId])

      const applyRead = React.useCallback((data, snap) => {
        const defaults = snap?.defaults
        const values = workspaceId === undefined
          ? { model: data.model, preset: data.presetValue, permission: data.permissionValue }
          : {
            model: {
              provider: defaults?.model?.value?.provider ?? data.model.provider,
              model: defaults?.model?.value?.model ?? data.model.model,
              reasoningEffort: defaults?.reasoningEffort?.value ?? data.model.reasoningEffort ?? '',
            },
            preset: defaults?.agentPreset?.value ?? data.presetValue,
            permission: defaults?.permissionMode?.value ?? data.permissionValue,
          }
        return { kind: 'ready', data, values, saved: values, follow: {}, defaults, scopeRevision: snap?.scope?.revision ?? workspaceScope?.revision ?? 0, saving: false, errors: {} }
      }, [workspaceId])

      const load = React.useCallback(() => {
        let cancelled = false
        setState({ kind: 'loading' })
        void (async () => {
          try {
            const data = await readHostDefaults()
            const snap = await readWorkspaceSnapshot(AbortSignal.timeout(10000))
            if (!cancelled) setState(applyRead(data, snap))
          } catch (error) {
            if (cancelled) return
            const message = messageOf(error)
            setState({ kind: 'error', message: message === 'host-defaults-remote-unavailable' ? t('hostDefaultsUnavailable') : message })
          }
        })()
        return () => { cancelled = true }
      }, [attempt, applyRead, readWorkspaceSnapshot])

      React.useEffect(load, [load])

      const retry = () => setAttempt(value => value + 1)
      if (state.kind === 'loading') return h('div', { className: 'dsh-wsc-empty', role: 'status' }, t('defaultsLoading'))
      if (state.kind === 'error') return h('div', { className: 'dsh-wsc-empty' },
        h('div', { className: 'dsh-wsc-read-error' },
          h('div', { role: 'alert' }, t('defaultsLoadFailed').replace('{message}', state.message)),
          h('button', { className: 'dsh-wsc-retry', type: 'button', onClick: retry }, t('retry'))))

      const { data } = state
      const values = state.values
      const saved = state.saved
      const follow = state.follow || {}
      const saving = state.saving
      const defaults = state.defaults
      const modelHit = findModel(data.modelCatalog, values.model.provider, values.model.model)
      const efforts = modelHit?.model?.reasoning?.efforts || []
      const modelOptions = (data.modelCatalog.groups || []).flatMap(group => (group.models || []).map(model => ({
        key: modelKey(group.id, model.id), label: modelLabelOf(group, model, localeId),
        provider: group.id, model: model.id,
      })))
      const selectedModelKey = modelKey(values.model.provider, values.model.model)
      if (values.model.provider && values.model.model && !modelOptions.some(option => option.key === selectedModelKey)) {
        modelOptions.unshift({ key: selectedModelKey, label: `${values.model.provider} · ${values.model.model} (${t('staleValue')})`, provider: values.model.provider, model: values.model.model })
      }
      const presetOptions = (data.presets || []).filter(row => row.broken === undefined).map(row => ({ id: row.id, label: row.name || row.id }))
      if (values.preset && !presetOptions.some(option => option.id === values.preset)) presetOptions.unshift({ id: values.preset, label: `${values.preset} (${t('staleValue')})` })
      const permissionOptions = (data.permissionCatalog.defaultOptions || []).map(option => ({ id: option.value, label: option.name }))
      if (values.permission && !permissionOptions.some(option => option.id === values.permission)) permissionOptions.unshift({ id: values.permission, label: `${values.permission} (${t('staleValue')})` })

      const modelDirty = values.model.provider !== saved.model.provider || values.model.model !== saved.model.model
        || (values.model.reasoningEffort || '') !== (saved.model.reasoningEffort || '')
      const presetDirty = values.preset !== saved.preset
      const permissionDirty = values.permission !== saved.permission
      const pendingCount = Number(Boolean(modelDirty || follow.model || follow.reasoning)) + Number(Boolean(presetDirty || follow.preset))
        + Number(Boolean(permissionDirty || follow.permission))
      const dirty = pendingCount > 0
      const updateDraft = (field, value) => setState(current => current.kind === 'ready'
        ? {
          ...current,
          values: { ...current.values, [field]: value },
          follow: { ...current.follow, ...(field === 'model' ? { model: false, reasoning: false } : field === 'permission' ? { permission: false } : { preset: false }) },
          errors: { ...current.errors, [field]: null },
        }
        : current)
      const setFollow = field => setState(current => current.kind === 'ready'
        ? { ...current, follow: { ...current.follow, [field]: true }, errors: {} }
        : current)
      const discard = () => setState(current => current.kind === 'ready' ? { ...current, values: current.saved, follow: {}, errors: {} } : current)

      const failSave = async (field, message, conflict) => {
        if (conflict) {
          try {
            const fresh = await readHostDefaults()
            const freshValues = { model: fresh.model, preset: fresh.presetValue, permission: fresh.permissionValue }
            setState({ kind: 'ready', data: fresh, values: freshValues, saved: freshValues, follow: { model: false, reasoning: false, permission: false }, saving: false, errors: { [field]: t('defaultsConflict') } })
          } catch (error) {
            setState(current => current.kind === 'ready' ? { ...current, saving: false, errors: { ...current.errors, [field]: `${t('defaultsConflict')} ${messageOf(error)}` } } : current)
          }
          return
        }
        setState(current => current.kind === 'ready' ? { ...current, saving: false, errors: { ...current.errors, [field]: t('defaultsSaveFailed').replace('{message}', message) } } : current)
      }

      const saveProfileDefaults = async () => {
        if (!dirty || saving || !data.writable) return
        setState(current => current.kind === 'ready' ? { ...current, saving: true, errors: {} } : current)
        const next = values
        let nextData = data
        try {
          if (modelDirty) {
            const ops = [
              { op: 'set', path: ['provider'], value: next.model.provider },
              { op: 'set', path: ['model'], value: next.model.model },
              next.model.reasoningEffort ? { op: 'set', path: ['reasoningEffort'], value: next.model.reasoningEffort } : { op: 'unset', path: ['reasoningEffort'] },
            ]
            const result = await mutateHostDefault(HOST_DEFAULTS.model, ops, data.modelView.revision)
            if (!result.ok) return failSave('model', result.message, result.conflict)
            nextData = { ...nextData, modelView: result.view }
          }
          if (values.preset !== saved.preset) {
            const result = await mutateHostDefault(HOST_DEFAULTS.preset, [{ op: 'set', path: ['selectedDefault'], value: next.preset }], data.presetView.revision)
            if (!result.ok) return failSave('preset', result.message, result.conflict)
            nextData = { ...nextData, presetView: result.view }
          }
          if (permissionDirty) {
            const result = await mutateHostDefault(HOST_DEFAULTS.permission, [{ op: 'set', path: ['defaultPreset'], value: next.permission }], data.permissionView.revision)
            if (!result.ok) return failSave('permission', result.message, result.conflict)
            nextData = { ...nextData, permissionView: result.view }
          }
          setState({ kind: 'ready', data: nextData, values: next, saved: next, follow: { model: false, reasoning: false, permission: false }, saving: false, errors: {} })
          showToast('defaultsSaved')
        } catch (error) {
          setState(current => current.kind === 'ready' ? { ...current, saving: false, errors: { ...current.errors, general: t('defaultsSaveFailed').replace('{message}', messageOf(error)) } } : current)
        }
      }

      const saveWorkspaceDefaults = async () => {
        if (!dirty || saving || !data.writable || workspaceScope === undefined) return
        const ops = []
        if (follow.model) {
          ops.push({ op: 'unset', key: 'model' }, { op: 'unset', key: 'reasoningEffort' })
        } else if (modelDirty) {
          if (values.model.provider && values.model.model) ops.push({ op: 'set', key: 'model', value: { provider: values.model.provider, model: values.model.model } })
          ops.push(values.model.reasoningEffort ? { op: 'set', key: 'reasoningEffort', value: values.model.reasoningEffort } : { op: 'unset', key: 'reasoningEffort' })
        } else if (follow.reasoning) {
          ops.push({ op: 'unset', key: 'reasoningEffort' })
        }
        if (follow.preset) ops.push({ op: 'unset', key: 'agentPreset' })
        else if (presetDirty) ops.push(values.preset ? { op: 'set', key: 'agentPreset', value: values.preset } : { op: 'unset', key: 'agentPreset' })
        if (follow.permission) ops.push({ op: 'unset', key: 'permissionMode' })
        else if (permissionDirty) ops.push({ op: 'set', key: 'permissionMode', value: values.permission })
        if (ops.length === 0) return
        setState(current => current.kind === 'ready' ? { ...current, saving: true, errors: {} } : current)
        try {
          const result = await wscRemote.request({ method: 'updateWorkspaceDefaults', workspaceId, workspaceRevision: state.scopeRevision, ops }, AbortSignal.timeout(20000))
          if (!result.ok) {
            if (result.code === 'revision-conflict') {
              const snap = await readWorkspaceSnapshot(AbortSignal.timeout(10000))
              if (snap) setState({ ...applyRead(state.data, snap), errors: { general: t('defaultsConflict') } })
              else setState(current => current.kind === 'ready' ? { ...current, saving: false, errors: { general: t('defaultsConflict') } } : current)
              return
            }
            setState(current => current.kind === 'ready' ? { ...current, saving: false, errors: { general: t('defaultsSaveFailed').replace('{message}', rpcMessage(result.code, 'saveFailed')) } } : current)
            return
          }
          const snap = await readWorkspaceSnapshot(AbortSignal.timeout(10000))
          if (snap) setState(applyRead(state.data, snap))
          else setState(current => current.kind === 'ready' ? { ...current, saving: false } : current)
          showToast('defaultsSavedWorkspace')
        } catch (error) {
          setState(current => current.kind === 'ready' ? { ...current, saving: false, errors: { general: t('defaultsSaveFailed').replace('{message}', messageOf(error)) } } : current)
        }
      }

      const saveAll = () => workspaceScope === undefined ? saveProfileDefaults() : saveWorkspaceDefaults()
      const layerLabel = layer => {
        if (!layer) return ''
        if (layer.kind === 'workspace') return layer.title
        if (layer.kind === 'profile') return t('layerProfile')
        return t('layerDefault')
      }
      const layerBadge = (layer, fallbackSource) => workspaceScope === undefined
        ? h(SourceBadge, { source: fallbackSource })
        : h(SourceBadge, { source: layerLabel(layer) })
      const row = (key, label, control, meta, note, error) => h('div', { className: 'dsh-wsc-setting', key },
        h('div', null,
          h('div', { className: 'dsh-wsc-setting-label' }, label),
          h('div', { className: 'dsh-wsc-note' }, t(note)),
          error ? h('div', { className: 'dsh-wsc-note', role: 'alert' }, error) : null),
        h('div', { className: 'dsh-wsc-setting-meta' }, control, meta))
      const followButton = field => h('button', { className: 'dsh-wsc-secondary', type: 'button', disabled: saving, onClick: () => setFollow(field) }, t('followUpper'))
      const ownLayer = layer => workspaceScope !== undefined && layer?.kind === 'workspace' && layer.workspaceId === workspaceId

      const modelSelect = h('select', { className: 'dsh-wsc-select', value: selectedModelKey, disabled: saving || !data.writable || modelOptions.length === 0 || follow.model, onChange: event => {
        const [provider, model] = event.target.value.split('\u0000')
        const selected = findModel(data.modelCatalog, provider, model)
        const reasoning = selected?.model?.reasoning
        const nextEffort = reasoning?.efforts?.some(option => option.id === reasoning.defaultEffort) ? (reasoning.defaultEffort || '') : ''
        updateDraft('model', { provider, model, reasoningEffort: nextEffort })
      }, 'aria-label': t('model') },
        modelOptions.map(option => h('option', { key: option.key, value: option.key }, option.label)))
      const effortSelect = h('select', { className: 'dsh-wsc-select', value: values.model.reasoningEffort || '', disabled: saving || !data.writable || efforts.length === 0 || follow.model || follow.reasoning, onChange: event => updateDraft('model', { ...values.model, reasoningEffort: event.target.value }), 'aria-label': t('reasoningEffort') },
        h('option', { value: '' }, t('reasoningDefault')), efforts.map(option => h('option', { key: option.id, value: option.id }, option.name)))
      const presetSelectOptions = workspaceScope !== undefined && values.preset === ''
        ? [{ id: '', label: t('followUpper') }, ...presetOptions]
        : presetOptions
      const presetSelect = h('select', { className: 'dsh-wsc-select', value: values.preset, disabled: saving || !data.writable || presetSelectOptions.length === 0 || follow.preset, onChange: event => updateDraft('preset', event.target.value), 'aria-label': t('agentPreset') }, presetSelectOptions.map(option => h('option', { key: option.id, value: option.id }, option.label)))
      const permissionSelect = h('select', { className: 'dsh-wsc-select', value: values.permission, disabled: saving || !data.writable || permissionOptions.length === 0 || follow.permission, onChange: event => updateDraft('permission', event.target.value), 'aria-label': t('permissionMode') }, permissionOptions.map(option => h('option', { key: option.id, value: option.id }, option.label)))
      return h(React.Fragment, null,
        h('div', { className: 'dsh-wsc-banner' }, t(workspaceScope === undefined ? 'defaultsTiming' : 'defaultsTimingWorkspace')),

        data.modelCatalog.failures?.length ? h('div', { className: 'dsh-wsc-alert' }, data.modelCatalog.failures.map(failure => `${failure.name}: ${failure.message}`).join(' · ')) : null,
        row('model', t('model'), modelSelect,
          h('div', { className: 'dsh-wsc-inline' }, layerBadge(defaults?.model?.layer, userHas(data.modelView, 'model') || userHas(data.modelView, 'provider') ? t('profileOverride') : t('hostDefault')),
            workspaceScope === undefined || !ownLayer(defaults?.model?.layer) || follow.model ? null : followButton('model')),
          workspaceScope === undefined ? 'modelLiveUntilRecorded' : 'newSessionOnly', state.errors.model),
        row('reasoning', t('reasoningEffort'), effortSelect,
          h('div', { className: 'dsh-wsc-inline' }, layerBadge(defaults?.reasoningEffort?.layer, userHas(data.modelView, 'reasoningEffort') ? t('profileOverride') : t('hostDefault')),
            workspaceScope === undefined || !ownLayer(defaults?.reasoningEffort?.layer) || follow.reasoning ? null : followButton('reasoning')),
          workspaceScope === undefined ? 'modelLiveUntilRecorded' : 'newSessionOnly', state.errors.model),
        row('preset', t('agentPreset'), presetSelect,
          h('div', { className: 'dsh-wsc-inline' }, layerBadge(defaults?.agentPreset?.layer, userHas(data.presetView, 'selectedDefault') ? t('profileOverride') : t('hostDefault')),
            workspaceScope === undefined || !ownLayer(defaults?.agentPreset?.layer) || follow.preset ? null : followButton('preset')),
          workspaceScope === undefined ? 'newSessionOnly' : 'workspaceNewConversation', state.errors.preset),
        row('permission', t('permissionMode'), permissionSelect,
          h('div', { className: 'dsh-wsc-inline' }, layerBadge(defaults?.permissionMode?.layer, userHas(data.permissionView, 'defaultPreset') ? t('profileOverride') : t('hostDefault')),
            workspaceScope === undefined || !ownLayer(defaults?.permissionMode?.layer) || follow.permission ? null : followButton('permission')),
          'newSessionOnly', state.errors.permission),
        state.errors.general ? h('div', { className: 'dsh-wsc-note', role: 'alert' }, state.errors.general) : null,
        h('div', { className: 'dsh-wsc-note' }, t('defaultsReserved')),
        h('div', { className: 'dsh-wsc-savebar' },
          h('span', { className: 'dsh-wsc-savebar-text' }, dirty ? t('pendingChanges').replace('{count}', String(pendingCount)) : t('noPendingChanges')),
          h('div', { className: 'dsh-wsc-savebar-actions' },
            dirty ? h('button', { className: 'dsh-wsc-secondary', type: 'button', disabled: saving, onClick: discard }, t('discardChanges')) : null,
            h('button', { className: 'dsh-wsc-primary', type: 'button', disabled: !dirty || saving || !data.writable, onClick: () => { void saveAll() } }, t('saveChanges')))))
    }

    const SKILL_TIERS = [
      { id: 'system', label: 'skillTierSystem' },
      { id: 'user', label: 'skillTierUser' },
      { id: 'workspace', label: 'skillTierWorkspace' },
      { id: 'preset', label: 'skillTierPreset' },
      { id: 'plugin', label: 'skillTierPlugin' },
    ]
    const SKILL_READ_ONLY_REASONS = {
      system: 'skillReadOnlySystem', preset: 'skillReadOnlyPreset', plugin: 'skillReadOnlyPlugin', provider: 'skillReadOnlyProvider',
    }
    let uiSessionService

    function skillErrorText(result, t, fallbackKey) {
      const code = result?.code
      if (typeof code === 'string' && Object.hasOwn(rpcMessages, code)) return t(rpcMessages[code])
      if (typeof result?.message === 'string' && result.message !== '') return result.message
      return t(fallbackKey)
    }

    function readFileAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const text = String(reader.result || '')
          const comma = text.indexOf(',')
          resolve(comma >= 0 ? text.slice(comma + 1) : text)
        }
        reader.onerror = () => reject(reader.error || new Error('read failed'))
        reader.readAsDataURL(file)
      })
    }

    function downloadZipBase64(fileName, base64) {
      const binary = atob(base64)
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      anchor.click()
      URL.revokeObjectURL(url)
    }

    function useCurrentSessionId() {
      const [sessionId, setSessionId] = React.useState('')
      React.useEffect(() => {
        const current = uiSessionService?.adapter?.current
        if (!current || typeof current.getSnapshot !== 'function') {
          setSessionId('')
          return undefined
        }
        const sync = () => {
          const snapshot = current.getSnapshot()
          setSessionId(typeof snapshot?.key === 'string' ? snapshot.key : '')
        }
        sync()
        return typeof current.subscribe === 'function' ? current.subscribe(sync) : undefined
      }, [])
      return sessionId
    }

    function useSkillCatalog(workspaceId, sessionId, version) {
      const [state, setState] = React.useState(loading)
      const [attempt, setAttempt] = React.useState(0)
      React.useEffect(() => {
        const request = new AbortController()
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)])
        setState(loading)
        void (async () => {
          try {
            let result = await wscRemote.request({
              method: 'skillCatalog',
              ...(workspaceId ? { workspaceId } : sessionId ? { sessionId } : {}),
            }, signal)
            if (!result?.ok && result?.code === 'workspace-unavailable' && !workspaceId && sessionId) {
              result = await wscRemote.request({ method: 'skillCatalog' }, signal)
            }
            if (signal.aborted) return
            if (!result?.ok || !result.value || !Array.isArray(result.value.rows)) {
              const code = result?.code
              setState({ kind: 'error', message: typeof code === 'string' && Object.hasOwn(rpcMessages, code) ? rpcMessages[code] : 'skillLoadFailed' })
              return
            }
            setState({ kind: 'ready', value: result.value })
          } catch {
            if (!request.signal.aborted) setState({ kind: 'error', message: 'skillConnectionFailed' })
          }
        })()
        return () => request.abort()
      }, [workspaceId, sessionId, version, attempt])
      const retry = () => { setState(loading); setAttempt(value => value + 1) }
      return { state, retry }
    }

    function SkillTagEditor({ row, t, onSave }) {
      const [editing, setEditing] = React.useState(false)
      const [text, setText] = React.useState('')
      const save = tags => {
        setEditing(false)
        setText('')
        void onSave(tags)
      }
      return h('div', { className: 'dsh-wsc-skill-tags' },
        h('span', { className: 'dsh-wsc-skill-meta' }, t('skillTags')),
        (row.tags || []).map(tag => h('span', { className: 'dsh-wsc-skill-tag', key: tag }, tag,
          h('button', {
            className: 'dsh-wsc-tag-remove', type: 'button', title: t('skillTagRemove'), 'aria-label': t('skillTagRemove'),
            onClick: () => save(row.tags.filter(item => item !== tag)),
          }, '×'))),
        editing
          ? h(React.Fragment, null,
            h('input', {
              className: 'dsh-wsc-input dsh-wsc-tag-input', value: text,
              onChange: event => setText(event.target.value), placeholder: t('skillTagPlaceholder'),
            }),
            h('button', {
              className: 'dsh-wsc-secondary', type: 'button',
              onClick: () => {
                const tag = text.trim()
                if (tag === '') return
                save([...(row.tags || []), tag])
              },
            }, t('skillTagAdd')),
            h('button', {
              className: 'dsh-wsc-secondary', type: 'button',
              onClick: () => { setEditing(false); setText('') },
            }, t('skillDeleteCancel')))
          : h('button', { className: 'dsh-wsc-secondary', type: 'button', onClick: () => setEditing(true) }, t('skillTagEdit')))
    }

    function SkillTreeNode({ node, expanded, toggle, openFile }) {
      const isDirectory = node.kind === 'directory'
      const open = Boolean(expanded[node.path])
      return h('div', { className: 'dsh-wsc-tree-node' },
        h('button', {
          className: 'dsh-wsc-tree-button', type: 'button',
          'aria-expanded': isDirectory ? open : undefined,
          onClick: () => isDirectory ? toggle(node.path) : openFile(node.path),
        },
          h('span', { 'aria-hidden': true }, isDirectory ? (open ? '▾' : '▸') : '📄'),
          ' ',
          h('span', null, node.name)),
        isDirectory && open && node.children?.length
          ? h('div', { className: 'dsh-wsc-tree-children' },
            node.children.map(child => h(SkillTreeNode, { node: child, expanded, toggle, openFile, key: child.path })))
          : null)
    }

    function SkillFileViewer({ row, t, onClose }) {
      const [treeState, setTreeState] = React.useState(loading)
      const [expanded, setExpanded] = React.useState({})
      const [selected, setSelected] = React.useState('')
      const [fileState, setFileState] = React.useState({ kind: 'empty' })
      const [draft, setDraft] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [message, setMessage] = React.useState(null)
      React.useEffect(() => {
        const request = new AbortController()
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)])
        void (async () => {
          try {
            const result = await wscRemote.request({ method: 'skillFiles', skillKey: row.key }, signal)
            if (signal.aborted) return
            if (!result?.ok || !result.value?.root) {
              setTreeState({ kind: 'error', message: 'skillFilesFailed' })
              return
            }
            setTreeState({ kind: 'ready', value: result.value })
          } catch {
            if (!signal.aborted) setTreeState({ kind: 'error', message: 'skillConnectionFailed' })
          }
        })()
        return () => request.abort()
      }, [row.key])
      const toggle = path => setExpanded(previous => ({ ...previous, [path]: !previous[path] }))
      const openFile = path => {
        setSelected(path)
        setMessage(null)
        setFileState(loading)
        void (async () => {
          try {
            const result = await wscRemote.request({ method: 'skillRead', skillKey: row.key, path }, AbortSignal.timeout(15000))
            if (!result?.ok || !result.value) {
              setFileState({ kind: 'error', message: skillErrorText(result, t, 'skillEditorLoadFailed') })
              return
            }
            setFileState({ kind: 'ready', value: result.value })
            setDraft(typeof result.value.content === 'string' ? result.value.content : '')
          } catch {
            setFileState({ kind: 'error', message: t('skillConnectionFailed') })
          }
        })()
      }
      const save = async () => {
        if (row.readOnly || busy) return
        setBusy(true)
        setMessage(null)
        try {
          const result = await wscRemote.request({ method: 'skillWrite', skillKey: row.key, path: selected, content: draft }, AbortSignal.timeout(30000))
          if (!result?.ok) {
            setMessage({ kind: 'error', text: skillErrorText(result, t, 'skillSaveFailed') })
            return
          }
          setFileState(previous => previous.kind === 'ready' ? { kind: 'ready', value: { ...previous.value, content: draft } } : previous)
          setMessage({ kind: 'status', text: t('skillSaved') })
        } catch {
          setMessage({ kind: 'error', text: t('skillConnectionFailed') })
        } finally {
          setBusy(false)
        }
      }
      const ready = treeState.kind === 'ready'
      const fileReady = fileState.kind === 'ready' ? fileState.value : undefined
      const root = ready ? treeState.value.root : undefined
      return h(Modal, {
        open: true,
        className: 'dsh-wsc-dialog',
        contentClassName: 'dsh-wsc-dialog-content',
        title: t('skillFilesTitle').replace('{name}', row.name),
        closeLabel: t('skillClose'),
        onClose,
      }, h('div', { className: 'dsh-wsc-editor' },
        h('div', { className: 'dsh-wsc-skill-actions' },
          h('span', { className: 'dsh-wsc-skill-badge' }, t(SKILL_TIERS.find(tier => tier.id === row.tier)?.label || 'skillReadOnly')),
          row.disabled ? h('span', { className: 'dsh-wsc-skill-badge warn' }, t('skillDisabled')) : null),
        treeState.kind === 'loading' ? h('div', { className: 'dsh-wsc-empty', role: 'status' }, t('skillLoadingFiles')) : null,
        treeState.kind === 'error' ? h('div', { className: 'dsh-wsc-banner error', role: 'alert' }, t(treeState.message)) : null,
        ready ? h('div', { className: 'dsh-wsc-tree' },
          root.kind === 'file'
            ? h(SkillTreeNode, { node: root, expanded, toggle, openFile })
            : (root.children || []).map(child => h(SkillTreeNode, { node: child, expanded, toggle, openFile, key: child.path })))
          : null,
        ready && !selected ? h('div', { className: 'dsh-wsc-skill-footer' }, t('skillFilesTitle').replace('{name}', row.name)) : null,
        selected && fileState.kind === 'loading' ? h('div', { className: 'dsh-wsc-empty', role: 'status' }, t('skillLoadingFiles')) : null,
        selected && fileState.kind === 'error' ? h('div', { className: 'dsh-wsc-banner error', role: 'alert' }, fileState.message) : null,
        selected && fileReady
          ? (fileReady.binary
            ? h('div', { className: 'dsh-wsc-skill-meta' }, t('skillBinaryFile').replace('{size}', String(fileReady.size || 0)))
            : h('textarea', {
              className: 'dsh-wsc-editor-area', value: draft, readOnly: row.readOnly,
              onChange: event => setDraft(event.target.value), spellCheck: false,
            }))
          : null,
        selected ? h('div', { className: 'dsh-wsc-skill-actions' },
          h('span', { className: 'dsh-wsc-skill-meta' }, selected),
          row.readOnly
            ? h('span', { className: 'dsh-wsc-skill-badge warn' }, t('skillReadOnlyFile'))
            : h('button', {
              className: 'dsh-wsc-primary', type: 'button', disabled: busy || !fileReady || fileReady.binary,
              onClick: () => { void save() },
            }, t('skillSave')),
          h('button', { className: 'dsh-wsc-secondary', type: 'button', onClick: onClose }, t('skillClose'))) : null,
        message ? h('div', { className: message.kind === 'error' ? 'dsh-wsc-banner error' : 'dsh-wsc-toast', role: message.kind === 'error' ? 'alert' : 'status' }, message.text) : null))
    }

    function SkillRowView({
      row, t, busyKey, pendingDelete, currentWorkspaceId,
      onView, onExport, onImport, onDelete, onCancelDelete, onToggle, onSaveTags,
    }) {
      const tierLabel = t(SKILL_TIERS.find(tier => tier.id === row.tier)?.label || 'tabSkills')
      const readOnlyLabel = t(row.readOnlyReason ? SKILL_READ_ONLY_REASONS[row.readOnlyReason] || 'skillReadOnly' : 'skillReadOnly')
      const resourceText = row.resourceBase
        ? (row.resourceBase.kind === 'directory' ? row.resourceBase.path : row.resourceBase.kind === 'url' ? row.resourceBase.url : row.resourceBase.description)
        : undefined
      const canWrite = (row.tier === 'user' || row.tier === 'workspace') && !row.readOnly
      const canImport = currentWorkspaceId !== undefined && !row.effective
        && (row.tier === 'user' || row.tier === 'workspace')
      const busy = key => busyKey === `${key}:${row.key}`
      const exportLabel = busy('export') ? t('skillExporting') : t('skillExport')
      const importLabel = busy('import') ? t('skillImporting') : t('skillImportWorkspace')
      const toggleLabel = busy('toggle') ? t('skillToggling') : t(row.disabled ? 'skillEnable' : 'skillDisable')
      const deleteLabel = busy('delete') ? t('skillDeleting')
        : pendingDelete === row.key ? t('skillDeleteConfirm') : t('skillDelete')
      return h('div', { className: 'dsh-wsc-skill-row' },
        h('div', { className: 'dsh-wsc-skill-main' },
          h('span', { className: 'dsh-wsc-name' }, row.name),
          h('span', { className: 'dsh-wsc-skill-badge' }, tierLabel),
          row.effective ? h('span', { className: 'dsh-wsc-skill-badge effective' }, t('skillEffective')) : null,
          row.disabled ? h('span', { className: 'dsh-wsc-skill-badge warn' }, t('skillDisabled')) : null,
          row.readOnly ? h('span', { className: 'dsh-wsc-skill-badge' }, readOnlyLabel) : null,
          row.shadowedBy ? h('span', { className: 'dsh-wsc-skill-badge warn' }, t('skillShadowed')) : null),
        h('div', { className: 'dsh-wsc-skill-meta' },
          h('span', null, t('skillProvider').replace('{value}', row.provider)),
          h('span', null, t('skillSource').replace('{value}', row.source)),
          row.workspaceTitle ? h('span', null, t('skillWorkspaceAttribution').replace('{name}', row.workspaceTitle)) : null,
          row.preset ? h('span', null, t('skillPresetAttribution').replace('{name}', row.preset)) : null,
          h('span', null, `${t('skillInvocationModel').replace('{state}', row.modelInvocable ? t('skillInvocationAllowed') : t('skillInvocationDisabled'))} · ${t('skillInvocationUser').replace('{state}', row.userInvocable ? t('skillInvocationAllowed') : t('skillInvocationDisabled'))}`),
          row.description ? h('span', null, row.description) : null,
          row.whenToUse ? h('span', null, row.whenToUse) : null,
          row.path ? h('span', null, t('skillPath').replace('{path}', row.path)) : null,
          resourceText ? h('span', null, t('skillResourceBase').replace('{path}', resourceText)) : null),
        h(SkillTagEditor, {
          row, t, onSave: tags => onSaveTags(row, tags),
        }),
        h('div', { className: 'dsh-wsc-skill-actions' },
          row.path ? h('button', { className: 'dsh-wsc-secondary', type: 'button', onClick: () => onView(row) }, t('skillFiles')) : null,
          row.path ? h('button', {
            className: 'dsh-wsc-secondary', type: 'button', disabled: busy('export'),
            onClick: () => { void onExport(row) },
          }, exportLabel) : null,
          canImport ? h('button', {
            className: 'dsh-wsc-secondary', type: 'button', disabled: busy('import') || busyKey !== '',
            onClick: () => { void onImport(row) },
          }, importLabel) : null,
          canWrite ? h('button', {
            className: 'dsh-wsc-secondary', type: 'button', disabled: busy('toggle'),
            onClick: () => { void onToggle(row) },
          }, toggleLabel) : null,
          canWrite
            ? (pendingDelete === row.key
              ? h(React.Fragment, null,
                h('button', {
                  className: 'dsh-wsc-primary', type: 'button', disabled: busy('delete'),
                  onClick: () => { void onDelete(row) },
                }, deleteLabel),
                h('button', { className: 'dsh-wsc-secondary', type: 'button', onClick: () => onCancelDelete(row) }, t('skillDeleteCancel')))
              : h('button', { className: 'dsh-wsc-secondary', type: 'button', onClick: () => onDelete(row) }, deleteLabel))
            : null))
    }

    function SkillsTab({ workspaceId, sessionId }) {
      const t = useTranslate()
      const [query, setQuery] = React.useState('')
      const [tagFilter, setTagFilter] = React.useState('')
      const [version, setVersion] = React.useState(0)
      const [collapsed, setCollapsed] = React.useState({})
      const [busyKey, setBusyKey] = React.useState('')
      const [message, setMessage] = React.useState(null)
      const [viewer, setViewer] = React.useState(null)
      const [pendingDelete, setPendingDelete] = React.useState('')
      const [zipBusy, setZipBusy] = React.useState(false)
      const fileInputRef = React.useRef(null)
      const { state, retry } = useSkillCatalog(workspaceId, sessionId, version)
      const rows = state.kind === 'ready' ? state.value.rows || [] : []
      const allTags = [...new Set(rows.flatMap(row => row.tags || []))].sort((left, right) => left.localeCompare(right))
      const activeTagFilter = tagFilter !== '' && allTags.includes(tagFilter) ? tagFilter : ''
      React.useEffect(() => {
        if (state.kind === 'ready' && tagFilter !== '' && activeTagFilter === '') setTagFilter('')
      }, [state.kind, tagFilter, activeTagFilter])
      const refresh = () => setVersion(value => value + 1)
      if (state.kind === 'loading') return h('div', { className: 'dsh-wsc-empty', role: 'status' }, t('skillLoading'))
      if (state.kind === 'error') {
        return h('div', { className: 'dsh-wsc-empty' },
          h('div', { className: 'dsh-wsc-read-error' },
            h('div', { role: 'alert' }, t(state.message)),
            h('button', { className: 'dsh-wsc-retry', type: 'button', onClick: retry }, t('retry'))))
      }
      const value = state.value
      const currentWorkspaceId = value.currentWorkspace?.id
      const needle = query.trim().toLowerCase()
      const filtered = rows.filter(row => {
        if (activeTagFilter !== '' && !(row.tags || []).includes(activeTagFilter)) return false
        if (needle === '') return true
        return [row.name, row.description, row.whenToUse, row.provider, row.source, row.workspaceTitle, row.preset, ...(row.tags || [])]
          .filter(Boolean).join(' ').toLowerCase().includes(needle)
      })
      const report = (kind, text) => setMessage({ kind, text })
      const importSummary = payload => {
        const imported = (payload?.imported || []).join(', ')
        const skipped = (payload?.skipped || []).join(', ')
        const parts = []
        if (imported !== '') parts.push(t('skillImported').replace('{name}', imported))
        if (skipped !== '') parts.push(t('skillImportSkipped').replace('{name}', skipped))
        return parts.join(' · ') || t('skillZipDone')
      }
      const run = async (key, action, successText) => {
        setBusyKey(key)
        setMessage(null)
        try {
          const result = await action()
          if (!result?.ok) {
            report('error', skillErrorText(result, t, 'skillActionFailed'))
            return
          }
          report('status', typeof successText === 'function' ? successText(result.value) : successText)
          refresh()
        } catch {
          report('error', t('skillConnectionFailed'))
        } finally {
          setBusyKey('')
        }
      }
      const saveTags = (row, tags) => run(`tags:${row.key}`, () => wscRemote.request({ method: 'skillSetTags', skillKey: row.key, tags }, AbortSignal.timeout(20000)), t('skillTagsSaved'))
      const exportSkill = row => run(`export:${row.key}`, async () => {
        const result = await wscRemote.request({ method: 'skillExport', skillKey: row.key }, AbortSignal.timeout(30000))
        if (result?.ok && result.value?.fileName && result.value?.zipBase64) downloadZipBase64(result.value.fileName, result.value.zipBase64)
        return result
      }, payload => t('skillExportDone').replace('{name}', payload?.fileName || `${row.name}.zip`))
      const importSkill = row => {
        if (currentWorkspaceId === undefined) {
          report('error', t('skillNeedWorkspace'))
          return Promise.resolve()
        }
        return run(`import:${row.key}`, () => wscRemote.request({ method: 'skillImport', skillKey: row.key, workspaceId: currentWorkspaceId }, AbortSignal.timeout(30000)), importSummary)
      }
      const toggleSkill = row => run(`toggle:${row.key}`, () => wscRemote.request({ method: 'skillToggle', skillKey: row.key, enable: row.disabled }, AbortSignal.timeout(30000)),
        () => t(row.disabled ? 'skillEnabledDone' : 'skillDisabledDone').replace('{name}', row.name))
      const deleteSkill = row => {
        setPendingDelete('')
        return run(`delete:${row.key}`, () => wscRemote.request({ method: 'skillDelete', skillKey: row.key }, AbortSignal.timeout(30000)),
          () => t('skillDeleted').replace('{name}', row.name))
      }
      const importZip = async event => {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (!file) return
        setZipBusy(true)
        setMessage(null)
        try {
          const zipBase64 = await readFileAsBase64(file)
          const result = await wscRemote.request({
            method: 'skillImportZip', zipBase64,
            target: workspaceId ? 'workspace' : 'user',
            ...(workspaceId ? { workspaceId } : {}),
          }, AbortSignal.timeout(60000))
          if (!result?.ok) {
            report('error', skillErrorText(result, t, 'skillZipFailed'))
            return
          }
          report('status', importSummary(result.value))
          refresh()
        } catch {
          report('error', t('skillZipFailed'))
        } finally {
          setZipBusy(false)
        }
      }
      const toggleTier = id => setCollapsed(previous => ({ ...previous, [id]: !previous[id] }))
      const tierSections = SKILL_TIERS.map(tier => ({ ...tier, rows: filtered.filter(row => row.tier === tier.id) }))
      const topRows = filtered.filter(row => row.effective && !row.disabled)
      const topDisabledRows = currentWorkspaceId === undefined
        ? []
        : filtered.filter(row => row.disabled && (row.workspaceId === undefined || row.workspaceId === currentWorkspaceId))
      const currentCollapsed = Boolean(collapsed.current)
      const topSection = value.currentWorkspace
        ? h('div', { className: 'dsh-wsc-skill-top' },
          h('button', {
            className: 'dsh-wsc-block-toggle dsh-wsc-skill-section-head', type: 'button',
            'aria-expanded': !currentCollapsed, onClick: () => toggleTier('current'),
          },
            h('span', { className: 'dsh-wsc-chevron', 'aria-hidden': true }, currentCollapsed ? '▸' : '▾'),
            h('span', { className: 'dsh-wsc-skill-section-title' }, t('skillCurrentWorkspace').replace('{name}', value.currentWorkspace.title)),
            h('span', { className: 'dsh-wsc-skill-meta' }, t('skillTopSection'))),
          currentCollapsed
            ? null
            : topRows.length === 0
              ? h('div', { className: 'dsh-wsc-skill-footer' }, t('skillTopEmpty'))
              : topRows.map(row => h(SkillRowView, {
                row, t, busyKey, pendingDelete, currentWorkspaceId,
                key: `top:${row.key}`,
                onView: setViewer, onExport: exportSkill, onImport: importSkill, onToggle: toggleSkill,
                onDelete: row0 => pendingDelete === row0.key ? deleteSkill(row0) : setPendingDelete(row0.key),
                onCancelDelete: () => setPendingDelete(''), onSaveTags: saveTags,
              })))
        : h('div', { className: 'dsh-wsc-banner' }, t('skillNoCurrentWorkspace'))
      const disabledSection = topDisabledRows.length === 0
        ? null
        : h('div', { className: 'dsh-wsc-skill-top' },
          h('button', {
            className: 'dsh-wsc-block-toggle dsh-wsc-skill-section-head', type: 'button',
            'aria-expanded': !collapsed.disabled, onClick: () => toggleTier('disabled'),
          },
            h('span', { className: 'dsh-wsc-chevron', 'aria-hidden': true }, collapsed.disabled ? '▸' : '▾'),
            h('span', { className: 'dsh-wsc-skill-section-title' }, t('skillDisabled')),
            h('span', { className: 'dsh-wsc-skill-meta' }, t('skillCount').replace('{count}', String(topDisabledRows.length)))),
          collapsed.disabled
            ? null
            : topDisabledRows.map(row => h(SkillRowView, {
              row, t, busyKey, pendingDelete, currentWorkspaceId,
              key: `disabled:${row.key}`,
              onView: setViewer, onExport: exportSkill, onImport: importSkill, onToggle: toggleSkill,
              onDelete: row0 => pendingDelete === row0.key ? deleteSkill(row0) : setPendingDelete(row0.key),
              onCancelDelete: () => setPendingDelete(''), onSaveTags: saveTags,
            })))
      return h(React.Fragment, null,
        h('p', { className: 'dsh-wsc-intro' }, t('skillIntro')),
        h('div', { className: 'dsh-wsc-skill-toolbar' },
          h('input', {
            className: 'dsh-wsc-input', value: query, onChange: event => setQuery(event.target.value),
            placeholder: t('searchSkills').replace('{count}', String(filtered.length)),
            'aria-label': t('searchSkillsAria'),
          }),
          h('select', {
            className: 'dsh-wsc-select', value: activeTagFilter, 'aria-label': t('skillTagFilter'),
            onChange: event => setTagFilter(event.target.value),
          }, h('option', { value: '' }, t('skillTagAll')), allTags.map(tag => h('option', { value: tag, key: tag }, tag))),
          h('button', { className: 'dsh-wsc-secondary', type: 'button', onClick: refresh }, t('skillRefresh')),
          h('button', {
            className: 'dsh-wsc-secondary', type: 'button', disabled: zipBusy,
            onClick: () => fileInputRef.current?.click(),
          }, zipBusy ? t('skillZipImporting') : workspaceId ? t('skillImportZipWorkspace') : t('skillImportZipUser')),
          h('input', {
            ref: fileInputRef, type: 'file', accept: '.zip,application/zip', style: { display: 'none' },
            onChange: event => { void importZip(event) },
          })),
        h('div', { className: 'dsh-wsc-skill-footer' }, t('skillEffectNote')),
        value.complete === false ? h('div', { className: 'dsh-wsc-banner' },
          h('div', null, t('skillIncomplete')),
          (value.failures || []).map(failure => h('div', { className: 'dsh-wsc-skill-failure', key: `${failure.scope}:${failure.message}` },
            t('skillFailureScope').replace('{scope}', failure.scope).replace('{message}', failure.message)))) : null,
        value.presetScope === 'unavailable' ? h('div', { className: 'dsh-wsc-banner' }, t('skillPresetUnavailable')) : null,
        message ? h('div', { className: message.kind === 'error' ? 'dsh-wsc-banner error' : 'dsh-wsc-toast', role: message.kind === 'error' ? 'alert' : 'status' }, message.text) : null,
        topSection,
        disabledSection,
        h('hr', { className: 'dsh-wsc-skill-divider' }),
        h('div', { className: 'dsh-wsc-skill-section-head' },
          h('span', { className: 'dsh-wsc-skill-section-title' }, t('skillAllSkills')),
          h('span', { className: 'dsh-wsc-skill-meta' }, t('skillCount').replace('{count}', String(rows.length)))),
        filtered.length === 0
          ? h('div', { className: 'dsh-wsc-empty' }, t(rows.length === 0 ? 'skillNoSkills' : 'skillNoMatch'))
          : tierSections.map(section => h('div', { className: 'dsh-wsc-skill-section', key: section.id },
            h('button', {
              className: 'dsh-wsc-block-toggle dsh-wsc-skill-section-head', type: 'button', 'aria-expanded': !collapsed[section.id],
              onClick: () => toggleTier(section.id),
            },
              h('span', { className: 'dsh-wsc-chevron', 'aria-hidden': true }, collapsed[section.id] ? '▸' : '▾'),
              h('span', { className: 'dsh-wsc-skill-section-title' }, t(section.label)),
              h('span', { className: 'dsh-wsc-skill-meta' }, t('skillCount').replace('{count}', String(section.rows.length)))),
            collapsed[section.id] ? null : section.rows.map(row => h(SkillRowView, {
              row, t, busyKey, pendingDelete, currentWorkspaceId,
              key: row.key,
              onView: setViewer, onExport: exportSkill, onImport: importSkill, onToggle: toggleSkill,
              onDelete: row0 => pendingDelete === row0.key ? deleteSkill(row0) : setPendingDelete(row0.key),
              onCancelDelete: () => setPendingDelete(''), onSaveTags: saveTags,
            })))),
        viewer ? h(SkillFileViewer, { row: viewer, t, onClose: () => setViewer(null) }) : null)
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

    function WorkspaceSection({ workspaceName, workspaceId }) {
      const [tab, setTab] = React.useState('general')
      const [toast, setToast] = React.useState('')
      const version = React.useSyncExternalStore(subscribe, getPolicyVersion)
      const { state, retry } = useSnapshot(wscRemote, version, workspaceId)
      const t = useTranslate()
      const sessionId = useCurrentSessionId()
      const diagnosticCount = state.kind === 'ready' ? state.value.diagnostics.length : 0
      const instanceRef = React.useRef(null)
      if (instanceRef.current === null) instanceRef.current = String(++workspaceSectionSequence)
      const tabSetId = `dsh-wsc-tabs-${instanceRef.current}`
      const panelId = `dsh-wsc-panel-${instanceRef.current}`
      const tabRefs = React.useRef({})
      const workspaceScoped = workspaceId !== undefined
      const scopeName = typeof workspaceName === 'string' && workspaceName !== '' ? workspaceName : t('workspaceUnnamed')
      React.useEffect(() => { if (!toast) return undefined; const timer = setTimeout(() => setToast(''), 1800); return () => clearTimeout(timer) }, [toast])
      const tabItems = [
        { id: 'general', label: t('tabGeneral') },
        { id: 'tools', label: t('tabTools') },
        { id: 'skills', label: t('tabSkills') },
        { id: 'diagnostics', label: t('tabDiagnostics'), count: diagnosticCount },
      ]
      const activateTab = id => {
        setTab(id)
        tabRefs.current[id]?.focus()
      }
      const onTabKeyDown = (event, index) => {
        let next = index
        if (event.key === 'ArrowRight') next = index + 1
        else if (event.key === 'ArrowLeft') next = index - 1
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = tabItems.length - 1
        else return
        event.preventDefault()
        activateTab(tabItems[(next + tabItems.length) % tabItems.length].id)
      }
      const renderTab = snapshot => {
        if (tab === 'general') return h(GeneralTab, { showToast: setToast, snapshot })
        if (tab === 'tools') return h(ToolsTab, { snapshot, refresh: retry, showToast: setToast })
        if (tab === 'skills') return h(SkillsTab, { workspaceId, sessionId })
        return h(DiagnosticsTab, { snapshot })
      }
      const selectTab = (item, index) => {
        const active = tab === item.id
        return h('button', {
          type: 'button', key: item.id, id: `${tabSetId}-${item.id}`, role: 'tab',
          className: active ? 'active' : '', 'aria-selected': active, 'aria-controls': panelId, tabIndex: active ? 0 : -1,
          ref: node => {
            if (node) tabRefs.current[item.id] = node
            else delete tabRefs.current[item.id]
          },
          onKeyDown: event => onTabKeyDown(event, index),
          onClick: () => setTab(item.id),
        }, item.label, item.count > 0 ? h('span', { className: 'dsh-wsc-count' }, item.count) : null)
      }
      return h('section', { className: 'dsh-wsc-page dsh-wsc-root', 'aria-label': t('settingsTitle') },
        h('div', { className: 'dsh-wsc-lead' },
          h('div', { className: 'dsh-wsc-pills' },
            workspaceScoped
              ? h(Pill, null, t('workspaceContext').replace('{name}', scopeName))
              : h(Pill, null, t('profileScope'))),
          h('p', { className: 'dsh-wsc-intro' }, t(workspaceScoped ? 'introWorkspace' : 'intro'))),
        h('div', { className: 'dsh-wsc-tabs', role: 'tablist', 'aria-orientation': 'horizontal', 'aria-label': t('settingsTitle') },
          tabItems.map(selectTab)),
        h('div', { className: 'dsh-wsc-panel', role: 'tabpanel', id: panelId, 'aria-labelledby': `${tabSetId}-${tab}` },
          h(SnapshotContent, { state, retry }, renderTab)),
        toast ? h('div', { className: 'dsh-wsc-toast', role: (toast === 'saved' || toast === 'savedWorkspace' || toast === 'defaultsSaved' || toast === 'defaultsSavedWorkspace') ? 'status' : 'alert' }, t(toast)) : null)
    }

    return {
      inject: ['slots', 'remote'],
      apply(ctx) {
        hostRemote = {
          get settings() { return ctx.get('remote.settings') },
          get session() { return ctx.get('remote.session') },
          get agentPresets() { return ctx.get('remote.agentPresets') },
          get permissionPresets() { return ctx.get('remote.permissionPresets') },
        }
        const localeService = ctx.get('locale')
        locale = localeService
        uiSessionService = ctx.get('uiSession')
        translate = localeService?.bind('dsh-wsc')
        if (localeService) {
          ctx.effect(() => localeService.register('dsh-wsc', 'zh', labels.zh), 'dsh-wsc.locale.zh')
          ctx.effect(() => localeService.register('dsh-wsc', 'en', labels.en), 'dsh-wsc.locale.en')
        }
        ctx.effect(() => insertStyles(css), 'dsh-wsc.styles')
        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dsh-wsc', order: 55, label: () => (translate ?? translateFallback)('settingsTitle') }, WorkspaceSection))
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'dsh-wsc' }, SettingsSectionIcon))
        ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({ name: 'contextMenu.icon', key: 'dsh-wsc.open' }, WorkspaceEntryIcon))
        ctx.slots.inject('shell.overlay', function* () {
          yield ctx.slots.register({ name: 'shell.overlay', id: 'dsh-wsc.dialog', label: () => (translate ?? translateFallback)('configTitle') }, ConfigDialog)
          yield ctx.slots.register({ name: 'shell.overlay', id: 'dsh-wsc.status' }, DockPopoverOverlay)
        })
        ctx.inject(['contextMenus'], scope => {
          scope.effect(() => {
            const menus = scope.get('contextMenus')
            if (!menus || typeof menus.register !== 'function') return undefined
            return menus.register({
              id: 'dsh-wsc.open',
              target: 'workspace',
              order: 120,
              resolve: target => [{
                id: 'open',
                label: (translate ?? translateFallback)('menuOpen'),
                icon: { key: 'dsh-wsc.open' },
                run: () => openConfigDialog(target?.displayTitle, target?.workspaceId),
              }],
            })
          }, 'dsh-wsc.workspace-menu')
        })
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({ name: 'conversation.composer.dock', id: 'dsh-wsc-status', order: 20 }, DockStatus))
      },
    }
  },
})
