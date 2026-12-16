import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  DEFAULT_ALTER_CONFIG,
  THINKING_CASCADE_ORDER,
  createAlterConfigStore,
  normalizeAlterConfig,
  sanitizeAlterConfigForClient,
} from '../agy-capsule/sidecars/agy_capsule/alter_config.mjs';
import {
  buildStrippedUltra3pEnv,
  createAgy3pWorker,
  createAlterTranslateBackend,
  stripReasoningTags,
} from '../agy-capsule/sidecars/agy_capsule/alter_translate_backend.mjs';
import { evaluateHookEvent } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_hook.mjs';
import {
  ALTER_THINKING_OVERLAY_CSS,
  createAlterThinkingOverlayRuntime,
} from '../agy-capsule/sidecars/agy_capsule/alter_thinking_overlay.mjs';
import {
  ALTER_CONTEXT_MENU_CSS,
  createAlterContextMenuRuntime,
} from '../agy-capsule/sidecars/agy_capsule/alter_context_menu.mjs';
import { createAlterStrataBridge } from '../agy-capsule/sidecars/agy_capsule/alter_strata_bridge.mjs';
import { buildRuntimeBundle } from '../agy-capsule/sidecars/agy_capsule/deck_injector.mjs';
import { createSidebarHtml, PANEL_VERSION } from '../agy-capsule/sidecars/agy_capsule/sidebar_ui.mjs';

function makeSseResponse(chunks) {
  const encoder = new TextEncoder();
  let idx = 0;
  return {
    ok: true,
    status: 200,
    headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'text/event-stream' : '') },
    body: {
      getReader() {
        return {
          async read() {
            if (idx >= chunks.length) return { value: undefined, done: true };
            return { value: encoder.encode(chunks[idx++]), done: false };
          },
          releaseLock() {},
        };
      },
    },
  };
}

function makeFakeSpawn(exitCode, stdoutLines = [], stderrText = '') {
  return () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.kill = () => {};
    queueMicrotask(() => {
      for (const line of stdoutLines) child.stdout.emit('data', Buffer.from(line + '\n', 'utf8'));
      if (stderrText) child.stderr.emit('data', Buffer.from(stderrText, 'utf8'));
      child.emit('close', exitCode);
    });
    return child;
  };
}

function buildMinimalGguf(arch, name, ctxLen) {
  const parts = [];
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n, 0); return b; };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n), 0); return b; };
  const str = (s) => { const sb = Buffer.from(s, 'utf8'); return Buffer.concat([u64(sb.length), sb]); };
  parts.push(Buffer.from('GGUF', 'ascii'), u32(3), u64(0), u64(3));
  parts.push(str('general.architecture'), u32(8), str(arch));
  parts.push(str('general.name'), u32(8), str(name));
  parts.push(str(`${arch}.context_length`), u32(4), u32(ctxLen));
  return Buffer.concat(parts);
}

