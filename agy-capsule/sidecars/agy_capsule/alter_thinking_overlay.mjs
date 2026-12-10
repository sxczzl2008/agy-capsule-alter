// Clean-room MIT non-destructive thinking-body Chinese translation overlay.
// Strictly scoped to [data-testid="thinking-collapsible-trigger"] + div.
// Never mutates React-managed text nodes; never translates sidebar titles or tool steps.
// Self-contained so it can be serialized into the CDP runtime bundle via .toString().

export const ALTER_THINKING_OVERLAY_CSS = `
[data-agy-tr-hidden="1"] {
  display: none !important;
}
.agy-alt-tr-panel {
  margin: 6px 0 8px;
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 13%, transparent);
  background: color-mix(in srgb, var(--foreground, #ebebeb) 3.5%, transparent);
  color: var(--foreground, #ebebeb);
  font-family: var(--agy-font-family, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif);
  font-size: 13px;
  line-height: 1.62;
  box-sizing: border-box;
}
.agy-alt-tr-panel[data-mode="original"] {
  padding: 4px 9px;
  background: transparent;
  border-style: dashed;
}
.agy-alt-tr-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 6px;
  font-size: 11px;
  color: var(--muted-foreground, #9ca3af);
  user-select: none;
}
.agy-alt-tr-panel[data-mode="original"] .agy-alt-tr-head {
  margin-bottom: 0;
}
.agy-alt-tr-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.agy-alt-tr-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--primary, #60a5fa);
  background: color-mix(in srgb, var(--primary, #3b82f6) 14%, transparent);
}
.agy-alt-tr-status {
  color: var(--muted-foreground, #9ca3af);
}
.agy-alt-tr-status[data-err="1"] {
  color: #f87171;
}
.agy-alt-tr-actions {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.agy-alt-tr-btn {
  appearance: none;
  border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 15%, transparent);
  background: transparent;
  color: var(--muted-foreground, #a1a1aa);
  border-radius: 5px;
  padding: 1px 6px;
  font: inherit;
  font-size: 10.5px;
  line-height: 16px;
  cursor: pointer;
}
.agy-alt-tr-btn:hover {
  color: var(--foreground, #ffffff);
  background: color-mix(in srgb, var(--foreground, #ebebeb) 9%, transparent);
}
.agy-alt-tr-btn[aria-pressed="true"] {
  color: #ffffff;
  background: var(--primary, #2563eb);
  border-color: var(--primary, #2563eb);
}
.agy-alt-tr-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  word-break: break-word;
}
.agy-alt-tr-panel[data-mode="original"] .agy-alt-tr-body {
  display: none;
}
.agy-alt-tr-p {
  margin: 0;
  white-space: pre-wrap;
}
.agy-alt-tr-p[data-pending="1"] {
  opacity: 0.72;
}
.agy-alt-tr-pre {
  margin: 2px 0;
  padding: 7px 9px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--foreground, #ebebeb) 6%, transparent);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.45;
  overflow-x: auto;
  white-space: pre;
}
.agy-alt-tr-code {
  padding: 1px 4px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--foreground, #ebebeb) 9%, transparent);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.9em;
}
.agy-alt-tr-link {
  appearance: none;
  border: 0;
  padding: 0 2px;
  margin: 0;
  background: transparent;
  color: var(--primary, #60a5fa);
  text-decoration: underline;
  text-underline-offset: 2px;
  font: inherit;
  cursor: pointer;
}
.agy-alt-tr-link:hover {
  opacity: 0.85;
}
`;

