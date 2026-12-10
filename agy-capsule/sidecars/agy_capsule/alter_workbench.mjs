// Clean-room MIT workbench enhancements for Antigravity renderer:
// 1) Long code block sticky header & manual fold with scroll-anchor compensation
// 2) Left prompt outline popover (switchable with right timeline) + one-click fold historical steps
// 3) Alt+ArrowUp/Down turn jump + highlight pulse
// 4) Windows middle-click hold/cruise smooth vertical autoscroll
// 5) AutoScroll runaway min-height floor self-healing
// 6) Fixed overlay scrollbar viewport clip guard
// Self-contained so it can be serialized into the CDP runtime bundle via .toString().

export const ALTER_WORKBENCH_CSS = `
pre > div > [data-agy-code-sticky="1"] {
  position: sticky !important;
  top: 0;
  z-index: 3;
}
pre > div[data-agy-code-folded="1"] > div:nth-child(2) {
  max-height: 156px !important;
  overflow: hidden !important;
  position: relative;
  -webkit-mask-image: linear-gradient(180deg, #000 62%, transparent 100%);
  mask-image: linear-gradient(180deg, #000 62%, transparent 100%);
}
.agy-alt-code-fold-btn,
.agy-alt-outline-btn {
  appearance: none;
  border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 18%, transparent);
  background: color-mix(in srgb, var(--foreground, #ebebeb) 7%, transparent);
  color: var(--secondary-foreground, var(--foreground, #ebebeb));
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
  line-height: 18px;
  cursor: pointer;
  white-space: nowrap;
  flex: none;
}
.agy-alt-code-fold-btn {
  margin-right: 6px;
}
.agy-alt-code-fold-btn:hover,
.agy-alt-outline-btn:hover {
  background: color-mix(in srgb, var(--foreground, #ebebeb) 14%, transparent);
  color: var(--foreground, #ffffff);
}
.agy-alt-outline-trigger {
  appearance: none;
  position: absolute;
  top: 10px;
  left: 6px;
  z-index: 24;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 16%, transparent);
  background: color-mix(in srgb, var(--card, #1c1c20) 88%, transparent);
  color: var(--muted-foreground, #9ca3af);
  font-size: 12px;
  line-height: 1;
  display: grid;
  place-items: center;
  cursor: pointer;
  opacity: 0.62;
  transition: opacity 0.14s ease, background 0.14s ease, color 0.14s ease;
}
.agy-alt-outline-trigger:hover,
.agy-alt-outline-trigger[aria-expanded="true"] {
  opacity: 1;
  color: var(--foreground, #ebebeb);
  background: var(--card, #222226);
}
.agy-alt-outline-pop {
  position: absolute;
  top: 10px;
  left: 34px;
  z-index: 48;
  width: 276px;
  max-height: min(390px, calc(100% - 28px));
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border-radius: 11px;
  background: var(--agy-panel-bg-solid, var(--popover, var(--card, #1c1c20)));
  color: var(--foreground, #ebebeb);
  border: 1px solid color-mix(in srgb, var(--foreground, #ffffff) 14%, transparent);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.34), 0 2px 8px rgba(0, 0, 0, 0.18);
  font-family: var(--agy-font-family, system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif);
  box-sizing: border-box;
}
.agy-alt-outline-pop[hidden] {
  display: none !important;
}
.agy-alt-outline-pop::before {
  content: "";
  position: absolute;
  left: -8px;
  top: 0;
  bottom: 0;
  width: 10px;
}
.agy-alt-outline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.agy-alt-outline-title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--secondary-foreground, var(--foreground, #ebebeb));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.agy-alt-outline-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.agy-alt-outline-search {
  width: 100%;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--foreground, #ffffff) 16%, transparent);
  background: color-mix(in srgb, var(--foreground, #ffffff) 5%, transparent);
  color: var(--foreground, #ebebeb);
  font: inherit;
  font-size: 12px;
  box-sizing: border-box;
  outline: none;
}
.agy-alt-outline-search:focus {
  border-color: var(--primary, #3b82f6);
}
.agy-alt-outline-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  min-height: 0;
  max-height: 290px;
}
.agy-alt-outline-item,
.agy-alt-outline-chapter {
  appearance: none;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 7px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--secondary-foreground, var(--foreground, #ebebeb));
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  box-sizing: border-box;
}
.agy-alt-outline-item:hover,
.agy-alt-outline-chapter:hover {
  background: var(--secondary, color-mix(in srgb, var(--foreground, #ffffff) 9%, transparent));
}
.agy-alt-outline-item[data-active="1"] {
  background: color-mix(in srgb, var(--primary, #3b82f6) 16%, transparent);
  color: var(--foreground, #ffffff);
  font-weight: 500;
}
.agy-alt-outline-num {
  flex: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  color: var(--muted-foreground, #8e8e93);
}
.agy-alt-outline-item[data-active="1"] .agy-alt-outline-num {
  color: var(--primary, #60a5fa);
}
.agy-alt-outline-badge {
  flex: none;
  font-size: 10px;
  padding: 0 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--primary, #3b82f6) 18%, transparent);
  color: var(--primary, #60a5fa);
}
.agy-alt-outline-text {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.agy-alt-outline-empty {
  padding: 12px 4px;
  font-size: 11.5px;
  color: var(--muted-foreground, #8e8e93);
  text-align: center;
}
@keyframes agy-alt-sonar-pulse {
  0% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary, #3b82f6) 80%, transparent); }
  100% { box-shadow: 0 0 0 8px transparent; }
}
[data-agy-alt-sonar="1"] {
  border-radius: 8px;
  animation: agy-alt-sonar-pulse 0.72s ease-out;
}
`;

