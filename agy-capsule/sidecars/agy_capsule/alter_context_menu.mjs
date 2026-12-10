// Clean-room MIT conversation right-click menu & /btw side chat launcher.
// Self-contained so it can be serialized into the CDP runtime bundle via .toString().

export const ALTER_CONTEXT_MENU_CSS = `
.agy-alt-ctx-menu {
  position: fixed;
  z-index: 2147483642;
  min-width: 224px;
  max-width: 280px;
  padding: 5px;
  border-radius: 11px;
  background: var(--agy-panel-bg-solid, var(--popover, var(--card, #1c1c20)));
  color: var(--foreground, #ebebeb);
  border: 1px solid color-mix(in srgb, var(--foreground, #ffffff) 14%, transparent);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.34), 0 2px 8px rgba(0, 0, 0, 0.18);
  font-family: var(--agy-font-family, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif);
  font-size: 12.5px;
  line-height: 1.35;
  user-select: none;
  outline: none;
}
.agy-alt-ctx-quote {
  margin: 0 0 4px;
  padding: 5px 8px;
  border-radius: 6px;
  font-size: 11.5px;
  color: var(--muted-foreground, #9ca3af);
  background: color-mix(in srgb, var(--foreground, #ffffff) 5%, transparent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.agy-alt-ctx-sep {
  height: 1px;
  margin: 4px 6px;
  background: color-mix(in srgb, var(--foreground, #ffffff) 10%, transparent);
}
.agy-alt-ctx-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  outline: none;
}
.agy-alt-ctx-item:hover,
.agy-alt-ctx-item[data-active="1"] {
  background: var(--secondary, color-mix(in srgb, var(--foreground, #ffffff) 10%, transparent));
}
.agy-alt-ctx-item.is-primary {
  color: var(--primary, #60a5fa);
  font-weight: 500;
}
.agy-alt-ctx-item svg {
  width: 14px;
  height: 14px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.85;
}
.agy-alt-ctx-item span {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.agy-alt-ctx-item kbd {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  color: var(--muted-foreground, #9ca3af);
  background: color-mix(in srgb, var(--foreground, #ffffff) 7%, transparent);
}
.agy-alt-ctx-foot {
  margin-top: 4px;
  padding: 3px 8px 1px;
  font-size: 10.5px;
  color: var(--muted-foreground, #8e8e93);
  border-top: 1px solid color-mix(in srgb, var(--foreground, #ffffff) 8%, transparent);
}
.agy-alt-ctx-toast {
  position: fixed;
  left: 50%;
  bottom: 72px;
  transform: translateX(-50%);
  z-index: 2147483644;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-family: var(--agy-font-family, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif);
  background: var(--agy-panel-bg-solid, var(--card, #1c1c20));
  color: var(--foreground, #ebebeb);
  border: 1px solid color-mix(in srgb, var(--foreground, #ffffff) 16%, transparent);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  pointer-events: none;
}
.agy-alt-ctx-toast[data-tone="warn"] {
  border-color: color-mix(in srgb, #f59e0b 55%, transparent);
  color: #fbbf24;
}
`;

