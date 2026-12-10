// Clean-room MIT thinking-text translation backend with strict 4-tier cascade:
// 1) OpenAI-compatible API Key (SSE) -> 2) gemini-cli (stream-json) -> 3) Local Strata (SSE) -> 4) Free (Google GTX + MyMemory)
// Runs exclusively in Node sidecar: zero CORS/CSP issues, zero API key exposure to renderer DOM.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { ALTER_DATA_DIR, THINKING_CASCADE_ORDER } from './alter_config.mjs';

export const DEFAULT_TR_CACHE_PATH = join(ALTER_DATA_DIR, 'alter-tr-cache.json');
const MAX_MEMORY_CACHE = 320;
const MAX_DISK_CACHE = 500;
const MAX_CONCURRENT = 2;

const SYSTEM_PROMPT = [
  'You are a concise technical translator translating AI internal reasoning notes into natural Simplified Chinese (简体中文).',
  'Rules:',
  '1. Output ONLY the translated Chinese text. No explanations, no prefixes, no markdown fences.',
  '2. Keep placeholder tokens like ⟪C0⟫, ⟪L0⟫, ⟪B0⟫ completely unchanged (exact symbols, letters, and digits).',
  '3. Preserve paragraph line breaks and technical identifiers accurately.',
].join('\n');

export const ENGINE_LABELS = Object.freeze({
  openai: 'OpenAI',
  'gemini-cli': 'Gemini CLI',
  strata: 'Strata',
  free: 'Free',
});

export function normalizeSourceText(raw) {
  return String(raw ?? '').replace(/\r\n?/g, '\n').trim();
}

export function hashSourceText(text) {
  return createHash('sha256').update(normalizeSourceText(text), 'utf8').digest('hex').slice(0, 24);
}

export function stripReasoningTags(text) {
  let out = String(text ?? '');
  out = out.replace(/<think>[\s\S]*?<\/think>/gi, '');
  const openIdx = out.search(/<think>/i);
  if (openIdx >= 0) out = out.slice(0, openIdx);
  return out.replace(/^\s+/, '');
}

export function resolveGeminiCliCommand(env = process.env, exists = existsSync) {
  if (process.platform === 'win32') {
    const appData = env.APPDATA || '';
    if (appData) {
      const bundleJs = join(appData, 'npm', 'node_modules', '@google', 'gemini-cli', 'bundle', 'gemini.js');
      if (exists(bundleJs)) {
        return { command: process.execPath, prefixArgs: [bundleJs], kind: 'node-bundle' };
      }
      const cmdPath = join(appData, 'npm', 'gemini.cmd');
      if (exists(cmdPath)) {
        return { command: cmdPath, prefixArgs: [], shell: true, kind: 'cmd' };
      }
    }
    return { command: 'gemini.cmd', prefixArgs: [], shell: true, kind: 'path' };
  }
  return { command: 'gemini', prefixArgs: [], shell: false, kind: 'path' };
}

