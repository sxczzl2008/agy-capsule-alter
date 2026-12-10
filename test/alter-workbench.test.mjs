import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  DEFAULT_ALTER_CONFIG,
  NAV_MODES,
  normalizeAlterConfig,
  createAlterConfigStore,
} from '../agy-capsule/sidecars/agy_capsule/alter_config.mjs';
import {
  ALTER_HOST_PERF_CSS,
  createAlterHostPerfRuntime,
} from '../agy-capsule/sidecars/agy_capsule/alter_host_perf.mjs';
import {
  ALTER_CONTEXT_MENU_CSS,
  createAlterContextMenuRuntime,
} from '../agy-capsule/sidecars/agy_capsule/alter_context_menu.mjs';
import {
  ALTER_WORKBENCH_CSS,
  createAlterWorkbenchRuntime,
} from '../agy-capsule/sidecars/agy_capsule/alter_workbench.mjs';
import { buildRuntimeBundle } from '../agy-capsule/sidecars/agy_capsule/deck_injector.mjs';
import { createSidebarHtml } from '../agy-capsule/sidecars/agy_capsule/sidebar_ui.mjs';
import { startPanel } from '../agy-capsule/sidecars/agy_capsule/server.mjs';

function makeFakeDom() {
  const listeners = new Map();
  class FakeEl {
    constructor(tag) {
      this.nodeType = 1;
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.attrs = new Map();
      this.dataset = new Proxy({}, {
        get: (_, k) => this.attrs.get('data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase())),
        set: (_, k, v) => { this.attrs.set('data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase()), String(v)); return true; },
        deleteProperty: (_, k) => { this.attrs.delete('data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase())); return true; },
      });
      this.children = [];
      this.parentElement = null;
      this.style = {};
      this.hidden = false;
      this.isConnected = false;
      this._text = '';
      this._listeners = new Map();
      this._rect = { top: 100, left: 10, bottom: 200, right: 310, width: 300, height: 100 };
      this.scrollTop = 0;
      this.scrollHeight = 1000;
      this.clientHeight = 400;
      this.offsetHeight = 100;
      this.offsetWidth = 240;
      this.classList = {
        contains: (cls) => String(this.attrs.get('class') || '').split(/\s+/).includes(cls),
        add: (...cs) => {
          const set = new Set(String(this.attrs.get('class') || '').split(/\s+/).filter(Boolean));
          for (const c of cs) set.add(c);
          this.attrs.set('class', [...set].join(' '));
        },
        remove: (...cs) => {
          const set = new Set(String(this.attrs.get('class') || '').split(/\s+/).filter(Boolean));
          for (const c of cs) set.delete(c);
          this.attrs.set('class', [...set].join(' '));
        },
      };
    }
    get id() { return this.attrs.get('id') || ''; }
    set id(v) { this.attrs.set('id', String(v)); }
    get className() { return this.attrs.get('class') || ''; }
    set className(v) { this.attrs.set('class', String(v)); }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this.children.map(c => c.textContent).join('');
    }
    set textContent(v) {
      for (const c of this.children) c._disconnect();
      this.children = [];
      this._text = String(v ?? '');
    }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? (this.parentElement.children[idx + 1] || null) : null;
    }
    _connect(flag) {
      this.isConnected = flag;
      for (const c of this.children) c._connect(flag);
    }
    _disconnect() { this._connect(false); this.parentElement = null; }
    appendChild(child) {
      if (child.parentElement) child.remove();
      child.parentElement = this;
      this.children.push(child);
      child._connect(this.isConnected);
      return child;
    }
    append(...nodes) { for (const n of nodes) this.appendChild(n); }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentElement) child.remove();
      const idx = this.children.indexOf(ref);
      if (idx < 0) return this.appendChild(child);
      child.parentElement = this;
      this.children.splice(idx, 0, child);
      child._connect(this.isConnected);
      return child;
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this._disconnect();
    }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    removeAttribute(k) { this.attrs.delete(k); }
    hasAttribute(k) { return this.attrs.has(k); }
    contains(other) {
      for (let cur = other; cur; cur = cur.parentElement) if (cur === this) return true;
      return false;
    }
    getBoundingClientRect() { return { ...this._rect }; }
    scrollTo({ top }) { this.scrollTop = top; }
    scrollIntoView() {}
    focus() { doc.activeElement = this; }
    click() {
      this._clicked = (this._clicked || 0) + 1;
      if (this.attrs.get('aria-expanded') === 'true') this.attrs.set('aria-expanded', 'false');
      this.dispatchEvent({ type: 'click', target: this, preventDefault() {}, stopPropagation() {} });
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    dispatchEvent(ev) {
      const set = this._listeners.get(ev.type);
      if (set) for (const fn of [...set]) fn(ev);
      return true;
    }
    compareDocumentPosition(other) {
      const flat = [];
      const walk = (n) => { flat.push(n); for (const c of n.children) walk(c); };
      walk(doc.documentElement);
      const a = flat.indexOf(this);
      const b = flat.indexOf(other);
      return a >= 0 && b > a ? 4 : 2;
    }
    matches(selector) {
      return selector.split(',').map(s => s.trim()).filter(Boolean).some(part => matchSimpleChain(this, part));
    }
    closest(selector) {
      for (let cur = this; cur; cur = cur.parentElement) if (cur.matches(selector)) return cur;
      return null;
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const c of node.children) {
          if (c.matches(selector)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  }

  function matchSingle(el, token) {
    if (!el || el.nodeType !== 1) return false;
    let rest = token.trim();
    const tagMatch = /^[a-zA-Z0-9_-]+/.exec(rest);
    if (tagMatch) {
      if (el.tagName !== tagMatch[0].toUpperCase()) return false;
      rest = rest.slice(tagMatch[0].length);
    }
    const re = /#([a-zA-Z0-9_-]+)|\.([a-zA-Z0-9_-]+)|\[([^\]=^$*]+)(?:(\^|\*|\$)?="([^"]*)")?\]/g;
    let m;
    while ((m = re.exec(rest)) !== null) {
      if (m[1]) {
        if (el.id !== m[1]) return false;
      } else if (m[2]) {
        if (!el.classList.contains(m[2])) return false;
      } else if (m[3]) {
        const val = el.getAttribute(m[3]);
        if (val === null) return false;
        if (m[5] !== undefined) {
          if (m[4] === '^' && !val.startsWith(m[5])) return false;
          else if (m[4] === '*' && !val.includes(m[5])) return false;
          else if (m[4] === '$' && !val.endsWith(m[5])) return false;
          else if (!m[4] && val !== m[5]) return false;
        }
      }
    }
    return true;
  }

  function matchSimpleChain(el, chain) {
    const parts = chain.trim().split(/\s+/);
    if (!matchSingle(el, parts[parts.length - 1])) return false;
    let cur = el.parentElement;
    for (let i = parts.length - 2; i >= 0; i--) {
      let found = false;
      while (cur) {
        if (matchSingle(cur, parts[i])) { found = true; cur = cur.parentElement; break; }
        cur = cur.parentElement;
      }
      if (!found) return false;
    }
    return true;
  }

  const html = new FakeEl('html');
  html.isConnected = true;
  const head = new FakeEl('head');
  const body = new FakeEl('body');
  html.append(head, body);

  const doc = {
    documentElement: html,
    head,
    body,
    baseURI: 'https://127.0.0.1:12345/c/11111111-1111-1111-1111-111111111111',
    hidden: false,
    activeElement: null,
    styleSheets: [],
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_, tag) => new FakeEl(tag),
    getElementById: (id) => html.querySelector('#' + id),
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener: (type, fn) => {
      if (!listeners.has('doc:' + type)) listeners.set('doc:' + type, new Set());
      listeners.get('doc:' + type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get('doc:' + type)?.delete(fn),
    dispatch: (type, ev) => {
      for (const fn of [...(listeners.get('doc:' + type) || [])]) fn(ev);
    },
    execCommand: () => true,
  };

  const win = {
    innerWidth: 1280,
    innerHeight: 800,
    addEventListener: (type, fn) => {
      if (!listeners.has('win:' + type)) listeners.set('win:' + type, new Set());
      listeners.get('win:' + type).add(fn);
    },
    removeEventListener: (type, fn) => listeners.get('win:' + type)?.delete(fn),
    dispatch: (type, ev) => {
      for (const fn of [...(listeners.get('win:' + type) || [])]) fn(ev);
    },
    getSelection: () => ({ isCollapsed: true, toString: () => '' }),
    getComputedStyle: () => ({ overflowY: 'auto' }),
    HTMLInputElement: { prototype: {} },
    HTMLTextAreaElement: { prototype: {} },
  };

  return { doc, win, FakeEl, listeners };
}

function withFakeGlobals(env, fn) {
  const keys = ['document', 'window', 'location', 'navigator', 'getComputedStyle', 'IntersectionObserver', 'MutationObserver', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame'];
  const saved = new Map();
  for (const k of keys) saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
  const setGlobal = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

  setGlobal('document', env.doc);
  setGlobal('window', env.win);
  setGlobal('location', { pathname: '/c/11111111-1111-1111-1111-111111111111' });
  setGlobal('navigator', { clipboard: { writeText: async () => {} } });
  setGlobal('getComputedStyle', env.win.getComputedStyle);
  setGlobal('IntersectionObserver', env.IntersectionObserver);
  setGlobal('MutationObserver', env.MutationObserver);
  setGlobal('ResizeObserver', env.ResizeObserver);
  setGlobal('requestAnimationFrame', (cb) => { cb(Date.now()); return 1; });
  setGlobal('cancelAnimationFrame', () => {});

  const restore = () => {
    for (const [k, desc] of saved.entries()) {
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  };
  try {
    const out = fn();
    if (out && typeof out.then === 'function') return out.finally(restore);
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

test('alter_config normalizes defaults, clamps thresholds, and persists atomically', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-alter-cfg-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = createAlterConfigStore(join(dir, 'alter-workbench-config.json'));
  assert.deepEqual(store.read(), DEFAULT_ALTER_CONFIG);
  assert.deepEqual(NAV_MODES, ['timeline', 'outline', 'both', 'off']);

  const invalid = normalizeAlterConfig({ navMode: 'bogus', codeFoldMinLines: 5, hostPerfEnabled: false });
  assert.equal(invalid.navMode, 'timeline');
  assert.equal(invalid.codeFoldMinLines, 20);
  assert.equal(invalid.hostPerfEnabled, false);

  const saved = store.update({ navMode: 'outline', codeFoldMinLines: 64, pauseAnimOnBlur: true });
  assert.equal(saved.navMode, 'outline');
  assert.equal(saved.codeFoldMinLines, 64);
  assert.equal(saved.pauseAnimOnBlur, true);
  assert.equal(store.read().navMode, 'outline');
});

test('buildRuntimeBundle compiles cleanly and exports Alter runtime hooks', () => {
  const { code, hash } = buildRuntimeBundle(98765);
  assert.ok(typeof hash === 'string' && hash.length === 16);
  assert.doesNotThrow(() => new vm.Script(code, { filename: 'deck-bundle.js' }));
  for (const token of ['createAlterHostPerfRuntime', 'createAlterWorkbenchRuntime', 'createAlterContextMenuRuntime', 'applyAlterConfig', 'ackAlterAction']) {
    assert.ok(code.includes(token), `bundle missing ${token}`);
  }
});

test('alter_host_perf reindexes Tailwind group rules, marks offscreen/history turns, hints large images, and cleanly restores', () => {
  const env = makeFakeDom();
  let ioCb = null;
  env.IntersectionObserver = class {
    constructor(cb) { ioCb = cb; }
    observe() {}
    unobserve() {}
    disconnect() {}
  };

  const ruleSafe = { selectorText: '&:is(:where(.group):hover *)' };
  const ruleNamed = { selectorText: '&:is(:where(.group\\/row)[data-open="true"] *)' };
  const ruleUnsafe = { selectorText: '&:is(:where(.group):hover, .other *)' };
  env.doc.styleSheets = [{ href: 'https://127.0.0.1:12345/compiled_tailwind.css', cssRules: [ruleSafe, ruleNamed, ruleUnsafe] }];

  const conv = env.doc.createElement('div');
  conv.setAttribute('data-testid', 'conversation-view');
  const vp = env.doc.createElement('div');
  vp.setAttribute('data-testid', 'autoscroll-viewport');
  const turns = [];
  for (let i = 0; i < 4; i++) {
    const t = env.doc.createElement('div');
    t.setAttribute('data-testid', 'conversation-turn');
    turns.push(t);
    vp.appendChild(t);
  }
  const shimmer = env.doc.createElement('span');
  shimmer.className = 'shimmer-text-mask';
  turns[0].appendChild(shimmer);

  const bigImg = env.doc.createElement('img');
  bigImg.setAttribute('src', 'https://example.com/chart.png');
  bigImg.complete = true;
  bigImg.naturalWidth = 1000;
  bigImg.naturalHeight = 600;
  turns[0].appendChild(bigImg);

  const box = env.doc.createElement('div');
  box.setAttribute('data-testid', 'agent-input-box');
  const cancelBtn = env.doc.createElement('button');
  cancelBtn.setAttribute('data-testid', 'input-cancel-button');
  box.appendChild(cancelBtn);

  conv.append(vp, box);
  env.doc.body.appendChild(conv);

  withFakeGlobals(env, () => {
    const perf = createAlterHostPerfRuntime(ALTER_HOST_PERF_CSS);
    perf.applyConfig({ hostPerfEnabled: true, styleReindexEnabled: true, pauseAnimOnBlur: true });

    assert.equal(ruleSafe.selectorText, ':where(.group):hover &');
    assert.equal(ruleNamed.selectorText, ':where(.group\\/row)[data-open="true"] &');
    assert.equal(ruleUnsafe.selectorText, '&:is(:where(.group):hover, .other *)');
    assert.equal(env.doc.documentElement.getAttribute('data-agy-perf'), '1');
    assert.equal(env.doc.documentElement.getAttribute('data-agy-perf-streaming'), '1');
    assert.equal(turns[0].getAttribute('data-agy-perf-hist'), '1');
    assert.equal(turns[1].getAttribute('data-agy-perf-hist'), '1');
    assert.equal(turns[2].getAttribute('data-agy-perf-hist'), null);
    assert.equal(turns[3].getAttribute('data-agy-perf-hist'), null);
    assert.equal(bigImg.getAttribute('decoding'), 'async');

    ioCb?.([{ target: shimmer, isIntersecting: false }]);
    assert.equal(shimmer.getAttribute('data-agy-perf-off'), '1');

    perf.applyConfig({ hostPerfEnabled: false, styleReindexEnabled: false, pauseAnimOnBlur: false });
    assert.equal(ruleSafe.selectorText, '&:is(:where(.group):hover *)');
    assert.equal(env.doc.documentElement.getAttribute('data-agy-perf'), null);
    assert.equal(shimmer.getAttribute('data-agy-perf-off'), null);
    assert.equal(turns[0].getAttribute('data-agy-perf-hist'), null);
    assert.equal(bigImg.getAttribute('decoding'), null);
    assert.equal(env.doc.getElementById('agy-alter-perf-style'), null);
    perf.dispose();
  });
});

test('alter_context_menu supports Shift+right-click passthrough, Redux /btw dispatch, draft guard, and nav toggle', () => {
  const env = makeFakeDom();
  const dispatched = [];
  const actions = [];
  let storeState = { v: 1 };
  const conv = env.doc.createElement('div');
  conv.setAttribute('data-testid', 'conversation-view');
  conv.setAttribute('data-cascade-id', '11111111-1111-1111-1111-111111111111');
  conv['__reactFiber$test'] = {
    memoizedProps: {
      value: {
        store: {
          getState: () => storeState,
          dispatch: (act) => { dispatched.push(act); storeState = { v: storeState.v + 1 }; },
        },
      },
    },
    return: null,
  };
  const para = env.doc.createElement('p');
  para.textContent = 'hello world';
  conv.appendChild(para);
  env.doc.body.appendChild(conv);

  withFakeGlobals(env, () => {
    let navMode = 'timeline';
    const ctx = createAlterContextMenuRuntime(ALTER_CONTEXT_MENU_CSS, {
      foldHistoricalSteps: () => 2,
      getNavMode: () => navMode,
      onAction: (a) => { actions.push(a); if (a.type === 'setNavMode') navMode = a.navMode; },
    });
    ctx.applyConfig({ contextMenuEnabled: true });

    let shiftPrevented = false;
    env.doc.dispatch('contextmenu', {
      target: para, shiftKey: true, defaultPrevented: false, clientX: 50, clientY: 60,
      preventDefault() { shiftPrevented = true; }, stopPropagation() {},
    });
    assert.equal(shiftPrevented, false);
    assert.equal(ctx.isOpen(), false);

    let normalPrevented = false;
    env.doc.dispatch('contextmenu', {
      target: para, shiftKey: false, defaultPrevented: false, clientX: 50, clientY: 60,
      preventDefault() { normalPrevented = true; }, stopPropagation() {},
    });
    assert.equal(normalPrevented, true);
    assert.equal(ctx.isOpen(), true);

    const navBtn = env.doc.querySelector('[data-ctx-action="toggle-nav"]');
    assert.ok(navBtn);
    assert.equal(navBtn.textContent, '切换为左侧大纲弹窗');
    navBtn.click();
    assert.deepEqual(actions, [{ type: 'setNavMode', navMode: 'outline' }]);

    const btwRes = ctx.triggerBtw('selected snippet');
    assert.equal(btwRes.ok, true);
    assert.equal(btwRes.mode, 'redux');
    assert.ok(dispatched.some(a => a.type === 'sidePanelV2/setContent'));
    assert.ok(dispatched.some(a => a.type === 'sideQuestion/enqueueDraftSideQuestionQuote' && a.payload.text === 'selected snippet'));

    ctx.applyConfig({ contextMenuEnabled: false });
    assert.equal(env.doc.getElementById('agy-alter-ctx-style'), null);
    ctx.dispose();
  });
});

test('alter_workbench folds long code blocks, switches outline/timeline, folds history steps, heals floor, and clips overlay scrollbars', () => {
  const env = makeFakeDom();
  const actions = [];

  const conv = env.doc.createElement('div');
  conv.setAttribute('data-testid', 'conversation-view');
  conv.setAttribute('data-cascade-id', 'conv-1');

  const vp = env.doc.createElement('div');
  vp.setAttribute('data-testid', 'autoscroll-viewport');
  vp._rect = { top: 100, left: 0, bottom: 500, right: 800, width: 800, height: 400 };
  vp.clientHeight = 400;
  vp.scrollTop = 580;
  vp.scrollHeight = 1000;

  const w1 = env.doc.createElement('div');
  const qFloor = env.doc.createElement('div');
  qFloor.style.minHeight = '900px';
  const inner = env.doc.createElement('div');
  inner.offsetHeight = 300;

  const u1 = env.doc.createElement('div');
  u1.setAttribute('data-testid', 'user-input-step');
  u1.textContent = '第一个提问：分析性能瓶颈';
  const r1 = env.doc.createElement('div');
  r1.setAttribute('data-testid', 'agent-response');
  const oldThink = env.doc.createElement('button');
  oldThink.setAttribute('data-testid', 'thinking-collapsible-trigger');
  oldThink.setAttribute('aria-expanded', 'true');
  const pre = env.doc.createElement('pre');
  const card = env.doc.createElement('div');
  const header = env.doc.createElement('div');
  header.className = 'border-b justify-between';
  const body = env.doc.createElement('div');
  body.textContent = Array.from({ length: 60 }, (_, i) => `line ${i + 1}`).join('\n');
  card.append(header, body);
  pre.appendChild(card);
  r1.append(oldThink, pre);

  const u2 = env.doc.createElement('div');
  u2.setAttribute('data-testid', 'user-input-step');
  u2.textContent = '第二个提问：开始实装';
  const r2 = env.doc.createElement('div');
  r2.setAttribute('data-testid', 'agent-response');
  const latestThink = env.doc.createElement('button');
  latestThink.setAttribute('data-testid', 'thinking-collapsible-trigger');
  latestThink.setAttribute('aria-expanded', 'true');
  r2.appendChild(latestThink);

  inner.append(u1, r1, u2, r2);
  qFloor.appendChild(inner);
  w1.appendChild(qFloor);
  vp.appendChild(w1);
  conv.appendChild(vp);

  const fixedBar = env.doc.createElement('div');
  fixedBar.setAttribute('data-testid', 'overlay-scrollbar');
  fixedBar.className = 'fixed';
  fixedBar._rect = { top: 80, left: 790, bottom: 520, right: 798, width: 8, height: 440 };

  env.doc.body.append(conv, fixedBar);

  withFakeGlobals(env, () => {
    const wb = createAlterWorkbenchRuntime(ALTER_WORKBENCH_CSS, {
      onAction: (a) => actions.push(a),
    });
    wb.applyConfig({
      navMode: 'outline',
      codeBlockFoldEnabled: true,
      codeFoldMinLines: 48,
      altTurnNavEnabled: true,
      middleAutoscrollEnabled: true,
      scrollFloorHealEnabled: true,
      overlayScrollbarClipEnabled: true,
    });

    // 1. Code block sticky + fold
    assert.equal(header.getAttribute('data-agy-code-sticky'), '1');
    const foldBtn = header.querySelector('.agy-alt-code-fold-btn');
    assert.ok(foldBtn);
    assert.equal(foldBtn.textContent, '折叠 (60行)');
    foldBtn.click();
    assert.equal(card.getAttribute('data-agy-code-folded'), '1');
    assert.equal(foldBtn.textContent, '展开 (60行)');

    // 2. Scroll floor healed
    assert.equal(qFloor.style.minHeight, '');

    // 3. Fixed overlay scrollbar clipped to viewport vertical bounds
    assert.equal(fixedBar.getAttribute('data-agy-sb-clip'), '1');
    assert.equal(fixedBar.style.clipPath, 'inset(20px 0px 20px 0px)');

    // 4. Outline popover + search + fold steps + switch back to timeline
    assert.equal(wb.openOutline(), true);
    const items = env.doc.querySelectorAll('.agy-alt-outline-item');
    assert.equal(items.length, 2);

    const folded = wb.foldHistoricalSteps();
    assert.equal(folded, 1);
    assert.equal(oldThink.getAttribute('aria-expanded'), 'false');
    assert.equal(latestThink.getAttribute('aria-expanded'), 'true');

    const switchBtn = env.doc.querySelectorAll('.agy-alt-outline-btn').find(b => b.textContent === '切时间轴');
    assert.ok(switchBtn);
    switchBtn.click();
    assert.deepEqual(actions, [{ type: 'setNavMode', navMode: 'timeline' }]);

    // 5. Disable all -> zero residue
    wb.applyConfig({
      navMode: 'off',
      codeBlockFoldEnabled: false,
      codeFoldMinLines: 48,
      altTurnNavEnabled: false,
      middleAutoscrollEnabled: false,
      scrollFloorHealEnabled: false,
      overlayScrollbarClipEnabled: false,
    });
    assert.equal(header.getAttribute('data-agy-code-sticky'), null);
    assert.equal(header.querySelector('.agy-alt-code-fold-btn'), null);
    assert.equal(env.doc.querySelector('.agy-alt-outline-trigger'), null);
    assert.equal(fixedBar.style.clipPath, '');
    assert.equal(fixedBar.getAttribute('data-agy-sb-clip'), null);
    assert.equal(env.doc.getElementById('agy-alter-wb-style'), null);
    wb.dispose();
  });
});

test('panel registers POST /api/alter/* routes and sidebar mounts Alter settings without adding setInterval', async () => {
  const routes = new Map();
  class SidecarApp {
    api(path, fn, method = 'POST') { routes.set(method + ' ' + path, fn); }
    page() {}
    run() {}
  }
  await startPanel(() => ({ SidecarApp }), { ANTIGRAVITY_SIDECAR_UI_TOKEN: 'fixture' });
  assert.ok(routes.has('POST /api/alter/state'));
  assert.ok(routes.has('POST /api/alter/config'));
  assert.deepEqual([...routes.keys()].filter(k => k.startsWith('GET ')), ['GET /api/context']);

  const html = createSidebarHtml({ version: '1.8.0', releasesUrl: '', versionRoute: '/api/version', updateRoute: '/api/update', diagnosticSystem: 'win32', desktopPet: false });
  assert.ok(html.includes('alt-nav-seg'));
  assert.ok(html.includes('window.__agyAlterSync'));
});