export function createAlterWorkbenchRuntime(cssText, hooks = {}) {
  const STYLE_ID = 'agy-alter-wb-style';
  const S_CV = '[data-testid="conversation-view"]';
  const S_VP = '[data-testid="autoscroll-viewport"]';
  const S_RUN = '[data-testid="agent-input-box"] [data-testid="input-cancel-button"], [data-testid="agent-input-box"] [data-testid="stop-button"]';
  const S_PRE_HOST = '[data-testid="planner-response-text"], [data-testid="agent-response"], [data-testid="artifact-view"]';
  const S_NAV = '[data-testid="conversation-navigator"]';
  const S_NAV_GROUP = '[data-testid="conversation-navigator-group"]';
  const S_NAV_TURN = '[data-testid="conversation-navigator-turn"]';
  const S_HOST_GROUP_CARD = '[data-testid="conversation-navigator-group-card"]';
  const S_INTERACTIVE = 'a[href],area[href],button,input,textarea,select,option,[contenteditable=""],[contenteditable="true"],[role="button"],[role="tab"],[role="link"],[role="menuitem"],[role="option"],[role="switch"],[role="slider"],summary';
  const POPUP_BAR_SEL = '[role="dialog"],.agy-overlay,.agy-alt-outline-pop,.agy-alt-ctx-menu,[data-testid="overview-panel"],[data-testid="side-question-panel"],[data-testid="model-selector-panel"],[data-testid="agent-input-box"],[data-testid="running-items-panel"],[data-testid="bottom-terminal-panel"]';

  let cfg = {
    navMode: 'timeline',
    codeBlockFoldEnabled: false,
    codeFoldMinLines: 48,
    altTurnNavEnabled: false,
    middleAutoscrollEnabled: false,
    scrollFloorHealEnabled: false,
    overlayScrollbarClipEnabled: false,
  };
  let disposed = false;
  let styleEl = null;

  const safe = (fn) => { try { return fn(); } catch { return undefined; } };
  const qs = (sel, root = document) => safe(() => root?.querySelector?.(sel)) || null;
  const qsa = (sel, root = document) => safe(() => root?.querySelectorAll ? Array.from(root.querySelectorAll(sel)) : []) || [];
  const ga = (el, k) => el?.getAttribute?.(k) ?? null;
  const sa = (el, k, v) => { if (el?.setAttribute && ga(el, k) !== String(v)) safe(() => el.setAttribute(k, String(v))); };
  const ra = (el, k) => { if (el?.removeAttribute && ga(el, k) !== null) safe(() => el.removeAttribute(k)); };
  const isOutlineEnabled = () => cfg.navMode === 'outline' || cfg.navMode === 'both';

  const anyFeatureEnabled = () => Boolean(
    isOutlineEnabled() || cfg.codeBlockFoldEnabled || cfg.altTurnNavEnabled
    || cfg.middleAutoscrollEnabled || cfg.scrollFloorHealEnabled || cfg.overlayScrollbarClipEnabled
  );

  const ensureStyle = () => {
    if (!anyFeatureEnabled()) {
      styleEl?.remove();
      styleEl = null;
      return;
    }
    if (styleEl && styleEl.isConnected) return;
    styleEl = document.getElementById(STYLE_ID) || document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = cssText;
    (document.head || document.documentElement)?.appendChild?.(styleEl);
  };

  const isFormalConv = (cv) => Boolean(
    cv && cv.isConnected !== false && cv.hidden !== true && cv.style?.display !== 'none'
    && !cv.closest?.('[data-testid="subagent-tab-conversation"]')
    && !cv.closest?.('.agy-home')
  );

  let cachedConv = null;
  const findPrimaryConv = (hint = null) => {
    for (const c of [hint?.closest?.(S_CV), document?.activeElement?.closest?.(S_CV), cachedConv]) {
      if (isFormalConv(c)) return (cachedConv = c);
    }
    const views = qsa(S_CV);
    const formal = views.find(isFormalConv) || views[0] || null;
    cachedConv = formal;
    return formal;
  };

  const findScrollViewport = (el) => {
    const vp = el?.closest?.(S_VP) || qs(S_VP, el?.closest?.(S_CV));
    return vp || qs(S_VP, findPrimaryConv(el)) || qs(S_VP);
  };

  const getMountedUserTurns = (conv) => {
    const root = conv || findPrimaryConv();
    if (!root) return [];
    const byStep = qsa('[data-testid="user-input-step"]', root);
    if (byStep.length) return byStep;
    const byMsg = qsa('[data-testid="user-message"]', root);
    if (byMsg.length) return byMsg;
    return qsa('[data-testid="user-message-bubble"]', root);
  };

  const sonarTimers = new Set();
  const pulseSonar = (el) => {
    if (!el) return;
    sa(el, 'data-agy-alt-sonar', '1');
    const tid = setTimeout(() => {
      sonarTimers.delete(tid);
      if (!disposed && el.isConnected !== false) ra(el, 'data-agy-alt-sonar');
    }, 720);
    sonarTimers.add(tid);
  };

  const scrollTurnToTop = (target) => {
    if (!target) return;
    const vp = findScrollViewport(target);
    const tr = target.getBoundingClientRect?.();
    const vr = vp?.getBoundingClientRect?.();
    if (vp && tr && vr && vr.height > 0) {
      const top = Math.max(0, Math.round((vp.scrollTop || 0) + (tr.top - vr.top) - 16));
      if (typeof vp.scrollTo === 'function') vp.scrollTo({ top, behavior: 'smooth' });
      else vp.scrollTop = top;
      return;
    }
    target.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  };

  // ── 1. Long Code Block Sticky Header & Manual Fold ────────────────────────
  const codeLineCache = new WeakMap();

  const resolveCodeCard = (pre) => {
    const card = pre?.firstElementChild;
    if (!card || card.tagName !== 'DIV' || !card.children || card.children.length < 2) return null;
    const header = card.children[0];
    const body = card.children[1];
    if (!header || !body) return null;
    const cls = String(header.className || '');
    if (!cls.includes('border-b') && !cls.includes('justify-between') && !qs('button', header)) return null;
    return { card, header, body };
  };

  const countLines = (body) => {
    const lines = body.querySelectorAll?.('.code-line');
    if (lines?.length > 0) return lines.length;
    const txt = String(body.textContent || '');
    const cached = codeLineCache.get(body);
    if (cached && cached.len === txt.length) return cached.count;
    const end = txt.length > 0 && txt.charCodeAt(txt.length - 1) === 10 ? txt.length - 1 : txt.length;
    let count = end > 0 ? 1 : 0;
    for (let pos = 0; end > 0 && (pos = txt.indexOf('\n', pos)) !== -1 && pos < end; pos++) count++;
    codeLineCache.set(body, { len: txt.length, count });
    return count;
  };

  const hasFollowingSiblingInResp = (pre, resp) => {
    for (let cur = pre; cur && cur !== resp; cur = cur.parentElement) {
      if (cur.nextElementSibling) return true;
    }
    return false;
  };

  const toggleCodeFold = (card, btn) => {
    const lines = parseInt(ga(btn, 'data-lines') || '0', 10) || cfg.codeFoldMinLines;
    const folded = ga(card, 'data-agy-code-folded') === '1';
    if (!folded) {
      const vp = findScrollViewport(card);
      const cr = card.getBoundingClientRect?.();
      const vr = vp?.getBoundingClientRect?.();
      sa(card, 'data-agy-code-folded', '1');
      sa(btn, 'aria-expanded', 'false');
      btn.textContent = `展开 (${lines}行)`;
      if (vp && cr && vr && cr.top < vr.top) {
        vp.scrollTop = Math.max(0, (vp.scrollTop || 0) + Math.round(cr.top - vr.top - 12));
      }
    } else {
      ra(card, 'data-agy-code-folded');
      sa(btn, 'aria-expanded', 'true');
      btn.textContent = `折叠 (${lines}行)`;
    }
  };

  const cleanupCodeBlocks = () => {
    for (const btn of qsa('.agy-alt-code-fold-btn')) safe(() => btn.remove());
    for (const el of qsa('[data-agy-code-sticky]')) ra(el, 'data-agy-code-sticky');
    for (const el of qsa('[data-agy-code-folded]')) ra(el, 'data-agy-code-folded');
  };

  const syncCodeBlocks = () => {
    if (disposed || !cfg.codeBlockFoldEnabled) return;
    const pres = qsa('[data-testid="planner-response-text"] pre, [data-testid="agent-response"] pre, [data-testid="artifact-view"] pre');
    if (!pres.length) return;
    const streamingPres = new Set();
    for (const cv of qsa(S_CV)) {
      if (!qs(S_RUN, cv)) continue;
      const resps = qsa('[data-testid="planner-response-text"], [data-testid="agent-response"]', cv);
      const lastResp = resps[resps.length - 1];
      if (!lastResp) continue;
      const rPres = qsa('pre', lastResp);
      const tailPre = rPres[rPres.length - 1];
      if (tailPre && !hasFollowingSiblingInResp(tailPre, lastResp)) streamingPres.add(tailPre);
    }
    const minLines = cfg.codeFoldMinLines || 48;
    for (const pre of pres) {
      if (streamingPres.has(pre)) continue;
      const parts = resolveCodeCard(pre);
      if (!parts) continue;
      const { card, header, body } = parts;
      sa(header, 'data-agy-code-sticky', '1');
      const lineCount = countLines(body);
      let btn = qs('.agy-alt-code-fold-btn', header);
      if (lineCount < minLines) {
        btn?.remove();
        ra(card, 'data-agy-code-folded');
        continue;
      }
      const folded = ga(card, 'data-agy-code-folded') === '1';
      const label = folded ? `展开 (${lineCount}行)` : `折叠 (${lineCount}行)`;
      if (btn) {
        sa(btn, 'data-lines', lineCount);
        sa(btn, 'aria-expanded', folded ? 'false' : 'true');
        if (btn.textContent !== label) btn.textContent = label;
      } else {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'agy-alt-code-fold-btn';
        btn.setAttribute('translate', 'no');
        sa(btn, 'data-lines', lineCount);
        sa(btn, 'aria-expanded', folded ? 'false' : 'true');
        btn.textContent = label;
        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          toggleCodeFold(card, btn);
        });
        const lastChild = header.lastElementChild;
        if (lastChild && lastChild !== header.firstElementChild && lastChild.tagName === 'DIV') {
          lastChild.insertBefore(btn, lastChild.firstChild);
        } else {
          header.appendChild(btn);
        }
      }
    }
  };

  // ── 2. One-click Fold Historical Steps ────────────────────────────────────
  let foldRaf = 0;
  const cancelFoldRaf = () => {
    if (foldRaf && typeof cancelAnimationFrame === 'function') safe(() => cancelAnimationFrame(foldRaf));
    foldRaf = 0;
  };

  const foldHistoricalSteps = (convOverride = null) => {
    if (disposed) return 0;
    cancelFoldRaf();
    const conv = convOverride || findPrimaryConv();
    if (!conv) return 0;
    const uSteps = getMountedUserTurns(conv);
    const lastU = uSteps[uSteps.length - 1] || null;
    const resps = qsa('[data-testid="agent-response"]', conv);
    const lastR = resps[resps.length - 1] || null;
    const multi = resps.length >= 2 || uSteps.length >= 2;
    const triggers = qsa('[data-testid="worked-for-collapsible"][aria-expanded="true"], [data-testid="thinking-collapsible-trigger"][aria-expanded="true"]', conv);
    const targets = [];
    for (let i = 0; i < triggers.length; i++) {
      const btn = triggers[i];
      const inLatest = multi
        ? Boolean(lastR?.contains?.(btn) || (lastU && (lastU.compareDocumentPosition?.(btn) & 4)))
        : i === triggers.length - 1;
      if (inLatest) continue;
      if (ga(btn, 'aria-expanded') === 'true' && typeof btn.click === 'function') targets.push(btn);
    }
    const clickBatch = (start) => {
      for (let i = start; i < Math.min(targets.length, start + 2); i++) {
        const b = targets[i];
        if (b && b.isConnected !== false && ga(b, 'aria-expanded') === 'true') safe(() => b.click());
      }
    };
    if (targets.length <= 4 || typeof requestAnimationFrame !== 'function') {
      for (let i = 0; i < targets.length; i += 2) clickBatch(i);
      return targets.length;
    }
    clickBatch(0);
    let idx = 2;
    const nextFrame = () => {
      foldRaf = 0;
      if (disposed) return;
      clickBatch(idx);
      idx += 2;
      if (idx < targets.length) foldRaf = requestAnimationFrame(nextFrame);
    };
    foldRaf = requestAnimationFrame(nextFrame);
    return targets.length;
  };

  // ── 3. Left Prompt Outline Popover (Switchable with Right Timeline) ───────
  let outlineHost = null;
  let outlineTrigger = null;
  let outlinePop = null;
  let outlineTitle = null;
  let outlineFoldBtn = null;
  let outlineSwitchBtn = null;
  let outlineSearch = null;
  let outlineList = null;
  let outlineOpen = false;
  let outlineFilter = '';
  let outlineHideTimer = 0;
  let foldFeedbackTimer = 0;
  let lastCascadeId = '';
  const boundRails = new WeakSet();
  const railCleanups = [];

  const cancelHideOutline = () => {
    if (outlineHideTimer) { clearTimeout(outlineHideTimer); outlineHideTimer = 0; }
  };

  const closeOutline = () => {
    cancelHideOutline();
    outlineOpen = false;
    if (outlinePop) outlinePop.hidden = true;
    if (outlineTrigger) sa(outlineTrigger, 'aria-expanded', 'false');
  };

  const scheduleHideOutline = () => {
    cancelHideOutline();
    outlineHideTimer = setTimeout(() => {
      outlineHideTimer = 0;
      if (document?.activeElement !== outlineSearch) closeOutline();
    }, 220);
  };

  const isHostGroupCardVisible = () => qsa(S_HOST_GROUP_CARD).some(el => el && !el.hidden && el.style?.display !== 'none');

  const extractSnippet = (el, idx) => {
    const content = qs('[data-testid="user-message-content"]', el) || qs('[data-testid="user-message-bubble"]', el) || el;
    const text = String(content?.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return `提问 #${idx + 1}`;
    return text.length > 64 ? text.slice(0, 63) + '…' : text;
  };

  const renderOutlineList = () => {
    if (!outlineList || !outlineHost) return;
    const conv = outlineHost.closest?.(S_CV) || findPrimaryConv();
    const turns = getMountedUserTurns(conv);
    const rail = qs(S_NAV, conv || document);
    const chapters = rail ? qsa(S_NAV_GROUP, rail).map(btn => ({
      btn,
      label: String(ga(btn, 'aria-label') || ga(btn, 'data-group-key') || '').trim(),
    })).filter(c => c.label) : [];

    const vp = findScrollViewport(conv);
    const vr = vp?.getBoundingClientRect?.();
    const midY = vr && vr.height > 0 ? vr.top + vr.height * 0.35 : 240;
    let activeIdx = turns.length - 1;
    for (let i = 0; i < turns.length; i++) {
      const r = turns[i].getBoundingClientRect?.();
      if (r && r.top <= midY) activeIdx = i;
      else if (r) break;
    }

    if (outlineTitle) outlineTitle.textContent = `提问导航 · ${turns.length} 轮`;
    if (outlineSwitchBtn) {
      outlineSwitchBtn.textContent = cfg.navMode === 'both' ? '仅留大纲' : '切时间轴';
      outlineSwitchBtn.title = cfg.navMode === 'both' ? '隐藏右侧时间轴，仅保留左侧大纲' : '切换为右侧时间轴导航';
    }

    const q = outlineFilter.toLowerCase();
    outlineList.textContent = '';
    let rendered = 0;

    for (const ch of chapters) {
      if (q && !ch.label.toLowerCase().includes(q)) continue;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'agy-alt-outline-chapter';
      const badge = document.createElement('span');
      badge.className = 'agy-alt-outline-badge';
      badge.textContent = '章节';
      const txt = document.createElement('span');
      txt.className = 'agy-alt-outline-text';
      txt.textContent = ch.label;
      row.append(badge, txt);
      row.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); safe(() => ch.btn.click()); });
      outlineList.appendChild(row);
      rendered++;
    }

    for (let i = 0; i < turns.length; i++) {
      const num = `#${i + 1}`;
      const snippet = extractSnippet(turns[i], i);
      if (q && !snippet.toLowerCase().includes(q) && !num.includes(q)) continue;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'agy-alt-outline-item';
      if (i === activeIdx) sa(row, 'data-active', '1');
      const numEl = document.createElement('span');
      numEl.className = 'agy-alt-outline-num';
      numEl.textContent = num;
      const txtEl = document.createElement('span');
      txtEl.className = 'agy-alt-outline-text';
      txtEl.textContent = snippet;
      row.append(numEl, txtEl);
      const targetEl = turns[i];
      row.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        scrollTurnToTop(targetEl);
        pulseSonar(targetEl);
      });
      outlineList.appendChild(row);
      rendered++;
    }

    if (!rendered) {
      const empty = document.createElement('div');
      empty.className = 'agy-alt-outline-empty';
      empty.textContent = q ? '无匹配提问' : '当前会话暂无提问';
      outlineList.appendChild(empty);
    }
  };

  const ensureOutlineDom = (conv) => {
    if (!conv || !isOutlineEnabled()) return false;
    if (outlineHost === conv && outlinePop?.isConnected && outlineTrigger?.isConnected) return true;
    cleanupOutlineDom();
    outlineHost = conv;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'agy-alt-outline-trigger';
    trigger.setAttribute('aria-label', '提问导航');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('translate', 'no');
    trigger.title = '提问大纲导航（可与右侧时间轴切换）';
    trigger.textContent = '☰';
    trigger.addEventListener('pointerenter', () => openOutline());
    trigger.addEventListener('pointerleave', () => scheduleHideOutline());
    trigger.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (outlineOpen) closeOutline();
      else openOutline();
    });

    const pop = document.createElement('div');
    pop.className = 'agy-alt-outline-pop';
    pop.setAttribute('role', 'region');
    pop.setAttribute('translate', 'no');
    pop.hidden = true;
    pop.addEventListener('pointerenter', cancelHideOutline);
    pop.addEventListener('pointerleave', scheduleHideOutline);

    const head = document.createElement('div');
    head.className = 'agy-alt-outline-head';
    const title = document.createElement('span');
    title.className = 'agy-alt-outline-title';
    title.textContent = '提问导航';

    const actions = document.createElement('div');
    actions.className = 'agy-alt-outline-actions';
    const foldBtn = document.createElement('button');
    foldBtn.type = 'button';
    foldBtn.className = 'agy-alt-outline-btn';
    foldBtn.textContent = '收起步骤';
    foldBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const count = foldHistoricalSteps(conv);
      foldBtn.textContent = count > 0 ? `已收起 ${count}` : '已是最简';
      if (foldFeedbackTimer) clearTimeout(foldFeedbackTimer);
      foldFeedbackTimer = setTimeout(() => {
        foldFeedbackTimer = 0;
        if (outlineFoldBtn) outlineFoldBtn.textContent = '收起步骤';
      }, 1300);
    });

    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'agy-alt-outline-btn';
    switchBtn.textContent = '切时间轴';
    switchBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const nextNavMode = cfg.navMode === 'both' ? 'outline' : 'timeline';
      closeOutline();
      safe(() => hooks.onAction?.({ type: 'setNavMode', navMode: nextNavMode }));
    });

    actions.append(foldBtn, switchBtn);
    head.append(title, actions);

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'agy-alt-outline-search';
    search.placeholder = '过滤本会话提问...';
    search.addEventListener('input', () => {
      outlineFilter = String(search.value || '').trim();
      renderOutlineList();
    });
    search.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.stopPropagation(); closeOutline(); }
      else if (ev.key === 'Enter') qs('.agy-alt-outline-item, .agy-alt-outline-chapter', outlineList)?.click?.();
    });

    const list = document.createElement('div');
    list.className = 'agy-alt-outline-list';

    pop.append(head, search, list);
    conv.appendChild(trigger);
    conv.appendChild(pop);

    outlineTrigger = trigger;
    outlinePop = pop;
    outlineTitle = title;
    outlineFoldBtn = foldBtn;
    outlineSwitchBtn = switchBtn;
    outlineSearch = search;
    outlineList = list;
    return true;
  };

  const openOutline = () => {
    if (disposed || !isOutlineEnabled() || isHostGroupCardVisible()) return false;
    cancelHideOutline();
    const conv = findPrimaryConv();
    if (!ensureOutlineDom(conv)) return false;
    renderOutlineList();
    outlineOpen = true;
    outlinePop.hidden = false;
    if (outlineTrigger) sa(outlineTrigger, 'aria-expanded', 'true');
    return true;
  };

  const cleanupOutlineDom = () => {
    cancelHideOutline();
    if (foldFeedbackTimer) { clearTimeout(foldFeedbackTimer); foldFeedbackTimer = 0; }
    outlineOpen = false;
    outlineFilter = '';
    safe(() => outlineTrigger?.remove());
    safe(() => outlinePop?.remove());
    outlineHost = outlineTrigger = outlinePop = outlineTitle = outlineFoldBtn = outlineSwitchBtn = outlineSearch = outlineList = null;
    while (railCleanups.length) safe(railCleanups.pop());
  };

  const syncOutline = () => {
    if (disposed || !isOutlineEnabled()) return;
    const conv = findPrimaryConv();
    if (!conv) { cleanupOutlineDom(); return; }
    const cid = String(ga(conv, 'data-cascade-id') || location?.pathname || '');
    if (cid !== lastCascadeId) {
      lastCascadeId = cid;
      outlineFilter = '';
      if (outlineSearch) outlineSearch.value = '';
      if (outlineOpen) closeOutline();
    }
    ensureOutlineDom(conv);
    const rail = qs(S_NAV, conv);
    if (rail && !boundRails.has(rail)) {
      boundRails.add(rail);
      const onEnter = (ev) => {
        if (!isOutlineEnabled() || isHostGroupCardVisible()) return;
        const t = ev?.target;
        if (t?.closest?.(S_NAV_GROUP) || t?.closest?.(S_NAV_TURN)) return;
        openOutline();
      };
      const onLeave = () => scheduleHideOutline();
      rail.addEventListener('pointerenter', onEnter, { passive: true });
      rail.addEventListener('pointerleave', onLeave, { passive: true });
      railCleanups.push(() => {
        rail.removeEventListener('pointerenter', onEnter, { passive: true });
        rail.removeEventListener('pointerleave', onLeave, { passive: true });
        boundRails.delete(rail);
      });
    }
    if (outlineOpen) {
      if (isHostGroupCardVisible() && document.activeElement !== outlineSearch) closeOutline();
      else renderOutlineList();
    }
  };

  // ── 4. Alt+ArrowUp / Alt+ArrowDown Keyboard Turn Navigation ───────────────
  const isEditable = (el) => {
    if (!el) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return el.isContentEditable === true || Boolean(el.closest?.('[contenteditable="true"], input, textarea, select, [role="textbox"]'));
  };

  const jumpUserTurn = (delta, targetEl = null) => {
    if (disposed || !delta) return false;
    const conv = findPrimaryConv(targetEl);
    const turns = getMountedUserTurns(conv);
    if (!turns.length) return false;
    const vr = findScrollViewport(conv)?.getBoundingClientRect?.();
    const anchorY = vr && vr.height > 0 ? vr.top + 36 : 80;
    let idx = -1;
    if (delta < 0) {
      for (let i = turns.length - 1; i >= 0; i--) {
        const r = turns[i].getBoundingClientRect?.();
        if (r && r.top < anchorY - 8) { idx = i; break; }
      }
      if (idx < 0) idx = 0;
    } else {
      for (let i = 0; i < turns.length; i++) {
        const r = turns[i].getBoundingClientRect?.();
        if (r && r.top > anchorY + 8) { idx = i; break; }
      }
      if (idx < 0) idx = turns.length - 1;
    }
    const target = turns[idx];
    if (!target) return false;
    scrollTurnToTop(target);
    pulseSonar(target);
    return true;
  };

  let keyBound = false;
  const onWinKeyDown = (ev) => {
    if (disposed || !ev) return;
    if (ev.key === 'Escape' && outlineOpen) { closeOutline(); return; }
    if (!cfg.altTurnNavEnabled) return;
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && !isEditable(ev.target)) {
      if (jumpUserTurn(ev.key === 'ArrowUp' ? -1 : 1, ev.target)) ev.preventDefault();
    }
  };

  const syncKeyListener = () => {
    const need = cfg.altTurnNavEnabled || isOutlineEnabled();
    if (need === keyBound) return;
    keyBound = need;
    window?.[need ? 'addEventListener' : 'removeEventListener']?.('keydown', onWinKeyDown);
  };

  // ── 5. Windows Middle-Click Hold / Cruise Smooth Autoscroll ───────────────
  let midBound = false;
  let midActive = false;
  let midActiveBound = false;
  let midMode = '';
  let midScrollEl = null;
  let midAnchorX = 0;
  let midAnchorY = 0;
  let midCurX = 0;
  let midCurY = 0;
  let midDownAt = 0;
  let midSuppressUntil = 0;
  let midRaf = 0;
  let midLastTs = 0;
  let midReticle = null;
  let midUpArrow = null;
  let midDnArrow = null;

  const findScrollContainer = (startNode) => {
    let cur = startNode?.nodeType === 1 ? startNode : startNode?.parentElement;
    while (cur && cur.nodeType === 1) {
      if ((Number(cur.scrollHeight) || 0) > (Number(cur.clientHeight) || 0) + 4) {
        const oy = String(safe(() => getComputedStyle(cur)?.overflowY) || '').toLowerCase();
        const isRoot = cur === document.documentElement || cur === document.body;
        if (oy === 'auto' || oy === 'scroll' || oy === 'overlay' || (!oy && !isRoot) || (isRoot && oy !== 'hidden' && oy !== 'clip')) {
          return cur;
        }
      }
      if (cur === document.body || cur === document.documentElement) break;
      cur = cur.parentElement;
    }
    return null;
  };

  const computeMidVelocity = (dy) => {
    const abs = Math.abs(dy) - 8;
    if (abs <= 0) return 0;
    const speed = Math.min(3200, abs * 4.2 + Math.pow(abs, 1.55) * 0.42);
    return dy > 0 ? speed : -speed;
  };

  const cancelMidRaf = () => {
    if (midRaf && typeof cancelAnimationFrame === 'function') safe(() => cancelAnimationFrame(midRaf));
    midRaf = 0;
    midLastTs = 0;
  };

  const updateReticle = (dy) => {
    if (!midUpArrow || !midDnArrow) return;
    midUpArrow.style.opacity = dy < -8 ? '0.98' : '0.32';
    midDnArrow.style.opacity = dy > 8 ? '0.98' : '0.32';
  };

  const mountReticle = (x, y) => {
    safe(() => midReticle?.remove());
    if (!document?.body) return;
    const ring = document.createElement('div');
    ring.className = 'agy-alt-mid-reticle';
    ring.setAttribute('aria-hidden', 'true');
    ring.setAttribute('translate', 'no');
    ring.style.cssText = `position:fixed;left:${Math.round(x - 13)}px;top:${Math.round(y - 13)}px;width:26px;height:26px;border-radius:999px;pointer-events:none;z-index:2147483640;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:3px 0;box-sizing:border-box;background:color-mix(in srgb,var(--card,#18181b) 88%,transparent);border:1px solid color-mix(in srgb,var(--foreground,#fff) 28%,transparent);box-shadow:0 4px 14px rgba(0,0,0,0.35);`;
    const mkArrow = (up) => {
      const sp = document.createElement('span');
      sp.style.cssText = `width:0;height:0;border-left:3.5px solid transparent;border-right:3.5px solid transparent;opacity:0.35;${up ? 'border-bottom:4px solid var(--foreground,#e5e7eb);' : 'border-top:4px solid var(--foreground,#e5e7eb);'}`;
      return sp;
    };
    const dot = document.createElement('span');
    dot.style.cssText = 'width:4px;height:4px;border-radius:999px;background:var(--primary,#60a5fa);';
    midUpArrow = mkArrow(true);
    midDnArrow = mkArrow(false);
    ring.append(midUpArrow, dot, midDnArrow);
    document.body.appendChild(ring);
    midReticle = ring;
  };

  const stopMidScroll = () => {
    if (!midActive && !midActiveBound && !midReticle) return;
    midActive = false;
    midMode = '';
    midScrollEl = null;
    cancelMidRaf();
    safe(() => midReticle?.remove());
    midReticle = midUpArrow = midDnArrow = null;
    toggleMidActiveListeners(false);
  };

  const midStep = (ts) => {
    midRaf = 0;
    if (!midActive || disposed || !midScrollEl || midScrollEl.isConnected === false) { stopMidScroll(); return; }
    const now = typeof ts === 'number' && ts > 0 ? ts : Date.now();
    const dt = midLastTs > 0 ? Math.min(0.05, Math.max(0.004, (now - midLastTs) / 1000)) : 0.016;
    midLastTs = now;
    const dy = midCurY - midAnchorY;
    updateReticle(dy);
    const vel = computeMidVelocity(dy);
    if (vel === 0) { midLastTs = 0; return; }
    const maxTop = Math.max(0, (Number(midScrollEl.scrollHeight) || 0) - (Number(midScrollEl.clientHeight) || 0));
    midScrollEl.scrollTop = Math.max(0, Math.min(maxTop, (Number(midScrollEl.scrollTop) || 0) + vel * dt));
    if (typeof requestAnimationFrame === 'function') midRaf = requestAnimationFrame(midStep);
  };

  const onMidMove = (ev) => {
    if (!midActive || !ev) return;
    if ((midMode === 'hold' || midMode === 'pending') && typeof ev.buttons === 'number' && (ev.buttons & 4) === 0) {
      if (midMode === 'hold' || Date.now() - midDownAt > 260) { stopMidScroll(); return; }
      midMode = 'cruise';
    }
    if (typeof ev.clientX === 'number') midCurX = ev.clientX;
    if (typeof ev.clientY === 'number') midCurY = ev.clientY;
    const dy = midCurY - midAnchorY;
    if (midMode === 'pending' && Math.hypot(midCurX - midAnchorX, dy) >= 10) midMode = 'hold';
    updateReticle(dy);
    if (Math.abs(dy) > 8) {
      if (!midRaf && typeof requestAnimationFrame === 'function') midRaf = requestAnimationFrame(midStep);
    } else {
      cancelMidRaf();
    }
  };

  const onMidUp = (ev) => {
    if (!midActive || !ev || (ev.button !== undefined && ev.button !== 1)) return;
    if (midMode === 'hold' || Date.now() - midDownAt > 260) {
      midSuppressUntil = Date.now() + 120;
      stopMidScroll();
    } else if (midMode === 'pending') {
      midMode = 'cruise';
      midSuppressUntil = Date.now() + 120;
    }
  };

  const onMidKey = (ev) => { if (midActive && ev?.key === 'Escape') { ev.preventDefault(); stopMidScroll(); } };
  const onMidStop = () => { if (midActive) stopMidScroll(); };

  const toggleMidActiveListeners = (on) => {
    if (on === midActiveBound) return;
    midActiveBound = on;
    const m = on ? 'addEventListener' : 'removeEventListener';
    window?.[m]?.('pointermove', onMidMove, true);
    window?.[m]?.('mousemove', onMidMove, true);
    window?.[m]?.('pointerup', onMidUp, true);
    window?.[m]?.('mouseup', onMidUp, true);
    window?.[m]?.('wheel', onMidStop, true);
    window?.[m]?.('keydown', onMidKey, true);
    window?.[m]?.('blur', onMidStop);
    window?.[m]?.('contextmenu', onMidStop, true);
    document?.[m]?.('visibilitychange', onMidStop);
  };

  const onMidMouseDown = (ev) => {
    if (disposed || !cfg.middleAutoscrollEnabled || !ev) return;
    if (midActive) {
      if (ev.button === 1) { ev.preventDefault(); midSuppressUntil = Date.now() + 120; }
      stopMidScroll();
      return;
    }
    if (ev.button !== 1 || ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const el = ev.target?.nodeType === 1 ? ev.target : ev.target?.parentElement;
    if (!el || el.isContentEditable || el.closest?.(S_INTERACTIVE)) return;
    const container = findScrollContainer(el);
    if (!container) return;
    ev.preventDefault();
    midActive = true;
    midMode = 'pending';
    midScrollEl = container;
    midAnchorX = midCurX = Number(ev.clientX) || 0;
    midAnchorY = midCurY = Number(ev.clientY) || 0;
    midDownAt = Date.now();
    mountReticle(midAnchorX, midAnchorY);
    toggleMidActiveListeners(true);
  };

  const onMidAuxClick = (ev) => {
    if (!ev || ev.button !== 1) return;
    if (midActive || Date.now() <= midSuppressUntil) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  };

  const syncMidAutoscroll = () => {
    const on = cfg.middleAutoscrollEnabled === true;
    if (!on) stopMidScroll();
    if (on === midBound) return;
    midBound = on;
    const m = on ? 'addEventListener' : 'removeEventListener';
    window?.[m]?.('mousedown', onMidMouseDown, true);
    window?.[m]?.('auxclick', onMidAuxClick, true);
  };

  // ── 6. AutoScroll Floor Self-Healing ──────────────────────────────────────
  let floorRo = null;
  const watchedFloors = new WeakSet();

  const healViewportFloor = (vp, measuredInnerH = -1) => {
    if (disposed || !cfg.scrollFloorHealEnabled || !vp || vp.isConnected === false) return false;
    const q = vp.firstElementChild?.firstElementChild;
    const inner = q?.firstElementChild;
    const rawMin = q?.style?.minHeight;
    if (!inner || inner.isConnected === false || !rawMin || !rawMin.endsWith('px')) return false;
    const minPx = parseFloat(rawMin);
    const vh = vp.clientHeight || 0;
    const ih = measuredInnerH > 0 ? measuredInnerH : (inner.offsetHeight || 0);
    if (!(Number.isFinite(minPx) && minPx > 0 && vh > 0 && ih > 0 && minPx - ih >= Math.min(120, Math.round(vh * 0.25)))) return false;
    const st = vp.scrollTop || 0;
    const sh = vp.scrollHeight || 0;
    if (sh - vh - st > 120 && ih < st + vh) return false;
    q.style.minHeight = '';
    return true;
  };

  const syncScrollFloors = () => {
    if (disposed || !cfg.scrollFloorHealEnabled) return;
    if (!floorRo && typeof ResizeObserver === 'function') {
      floorRo = new ResizeObserver((entries) => {
        if (disposed || !cfg.scrollFloorHealEnabled) return;
        for (const entry of entries) {
          const t = entry?.target;
          if (!t || t.isConnected === false) continue;
          const p2 = t.parentElement?.parentElement;
          const p3 = p2?.parentElement;
          if (ga(p3, 'data-testid') === 'autoscroll-viewport') {
            healViewportFloor(p3, entry.contentRect?.height || -1);
          } else if (ga(p2, 'data-testid') === 'autoscroll-viewport') {
            healViewportFloor(p2);
          }
        }
      });
    }
    for (const vp of qsa(S_VP)) {
      const q = vp.firstElementChild?.firstElementChild;
      const inner = q?.firstElementChild;
      if (!q || !inner) continue;
      healViewportFloor(vp);
      if (floorRo) {
        for (const node of [q, inner]) {
          if (!watchedFloors.has(node)) {
            watchedFloors.add(node);
            safe(() => floorRo.observe(node));
          }
        }
      }
    }
  };

  const disableScrollFloors = () => {
    safe(() => floorRo?.disconnect());
    floorRo = null;
  };

  // ── 7. Fixed Overlay Scrollbar Viewport Clip Guard ────────────────────────
  let clipBound = false;
  let clipRaf = 0;
  const clippedBars = new Set();

  const clearBarClip = (bar) => {
    if (!bar) return;
    if (bar.style?.clipPath) bar.style.clipPath = '';
    ra(bar, 'data-agy-sb-clip');
    clippedBars.delete(bar);
  };

  const syncOverlayClip = () => {
    clipRaf = 0;
    if (disposed || !cfg.overlayScrollbarClipEnabled || !document?.body) return;
    const bars = Array.from(document.body.children || []).filter(
      el => el?.nodeType === 1 && ga(el, 'data-testid') === 'overlay-scrollbar' && el.classList?.contains?.('fixed')
    );
    if (!bars.length) {
      for (const prev of [...clippedBars]) clearBarClip(prev);
      return;
    }
    const vps = qsa(S_VP).filter(vp => !vp.closest?.(POPUP_BAR_SEL));
    const live = new Set(bars);
    for (const prev of [...clippedBars]) if (!live.has(prev)) clearBarClip(prev);

    for (const bar of bars) {
      const br = bar.getBoundingClientRect?.();
      if (!br || br.width <= 0 || br.height <= 0) { clearBarClip(bar); continue; }
      const horiz = ga(bar, 'data-orientation') === 'horizontal';
      let ownerRect = null;
      for (const vp of vps) {
        const vr = vp.getBoundingClientRect?.();
        if (!vr || vr.width <= 0 || vr.height <= 0) continue;
        if (br.top >= vr.bottom || br.bottom <= vr.top) continue;
        const midX = br.left + br.width / 2;
        const overlaps = horiz ? (br.right > vr.left && br.left < vr.right) : (midX >= vr.left && midX <= vr.right);
        if (overlaps) { ownerRect = vr; break; }
      }
      if (!ownerRect) { clearBarClip(bar); continue; }
      const top = Math.max(0, Math.ceil(ownerRect.top - br.top));
      const bottom = Math.max(0, Math.ceil(br.bottom - ownerRect.bottom));
      const left = Math.max(0, Math.ceil(ownerRect.left - br.left));
      const right = Math.max(0, Math.ceil(br.right - ownerRect.right));
      if (!(top || bottom || left || right)) { clearBarClip(bar); continue; }
      const clipPath = (top + bottom >= br.height || left + right >= br.width)
        ? 'inset(100% 0 0 0)'
        : `inset(${top}px ${right}px ${bottom}px ${left}px)`;
      if (bar.style.clipPath !== clipPath) bar.style.clipPath = clipPath;
      sa(bar, 'data-agy-sb-clip', '1');
      clippedBars.add(bar);
    }
  };

  const scheduleOverlayClip = () => {
    if (disposed || !cfg.overlayScrollbarClipEnabled || clipRaf) return;
    if (typeof requestAnimationFrame === 'function') clipRaf = requestAnimationFrame(syncOverlayClip);
    else syncOverlayClip();
  };

  const syncOverlayClipListeners = () => {
    const on = cfg.overlayScrollbarClipEnabled === true;
    if (!on) {
      if (clipRaf && typeof cancelAnimationFrame === 'function') safe(() => cancelAnimationFrame(clipRaf));
      clipRaf = 0;
      for (const bar of [...clippedBars]) clearBarClip(bar);
    }
    if (on === clipBound) return;
    clipBound = on;
    const m = on ? 'addEventListener' : 'removeEventListener';
    document?.[m]?.('scroll', scheduleOverlayClip, { capture: true, passive: true });
    window?.[m]?.('resize', scheduleOverlayClip, { passive: true });
  };

  // ── Shared lightweight MutationObserver for code blocks & outline ─────────
  let wbMo = null;
  let wbTimer = 0;
  const scheduleWbSync = () => {
    if (disposed || wbTimer) return;
    wbTimer = setTimeout(() => {
      wbTimer = 0;
      if (disposed) return;
      if (cfg.codeBlockFoldEnabled) syncCodeBlocks();
      if (isOutlineEnabled()) syncOutline();
      if (cfg.scrollFloorHealEnabled) syncScrollFloors();
      if (cfg.overlayScrollbarClipEnabled) scheduleOverlayClip();
    }, 120);
  };

  const syncWbObserver = () => {
    const need = cfg.codeBlockFoldEnabled || isOutlineEnabled() || cfg.scrollFloorHealEnabled || cfg.overlayScrollbarClipEnabled;
    if (need && !wbMo && typeof MutationObserver === 'function' && document?.body) {
      wbMo = new MutationObserver(() => scheduleWbSync());
      safe(() => wbMo.observe(document.body, { childList: true, subtree: true }));
    } else if (!need && wbMo) {
      safe(() => wbMo.disconnect());
      wbMo = null;
      if (wbTimer) { clearTimeout(wbTimer); wbTimer = 0; }
    }
  };

  // ── Public Lifecycle ──────────────────────────────────────────────────────
  const applyConfig = (nextCfg = {}) => {
    if (disposed) return false;
    cfg = {
      navMode: ['timeline', 'outline', 'both', 'off'].includes(nextCfg.navMode) ? nextCfg.navMode : 'timeline',
      codeBlockFoldEnabled: nextCfg.codeBlockFoldEnabled === true,
      codeFoldMinLines: Number.isFinite(Number(nextCfg.codeFoldMinLines)) ? Math.max(20, Math.min(200, Math.round(Number(nextCfg.codeFoldMinLines)))) : 48,
      altTurnNavEnabled: nextCfg.altTurnNavEnabled === true,
      middleAutoscrollEnabled: nextCfg.middleAutoscrollEnabled === true,
      scrollFloorHealEnabled: nextCfg.scrollFloorHealEnabled === true,
      overlayScrollbarClipEnabled: nextCfg.overlayScrollbarClipEnabled === true,
    };
    ensureStyle();
    if (!cfg.codeBlockFoldEnabled) cleanupCodeBlocks();
    else syncCodeBlocks();
    if (!isOutlineEnabled()) cleanupOutlineDom();
    else syncOutline();
    syncKeyListener();
    syncMidAutoscroll();
    if (!cfg.scrollFloorHealEnabled) disableScrollFloors();
    else syncScrollFloors();
    syncOverlayClipListeners();
    if (cfg.overlayScrollbarClipEnabled) syncOverlayClip();
    syncWbObserver();
    return true;
  };

  const sync = () => {
    if (disposed) return;
    if (cfg.codeBlockFoldEnabled) syncCodeBlocks();
    if (isOutlineEnabled()) syncOutline();
    if (cfg.scrollFloorHealEnabled) syncScrollFloors();
    if (cfg.overlayScrollbarClipEnabled) syncOverlayClip();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (wbTimer) { clearTimeout(wbTimer); wbTimer = 0; }
    safe(() => wbMo?.disconnect());
    wbMo = null;
    cancelFoldRaf();
    for (const id of sonarTimers) clearTimeout(id);
    sonarTimers.clear();
    for (const el of qsa('[data-agy-alt-sonar]')) ra(el, 'data-agy-alt-sonar');
    cleanupCodeBlocks();
    cleanupOutlineDom();
    if (keyBound) {
      keyBound = false;
      window?.removeEventListener?.('keydown', onWinKeyDown);
    }
    cfg.middleAutoscrollEnabled = false;
    syncMidAutoscroll();
    disableScrollFloors();
    cfg.overlayScrollbarClipEnabled = false;
    syncOverlayClipListeners();
    styleEl?.remove();
    styleEl = null;
  };

  return {
    applyConfig,
    sync,
    foldHistoricalSteps,
    jumpUserTurn,
    openOutline,
    closeOutline,
    dispose,
  };
}