function normalizeOpenAiEndpoint(baseUrl) {
  const raw = String(baseUrl || '').trim() || 'https://api.openai.com/v1';
  const clean = raw.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

function splitForFreeTranslate(text, maxChunk = 1400) {
  if (text.length <= maxChunk) return [text];
  const parts = [];
  let buf = '';
  for (const para of text.split(/\n/)) {
    const candidate = buf ? `${buf}\n${para}` : para;
    if (candidate.length <= maxChunk) {
      buf = candidate;
    } else {
      if (buf) parts.push(buf);
      if (para.length <= maxChunk) {
        buf = para;
      } else {
        for (let i = 0; i < para.length; i += maxChunk) {
          parts.push(para.slice(i, i + maxChunk));
        }
        buf = '';
      }
    }
  }
  if (buf) parts.push(buf);
  return parts;
}

async function streamOpenAiCompatible({ url, apiKey, model, text, extraBody, signal, onChunk, fetchImpl }) {
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const body = {
    model,
    stream: true,
    temperature: 0.2,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: text },
    ],
    ...(extraBody && typeof extraBody === 'object' ? extraBody : {}),
  };
  const res = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 180).replace(/\s+/g, ' ');
    const err = new Error(`HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
    err.status = res.status;
    throw err;
  }

  const contentType = String(res.headers?.get?.('content-type') || '');
  if (!res.body || !/text\/event-stream/i.test(contentType)) {
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content ?? '';
    const cleaned = stripReasoningTags(raw).trim();
    if (!cleaned) throw new Error('empty response');
    onChunk?.(cleaned);
    return cleaned;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let lineBuf = '';
  let rawAccum = '';
  let emitted = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuf += decoder.decode(value, { stream: true });
      const lines = lineBuf.split(/\r?\n/);
      lineBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        let parsed;
        try { parsed = JSON.parse(payload); } catch { continue; }
        const delta = parsed?.choices?.[0]?.delta?.content ?? parsed?.choices?.[0]?.message?.content ?? '';
        if (typeof delta === 'string' && delta) {
          rawAccum += delta;
          const visible = stripReasoningTags(rawAccum);
          if (visible.length > emitted.length && visible.startsWith(emitted)) {
            const inc = visible.slice(emitted.length);
            emitted = visible;
            onChunk?.(inc);
          } else if (visible !== emitted) {
            emitted = visible;
            onChunk?.(visible, true);
          }
        }
      }
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  const finalText = stripReasoningTags(rawAccum).trim();
  if (!finalText) throw new Error('empty stream');
  return finalText;
}

async function runGeminiCli({ model, text, signal, onChunk, spawnImpl, env, exists }) {
  const spec = resolveGeminiCliCommand(env, exists);
  const prompt = `${SYSTEM_PROMPT}\n\n---\n${text}`;
  const args = [...spec.prefixArgs, '-m', model || 'gemini-2.5-flash-lite', '-o', 'stream-json', '-p', prompt];

  return await new Promise((resolvePromise, rejectPromise) => {
    if (signal?.aborted) return rejectPromise(new Error('aborted'));
    let settled = false;
    let accum = '';
    let stdoutBuf = '';
    let stderrBuf = '';
    const child = spawnImpl(spec.command, args, {
      env: { ...env, TERM: 'dumb' },
      windowsHide: true,
      shell: spec.shell === true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      if (err) rejectPromise(err);
      else resolvePromise(val);
    };
    const killChild = () => {
      try { child.kill('SIGTERM'); } catch {}
    };
    const onAbort = () => {
      killChild();
      finish(new Error('aborted'));
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
    const timer = setTimeout(() => {
      killChild();
      finish(new Error('gemini-cli timeout'));
    }, 22_000);
    timer.unref?.();

    const handleJsonLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('{')) return;
      let ev;
      try { ev = JSON.parse(trimmed); } catch { return; }
      if (ev.type === 'message' && (ev.role === 'assistant' || ev.role === 'model') && typeof ev.content === 'string') {
        if (ev.delta === true) {
          accum += ev.content;
          onChunk?.(ev.content);
        } else if (ev.content.startsWith(accum)) {
          const inc = ev.content.slice(accum.length);
          accum = ev.content;
          if (inc) onChunk?.(inc);
        } else if (ev.content) {
          accum = ev.content;
          onChunk?.(accum, true);
        }
      } else if (ev.type === 'result' && typeof ev.response === 'string' && !accum) {
        accum = ev.response;
        onChunk?.(accum, true);
      } else if (ev.type === 'error') {
        const msg = ev.message || ev.error?.message || 'gemini-cli error';
        stderrBuf += `\n${msg}`;
      }
    };

    child.stdout?.on('data', chunk => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) handleJsonLine(line);
    });
    child.stderr?.on('data', chunk => {
      if (stderrBuf.length < 4000) stderrBuf += chunk.toString('utf8');
    });
    child.on('error', err => finish(err));
    child.on('close', code => {
      if (stdoutBuf.trim()) handleJsonLine(stdoutBuf);
      const out = stripReasoningTags(accum).trim();
      if (code === 0 && out) return finish(null, out);
      const reason = stderrBuf.match(/(IneligibleTierError[^\n]*|UNSUPPORTED_CLIENT[^\n]*|Error[^\n]*)/)?.[1]
        || stderrBuf.trim().split(/\r?\n/).find(l => /error|fail|denied|not found|ineligible/i.test(l))
        || `exit ${code}`;
      finish(new Error(reason.slice(0, 180)));
    });
  });
}

async function runFreeTranslate({ text, signal, onChunk, fetchImpl }) {
  const chunks = splitForFreeTranslate(text, 1400);
  const outParts = [];
  for (let i = 0; i < chunks.length; i++) {
    const seg = chunks[i];
    let translated = '';
    try {
      const u = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=${encodeURIComponent(seg)}`;
      const res = await fetchImpl(u, { signal });
      if (!res.ok) throw new Error(`GTX HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data?.[0])) {
        translated = data[0].map(item => (Array.isArray(item) && typeof item[0] === 'string' ? item[0] : '')).join('');
      }
    } catch {
      const u2 = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(seg.slice(0, 480))}&langpair=en|zh-CN`;
      const res2 = await fetchImpl(u2, { signal });
      if (!res2.ok) throw new Error(`MyMemory HTTP ${res2.status}`);
      const data2 = await res2.json();
      translated = String(data2?.responseData?.translatedText || '');
    }
    const clean = translated.trim();
    if (!clean) throw new Error('empty free translation');
    outParts.push(clean);
    const partial = outParts.join('\n');
    onChunk?.(partial, true);
  }
  return outParts.join('\n').trim();
}