function makeMiniDom() {
  class MiniText {
    constructor(text) {
      this.nodeType = 3;
      this.nodeValue = String(text ?? '');
      this.parentElement = null;
      this.parentNode = null;
    }
    get textContent() { return this.nodeValue; }
    set textContent(v) { this.nodeValue = String(v ?? ''); }
    get nextSibling() {
      const arr = this.parentNode?.childNodes || [];
      const i = arr.indexOf(this);
      return i >= 0 ? arr[i + 1] || null : null;
    }
  }
  class MiniEl {
    constructor(tag) {
      this.nodeType = 1;
      this.tagName = String(tag || 'DIV').toUpperCase();
      this.attrs = new Map();
      this.childNodes = [];
      this.parentElement = null;
      this.parentNode = null;
      this.style = {};
      this.isConnected = false;
      this._listeners = new Map();
      this.dataset = new Proxy({}, {
        get: (_, k) => this.attrs.get('data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase())),
        set: (_, k, v) => { this.attrs.set('data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase()), String(v)); return true; },
        deleteProperty: (_, k) => { this.attrs.delete('data-' + String(k).replace(/[A-Z]/g, m => '-' + m.toLowerCase())); return true; },
      });
    }
    get id() { return this.attrs.get('id') || ''; }
    set id(v) { this.attrs.set('id', String(v)); }
    get className() { return this.attrs.get('class') || ''; }
    set className(v) { this.attrs.set('class', String(v)); }
    get children() { return this.childNodes.filter(n => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get nextSibling() {
      const arr = this.parentNode?.childNodes || [];
      const i = arr.indexOf(this);
      return i >= 0 ? arr[i + 1] || null : null;
    }
    get nextElementSibling() {
      let cur = this.nextSibling;
      while (cur && cur.nodeType !== 1) cur = cur.nextSibling;
      return cur || null;
    }
    get textContent() { return this.childNodes.map(c => c.textContent).join(''); }
    set textContent(v) {
      for (const c of this.childNodes) { c.parentElement = null; c.parentNode = null; if (c.nodeType === 1) c._setConn(false); }
      this.childNodes = [];
      const s = String(v ?? '');
      if (s) this.appendChild(new MiniText(s));
    }
    _setConn(flag) {
      this.isConnected = flag;
      for (const c of this.childNodes) if (c.nodeType === 1) c._setConn(flag);
    }
    setAttribute(k, v) { this.attrs.set(String(k), String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    appendChild(node) {
      if (node.parentNode) node.parentNode.removeChild(node);
      node.parentNode = this;
      node.parentElement = this;
      this.childNodes.push(node);
      if (node.nodeType === 1) node._setConn(this.isConnected);
      return node;
    }
    insertBefore(node, ref) {
      if (!ref) return this.appendChild(node);
      if (node.parentNode) node.parentNode.removeChild(node);
      const idx = this.childNodes.indexOf(ref);
      node.parentNode = this;
      node.parentElement = this;
      if (idx >= 0) this.childNodes.splice(idx, 0, node);
      else this.childNodes.push(node);
      if (node.nodeType === 1) node._setConn(this.isConnected);
      return node;
    }
    insertAdjacentElement(pos, el) {
      if (pos === 'afterend' && this.parentNode) {
        return this.parentNode.insertBefore(el, this.nextSibling);
      }
      return this.appendChild(el);
    }
    removeChild(node) {
      const idx = this.childNodes.indexOf(node);
      if (idx >= 0) this.childNodes.splice(idx, 1);
      node.parentNode = null;
      node.parentElement = null;
      if (node.nodeType === 1) node._setConn(false);
    }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    click() {
      const ev = { preventDefault() {}, stopPropagation() {}, target: this };
      for (const fn of [...(this._listeners.get('click') || [])]) fn(ev);
    }
    matches(sel) {
      return String(sel).split(',').map(s => s.trim()).filter(Boolean).some(part => {
        if (part.startsWith('[') && part.endsWith(']')) {
          const inner = part.slice(1, -1);
          const eq = inner.indexOf('=');
          if (eq < 0) return this.attrs.has(inner);
          const k = inner.slice(0, eq).trim();
          const v = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
          return this.attrs.get(k) === v;
        }
        if (part.startsWith('.')) {
          const m = part.match(/^\.([^[]+)(\[[^\]]+\])?$/);
          if (!m) return false;
          const hasCls = this.className.split(/\s+/).includes(m[1]);
          return hasCls && (!m[2] || this.matches(m[2]));
        }
        return this.tagName === part.toUpperCase();
      });
    }
    closest(sel) {
      for (let cur = this; cur; cur = cur.parentElement) {
        if (cur.matches(sel)) return cur;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  const root = new MiniEl('html');
  root.isConnected = true;
  const head = new MiniEl('head');
  const body = new MiniEl('body');
  root.appendChild(head);
  root.appendChild(body);

  const doc = {
    documentElement: root,
    head,
    body,
    createElement: (tag) => new MiniEl(tag),
    createTextNode: (t) => new MiniText(t),
    getElementById: (id) => root.querySelector(`[id="${id}"]`),
    querySelector: (sel) => root.querySelector(sel),
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    addEventListener() {},
    removeEventListener() {},
  };
  return { doc, MiniEl, MiniText };
}

test('Slice 2 config defaults OFF, pure Chinese view, and masks OpenAI API Key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-tr-cfg-'));
  try {
    const store = createAlterConfigStore(join(dir, 'cfg.json'));
    const init = store.read();
    assert.equal(init.thinkingTranslateEnabled, false);
    assert.equal(init.thinkingDisplayMode, 'immersive');
    assert.equal(init.thinkingTranslateTiming, 'settled');
    assert.equal(init.thinkingAgy3pEnabled, true);
    assert.equal(init.thinkingAgy3pModel, 'claude-sonnet-5-5-low');
    assert.deepEqual(THINKING_CASCADE_ORDER, ['agy-3p', 'openai', 'gemini-cli', 'strata', 'free']);

    store.update({ thinkingOpenAiApiKey: 'sk-test-secret-9876', thinkingDisplayMode: 'bilingual' });
    const afterOtherPatch = store.update({ thinkingTranslateEnabled: true });
    assert.equal(afterOtherPatch.thinkingOpenAiApiKey, 'sk-test-secret-9876');

    const safeClient = sanitizeAlterConfigForClient(afterOtherPatch);
    assert.equal('thinkingOpenAiApiKey' in safeClient, false);
    assert.equal(safeClient.hasOpenAiApiKey, true);
    assert.equal(safeClient.openAiApiKeyMask, 'sk-t…9876');

    const cleared = store.update({ clearOpenAiApiKey: true });
    assert.equal(cleared.thinkingOpenAiApiKey, '');
    assert.equal(normalizeAlterConfig({ thinkingDisplayMode: 'bogus' }).thinkingDisplayMode, DEFAULT_ALTER_CONFIG.thinkingDisplayMode);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Slice 2 persistent agy-3p worker reuses 1 process across turns, strips ADC env, cleans temp chat, and respects Vertex hook guardrail', async () => {
  const spawns = [];
  const cleanups = [];
  const fakeSpawn = (cmd, args, opts) => {
    if (args[0] === 'conversations' && args[1] === 'clean') {
      cleanups.push({ cmd, args, env: opts.env });
      return { unref() {} };
    }
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    let turnNum = 0;
    let initSent = false;
    child.stdin = {
      write(chunk) {
        const msg = JSON.parse(String(chunk).trim());
        assert.equal(msg.event, 'user');
        turnNum++;
        queueMicrotask(() => {
          if (!initSent) {
            initSent = true;
            child.stdout.emit('data', Buffer.from(JSON.stringify({ event: 'init', conversation_id: 'conv-3p-temp-1' }) + '\n'));
          }
          const reply = turnNum === 1 ? '第一段译文 ⟪C0⟫。' : '第二段缓存命中译文。';
          child.stdout.emit('data', Buffer.from(JSON.stringify({
            event: 'step_update',
            step_update: { step_type: 'agent_response', state: 'ACTIVE', text_delta: reply },
          }) + '\n'));
          child.stdout.emit('data', Buffer.from(JSON.stringify({
            event: 'result',
            result: {
              conversation_id: 'conv-3p-temp-1',
              status: 'SUCCESS',
              response: reply + '\n',
              usage: { input_tokens: turnNum === 1 ? 28700 : 120, cache_read_tokens: turnNum === 1 ? 0 : 28600 },
            },
          }) + '\n'));
        });
      },
      end() { queueMicrotask(() => child.emit('close', 0)); },
    };
    child.kill = () => { queueMicrotask(() => child.emit('close', 0)); };
    spawns.push({ cmd, args, env: opts.env });
    return child;
  };

  const dirtyEnv = { AGY_ADC_AUTH: 'true', GOOGLE_APPLICATION_CREDENTIALS: 'C:\\secret.json', PATH: 'x' };
  const stripped = buildStrippedUltra3pEnv(dirtyEnv);
  assert.equal('AGY_ADC_AUTH' in stripped, false);
  assert.equal('GOOGLE_APPLICATION_CREDENTIALS' in stripped, false);
  assert.equal(stripped.AGY_ALTER_ULTRA_3P_TRANSLATOR, '1');
  assert.equal(stripped.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');

  // Verify Vertex hook guardrail: desktop Vertex STILL blocks Claude; stripped translator allowed; marker+ADC still blocked
  const vertexState = { activeMode: 'vertex' };
  const blockedDesktop = evaluateHookEvent({ hookEventName: 'PreInvocation', modelName: 'claude-sonnet-5-5-low' }, {
    env: { AGY_ADC_AUTH: 'true' },
    state: vertexState,
  });
  assert.equal(blockedDesktop.output.terminationBehavior, 'terminate');

  const blockedTampered = evaluateHookEvent({ hookEventName: 'PreInvocation', modelName: 'claude-sonnet-5-5-low' }, {
    env: { AGY_ALTER_ULTRA_3P_TRANSLATOR: '1', AGY_ADC_AUTH: 'true' },
    state: vertexState,
  });
  assert.equal(blockedTampered.output.terminationBehavior, 'terminate');

  const allowedStripped = evaluateHookEvent({ hookEventName: 'PreInvocation', modelName: 'claude-sonnet-5-5-low' }, {
    env: stripped,
    state: vertexState,
  });
  assert.equal(allowedStripped.output.terminationBehavior, undefined);

  const worker = createAgy3pWorker({ spawnImpl: fakeSpawn, env: dirtyEnv, exists: () => false });
  const r1 = await worker.runTurn({ model: 'claude-sonnet-5-5-low', text: 'First paragraph ⟪C0⟫.' });
  const r2 = await worker.runTurn({ model: 'claude-sonnet-5-5-low', text: 'Second paragraph.' });
  assert.equal(spawns.length, 1); // persistent process reused!
  assert.equal(spawns[0].env.AGY_ADC_AUTH, undefined);
  assert.equal(spawns[0].env.GOOGLE_APPLICATION_CREDENTIALS, undefined);
  assert.equal(spawns[0].env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  assert.equal(r1.text, '第一段译文 ⟪C0⟫。');
  assert.equal(r2.text, '第二段缓存命中译文。');
  assert.equal(r2.usage.cache_read_tokens, 28600);

  worker.dispose();
  await new Promise(r => setTimeout(r, 320));
  assert.equal(cleanups.length, 1);
  assert.deepEqual(cleanups[0].args, ['conversations', 'clean', '--yes', 'conv-3p-temp-1']);
});

test('Slice 2 strict 5-tier cascade: AGY 3P -> OpenAI -> gemini-cli -> Strata -> Free + cache', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-tr-be-'));
  const cachePath = join(dir, 'cache.json');
  const failingAgy3p = { runTurn: async () => { throw new Error('3p quota exhausted'); }, dispose() {}, getStats: () => null };
  try {
    // 0) Tier 1 AGY 3P succeeds directly without touching OpenAI/gemini-cli/Strata/Free
    {
      const be = createAlterTranslateBackend({
        cachePath: null,
        getConfig: () => ({ thinkingAgy3pEnabled: true, thinkingAgy3pModel: 'claude-sonnet-5-5-low' }),
        agy3pWorker: {
          runTurn: async ({ onChunk }) => { onChunk?.('3P 译文。'); return { text: '3P 译文。', usage: { cache_read_tokens: 28000 } }; },
          dispose() {},
          getStats: () => ({ alive: true }),
        },
        fetch: () => { throw new Error('should not call OpenAI/Free when AGY 3P succeeds'); },
      });
      const res = await be.translate({ text: 'Translate via idle 3P quota.' });
      assert.equal(res.engine, 'agy-3p');
      assert.equal(res.text, '3P 译文。');
      be.dispose();
    }

    // 1) Tier 1 fails -> Tier 2 OpenAI succeeds via SSE
    {
      let calledUrl = '';
      const be = createAlterTranslateBackend({
        cachePath,
        agy3pWorker: failingAgy3p,
        getConfig: () => ({ thinkingOpenAiApiKey: 'sk-live-1', thinkingOpenAiBaseUrl: 'https://api.example.test/v1', thinkingOpenAiModel: 'gpt-4o-mini' }),
        fetch: async (url) => {
          calledUrl = url;
          return makeSseResponse([
            'data: {"choices":[{"delta":{"content":"正在检查 "}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"⟪C0⟫。"}}]}\n\n',
            'data: [DONE]\n\n',
          ]);
        },
        spawn: () => { throw new Error('should not call gemini-cli when OpenAI succeeds'); },
      });
      const chunks = [];
      const res = await be.translate({ text: 'Checking ⟪C0⟫.', onChunk: c => chunks.push(c) });
      assert.equal(calledUrl, 'https://api.example.test/v1/chat/completions');
      assert.equal(res.engine, 'openai');
      assert.equal(res.text, '正在检查 ⟪C0⟫。');
      assert.ok(chunks.length >= 2);
      be.dispose();
    }

    // 2) Tier 1 + 2 fail -> Tier 3 gemini-cli succeeds via stream-json
    {
      const be = createAlterTranslateBackend({
        cachePath: null,
        agy3pWorker: failingAgy3p,
        getConfig: () => ({ thinkingOpenAiApiKey: 'sk-bad', thinkingGeminiCliModel: 'gemini-2.5-flash-lite' }),
        fetch: async () => ({ ok: false, status: 401, text: async () => 'bad key' }),
        spawn: makeFakeSpawn(0, [
          JSON.stringify({ type: 'init' }),
          JSON.stringify({ type: 'message', role: 'assistant', delta: true, content: '读取配置' }),
          JSON.stringify({ type: 'message', role: 'assistant', delta: true, content: '并验证。' }),
          JSON.stringify({ type: 'result', status: 'success' }),
        ]),
      });
      const res = await be.translate({ text: 'Reading config and verifying.' });
      assert.equal(res.engine, 'gemini-cli');
      assert.equal(res.text, '读取配置并验证。');
      assert.equal(res.trace[0].tier, 'agy-3p');
      assert.equal(res.trace[1].tier, 'openai');
      be.dispose();
    }

    // 3) Tier 1 + 2 + 3 fail -> Tier 4 Strata succeeds & strips <think>
    {
      const be = createAlterTranslateBackend({
        cachePath: null,
        agy3pWorker: failingAgy3p,
        getConfig: () => ({ thinkingOpenAiApiKey: '', thinkingStrataModelKey: 'huihui' }),
        strataBridge: {
          resolveReadyEndpoint: async () => ({ key: 'huihui', model: 'huihui-qwen', endpoint: 'http://127.0.0.1:18081/v1' }),
        },
        spawn: makeFakeSpawn(1, [], 'IneligibleTierError: UNSUPPORTED_CLIENT'),
        fetch: async (url) => {
          assert.equal(url, 'http://127.0.0.1:18081/v1/chat/completions');
          return makeSseResponse([
            'data: {"choices":[{"delta":{"content":"<think>internal</think>本地模型"}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"翻译完成。"}}]}\n\n',
            'data: [DONE]\n\n',
          ]);
        },
      });
      const res = await be.translate({ text: 'Local model translation completed.' });
      assert.equal(res.engine, 'strata');
      assert.equal(res.text, '本地模型翻译完成。');
      assert.equal(stripReasoningTags('<think>abc</think>你好'), '你好');
      be.dispose();
    }

    // 4) Tier 1..4 all unavailable -> Tier 5 Free GTX fallback + cache hit on second call
    {
      let gtxCalls = 0;
      const be = createAlterTranslateBackend({
        cachePath: null,
        agy3pWorker: failingAgy3p,
        getConfig: () => ({ thinkingOpenAiApiKey: '' }),
        strataBridge: { resolveReadyEndpoint: async () => null },
        spawn: makeFakeSpawn(1, [], 'IneligibleTierError: UNSUPPORTED_CLIENT'),
        fetch: async (url) => {
          assert.match(url, /translate\.googleapis\.com/);
          gtxCalls++;
          return { ok: true, status: 200, json: async () => [[['免费机翻兜底生效。', 'Free fallback works.']]] };
        },
      });
      const r1 = await be.translate({ text: 'Free fallback works.' });
      assert.equal(r1.engine, 'free');
      assert.equal(r1.cached, false);
      assert.equal(r1.text, '免费机翻兜底生效。');

      const r2 = await be.translate({ text: 'Free fallback works.' });
      assert.equal(r2.cached, true);
      assert.equal(gtxCalls, 1);
      be.dispose();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Slice 2 non-destructive thinking overlay protects code/links, excludes sidebar/tools, and cleans up on disable', async () => {
  const { doc, MiniEl, MiniText } = makeMiniDom();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const sent = [];
  globalThis.document = doc;
  globalThis.window = { __agyAlterBridge: (raw) => sent.push(JSON.parse(raw)), open() {} };

  try {
    // Sidebar title (MUST NOT be translated)
    const aside = new MiniEl('aside');
    const sideTrigger = new MiniEl('button');
    sideTrigger.setAttribute('data-testid', 'thinking-collapsible-trigger');
    const sideBody = new MiniEl('div');
    sideBody.textContent = 'Sidebar title should never be translated by overlay.';
    aside.appendChild(sideTrigger);
    aside.appendChild(sideBody);
    doc.body.appendChild(aside);

    // Real expanded thinking block
    const wrap = new MiniEl('div');
    const trigger = new MiniEl('button');
    trigger.setAttribute('data-testid', 'thinking-collapsible-trigger');
    trigger.setAttribute('aria-expanded', 'true');
    const body = new MiniEl('div');
    const p1 = new MiniEl('p');
    p1.appendChild(new MiniText('Inspecting '));
    const code = new MiniEl('code');
    code.textContent = 'alter_config.mjs';
    p1.appendChild(code);
    p1.appendChild(new MiniText(' at '));
    let origLinkClicks = 0;
    const link = new MiniEl('a');
    link.setAttribute('href', 'file:///E:/demo/server.mjs#L42');
    link.textContent = 'server.mjs#L42';
    link.addEventListener('click', () => { origLinkClicks++; });
    p1.appendChild(link);
    p1.appendChild(new MiniText(' before patching.'));
    const p2 = new MiniEl('p');
    p2.textContent = 'Second paragraph confirming streaming silence debounce.';
    body.appendChild(p1);
    body.appendChild(p2);
    wrap.appendChild(trigger);
    wrap.appendChild(body);
    doc.body.appendChild(wrap);

    const rt = createAlterThinkingOverlayRuntime(ALTER_THINKING_OVERLAY_CSS);
    // Default OFF -> zero panels
    rt.applyConfig({ thinkingTranslateEnabled: false });
    assert.equal(doc.querySelectorAll('.agy-alt-tr-panel').length, 0);

    // Enable (pure Chinese immersive default)
    rt.applyConfig({ thinkingTranslateEnabled: true, thinkingDisplayMode: 'immersive', thinkingDebounceMs: 150 });
    assert.equal(doc.querySelectorAll('.agy-alt-tr-panel').length, 1); // sidebar excluded!
    assert.equal(sent.length, 1); // first paragraph immediately dispatched
    assert.match(sent[0].text, /⟪C0⟫/);
    assert.match(sent[0].text, /⟪L1⟫/);

    // Push translation done event
    rt.onBridgeEvent({
      type: 'done',
      reqId: sent[0].reqId,
      text: '正在检查 ⟪C0⟫ 位于 ⟪L1⟫ 的代码。',
      engine: 'openai',
      engineLabel: 'OpenAI',
    });

    // Original body is hidden via CSS attribute ONLY (never mutated!)
    assert.equal(body.getAttribute('data-agy-tr-hidden'), '1');
    assert.equal(p1.textContent, 'Inspecting alter_config.mjs at server.mjs#L42 before patching.');

    const panel = doc.querySelector('.agy-alt-tr-panel');
    const restoredCode = panel.querySelector('.agy-alt-tr-code');
    const restoredLink = panel.querySelector('.agy-alt-tr-link');
    assert.equal(restoredCode.textContent, 'alter_config.mjs');
    assert.equal(restoredLink.textContent, 'server.mjs#L42');

    // Clicking restored link triggers original React/DOM link handler
    restoredLink.click();
    assert.equal(origLinkClicks, 1);

    // Switching to bilingual unhides original body
    rt.applyConfig({ thinkingTranslateEnabled: true, thinkingDisplayMode: 'bilingual', thinkingDebounceMs: 150 });
    assert.equal(body.getAttribute('data-agy-tr-hidden'), null);
    assert.equal(panel.dataset.mode, 'bilingual');

    // Disabling removes all panels & attributes cleanly
    rt.applyConfig({ thinkingTranslateEnabled: false });
    assert.equal(doc.querySelectorAll('.agy-alt-tr-panel').length, 0);
    assert.equal(body.getAttribute('data-agy-tr-hidden'), null);
    rt.dispose();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('Slice 2 settled timing skips in-progress streaming thinking by default, translates once finished, and supports explicit streaming chase', () => {
  const { doc, MiniEl } = makeMiniDom();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const sent = [];
  globalThis.document = doc;
  globalThis.window = { __agyAlterBridge: (raw) => sent.push(JSON.parse(raw)), open() {} };

  try {
    const wrap = new MiniEl('div');
    const trigger = new MiniEl('button');
    trigger.setAttribute('data-testid', 'thinking-collapsible-trigger');
    trigger.setAttribute('aria-expanded', 'true');
    const spin = new MiniEl('span');
    spin.className = 'shimmer-text-mask';
    spin.textContent = '思考中';
    trigger.appendChild(spin);

    const body = new MiniEl('div');
    const p1 = new MiniEl('p');
    p1.textContent = 'Rapidly reasoning about architecture before auto-collapse.';
    const p2 = new MiniEl('p');
    p2.textContent = 'Second streaming paragraph still growing.';
    body.appendChild(p1);
    body.appendChild(p2);
    wrap.appendChild(trigger);
    wrap.appendChild(body);
    doc.body.appendChild(wrap);

    const rt = createAlterThinkingOverlayRuntime(ALTER_THINKING_OVERLAY_CSS);

    // 1) Default settled timing: MUST skip in-progress thinking (0 panels, 0 requests!)
    rt.applyConfig({ thinkingTranslateEnabled: true, thinkingDisplayMode: 'immersive', thinkingTranslateTiming: 'settled' });
    assert.equal(doc.querySelectorAll('.agy-alt-tr-panel').length, 0);
    assert.equal(sent.length, 0);

    // 2) Explicit streaming chase setting: translates live in-progress thinking immediately
    rt.applyConfig({ thinkingTranslateEnabled: true, thinkingDisplayMode: 'immersive', thinkingTranslateTiming: 'streaming' });
    assert.equal(doc.querySelectorAll('.agy-alt-tr-panel').length, 1);
    assert.equal(sent.length, 1);

    // 3) Switch back to settled while still streaming -> removes panel cleanly
    rt.applyConfig({ thinkingTranslateEnabled: true, thinkingDisplayMode: 'immersive', thinkingTranslateTiming: 'settled' });
    assert.equal(doc.querySelectorAll('.agy-alt-tr-panel').length, 0);

    // 4) Thinking finishes ("思考了 21s") even while static .shimmer-text-mask/.shimmer-text-content spans stay mounted
    //    AND overall turn still has input-cancel-button ("正在工作") -> MUST translate immediately in settled mode!
    const cancelBtn = new MiniEl('button');
    cancelBtn.setAttribute('data-testid', 'input-cancel-button');
    doc.body.appendChild(cancelBtn);
    spin.textContent = '思考了 21s';
    const beforeCount = sent.length;
    rt.sync();
    assert.equal(doc.querySelectorAll('.agy-alt-tr-panel').length, 1);
    assert.ok(sent.length > beforeCount);

    rt.dispose();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('Slice 2 right-click menu exposes thinking translation toggle action', () => {
  const { doc } = makeMiniDom();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = doc;
  globalThis.window = { innerWidth: 1280, innerHeight: 800, getSelection: () => ({ isCollapsed: true }), addEventListener() {}, removeEventListener() {} };
  try {
    let trOn = false;
    const actions = [];
    const ctx = createAlterContextMenuRuntime(ALTER_CONTEXT_MENU_CSS, {
      foldHistoricalSteps: () => 0,
      getNavMode: () => 'timeline',
      getThinkingTranslate: () => trOn,
      getThinkingTiming: () => 'streaming',
      onAction: (a) => actions.push(a),
    });
    ctx.applyConfig({ contextMenuEnabled: true });
    const menu = ctx.openAt(120, 120, { selectedText: '' });
    const btn = menu.querySelector('[data-ctx-action="toggle-thinking-translate"]');
    assert.ok(btn);
    assert.match(btn.textContent, /开启思考中译/);
    btn.click();
    // Right-click ALWAYS opens in safe settled-only timing (never chases streaming)
    assert.deepEqual(actions, [{ type: 'setThinkingTranslate', enabled: true, timing: 'settled' }]);
    ctx.dispose();
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

test('alter_strata_bridge honors shared agy-local-model cross-plugin contract without bundling plugin', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-strata-bridge-'));
  try {
    const strataRoot = join(dir, 'strata');
    const controlDir = join(strataRoot, 'runtime', 'app', '0.1.50', 'control');
    const pyDir = join(controlDir, 'python');
    const launchersDir = join(strataRoot, 'launchers');
    const dataDir = join(dir, 'shared-agy-local-model');
    mkdirSync(pyDir, { recursive: true });
    mkdirSync(launchersDir, { recursive: true });
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(join(controlDir, 'strata.py'), '# mock strata');
    writeFileSync(join(pyDir, process.platform === 'win32' ? 'python.exe' : 'python3'), '');
    const ggufPath = join(dir, 'demo.gguf');
    writeFileSync(ggufPath, buildMinimalGguf('qwen3', 'Demo-Qwen-Local', 131072));
    writeFileSync(join(launchersDir, 'demo-migrated.json'), JSON.stringify({
      exe: 'component:strata-engine',
      model_name: 'demo-qwen',
      host: '127.0.0.1',
      port: 18081,
      tokenizer: join(dir, 'tok'),
      args: ['--native', ggufPath, '--max-context', '65536'],
    }, null, 2));
    // Simulate shared config written by standalone agy-local-model plugin
    writeFileSync(join(dataDir, 'config.json'), JSON.stringify({
      strataRoot,
      preferredModelKey: 'demo',
      singleGpuMutex: true,
    }, null, 2));

    const envVars = { LOCALAPPDATA: join(dir, 'none'), APPDATA: join(dir, 'none') };
    const bridge = createAlterStrataBridge({
      dataDir,
      env: envVars,
      fetch: async (url) => {
        if (String(url).endsWith('/health')) return { ok: true, json: async () => ({ loaded: true, model: 'demo-qwen' }) };
        return { ok: true, json: async () => ({ loaded: true, model: 'demo-qwen' }) };
      },
    });
    const summary = await bridge.getSummary({ force: true });
    assert.equal(summary.compatible, true);
    assert.equal(summary.preferredModelKey, 'demo');
    assert.equal(summary.models.length, 1);
    assert.equal(summary.models[0].port, 18081);
    assert.equal(summary.models[0].loaded, true);

    const ready = await bridge.resolveReadyEndpoint('');
    assert.equal(ready.endpoint, 'http://127.0.0.1:18081/v1');
    assert.equal(ready.model, 'demo-qwen');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Slice 2 runtime bundle compiles cleanly and sidebar HTML exposes thinking-translate + Strata UI', () => {
  const bundle = buildRuntimeBundle(123456);
  assert.doesNotThrow(() => new vm.Script(bundle.code));
  assert.match(bundle.code, /createAlterThinkingOverlayRuntime/);
  assert.match(bundle.code, /onAlterBridgeEvent/);

  assert.equal(PANEL_VERSION, 196);
  const html = createSidebarHtml({ version: '1.8.0', releasesUrl: 'https://example.test' });
  assert.match(html, /alt-tr-enabled/);
  assert.match(html, /alt-tr-timing-seg/);
  assert.match(html, /仅译已结束思考/);
  assert.match(html, /强追流式思考/);
  assert.match(html, /alt-tr-agy3p-model/);
  assert.match(html, /alt-strata-start/);
  assert.match(html, /测试 5 级降级链/);
});
