// Clean-room MIT host performance accelerator for Antigravity renderer.
// Self-contained so it can be serialized into the CDP runtime bundle via .toString().

export const ALTER_HOST_PERF_CSS = `
html[data-agy-perf="1"] :is([data-testid="conversation-row-sidebar"], [data-testid="conversation-row-history"]) {
  contain: layout style;
}
html[data-agy-perf="1"] [data-agy-perf-off="1"][aria-expanded="false"]:not([data-testid*="turn"]):not([data-testid*="message"]):not(pre):not(code) {
  contain: layout style;
}
html[data-agy-perf="1"] [data-agy-perf-off="1"] {
  animation-play-state: paused !important;
}
html[data-agy-perf="1"][data-agy-perf-blur="1"] :is(.shimmer-text-mask, .shimmer-text-track, .shimmer-text-content, .skeleton-shimmer, .animate-spin, .animate-pulse, .animate-bounce, [data-agent-state-dot]):not([data-testid="status-task-running"]):not([data-testid="status-loading-spinner"]):not([data-testid="input-cancel-button"]):not([data-agy-perf-active-turn="1"] *) {
  animation-play-state: paused !important;
}
html[data-agy-perf="1"][data-agy-perf-streaming="1"] [data-testid="conversation-view"] [data-agy-perf-hist="1"] :is(.shimmer-text-mask, .shimmer-text-track, .shimmer-text-content, .skeleton-shimmer, .animate-spin, .animate-pulse, .animate-bounce, [data-agent-state-dot]):not([data-testid="status-task-running"]):not([data-testid="status-loading-spinner"]) {
  animation-play-state: paused !important;
}
`;