export function createAlterTranslateBackend(options = {}) {
  const getConfig = options.getConfig || (() => ({}));
  const strataBridge = options.strataBridge || null;
  const fetchImpl = options.fetch || globalThis.fetch;
  const spawnImpl = options.spawn || spawn;
  const env = options.env || process.env;
  const exists = options.exists || existsSync;
  const cachePath = options.cachePath === null ? null : (options.cachePath || DEFAULT_TR_CACHE_PATH);
  const now = options.now || Date.now;

  const memCache = new Map();
  const inFlightControllers = new Map();
  const tierState = {
    openai: { cooldownUntil: 0, lastError: '', lastOkAt: 0 },
    'gemini-cli': { cooldownUntil: 0, lastError: '', lastOkAt: 0 },
    strata: { cooldownUntil: 0, lastError: '', lastOkAt: 0 },
    free: { cooldownUntil: 0, lastError: '', lastOkAt: 0 },
  };
  let lastEngine = '';
  let lastAt = 0;
  let flushTimer = null;
  let activeCount = 0;
  const waitQueue = [];

  const loadDiskCache = () => {
    if (!cachePath || !exists(cachePath)) return;
    try {
      const raw = JSON.parse(readFileSync(cachePath, 'utf8').replace(/^\uFEFF/, ''));
      if (Array.isArray(raw?.entries)) {
        for (const item of raw.entries.slice(-MAX_MEMORY_CACHE)) {
          if (item && typeof item.k === 'string' && typeof item.t === 'string') {
            memCache.set(item.k, { text: item.t, engine: item.e || 'free', ts: Number(item.ts) || 0 });
          }
        }
      }
    } catch {}
  };
  loadDiskCache();

  const scheduleDiskFlush = () => {
    if (!cachePath) return;
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      try {
        mkdirSync(dirname(cachePath), { recursive: true });
        const entries = [...memCache.entries()].slice(-MAX_DISK_CACHE).map(([k, v]) => ({ k, t: v.text, e: v.engine, ts: v.ts }));
        const tmp = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
        writeFileSync(tmp, JSON.stringify({ version: 1, entries }, null, 2) + '\n', 'utf8');
        renameSync(tmp, cachePath);
      } catch {}
    }, 1200);
    flushTimer.unref?.();
  };

  const cacheGet = (key) => {
    const hit = memCache.get(key);
    if (!hit) return null;
    memCache.delete(key);
    memCache.set(key, hit);
    return hit;
  };

  const cacheSet = (key, text, engine) => {
    if (!text) return;
    if (memCache.has(key)) memCache.delete(key);
    memCache.set(key, { text, engine, ts: now() });
    while (memCache.size > MAX_MEMORY_CACHE) {
      const oldest = memCache.keys().next().value;
      memCache.delete(oldest);
    }
    scheduleDiskFlush();
  };

  const clearCache = () => {
    memCache.clear();
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (cachePath) {
      try {
        mkdirSync(dirname(cachePath), { recursive: true });
        writeFileSync(cachePath, JSON.stringify({ version: 1, entries: [] }) + '\n', 'utf8');
      } catch {}
    }
    return { ok: true, cacheSize: 0 };
  };

  const resetCooldowns = () => {
    for (const k of THINKING_CASCADE_ORDER) {
      tierState[k].cooldownUntil = 0;
      tierState[k].lastError = '';
    }
  };

  const acquireSlot = (signal) => new Promise((resolveSlot, rejectSlot) => {
    if (signal?.aborted) return rejectSlot(new Error('aborted'));
    if (activeCount < MAX_CONCURRENT) {
      activeCount++;
      return resolveSlot();
    }
    const entry = {
      resolve: () => {
        signal?.removeEventListener?.('abort', onAbort);
        activeCount++;
        resolveSlot();
      },
    };
    const onAbort = () => {
      const idx = waitQueue.indexOf(entry);
      if (idx >= 0) waitQueue.splice(idx, 1);
      rejectSlot(new Error('aborted'));
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
    waitQueue.push(entry);
  });

  const releaseSlot = () => {
    activeCount = Math.max(0, activeCount - 1);
    const next = waitQueue.shift();
    if (next) next.resolve();
  };

  const tryTier = async (tier, { text, cfg, signal, onChunk, trace }) => {
    const st = tierState[tier];
    const t0 = now();
    if (st.cooldownUntil > t0) {
      const remSec = Math.ceil((st.cooldownUntil - t0) / 1000);
      trace.push({ tier, status: 'cooldown', reason: `冷却中 (${remSec}s): ${st.lastError || '上次调用失败'}` });
      return null;
    }

    try {
      if (tier === 'openai') {
        const apiKey = String(cfg.thinkingOpenAiApiKey || '').trim();
        if (!apiKey) {
          st.lastError = '未配置 API Key';
          trace.push({ tier, status: 'skipped', reason: '未配置 OpenAI API Key' });
          return null;
        }
        const url = normalizeOpenAiEndpoint(cfg.thinkingOpenAiBaseUrl);
        const model = String(cfg.thinkingOpenAiModel || 'gpt-4o-mini').trim() || 'gpt-4o-mini';
        const out = await streamOpenAiCompatible({ url, apiKey, model, text, signal, onChunk, fetchImpl });
        st.lastError = '';
        st.lastOkAt = now();
        st.cooldownUntil = 0;
        trace.push({ tier, status: 'ok', ms: now() - t0, model });
        return { text: out, engine: 'openai', model };
      }

      if (tier === 'gemini-cli') {
        const model = String(cfg.thinkingGeminiCliModel || 'gemini-2.5-flash-lite').trim() || 'gemini-2.5-flash-lite';
        const out = await runGeminiCli({ model, text, signal, onChunk, spawnImpl, env, exists });
        st.lastError = '';
        st.lastOkAt = now();
        st.cooldownUntil = 0;
        trace.push({ tier, status: 'ok', ms: now() - t0, model });
        return { text: out, engine: 'gemini-cli', model };
      }

      if (tier === 'strata') {
        if (!strataBridge) {
          trace.push({ tier, status: 'skipped', reason: 'Strata 桥接未挂载' });
          return null;
        }
        let target = await strataBridge.resolveReadyEndpoint(cfg.thinkingStrataModelKey || '');
        if (!target && cfg.thinkingStrataAutoStart === true) {
          try {
            await strataBridge.startModel(cfg.thinkingStrataModelKey || '');
            target = await strataBridge.resolveReadyEndpoint(cfg.thinkingStrataModelKey || '');
          } catch (err) {
            st.lastError = err?.message || '自动启动 Strata 失败';
            st.cooldownUntil = now() + 30_000;
            trace.push({ tier, status: 'error', reason: st.lastError });
            return null;
          }
        }
        if (!target) {
          st.lastError = 'Strata 未运行（可在侧栏一键启动）';
          trace.push({ tier, status: 'skipped', reason: st.lastError });
          return null;
        }
        const url = `${target.endpoint.replace(/\/+$/, '')}/chat/completions`;
        const out = await streamOpenAiCompatible({
          url,
          apiKey: '',
          model: target.model,
          text,
          extraBody: { chat_template_kwargs: { enable_thinking: false } },
          signal,
          onChunk,
          fetchImpl,
        });
        st.lastError = '';
        st.lastOkAt = now();
        st.cooldownUntil = 0;
        trace.push({ tier, status: 'ok', ms: now() - t0, model: target.model });
        return { text: out, engine: 'strata', model: target.model };
      }

      if (tier === 'free') {
        const out = await runFreeTranslate({ text, signal, onChunk, fetchImpl });
        st.lastError = '';
        st.lastOkAt = now();
        st.cooldownUntil = 0;
        trace.push({ tier, status: 'ok', ms: now() - t0 });
        return { text: out, engine: 'free', model: 'gtx' };
      }
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError' || err?.message === 'aborted') {
        throw err;
      }
      const msg = String(err?.message || err).slice(0, 180);
      st.lastError = msg;
      const isHardAuth = /IneligibleTierError|UNSUPPORTED_CLIENT|ENOENT|HTTP 401|HTTP 403/i.test(msg);
      const cooldownMs = tier === 'free' ? 10_000 : (isHardAuth ? 180_000 : 45_000);
      st.cooldownUntil = now() + cooldownMs;
      trace.push({ tier, status: 'error', reason: msg, ms: now() - t0 });
      return null;
    }
    return null;
  };

  const translate = async ({ text, force = false, signal, onChunk, bypassCooldown = false } = {}) => {
    const clean = normalizeSourceText(text);
    if (!clean) return { ok: true, text: '', engine: '', cached: true, trace: [] };
    const key = hashSourceText(clean);
    if (!force) {
      const hit = cacheGet(key);
      if (hit) {
        onChunk?.(hit.text, true);
        return { ok: true, text: hit.text, engine: hit.engine, engineLabel: ENGINE_LABELS[hit.engine] || hit.engine, cached: true, trace: [{ tier: hit.engine, status: 'cache' }] };
      }
    }
    if (bypassCooldown) resetCooldowns();

    await acquireSlot(signal);
    const trace = [];
    try {
      const cfg = getConfig() || {};
      for (const tier of THINKING_CASCADE_ORDER) {
        if (signal?.aborted) throw new Error('aborted');
        let emittedAny = false;
        const result = await tryTier(tier, {
          text: clean,
          cfg,
          signal,
          trace,
          onChunk: (chunk, replace = false) => {
            emittedAny = true;
            onChunk?.(chunk, replace, tier);
          },
        });
        if (result?.text) {
          lastEngine = result.engine;
          lastAt = now();
          cacheSet(key, result.text, result.engine);
          return {
            ok: true,
            text: result.text,
            engine: result.engine,
            engineLabel: ENGINE_LABELS[result.engine] || result.engine,
            cached: false,
            trace,
          };
        }
        if (emittedAny) onChunk?.('', true, tier);
      }
      throw new Error('所有翻译引擎均不可用：' + trace.map(t => `${t.tier}(${t.reason || t.status})`).join(' → '));
    } finally {
      releaseSlot();
    }
  };

  const handleBridgePayload = (rawPayload, pushEvent) => {
    let msg;
    try { msg = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload; } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'abort' && msg.reqId) {
      const ctrl = inFlightControllers.get(msg.reqId);
      if (ctrl) {
        inFlightControllers.delete(msg.reqId);
        try { ctrl.abort(); } catch {}
      }
      return;
    }
    if (msg.type !== 'translate' || !msg.reqId || typeof msg.text !== 'string') return;
    const reqId = String(msg.reqId);
    const prev = inFlightControllers.get(reqId);
    if (prev) { try { prev.abort(); } catch {} }
    const ctrl = new AbortController();
    inFlightControllers.set(reqId, ctrl);

    let lastPushAt = 0;
    let pendingText = '';
    let accum = '';
    const flushChunk = (forcePush = false, engine = '') => {
      if (!pendingText && !forcePush) return;
      const t = now();
      if (!forcePush && t - lastPushAt < 55) return;
      lastPushAt = t;
      const payloadText = accum;
      pendingText = '';
      pushEvent?.({ type: 'chunk', reqId, text: payloadText, engine, engineLabel: ENGINE_LABELS[engine] || engine });
    };

    void translate({
      text: msg.text,
      force: msg.force === true,
      signal: ctrl.signal,
      onChunk: (chunk, replace, engine) => {
        if (ctrl.signal.aborted) return;
        accum = replace ? String(chunk || '') : (accum + String(chunk || ''));
        pendingText = accum;
        flushChunk(false, engine || '');
      },
    }).then(res => {
      if (inFlightControllers.get(reqId) === ctrl) inFlightControllers.delete(reqId);
      if (ctrl.signal.aborted) return;
      pushEvent?.({
        type: 'done',
        reqId,
        text: res.text,
        engine: res.engine,
        engineLabel: res.engineLabel,
        cached: res.cached === true,
      });
    }, err => {
      if (inFlightControllers.get(reqId) === ctrl) inFlightControllers.delete(reqId);
      if (ctrl.signal.aborted || err?.message === 'aborted' || err?.name === 'AbortError') return;
      pushEvent?.({
        type: 'error',
        reqId,
        error: String(err?.message || err).slice(0, 220),
      });
    });
  };

  const getStatus = () => {
    const cfg = getConfig() || {};
    const t = now();
    const tiers = THINKING_CASCADE_ORDER.map(tier => {
      const st = tierState[tier];
      const cooldownSec = st.cooldownUntil > t ? Math.ceil((st.cooldownUntil - t) / 1000) : 0;
      let readyHint = '就绪';
      if (tier === 'openai' && !String(cfg.thinkingOpenAiApiKey || '').trim()) readyHint = '未填 Key（自动顺延）';
      else if (cooldownSec > 0) readyHint = `冷却 ${cooldownSec}s`;
      else if (st.lastError) readyHint = st.lastError;
      return {
        tier,
        label: ENGINE_LABELS[tier],
        cooldownSec,
        lastError: st.lastError,
        lastOkAt: st.lastOkAt,
        readyHint,
      };
    });
    return {
      order: [...THINKING_CASCADE_ORDER],
      lastEngine,
      lastEngineLabel: ENGINE_LABELS[lastEngine] || '',
      lastAt,
      cacheSize: memCache.size,
      tiers,
    };
  };

  const testPipeline = async (sampleText = 'Checking `alter_config.mjs` and verifying the fallback cascade.') => {
    const ctrl = new AbortController();
    const t0 = now();
    try {
      const res = await translate({ text: sampleText, force: true, bypassCooldown: true, signal: ctrl.signal });
      return {
        ok: true,
        elapsedMs: now() - t0,
        engine: res.engine,
        engineLabel: res.engineLabel,
        translated: res.text,
        trace: res.trace,
        status: getStatus(),
      };
    } catch (err) {
      return {
        ok: false,
        elapsedMs: now() - t0,
        error: String(err?.message || err),
        status: getStatus(),
      };
    }
  };

  const dispose = () => {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    for (const ctrl of inFlightControllers.values()) {
      try { ctrl.abort(); } catch {}
    }
    inFlightControllers.clear();
  };

  return {
    translate,
    handleBridgePayload,
    getStatus,
    testPipeline,
    clearCache,
    resetCooldowns,
    dispose,
  };
}