export function createAlterContextMenuRuntime(cssText, hooks = {}) {
  const STYLE_ID = 'agy-alter-ctx-style';
  const CONV_SEL = '[data-testid="conversation-view"]';
  const BOX_SEL = '[data-testid="agent-input-box"]';
  const CE_SEL = '[contenteditable="true"]';
  const SIDE_SEL = '[data-side-panel-focus-scope="true"], [data-testid="side-question-panel"]';
  const SIDE_IN_SEL = '[data-side-panel-focus-scope="true"] [contenteditable="true"], [data-testid="side-question-panel"] [contenteditable="true"]';
  const EDIT_SEL = `${BOX_SEL}, ${CE_SEL}, input, textarea, select, [role="textbox"], .monaco-editor, .cm-editor`;
  const EXCL_SEL = [
    EDIT_SEL,
    'a[href]', 'button', '[role="button"]', 'aside',
    '[data-testid="conversation-row-sidebar"]',
    SIDE_SEL, '[role="dialog"]', '[role="menu"]',
    '.agy-alt-ctx-menu', '.agy-alt-outline-pop', '.agy-tl-rail',
    '#agy-capsule-host', '[data-agy-capsule-main]', '[data-agy-capsule-subagent]',
    '.agy-overlay', 'img', 'video', 'audio', 'canvas', 'iframe',
  ].join(', ');
  const SLASH_OPT_SEL = '[id^="typeahead-item-"][role="option"], [role="listbox"] [role="option"], [data-testid="slash-command-menu"] [role="option"]';
  const SEND_SEL = `[data-testid="input-send-button"], [data-testid="send-button"], ${BOX_SEL} button[type="submit"]`;
  const SUPPORTED_SLASH = new Set(['/compact', '/learn', '/grill-me', '/plan']);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const ICONS = {
    copy: 'M5 5h8v9H5zM3 11V3h8',
    btw: 'M2 3h12v8H6l-3 3v-3H2zM10 3v8',
    plan: 'M3 4h1M6 4h7M3 8h1M6 8h7M3 12h1M6 12h5',
    compact: 'M3 8h10M8 2v4L6 4m2 2 2-2M8 14v-4l-2 2m2-2 2 2',
    learn: 'M8 2l1.5 4.5L14 8l-4.5 1.5L8 14l-1.5-4.5L2 8l4.5-1.5z',
    'grill-me': 'M2 3h8v6H5l-2 2V9H2zM10 6h4v6h-1v2l-2-2H7v-1',
    fold: 'M3 5h10M5 9h6M7 13h2',
    nav: 'M2 4h5v8H2zM9 4h5v8H9z',
    translate: 'M2 4h6M5 2v2m-2 0c.5 2.5 2 4.5 4 5.5m-1-5.5c-.5 2-2 4-4 5.5M9 13l2.2-6 2.3 6m-3.8-2h3.1',
  };

  let enabled = false;
  let disposed = false;
  let ctxBound = false;
  let openBound = false;
  let slashBusy = false;
  let styleEl = null;
  let menuEl = null;
  let toastEl = null;
  let toastTimer = 0;
  let currentSelection = '';
  let menuItems = [];
  let activeIdx = -1;
  const activeTimers = new Set();

  const safe = (fn) => { try { return fn(); } catch { return undefined; } };
  const qs = (sel, root = document) => safe(() => root?.querySelector?.(sel)) || null;
  const qsa = (sel, root = document) => safe(() => root?.querySelectorAll ? Array.from(root.querySelectorAll(sel)) : []) || [];
  const toEl = (n) => (n && (n.nodeType === 1 || typeof n.tagName === 'string') ? n : n?.parentElement || null);
  const clip = (raw, max = 8000, compact = false) => {
    let t = String(raw ?? '').replace(/\r\n?/g, '\n').trim();
    if (compact) t = t.replace(/\n{3,}/g, '\n\n');
    return t.length > max ? t.slice(0, compact ? max - 3 : max) + (compact ? '...' : '') : t;
  };
  const isField = (el) => /^(INPUT|TEXTAREA)$/i.test(el?.tagName || '');
  const readEditorText = (ed) => String(isField(ed) ? (ed.value ?? '') : (ed.textContent ?? '')).replace(/\u200B/g, '').trim();
  const waitMs = (ms) => new Promise(resolve => {
    const id = setTimeout(() => { activeTimers.delete(id); resolve(); }, ms);
    activeTimers.add(id);
  });

  const ensureStyle = () => {
    if (styleEl && styleEl.isConnected) return;
    styleEl = document.getElementById(STYLE_ID) || document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = cssText;
    (document.head || document.documentElement)?.appendChild?.(styleEl);
  };

  const clearToast = () => {
    if (toastTimer) { clearTimeout(toastTimer); activeTimers.delete(toastTimer); toastTimer = 0; }
    safe(() => toastEl?.remove());
    toastEl = null;
  };

  const showToast = (message, tone = 'info') => {
    if (disposed || !document?.body || !message) return;
    ensureStyle();
    clearToast();
    const el = document.createElement('div');
    el.className = 'agy-alt-ctx-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('translate', 'no');
    el.dataset.tone = tone;
    el.textContent = String(message);
    document.body.appendChild(el);
    toastEl = el;
    toastTimer = setTimeout(() => {
      activeTimers.delete(toastTimer);
      toastTimer = 0;
      if (toastEl === el) { safe(() => el.remove()); toastEl = null; }
    }, 2400);
    activeTimers.add(toastTimer);
  };

  const findReduxStore = () => safe(() => {
    const pick = (fiber) => [
      fiber?.memoizedProps?.value?.store,
      fiber?.pendingProps?.value?.store,
      fiber?.memoizedProps?.store,
    ].find(s => s && typeof s.dispatch === 'function' && typeof s.getState === 'function');
    const seen = new WeakSet();
    const queue = [];
    const push = (node) => { if (node && typeof node === 'object' && !seen.has(node)) { seen.add(node); queue.push(node); } };
    for (const root of [qs(CONV_SEL), document.getElementById?.('root'), document.body?.firstElementChild, document.body]) {
      if (!root) continue;
      for (const key of Object.keys(root)) {
        if (!key.startsWith('__reactFiber$') && !key.startsWith('__reactContainer$')) continue;
        const val = root[key];
        for (const start of [val?.current, val?.stateNode?.current, val]) {
          if (!start || typeof start !== 'object') continue;
          for (let cur = start, d = 0; cur && d < 512 && !seen.has(cur); cur = cur.return, d++) {
            seen.add(cur);
            const store = pick(cur);
            if (store) return store;
            if (cur === start) { push(cur.child); push(cur.sibling); }
          }
        }
      }
    }
    for (let i = 0; i < queue.length && i < 6000; i++) {
      const f = queue[i];
      const store = pick(f);
      if (store) return store;
      push(f.child);
      push(f.sibling);
    }
    return null;
  }) || null;

  const getActiveCascadeId = () => {
    const m = String(location?.pathname || '').match(/\/c\/([^/?#]+)/);
    if (m?.[1]) return safe(() => decodeURIComponent(m[1])) || m[1];
    const view = qs(`${CONV_SEL}[data-cascade-id]`);
    if (view) return String(view.getAttribute('data-cascade-id') || '').trim();
    const row = qs('[data-testid="conversation-row-sidebar"][data-selected="true"]');
    return String(row?.getAttribute?.('data-cascade-id') || row?.dataset?.cascadeId || '').trim();
  };

  const findEmptyMainComposer = () => {
    const candidates = [
      qs(`${BOX_SEL} ${CE_SEL}, ${BOX_SEL} textarea`),
      qs(CE_SEL, document.getElementById?.('antigravity.agentSidePanelInputBox')),
    ];
    const ed = candidates.find(el => el && !el.closest?.(SIDE_SEL));
    if (!ed) { showToast('未找到主输入框', 'warn'); return { error: 'no-composer' }; }
    if (readEditorText(ed)) { showToast('主输入框有草稿，请先发送或清空', 'warn'); return { error: 'draft-not-empty' }; }
    return { ed };
  };

  const insertTextIntoEditor = (ed, text) => {
    if (!ed || !text) return;
    safe(() => ed.focus?.());
    let needInputEvent = false;
    if (isField(ed)) {
      const nextVal = String(ed.value || '') + text;
      const proto = window[ed.tagName === 'INPUT' ? 'HTMLInputElement' : 'HTMLTextAreaElement']?.prototype;
      const setter = proto && Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(ed, nextVal);
      else ed.value = nextVal;
      needInputEvent = true;
    } else {
      safe(() => {
        const sel = window.getSelection?.();
        if (sel?.removeAllRanges && document.createRange) {
          const range = document.createRange();
          range.selectNodeContents(ed);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      });
      if (safe(() => document.execCommand?.('insertText', false, text)) !== true) {
        ed.textContent = String(ed.textContent || '') + text;
        needInputEvent = true;
      }
    }
    if (needInputEvent && ed.dispatchEvent) {
      const Ctor = typeof InputEvent === 'function' ? InputEvent : Event;
      safe(() => ed.dispatchEvent(new Ctor('input', { bubbles: true, inputType: 'insertText', data: text })));
    }
  };

  const triggerBtw = (selectedText = '') => {
    if (disposed) return { ok: false, reason: 'disposed' };
    const text = clip(selectedText);
    const tryNativeBtn = () => {
      const btn = text && qs('[data-testid="selection-btw-button"]');
      if (btn?.click) { safe(() => btn.click()); return { ok: true, mode: 'native-button', quoted: true }; }
      return null;
    };
    const store = findReduxStore();
    if (store) {
      const cascadeId = getActiveCascadeId();
      if (!cascadeId) {
        return tryNativeBtn() || (showToast('请先打开一个会话', 'warn'), { ok: false, reason: 'no-cascade-id' });
      }
      const panelScope = { kind: 'cascadeId', cascadeId };
      const contentPayload = { panelScope, content: { type: 'sideQuestionView', sideQuestionView: {} }, tabId: 'side_question__draft' };
      const prevState = safe(() => store.getState());
      let dispatched = 0;
      const actions = [
        ['sidePanelV2/setContent', contentPayload],
        ['sidePanel/setContent', contentPayload],
        ['sidePanel/setSidePanelOpen', { panelScope, isOpen: true }],
        ...(text ? [['sideQuestion/enqueueDraftSideQuestionQuote', { parentCascadeId: cascadeId, text }]] : []),
      ];
      for (const [type, payload] of actions) {
        if (safe(() => (store.dispatch({ type, payload }), true))) dispatched++;
      }
      if (dispatched > 0 && (safe(() => store.getState()) !== prevState || qs(SIDE_SEL))) {
        const focusSide = () => { const input = qs(SIDE_IN_SEL); if (input?.focus) { safe(() => input.focus()); return true; } return false; };
        const tid = setTimeout(() => { activeTimers.delete(tid); if (!disposed && !focusSide()) setTimeout(() => { if (!disposed) focusSide(); }, 32); }, 16);
        activeTimers.add(tid);
        return { ok: true, mode: 'redux', cascadeId, quoted: Boolean(text) };
      }
    }
    const nativeRes = tryNativeBtn();
    if (nativeRes) return nativeRes;
    const { ed, error } = findEmptyMainComposer();
    if (error) return { ok: false, reason: error };
    insertTextIntoEditor(ed, text ? '/btw ' + clip(text, 1200, true) : '/btw ');
    return { ok: true, mode: 'fallback-composer', quoted: Boolean(text) };
  };

  const triggerSlashCommand = async (cmd, selectedText = '') => {
    if (disposed) return { ok: false, reason: 'disposed' };
    const norm = cmd.startsWith('/') ? cmd : '/' + cmd;
    if (norm === '/btw') return triggerBtw(selectedText);
    if (!SUPPORTED_SLASH.has(norm)) return { ok: false, reason: 'unsupported' };
    if (slashBusy) return { ok: false, reason: 'busy' };
    slashBusy = true;
    try {
      const { ed, error } = findEmptyMainComposer();
      if (error) return { ok: false, reason: error };
      const startCid = getActiveCascadeId();
      const quote = norm === '/compact' ? '' : clip(selectedText, 1200, true);
      insertTextIntoEditor(ed, norm);

      const bare = norm.slice(1);
      let picked = null;
      for (let attempt = 0; attempt < 10 && !picked; attempt++) {
        await waitMs(40);
        if (disposed || ed.isConnected === false || (startCid && getActiveCascadeId() !== startCid)) {
          return { ok: false, reason: 'session-changed' };
        }
        for (const opt of qsa(SLASH_OPT_SEL)) {
          if (opt.getAttribute?.('aria-disabled') === 'true') continue;
          const labelEl = qs('[data-testid="menu-option-label"]', opt);
          const lbl = String(labelEl?.textContent || opt.textContent || opt.getAttribute?.('data-value') || '').trim().toLowerCase();
          if (lbl === bare || lbl === norm || lbl.startsWith(norm + ' ') || lbl.startsWith(bare + ' ')) {
            picked = labelEl || opt;
            break;
          }
        }
      }
      if (picked?.click) safe(() => picked.click());
      if (quote) {
        await waitMs(40);
        if (disposed || ed.isConnected === false) return { ok: false, reason: 'session-changed' };
        insertTextIntoEditor(ed, '\n' + quote);
      }
      await waitMs(40);
      if (disposed || ed.isConnected === false) return { ok: false, reason: 'session-changed' };
      const sendBtn = qsa(SEND_SEL, ed.closest?.(BOX_SEL) || document).find(
        b => !b.closest?.(SIDE_SEL) && !b.disabled && b.getAttribute?.('aria-disabled') !== 'true'
      );
      if (sendBtn?.click) safe(() => sendBtn.click());
      else {
        const KE = typeof KeyboardEvent === 'function' ? KeyboardEvent : Event;
        safe(() => ed.dispatchEvent(new KE('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })));
      }
      return { ok: true, command: norm, pickedFromMenu: Boolean(picked), hasQuote: Boolean(quote) };
    } finally {
      slashBusy = false;
    }
  };

  const copySelection = async (text) => {
    if (!text) return false;
    if (navigator?.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); showToast('已复制'); return true; } catch {}
    }
    if (document?.body && document.execCommand) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'true');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      try {
        ta.select();
        const ok = Boolean(document.execCommand('copy'));
        if (ok) showToast('已复制');
        return ok;
      } catch {
        return false;
      } finally {
        safe(() => ta.remove());
      }
    }
    return false;
  };

  const setActive = (idx) => {
    if (!menuItems.length) { activeIdx = -1; return; }
    activeIdx = ((idx % menuItems.length) + menuItems.length) % menuItems.length;
    menuItems.forEach((it, i) => {
      if (i === activeIdx) { it.el.dataset.active = '1'; safe(() => it.el.focus?.()); }
      else delete it.el.dataset.active;
    });
  };

  const onOutside = (ev) => {
    const t = ev?.target;
    if (menuEl && !(t && menuEl.contains?.(t))) close();
  };
  const onScroll = (ev) => {
    if (menuEl && ev?.target !== menuEl) close();
  };
  const onKeyDown = (ev) => {
    if (!menuEl || !menuEl.isConnected) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); setActive(activeIdx < 0 ? 0 : activeIdx + 1); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setActive(activeIdx < 0 ? menuItems.length - 1 : activeIdx - 1); }
    else if (ev.key === 'Home') { ev.preventDefault(); setActive(0); }
    else if (ev.key === 'End') { ev.preventDefault(); setActive(menuItems.length - 1); }
    else if ((ev.key === 'Enter' || ev.key === ' ') && menuItems[activeIdx]) {
      ev.preventDefault(); ev.stopPropagation(); runAction(menuItems[activeIdx].id);
    }
  };

  const toggleOpenListeners = (on) => {
    if (openBound === on) return;
    openBound = on;
    const m = on ? 'addEventListener' : 'removeEventListener';
    document?.[m]?.('mousedown', onOutside, true);
    document?.[m]?.('keydown', onKeyDown, true);
    document?.[m]?.('scroll', onScroll, { capture: true, passive: true });
    window?.[m]?.('blur', close);
    window?.[m]?.('resize', close);
  };

  const close = () => {
    toggleOpenListeners(false);
    safe(() => menuEl?.remove());
    menuEl = null;
    menuItems = [];
    activeIdx = -1;
    currentSelection = '';
  };

  const runAction = (id) => {
    const sel = currentSelection;
    close();
    if (id === 'copy') return void copySelection(sel);
    if (id === 'btw') return triggerBtw(sel);
    if (id === 'fold-steps') {
      const count = typeof hooks.foldHistoricalSteps === 'function' ? hooks.foldHistoricalSteps() : 0;
      showToast(count > 0 ? `已收起 ${count} 项历史步骤` : '当前已是最简');
      return { ok: true, count };
    }
    if (id === 'toggle-nav') {
      const cur = typeof hooks.getNavMode === 'function' ? hooks.getNavMode() : 'timeline';
      const next = cur === 'outline' ? 'timeline' : 'outline';
      safe(() => hooks.onAction?.({ type: 'setNavMode', navMode: next }));
      showToast(next === 'outline' ? '已切换为左侧大纲弹窗' : '已切换为右侧时间轴');
      return { ok: true, navMode: next };
    }
    if (id === 'toggle-thinking-translate') {
      const cur = typeof hooks.getThinkingTranslate === 'function' ? hooks.getThinkingTranslate() === true : false;
      const next = !cur;
      // Right-click shortcut ALWAYS activates safe settled-only mode (never chases live streaming thinking).
      const payload = next
        ? { type: 'setThinkingTranslate', enabled: true, timing: 'settled' }
        : { type: 'setThinkingTranslate', enabled: false };
      safe(() => hooks.onAction?.(payload));
      showToast(next ? '已开启思考中译（仅译已结束思考，省 3P 额度）' : '已关闭思考正文实时中译');
      return { ok: true, thinkingTranslateEnabled: next, ...(next ? { thinkingTranslateTiming: 'settled' } : {}) };
    }
    return void triggerSlashCommand('/' + id, id === 'compact' ? '' : sel);
  };

  const makeSvg = (pathD) => {
    const svg = document.createElementNS ? document.createElementNS(SVG_NS, 'svg') : document.createElement('svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS ? document.createElementNS(SVG_NS, 'path') : document.createElement('path');
    p.setAttribute('d', pathD);
    svg.appendChild(p);
    return svg;
  };

  const openAt = (x, y, opts = {}) => {
    if (disposed || !document?.body) return null;
    ensureStyle();
    close();
    const selObj = window.getSelection?.();
    const autoSel = !selObj || selObj.isCollapsed === true || toEl(selObj.anchorNode)?.closest?.(EDIT_SEL)
      ? ''
      : clip(selObj.toString?.());
    const sel = opts.selectedText !== undefined ? clip(opts.selectedText) : autoSel;
    const hasSel = Boolean(sel);
    currentSelection = sel;

    const menu = document.createElement('div');
    menu.className = 'agy-alt-ctx-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('tabindex', '-1');
    menu.setAttribute('translate', 'no');
    menu.addEventListener('mousedown', ev => ev.preventDefault());

    if (hasSel) {
      const flat = sel.replace(/\s+/g, ' ');
      const quote = document.createElement('p');
      quote.className = 'agy-alt-ctx-quote';
      quote.textContent = '“' + (flat.length > 44 ? flat.slice(0, 43) + '…' : flat) + '”';
      menu.appendChild(quote);
    }

    const rows = [
      ...(hasSel ? [{ id: 'copy', label: '复制', icon: 'copy' }, null] : []),
      { id: 'btw', label: hasSel ? '侧边追问选区' : '打开侧边会话', kbd: '/btw', icon: 'btw', primary: true },
      ...(hasSel ? [{ id: 'plan', label: '基于选区规划', kbd: '/plan', icon: 'plan' }] : []),
      null,
      { id: 'compact', label: '压缩上下文', kbd: '/compact', icon: 'compact' },
      { id: 'learn', label: '沉淀经验规则', kbd: '/learn', icon: 'learn' },
      { id: 'grill-me', label: '对齐访谈', kbd: '/grill-me', icon: 'grill-me' },
      ...(typeof hooks.foldHistoricalSteps === 'function'
        ? [
            null,
            { id: 'fold-steps', label: '收起历史步骤', icon: 'fold' },
            ...(typeof hooks.getNavMode === 'function'
              ? [{ id: 'toggle-nav', label: hooks.getNavMode() === 'outline' ? '切换为右侧时间轴' : '切换为左侧大纲弹窗', icon: 'nav' }]
              : []),
            ...(typeof hooks.getThinkingTranslate === 'function'
              ? [{
                  id: 'toggle-thinking-translate',
                  label: hooks.getThinkingTranslate() ? '关闭思考中译' : '开启思考中译',
                  kbd: hooks.getThinkingTranslate()
                    ? ((typeof hooks.getThinkingTiming === 'function' && hooks.getThinkingTiming() === 'streaming') ? '追译中' : '已开')
                    : '已关',
                  icon: 'translate',
                }]
              : []),
          ]
        : []),
    ];

    menuItems = [];
    for (const row of rows) {
      if (!row) {
        const sep = document.createElement('div');
        sep.className = 'agy-alt-ctx-sep';
        sep.setAttribute('role', 'separator');
        menu.appendChild(sep);
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = row.primary ? 'agy-alt-ctx-item is-primary' : 'agy-alt-ctx-item';
      btn.setAttribute('role', 'menuitem');
      btn.dataset.ctxAction = row.id;
      btn.appendChild(makeSvg(ICONS[row.icon]));
      const span = document.createElement('span');
      span.textContent = row.label;
      btn.appendChild(span);
      if (row.kbd) {
        const kbd = document.createElement('kbd');
        kbd.textContent = row.kbd;
        btn.appendChild(kbd);
      }
      const idx = menuItems.length;
      btn.addEventListener('mouseenter', () => setActive(idx));
      btn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); runAction(row.id); });
      menuItems.push({ id: row.id, el: btn });
      menu.appendChild(btn);
    }

    const foot = document.createElement('div');
    foot.className = 'agy-alt-ctx-foot';
    foot.textContent = 'Shift+右键：宿主原生菜单';
    menu.appendChild(foot);

    document.body.appendChild(menu);
    menuEl = menu;

    const vw = Number(window.innerWidth || document.documentElement?.clientWidth || 1280);
    const vh = Number(window.innerHeight || document.documentElement?.clientHeight || 800);
    const rect = menu.getBoundingClientRect?.();
    const w = Math.round((rect?.width > 0 ? rect.width : menu.offsetWidth) || 240);
    const h = Math.round((rect?.height > 0 ? rect.height : menu.offsetHeight) || 260);
    const left = Math.max(8, Math.min(x + w + 8 > vw ? x - w : x, Math.max(8, vw - w - 8)));
    const top = Math.max(8, Math.min(y + h + 8 > vh ? y - h : y, Math.max(8, vh - h - 8)));
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';

    toggleOpenListeners(true);
    return menu;
  };

  const onContextMenu = (ev) => {
    if (disposed || !enabled || !ev || ev.shiftKey === true || ev.defaultPrevented) return;
    const el = toEl(ev.target);
    if (!el || el.isContentEditable === true || !el.closest?.(CONV_SEL) || el.closest?.(EXCL_SEL)) return;
    ev.preventDefault();
    ev.stopPropagation();
    openAt(ev.clientX, ev.clientY);
  };

  const toggleCtxListener = (on) => {
    if (ctxBound === on) return;
    ctxBound = on;
    document?.[on ? 'addEventListener' : 'removeEventListener']?.('contextmenu', onContextMenu, true);
  };

  const applyConfig = (nextCfg = {}) => {
    if (disposed) return false;
    enabled = nextCfg.contextMenuEnabled === true;
    if (enabled) {
      ensureStyle();
      toggleCtxListener(true);
    } else {
      close();
      clearToast();
      toggleCtxListener(false);
      styleEl?.remove();
      styleEl = null;
    }
    return true;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    enabled = false;
    slashBusy = false;
    close();
    clearToast();
    toggleCtxListener(false);
    for (const id of activeTimers) clearTimeout(id);
    activeTimers.clear();
    styleEl?.remove();
    styleEl = null;
  };

  return {
    applyConfig,
    openAt,
    close,
    triggerBtw,
    triggerSlashCommand,
    isOpen: () => Boolean(menuEl && menuEl.isConnected !== false),
    dispose,
  };
}