export function createAlterThinkingOverlayRuntime(cssText, hooks = {}) {
  const STYLE_ID = 'agy-alter-thinking-tr-style';
  const TRIGGER_SEL = '[data-testid="thinking-collapsible-trigger"]';
  const EXCLUDED_ANCESTOR = 'aside, [data-testid="conversation-row-sidebar"], [role="dialog"], .agy-alt-tr-panel';
  const BLOCK_SEL = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, pre';
  const RUNNING_BTN_SEL = '[data-testid="agent-input-box"] [data-testid="input-cancel-button"], [data-testid="agent-input-box"] [data-testid="stop-button"], [data-testid="input-cancel-button"]';
  const LIVE_SPIN_SEL = '.animate-pulse, .animate-spin, [data-testid="status-loading-spinner"], [data-testid="status-task-running"]';
  const FILE_URL_RE = /\bfile:\/\/\/[^\s)\]`"'<>]+/g;
  const TOKEN_RE = /⟪\s*([CL])\s*(\d+)\s*⟫/g;

  let enabled = false;
  let globalMode = 'immersive';
  let translateTiming = 'settled';
  let debounceMs = 450;
  let disposed = false;
  let styleEl = null;
  let observer = null;
  let scanTimer = 0;
  let reqSeq = 0;

  const states = new Map(); // bodyEl -> state
  const reqMap = new Map(); // reqId -> { state, segIdx, source }
  const activeTimers = new Set();

  const safe = (fn) => { try { return fn(); } catch { return undefined; } };
  const trackTimer = (fn, ms) => {
    const id = setTimeout(() => { activeTimers.delete(id); fn(); }, ms);
    activeTimers.add(id);
    return id;
  };
  const untrackTimer = (id) => {
    if (!id) return;
    clearTimeout(id);
    activeTimers.delete(id);
  };

  const ensureStyle = () => {
    if (styleEl && styleEl.isConnected) return;
    styleEl = document.getElementById(STYLE_ID) || document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = cssText;
    (document.head || document.documentElement)?.appendChild?.(styleEl);
  };

  const sendBridge = (payload) => {
    if (disposed) return false;
    const sender = typeof hooks.sendBridge === 'function'
      ? hooks.sendBridge
      : (typeof window !== 'undefined' && typeof window.__agyAlterBridge === 'function'
          ? (p) => window.__agyAlterBridge(JSON.stringify(p))
          : null);
    if (!sender) return false;
    safe(() => sender(payload));
    return true;
  };

  const shouldTranslateText = (text) => {
    const plain = String(text || '').replace(TOKEN_RE, '').trim();
    if (!plain) return false;
    const cjk = (plain.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
    const latin = (plain.match(/[A-Za-z]/g) || []).length;
    if (latin < 10) return false;
    return cjk / (cjk + latin) < 0.35;
  };

  const isClickableFileLink = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'A' && (el.getAttribute('href') || el.getAttribute('data-href'))) return true;
    if (el.getAttribute('data-href') || el.getAttribute('role') === 'link') return true;
    if (tag === 'BUTTON') {
      const href = el.getAttribute('href') || el.getAttribute('data-href') || el.getAttribute('title') || '';
      const txt = (el.textContent || '').trim();
      if (/file:\/\/|#L\d+/i.test(href) || /#L\d+/.test(txt) || /\.[a-z0-9]{1,6}(?::\d+)?$/i.test(txt)) {
        return true;
      }
    }
    return false;
  };

  const extractInlineBlock = (root) => {
    const tokens = [];
    let out = '';
    const pushToken = (tok) => {
      const idx = tokens.length;
      tokens.push(tok);
      return `⟪${tok.type === 'link' ? 'L' : 'C'}${idx}⟫`;
    };
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const raw = String(node.nodeValue || '');
        out += raw.replace(FILE_URL_RE, (match) => pushToken({ type: 'link', text: match, href: match, origEl: null }));
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.getAttribute?.('data-agy-tr-ui') === '1') return;
      const tag = String(node.tagName || '').toUpperCase();
      if (tag === 'BR') { out += '\n'; return; }
      if (tag === 'CODE') {
        const t = String(node.textContent || '');
        if (t) out += pushToken({ type: 'code', text: t });
        return;
      }
      if (isClickableFileLink(node)) {
        const href = node.getAttribute('href') || node.getAttribute('data-href') || '';
        const text = String(node.textContent || href || '').trim();
        if (text || href) {
          out += pushToken({ type: 'link', text: text || href, href, origEl: node });
        }
        return;
      }
      for (let c = node.firstChild; c; c = c.nextSibling) walk(c);
    };
    walk(root);
    return { text: out.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim(), tokens };
  };

  const extractSegments = (bodyEl) => {
    const segments = [];
    const candidates = bodyEl.querySelectorAll ? Array.from(bodyEl.querySelectorAll(BLOCK_SEL)) : [];
    const topBlocks = candidates.filter(el => {
      if (el.closest?.('[data-agy-tr-ui="1"]')) return false;
      let cur = el.parentElement;
      while (cur && cur !== bodyEl) {
        if (cur.matches?.(BLOCK_SEL)) return false;
        cur = cur.parentElement;
      }
      return true;
    });

    if (topBlocks.length > 0) {
      for (const blk of topBlocks) {
        if (String(blk.tagName || '').toUpperCase() === 'PRE') {
          const codeText = String(blk.textContent || '').replace(/\r\n?/g, '\n').trimEnd();
          if (codeText) segments.push({ kind: 'codeblock', text: codeText, tokens: [] });
          continue;
        }
        const extracted = extractInlineBlock(blk);
        if (extracted.text) {
          segments.push({
            kind: 'prose',
            tag: String(blk.tagName || 'P').toLowerCase(),
            text: extracted.text,
            tokens: extracted.tokens,
            translatable: shouldTranslateText(extracted.text),
          });
        }
      }
      return segments;
    }

    const fallback = extractInlineBlock(bodyEl);
    if (!fallback.text) return segments;
    const paras = fallback.text.split(/\n{2,}/).map(s => s.trim()).filter(Boolean);
    for (const p of paras) {
      segments.push({
        kind: 'prose',
        tag: 'p',
        text: p,
        tokens: fallback.tokens,
        translatable: shouldTranslateText(p),
      });
    }
    return segments;
  };

  const renderTranslatedTokens = (container, text, tokens = []) => {
    container.textContent = '';
    const src = String(text || '');
    let last = 0;
    TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = TOKEN_RE.exec(src)) !== null) {
      if (m.index > last) {
        container.appendChild(document.createTextNode(src.slice(last, m.index)));
      }
      const kind = m[1];
      const idx = Number(m[2]);
      const tok = tokens[idx];
      if (!tok) {
        container.appendChild(document.createTextNode(m[0]));
      } else if (kind === 'C' || tok.type === 'code') {
        const codeEl = document.createElement('code');
        codeEl.className = 'agy-alt-tr-code';
        codeEl.textContent = tok.text;
        container.appendChild(codeEl);
      } else {
        const linkEl = document.createElement('button');
        linkEl.type = 'button';
        linkEl.className = 'agy-alt-tr-link';
        linkEl.textContent = tok.text || tok.href;
        if (tok.href) linkEl.title = tok.href;
        linkEl.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (tok.origEl && tok.origEl.isConnected !== false && typeof tok.origEl.click === 'function') {
            safe(() => tok.origEl.click());
          } else if (tok.href && /^(file:|https?:)/i.test(tok.href)) {
            safe(() => window.open?.(tok.href, '_blank', 'noopener'));
          }
        });
        container.appendChild(linkEl);
      }
      last = m.index + m[0].length;
    }
    if (last < src.length) {
      container.appendChild(document.createTextNode(src.slice(last)));
    }
  };

  const abortStateRequests = (st) => {
    untrackTimer(st.tailTimer);
    st.tailTimer = 0;
    for (const segState of st.segStates.values()) {
      if (segState.reqId) {
        reqMap.delete(segState.reqId);
        sendBridge({ type: 'abort', reqId: segState.reqId });
        segState.reqId = '';
      }
    }
  };

  const removeState = (bodyEl) => {
    const st = states.get(bodyEl);
    if (!st) return;
    abortStateRequests(st);
    safe(() => bodyEl.removeAttribute('data-agy-tr-hidden'));
    safe(() => st.panel?.remove());
    states.delete(bodyEl);
  };

  const applyViewMode = (st) => {
    const mode = st.overrideMode || globalMode;
    st.panel.dataset.mode = mode;
    const hasAnyTranslation = [...st.segStates.values()].some(s => Boolean(s.translated));
    if (mode === 'immersive' && hasAnyTranslation) {
      st.bodyEl.setAttribute('data-agy-tr-hidden', '1');
    } else {
      st.bodyEl.removeAttribute('data-agy-tr-hidden');
    }
    for (const [m, btn] of Object.entries(st.modeBtns)) {
      btn.setAttribute('aria-pressed', String(m === mode));
    }
    if (st.engineBadge) {
      st.engineBadge.textContent = st.lastEngineLabel ? `思考中译 · ${st.lastEngineLabel}` : '思考中译';
    }
    if (st.statusEl) {
      const hasErr = Boolean(st.lastError);
      st.statusEl.dataset.err = hasErr ? '1' : '0';
      if (hasErr) st.statusEl.textContent = st.lastError;
      else if (st.inFlightCount > 0) st.statusEl.textContent = '翻译中…';
      else if (mode === 'original') st.statusEl.textContent = '已切原文';
      else st.statusEl.textContent = hasAnyTranslation ? '已译' : '等待正文…';
    }
  };

  const renderStateBody = (st) => {
    st.bodyBox.textContent = '';
    for (let i = 0; i < st.segments.length; i++) {
      const seg = st.segments[i];
      if (seg.kind === 'codeblock') {
        const pre = document.createElement('pre');
        pre.className = 'agy-alt-tr-pre';
        pre.textContent = seg.text;
        st.bodyBox.appendChild(pre);
        continue;
      }
      const p = document.createElement('p');
      p.className = 'agy-alt-tr-p';
      const ss = st.segStates.get(i);
      if (!seg.translatable) {
        renderTranslatedTokens(p, seg.text, seg.tokens);
      } else if (ss?.translated) {
        renderTranslatedTokens(p, ss.translated, seg.tokens);
        if (ss.pending) p.dataset.pending = '1';
      } else {
        p.dataset.pending = '1';
        p.textContent = ss?.error ? `[翻译失败] ${seg.text}` : '正在翻译此段思考…';
      }
      st.bodyBox.appendChild(p);
    }
    applyViewMode(st);
  };

  const dispatchSegment = (st, idx, force = false) => {
    const seg = st.segments[idx];
    if (!seg || seg.kind !== 'prose' || !seg.translatable) return;
    let ss = st.segStates.get(idx);
    if (!ss) {
      ss = { source: '', translated: '', reqId: '', pending: false, error: '' };
      st.segStates.set(idx, ss);
    }
    if (!force && ss.source === seg.text && (ss.translated || ss.pending)) return;
    if (ss.reqId) {
      reqMap.delete(ss.reqId);
      sendBridge({ type: 'abort', reqId: ss.reqId });
      ss.reqId = '';
    }
    const reqId = `tr_${++reqSeq}_${idx}`;
    ss.source = seg.text;
    ss.reqId = reqId;
    ss.pending = true;
    ss.error = '';
    st.lastError = '';
    st.inFlightCount = [...st.segStates.values()].filter(x => x.pending).length;
    reqMap.set(reqId, { state: st, segIdx: idx, source: seg.text });
    const sent = sendBridge({ type: 'translate', reqId, text: seg.text, force });
    if (!sent) {
      reqMap.delete(reqId);
      ss.reqId = '';
      ss.pending = false;
      st.inFlightCount = [...st.segStates.values()].filter(x => x.pending).length;
    }
    applyViewMode(st);
  };

  const mountPanelForBody = (triggerEl, bodyEl) => {
    const panel = document.createElement('div');
    panel.className = 'agy-alt-tr-panel';
    panel.setAttribute('data-agy-tr-ui', '1');
    panel.setAttribute('translate', 'no');

    const head = document.createElement('div');
    head.className = 'agy-alt-tr-head';
    const meta = document.createElement('span');
    meta.className = 'agy-alt-tr-meta';
    const badge = document.createElement('span');
    badge.className = 'agy-alt-tr-badge';
    badge.textContent = '思考中译';
    const statusEl = document.createElement('span');
    statusEl.className = 'agy-alt-tr-status';
    meta.appendChild(badge);
    meta.appendChild(statusEl);

    const actions = document.createElement('span');
    actions.className = 'agy-alt-tr-actions';
    const modeBtns = {};
    const st = {
      triggerEl,
      bodyEl,
      panel,
      bodyBox: null,
      engineBadge: badge,
      statusEl,
      modeBtns,
      overrideMode: '',
      segments: [],
      segStates: new Map(),
      lastSig: '',
      lastEngineLabel: '',
      lastError: '',
      inFlightCount: 0,
      tailTimer: 0,
    };

    for (const [modeKey, label] of [['immersive', '纯中文'], ['bilingual', '双语'], ['original', '原文']]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agy-alt-tr-btn';
      btn.textContent = label;
      btn.dataset.trMode = modeKey;
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        st.overrideMode = modeKey;
        applyViewMode(st);
      });
      modeBtns[modeKey] = btn;
      actions.appendChild(btn);
    }

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'agy-alt-tr-btn';
    retryBtn.textContent = '重译';
    retryBtn.dataset.trRetry = '1';
    retryBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      st.lastError = '';
      for (let i = 0; i < st.segments.length; i++) {
        if (st.segments[i].kind === 'prose' && st.segments[i].translatable) {
          dispatchSegment(st, i, true);
        }
      }
    });
    actions.appendChild(retryBtn);

    head.appendChild(meta);
    head.appendChild(actions);

    const bodyBox = document.createElement('div');
    bodyBox.className = 'agy-alt-tr-body';
    st.bodyBox = bodyBox;

    panel.appendChild(head);
    panel.appendChild(bodyBox);
    if (typeof bodyEl.insertAdjacentElement === 'function') {
      bodyEl.insertAdjacentElement('afterend', panel);
    } else if (bodyEl.parentNode) {
      bodyEl.parentNode.insertBefore(panel, bodyEl.nextSibling);
    }
    states.set(bodyEl, st);
    return st;
  };

  const isThinkingInProgress = (triggerEl, allTriggers) => {
    if (!triggerEl) return false;
    const label = String(triggerEl.textContent || '').trim();
    // 1. Authoritative finished-block label ("思考了 21s" / "思考了不到 1 秒" / "Thought for 21s"):
    // Note: Antigravity keeps static .shimmer-text-mask/.shimmer-text-content spans permanently mounted
    // even after a thinking sub-block has finished (and even while the overall turn is still working).
    if (/(?:思考了|已思考|Thought\b)/i.test(label)) return false;
    // 2. Authoritative in-progress label ("思考中" / "正在思考" / "Thinking...") or explicit streaming attr:
    if (/^(?:正在思考|思考中|Thinking)(?:\.{0,3}|…)?$/i.test(label)) return true;
    if (triggerEl.getAttribute?.('data-streaming') === 'true' || triggerEl.getAttribute?.('data-state') === 'streaming') {
      return true;
    }
    // 3. Explicit spinner/pulse indicator or actively running shimmer CSS animation:
    if (triggerEl.querySelector?.(LIVE_SPIN_SEL)) return true;
    const shimmer = triggerEl.querySelector?.('.shimmer-text-track, .shimmer-text-content, .shimmer-text-mask');
    if (shimmer && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const cs = safe(() => window.getComputedStyle(shimmer));
      if (cs && cs.animationName && cs.animationName !== 'none' && cs.animationPlayState !== 'paused') {
        return true;
      }
    }
    // 4. Fallback for unlabeled trigger at the very tail of an active turn with no following step yet:
    const isLast = Array.isArray(allTriggers) && allTriggers[allTriggers.length - 1] === triggerEl;
    if (isLast && document.querySelector?.(RUNNING_BTN_SEL)) {
      const wrap = triggerEl.parentElement;
      if (!wrap?.nextElementSibling) return true;
    }
    return false;
  };

  const syncThinkingBody = (triggerEl, bodyEl, isLiveStreaming = false) => {
    const segments = extractSegments(bodyEl);
    const hasTranslatable = segments.some(s => s.kind === 'prose' && s.translatable);
    if (!hasTranslatable) {
      if (states.has(bodyEl)) removeState(bodyEl);
      return;
    }
    const st = states.get(bodyEl) || mountPanelForBody(triggerEl, bodyEl);
    st.triggerEl = triggerEl;
    const sig = segments.map(s => `${s.kind}:${s.text}`).join('\u0001');
    if (sig === st.lastSig) {
      applyViewMode(st);
      return;
    }
    st.lastSig = sig;
    st.segments = segments;
    for (const idx of [...st.segStates.keys()]) {
      if (idx >= segments.length) {
        const old = st.segStates.get(idx);
        if (old?.reqId) {
          reqMap.delete(old.reqId);
          sendBridge({ type: 'abort', reqId: old.reqId });
        }
        st.segStates.delete(idx);
      }
    }
    renderStateBody(st);

    const lastTranslatableIdx = (() => {
      for (let i = segments.length - 1; i >= 0; i--) {
        if (segments[i].kind === 'prose' && segments[i].translatable) return i;
      }
      return -1;
    })();
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (seg.kind !== 'prose' || !seg.translatable) continue;
      if (i < lastTranslatableIdx) {
        dispatchSegment(st, i, false);
      }
    }
    if (lastTranslatableIdx >= 0) {
      const tailSeg = segments[lastTranslatableIdx];
      const prev = st.segStates.get(lastTranslatableIdx);
      if (!prev || prev.source !== tailSeg.text || (!prev.translated && !prev.pending)) {
        untrackTimer(st.tailTimer);
        const delay = isLiveStreaming ? debounceMs : 60;
        st.tailTimer = trackTimer(() => {
          st.tailTimer = 0;
          if (!enabled || disposed || !states.has(bodyEl)) return;
          dispatchSegment(st, lastTranslatableIdx, false);
        }, delay);
      }
    }
  };

  const scan = () => {
    if (disposed || !enabled) return;
    ensureStyle();
    const seenBodies = new Set();
    const triggers = document.querySelectorAll ? Array.from(document.querySelectorAll(TRIGGER_SEL)) : [];
    for (const tr of triggers) {
      if (tr.closest?.(EXCLUDED_ANCESTOR)) continue;
      if (tr.getAttribute('aria-expanded') === 'false') continue;
      const inProgress = isThinkingInProgress(tr, triggers);
      if (translateTiming !== 'streaming' && inProgress) continue;
      let body = tr.nextElementSibling;
      while (body && body.getAttribute?.('data-agy-tr-ui') === '1') {
        body = body.nextElementSibling;
      }
      if (!body || body.getAttribute?.('data-agy-tr-ui') === '1') continue;
      seenBodies.add(body);
      syncThinkingBody(tr, body, inProgress);
    }
    for (const bodyEl of [...states.keys()]) {
      if (!seenBodies.has(bodyEl) || bodyEl.isConnected === false) {
        removeState(bodyEl);
      }
    }
    // Remove any orphaned panels left behind after host collapse
    const panels = document.querySelectorAll ? Array.from(document.querySelectorAll('.agy-alt-tr-panel[data-agy-tr-ui="1"]')) : [];
    for (const p of panels) {
      let owned = false;
      for (const st of states.values()) {
        if (st.panel === p) { owned = true; break; }
      }
      if (!owned) safe(() => p.remove());
    }
  };

  const scheduleScan = () => {
    if (disposed || !enabled || scanTimer) return;
    scanTimer = trackTimer(() => {
      scanTimer = 0;
      scan();
    }, 80);
  };

  const ensureObserver = () => {
    if (observer || typeof MutationObserver !== 'function') return;
    const root = document.body || document.documentElement;
    if (!root) return;
    observer = new MutationObserver((records) => {
      if (!enabled || disposed) return;
      for (const rec of records) {
        const t = rec.target?.nodeType === 1 ? rec.target : rec.target?.parentElement;
        if (t?.closest?.('[data-agy-tr-ui="1"]')) continue;
        scheduleScan();
        return;
      }
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-expanded', 'class', 'data-state', 'data-streaming'] });
  };

  const stopObserver = () => {
    if (observer) { safe(() => observer.disconnect()); observer = null; }
    untrackTimer(scanTimer);
    scanTimer = 0;
  };

  const onBridgeEvent = (ev) => {
    if (disposed || !enabled || !ev || typeof ev !== 'object' || !ev.reqId) return;
    const binding = reqMap.get(ev.reqId);
    if (!binding) return;
    const { state: st, segIdx, source } = binding;
    if (!states.has(st.bodyEl)) { reqMap.delete(ev.reqId); return; }
    const ss = st.segStates.get(segIdx);
    if (!ss || ss.reqId !== ev.reqId || ss.source !== source) return;

    if (ev.type === 'chunk') {
      ss.translated = String(ev.text || '');
      if (ev.engineLabel) st.lastEngineLabel = ev.engineLabel;
      renderStateBody(st);
      return;
    }
    if (ev.type === 'done') {
      reqMap.delete(ev.reqId);
      ss.reqId = '';
      ss.pending = false;
      ss.error = '';
      ss.translated = String(ev.text || ss.translated || '');
      if (ev.engineLabel) st.lastEngineLabel = ev.engineLabel;
      st.inFlightCount = [...st.segStates.values()].filter(x => x.pending).length;
      renderStateBody(st);
      return;
    }
    if (ev.type === 'error') {
      reqMap.delete(ev.reqId);
      ss.reqId = '';
      ss.pending = false;
      ss.error = String(ev.error || '翻译失败');
      st.lastError = ss.error;
      st.inFlightCount = [...st.segStates.values()].filter(x => x.pending).length;
      renderStateBody(st);
    }
  };

  const cleanupAll = () => {
    stopObserver();
    for (const bodyEl of [...states.keys()]) removeState(bodyEl);
    reqMap.clear();
    const orphans = document.querySelectorAll ? Array.from(document.querySelectorAll('.agy-alt-tr-panel[data-agy-tr-ui="1"]')) : [];
    for (const p of orphans) safe(() => p.remove());
    const hidden = document.querySelectorAll ? Array.from(document.querySelectorAll('[data-agy-tr-hidden="1"]')) : [];
    for (const h of hidden) safe(() => h.removeAttribute('data-agy-tr-hidden'));
    safe(() => styleEl?.remove());
    styleEl = null;
  };

  const applyConfig = (nextCfg = {}) => {
    if (disposed) return false;
    const nextEnabled = nextCfg.thinkingTranslateEnabled === true;
    const nextMode = ['immersive', 'bilingual', 'original'].includes(nextCfg.thinkingDisplayMode)
      ? nextCfg.thinkingDisplayMode
      : 'immersive';
    const nextTiming = nextCfg.thinkingTranslateTiming === 'streaming' ? 'streaming' : 'settled';
    const nextDebounce = Math.min(3000, Math.max(150, Math.round(Number(nextCfg.thinkingDebounceMs) || 450)));
    const modeChanged = nextMode !== globalMode;
    globalMode = nextMode;
    translateTiming = nextTiming;
    debounceMs = nextDebounce;

    if (!nextEnabled) {
      enabled = false;
      cleanupAll();
      return true;
    }
    enabled = true;
    ensureStyle();
    ensureObserver();
    if (modeChanged) {
      for (const st of states.values()) {
        st.overrideMode = '';
        applyViewMode(st);
      }
    }
    scan();
    return true;
  };

  const sync = () => {
    if (disposed || !enabled) return;
    scan();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    enabled = false;
    cleanupAll();
    for (const id of activeTimers) clearTimeout(id);
    activeTimers.clear();
  };

  return {
    applyConfig,
    sync,
    onBridgeEvent,
    dispose,
    _inspect: () => ({ enabled, globalMode, translateTiming, debounceMs, activeBlocks: states.size, inFlight: reqMap.size }),
  };
}