export function createAlterHostPerfRuntime(cssText) {
  const STYLE_ID = 'agy-alter-perf-style';
  const ATTR_PERF = 'data-agy-perf';
  const ATTR_STREAMING = 'data-agy-perf-streaming';
  const ATTR_BLUR = 'data-agy-perf-blur';
  const ATTR_OFF = 'data-agy-perf-off';
  const ATTR_HIST = 'data-agy-perf-hist';
  const ATTR_ACTIVE_TURN = 'data-agy-perf-active-turn';

  const ANIM_CLASSES = [
    'shimmer-text-mask', 'shimmer-text-track', 'shimmer-text-content',
    'skeleton-shimmer', 'animate-spin', 'animate-pulse', 'animate-bounce',
  ];
  const ANIM_SELECTOR = ANIM_CLASSES.map(c => '.' + c).join(',') + ',[data-agent-state-dot]';
  const RUN_BTN_SEL = '[data-testid="agent-input-box"] [data-testid="input-cancel-button"], [data-testid="agent-input-box"] [data-testid="stop-button"]';
  const RUNNING_IND_SEL = '[data-testid="status-task-running"], [data-testid="status-loading-spinner"], [data-testid="input-cancel-button"]';
  const TURN_TID_SET = new Set([
    'assistant-message', 'user-message', 'conversation-turn',
    'planner-response', 'planner-response-text', 'agent-response',
    'user-input-step', 'ask-question-entry-readonly', 'system-message-row',
  ]);
  const TURN_HINT_SEL = [...TURN_TID_SET].map(id => `[data-testid="${id}"]`).join(',');
  const COMPOSER_TIDS = new Set(['composer-input', 'chat-input-box', 'agent-input-box']);
  const LARGE_DATA_SRC_LEN = 120000;
  const LARGE_PIXEL_AREA = 360000;
  const GIF_RE = /^data:image\/gif\b|\.gif(?:[?#]|$)/i;

  let cfg = {
    hostPerfEnabled: false,
    styleReindexEnabled: false,
    pauseAnimOnBlur: false,
  };
  let disposed = false;

  // ── 1. Tailwind v4 nested group selector reindexer ────────────────────────
  const styleEdits = new Map();
  let scannedSheets = new WeakSet();
  let styleLinkBound = false;

  const rewriteNestedGroupSelector = (sel) => {
    if (typeof sel !== 'string' || !sel.startsWith('&:is(:where(.group') || !sel.endsWith(' *)')) return null;
    const ancestor = sel.slice(5, -3);
    const groupMatch = /^:where\(\.group(?:\\\/[\w-]+)?\)/.exec(ancestor);
    if (!groupMatch) return null;
    const tail = ancestor.slice(groupMatch[0].length);
    const isAttr = /^\[(?:data|aria)-[a-z][a-z0-9-]*(?:="[a-z0-9_-]+")?\]$/i.test(tail);
    if (!isAttr && (!/^:[a-z]/.test(tail) || /[^a-z0-9:()\-]/i.test(tail))) return null;
    let depth = 0;
    for (let i = 0; i < tail.length; i++) {
      if (tail[i] === '(') depth++;
      else if (tail[i] === ')' && --depth < 0) return null;
    }
    return depth === 0 ? `${ancestor} &` : null;
  };

  const isTargetHostSheet = (sheet) => {
    try {
      if (!sheet?.href || !document?.baseURI) return false;
      const u = new URL(sheet.href, document.baseURI);
      const base = new URL(document.baseURI);
      return u.origin === base.origin && u.pathname === '/compiled_tailwind.css';
    } catch {
      return false;
    }
  };

  const visitRules = (rules) => {
    if (!rules) return;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if (!rule) continue;
      if (typeof rule.selectorText === 'string') {
        const before = rule.selectorText;
        const after = rewriteNestedGroupSelector(before);
        if (after) {
          try {
            rule.selectorText = after;
            if (rule.selectorText === after) styleEdits.set(rule, { before, after });
          } catch {}
        }
      }
      if (rule.cssRules) visitRules(rule.cssRules);
    }
  };

  const syncStyleReindex = () => {
    if (disposed || !cfg.styleReindexEnabled || !document?.styleSheets) return;
    for (const sheet of document.styleSheets) {
      if (scannedSheets.has(sheet) || !isTargetHostSheet(sheet)) continue;
      try {
        visitRules(sheet.cssRules);
        scannedSheets.add(sheet);
      } catch {}
    }
  };

  const onStyleLinkLoad = (ev) => {
    if (ev?.target?.tagName === 'LINK') syncStyleReindex();
  };

  const enableStyleReindex = () => {
    if (!styleLinkBound && document?.addEventListener) {
      styleLinkBound = true;
      try { document.addEventListener('load', onStyleLinkLoad, true); } catch {}
    }
    syncStyleReindex();
  };

  const disableStyleReindex = () => {
    if (styleLinkBound && document?.removeEventListener) {
      styleLinkBound = false;
      try { document.removeEventListener('load', onStyleLinkLoad, true); } catch {}
    }
    for (const [rule, edit] of styleEdits) {
      try { if (rule.selectorText === edit.after) rule.selectorText = edit.before; } catch {}
    }
    styleEdits.clear();
    scannedSheets = new WeakSet();
  };

  // ── 2. Containment, offscreen/streaming anim pause & image decoding ───────
  let styleEl = null;
  let io = null;
  let domMo = null;
  let scanTimer = 0;
  let winBlurred = false;
  let blurBound = false;
  let imgLoadBound = false;
  let observedSet = new WeakSet();
  let intersectingMap = new WeakMap();
  const trackedAnimNodes = new Set();
  const offscreenNodes = new Set();
  const histNodes = new Set();
  const activeTurnNodes = new Set();
  const origImgDecoding = new WeakMap();
  const hintedImgs = new Set();

  const ga = (el, k) => el?.getAttribute?.(k) ?? null;
  const sa = (el, k, v) => { if (el?.setAttribute && ga(el, k) !== v) try { el.setAttribute(k, v); } catch {} };
  const ra = (el, k) => { if (el?.removeAttribute && ga(el, k) !== null) try { el.removeAttribute(k); } catch {} };
  const syncAttr = (el, k, on) => (on ? sa(el, k, '1') : ra(el, k));
  const qsa = (root, sel) => { try { return root?.querySelectorAll ? Array.from(root.querySelectorAll(sel)) : []; } catch { return []; } };
  const qs = (root, sel) => { try { return root?.querySelector ? root.querySelector(sel) : null; } catch { return null; } };

  const isComposer = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const tid = ga(el, 'data-testid') || '';
    if (COMPOSER_TIDS.has(tid) || el.classList?.contains?.('surface-composer-card')) return true;
    if (TURN_TID_SET.has(tid) || tid === 'autoscroll-viewport' || tid === 'conversation-view') return false;
    return Boolean(qs(el, '[data-testid="agent-input-box"], .surface-composer-card')) && !qs(el, TURN_HINT_SEL);
  };

  const resolveTurnList = () => {
    const convView = qs(document, '[data-testid="conversation-view"]');
    if (!convView) return { convView: null, turns: [], activeSet: new Set() };
    let box = qs(convView, '[data-testid="autoscroll-viewport"]') || convView;
    if (isComposer(box)) box = convView;
    for (let depth = 0; depth < 4; depth++) {
      const kids = Array.from(box.children || []).filter(c => c.nodeType === 1 && !isComposer(c));
      if (kids.length === 1) {
        const only = kids[0];
        const tid = ga(only, 'data-testid') || '';
        if (!TURN_TID_SET.has(tid) && (tid === 'autoscroll-viewport' || qsa(only, TURN_HINT_SEL).length >= 2)) {
          box = only;
          continue;
        }
      }
      break;
    }
    const turns = Array.from(box.children || []).filter(c => {
      if (c.nodeType !== 1 || isComposer(c)) return false;
      const tid = ga(c, 'data-testid') || '';
      return tid !== 'load-older-messages-button';
    });
    const keepFrom = Math.max(0, turns.length - 2);
    const activeSet = new Set();
    for (let i = keepFrom; i < turns.length; i++) activeSet.add(turns[i]);
    return { convView, turns, activeSet };
  };

  const isRunningTurn = (el) => {
    if (!el) return false;
    const tid = ga(el, 'data-testid') || '';
    if (tid === 'status-task-running' || tid === 'status-loading-spinner' || tid === 'input-cancel-button') return true;
    return Boolean(qs(el, RUNNING_IND_SEL));
  };

  const isExemptFromPause = (el, activeSet) => {
    for (let cur = el, d = 0; cur && d < 40; cur = cur.parentElement, d++) {
      const tid = ga(cur, 'data-testid') || '';
      if (tid === 'status-task-running' || tid === 'status-loading-spinner' || tid === 'input-cancel-button') return true;
      if (COMPOSER_TIDS.has(tid) || cur.classList?.contains?.('surface-composer-card')) return true;
      if (cur.tagName === 'TEXTAREA' || cur.tagName === 'INPUT' || ga(cur, 'contenteditable') === 'true') return true;
      if (activeSet.has(cur)) return true;
    }
    return false;
  };

  const isCollapsedContainer = (el) => {
    if (!el || el.nodeType !== 1 || ga(el, 'aria-expanded') !== 'false') return false;
    if (el.tagName === 'PRE' || el.tagName === 'CODE') return false;
    const tid = ga(el, 'data-testid') || '';
    if (tid.includes('turn') || tid.includes('message') || tid === 'conversation-view' || tid === 'autoscroll-viewport') return false;
    return !qs(el, 'pre, code') && !qs(el, TURN_HINT_SEL);
  };

  const reconcileOffscreen = (el, activeSet) => {
    const off = intersectingMap.get(el) === false && !isExemptFromPause(el, activeSet);
    syncAttr(el, ATTR_OFF, off);
    if (off) offscreenNodes.add(el);
    else offscreenNodes.delete(el);
  };

  const ensureIo = () => {
    if (io || typeof IntersectionObserver !== 'function') return io;
    io = new IntersectionObserver((entries) => {
      if (disposed || !cfg.hostPerfEnabled) return;
      const { activeSet } = resolveTurnList();
      for (const entry of entries) {
        const tgt = entry?.target;
        if (!tgt || !trackedAnimNodes.has(tgt)) continue;
        intersectingMap.set(tgt, Boolean(entry.isIntersecting));
        reconcileOffscreen(tgt, activeSet);
      }
    }, { rootMargin: '120px 0px', threshold: 0 });
    observedSet = new WeakSet();
    return io;
  };

  const syncBlur = () => {
    const root = document?.documentElement;
    if (!root) return;
    const on = cfg.hostPerfEnabled && cfg.pauseAnimOnBlur && Boolean(document.hidden || winBlurred);
    syncAttr(root, ATTR_BLUR, on);
  };

  const onWinBlur = () => { winBlurred = true; syncBlur(); };
  const onWinFocus = () => { winBlurred = false; syncBlur(); };
  const onVisChange = () => { syncBlur(); };

  const hintLargeImage = (img) => {
    if (!img || img.nodeType !== 1 || img.tagName !== 'IMG' || img.isConnected === false) return;
    if (img.complete === false || img.hasAttribute?.('srcset') || img.closest?.('picture')) return;
    const src = ga(img, 'src') || img.src || '';
    if (!src || GIF_RE.test(src)) return;
    const nw = Number(img.naturalWidth) || 0;
    const nh = Number(img.naturalHeight) || 0;
    if (nw <= 0) return;
    const isLarge = (src.startsWith('data:image/') && src.length >= LARGE_DATA_SRC_LEN) || (nw * nh >= LARGE_PIXEL_AREA);
    if (!isLarge) return;
    if (ga(img, 'decoding') === 'async' || img.decoding === 'async') return;
    if (!origImgDecoding.has(img)) {
      origImgDecoding.set(img, {
        hadAttr: img.hasAttribute?.('decoding') ?? false,
        attrVal: ga(img, 'decoding'),
        propVal: img.decoding,
      });
    }
    try { img.decoding = 'async'; } catch {}
    sa(img, 'decoding', 'async');
    hintedImgs.add(img);
  };

  const restoreImages = () => {
    for (const img of hintedImgs) {
      const orig = origImgDecoding.get(img);
      if (orig) {
        if (orig.hadAttr) sa(img, 'decoding', orig.attrVal ?? '');
        else ra(img, 'decoding');
        try { if (orig.propVal !== undefined) img.decoding = orig.propVal; } catch {}
        origImgDecoding.delete(img);
      }
    }
    hintedImgs.clear();
  };

  const onImgLoad = (ev) => {
    if (disposed || !cfg.hostPerfEnabled) return;
    const t = ev?.target;
    if (t?.tagName === 'IMG' && t.closest?.('[data-testid="conversation-view"]')) hintLargeImage(t);
  };

  const scanPerf = () => {
    if (disposed || !cfg.hostPerfEnabled || !document?.documentElement) return;
    if (!styleEl || !styleEl.isConnected) {
      styleEl = document.getElementById(STYLE_ID) || document.createElement('style');
      styleEl.id = STYLE_ID;
      styleEl.textContent = cssText;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    sa(document.documentElement, ATTR_PERF, '1');
    syncBlur();

    const streaming = Boolean(qs(document, RUN_BTN_SEL));
    syncAttr(document.documentElement, ATTR_STREAMING, streaming);

    const { convView, turns, activeSet } = resolveTurnList();
    for (const prev of activeTurnNodes) {
      if (!activeSet.has(prev)) { ra(prev, ATTR_ACTIVE_TURN); activeTurnNodes.delete(prev); }
    }
    for (const t of activeSet) { sa(t, ATTR_ACTIVE_TURN, '1'); activeTurnNodes.add(t); }

    const nextHist = new Set();
    if (streaming && turns.length > 2) {
      for (let i = 0; i < turns.length - 2; i++) {
        if (!isRunningTurn(turns[i])) nextHist.add(turns[i]);
      }
    }
    for (const prev of histNodes) {
      if (!nextHist.has(prev)) { ra(prev, ATTR_HIST); histNodes.delete(prev); }
    }
    for (const node of nextHist) { sa(node, ATTR_HIST, '1'); histNodes.add(node); }

    const obs = ensureIo();
    const candidates = new Set([
      ...qsa(document, ANIM_SELECTOR),
      ...qsa(document, '[aria-expanded="false"]').filter(isCollapsedContainer),
    ]);
    for (const prev of [...trackedAnimNodes]) {
      if (!candidates.has(prev) || prev.isConnected === false) {
        try { obs?.unobserve?.(prev); } catch {}
        observedSet.delete(prev);
        intersectingMap.delete(prev);
        ra(prev, ATTR_OFF);
        offscreenNodes.delete(prev);
        trackedAnimNodes.delete(prev);
      }
    }
    for (const el of candidates) {
      trackedAnimNodes.add(el);
      reconcileOffscreen(el, activeSet);
      if (obs && !observedSet.has(el)) {
        try { obs.observe(el); observedSet.add(el); } catch {}
      }
    }

    if (convView) {
      for (const img of qsa(convView, 'img')) hintLargeImage(img);
    }
  };

  const scheduleScan = () => {
    if (disposed || !cfg.hostPerfEnabled || scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      scanPerf();
    }, 80);
  };

  const enableHostPerf = () => {
    if (!blurBound && typeof window !== 'undefined') {
      blurBound = true;
      try {
        window.addEventListener('blur', onWinBlur);
        window.addEventListener('focus', onWinFocus);
        document?.addEventListener?.('visibilitychange', onVisChange);
      } catch {}
    }
    if (!imgLoadBound && document?.addEventListener) {
      imgLoadBound = true;
      try { document.addEventListener('load', onImgLoad, true); } catch {}
    }
    if (!domMo && typeof MutationObserver === 'function' && document?.body) {
      domMo = new MutationObserver(() => scheduleScan());
      try {
        domMo.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['aria-expanded', 'data-testid'],
        });
      } catch {}
    }
    scanPerf();
  };

  const disableHostPerf = () => {
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = 0; }
    if (domMo) { try { domMo.disconnect(); } catch {} domMo = null; }
    if (io) { try { io.disconnect(); } catch {} io = null; }
    observedSet = new WeakSet();
    intersectingMap = new WeakMap();
    if (blurBound && typeof window !== 'undefined') {
      blurBound = false;
      try {
        window.removeEventListener('blur', onWinBlur);
        window.removeEventListener('focus', onWinFocus);
        document?.removeEventListener?.('visibilitychange', onVisChange);
      } catch {}
    }
    if (imgLoadBound && document?.removeEventListener) {
      imgLoadBound = false;
      try { document.removeEventListener('load', onImgLoad, true); } catch {}
    }
    for (const el of trackedAnimNodes) ra(el, ATTR_OFF);
    for (const el of offscreenNodes) ra(el, ATTR_OFF);
    for (const el of histNodes) ra(el, ATTR_HIST);
    for (const el of activeTurnNodes) ra(el, ATTR_ACTIVE_TURN);
    trackedAnimNodes.clear();
    offscreenNodes.clear();
    histNodes.clear();
    activeTurnNodes.clear();
    restoreImages();
    for (const attr of [ATTR_PERF, ATTR_STREAMING, ATTR_BLUR]) ra(document?.documentElement, attr);
    styleEl?.remove();
    styleEl = null;
  };

  const applyConfig = (nextCfg = {}) => {
    if (disposed) return false;
    cfg = {
      hostPerfEnabled: nextCfg.hostPerfEnabled === true,
      styleReindexEnabled: nextCfg.styleReindexEnabled === true,
      pauseAnimOnBlur: nextCfg.pauseAnimOnBlur === true,
    };
    if (cfg.styleReindexEnabled) enableStyleReindex();
    else disableStyleReindex();
    if (cfg.hostPerfEnabled) enableHostPerf();
    else disableHostPerf();
    return true;
  };

  const sync = () => {
    if (disposed) return;
    if (cfg.styleReindexEnabled) syncStyleReindex();
    if (cfg.hostPerfEnabled) scanPerf();
  };

  const getStats = () => ({
    hostPerfEnabled: cfg.hostPerfEnabled,
    styleReindexEnabled: cfg.styleReindexEnabled,
    indexedRules: styleEdits.size,
    trackedNodes: trackedAnimNodes.size,
    offscreenNodes: offscreenNodes.size,
    histTurns: histNodes.size,
    hintedImages: hintedImgs.size,
  });

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    disableStyleReindex();
    disableHostPerf();
  };

  return { applyConfig, sync, getStats, dispose };
}
