import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const ALTER_DATA_DIR = join(homedir(), '.gemini', 'config', 'agy-capsule');
export const DEFAULT_ALTER_CONFIG_PATH = join(ALTER_DATA_DIR, 'alter-workbench-config.json');

export const NAV_MODES = Object.freeze(['timeline', 'outline', 'both', 'off']);
export const THINKING_DISPLAY_MODES = Object.freeze(['immersive', 'bilingual', 'original']);
export const THINKING_TRANSLATE_TIMINGS = Object.freeze(['settled', 'streaming']);
export const THINKING_CASCADE_ORDER = Object.freeze(['agy-3p', 'openai', 'gemini-cli', 'strata', 'free']);

export const DEFAULT_ALTER_CONFIG = Object.freeze({
  hostPerfEnabled: true,
  styleReindexEnabled: true,
  pauseAnimOnBlur: false,
  navMode: 'timeline',
  codeBlockFoldEnabled: true,
  codeFoldMinLines: 48,
  altTurnNavEnabled: true,
  middleAutoscrollEnabled: true,
  scrollFloorHealEnabled: true,
  overlayScrollbarClipEnabled: true,
  contextMenuEnabled: true,
  // Slice 2: Non-destructive thinking body translation (default OFF; pure Chinese default view; settled-only timing to save 3P quota)
  thinkingTranslateEnabled: false,
  thinkingDisplayMode: 'immersive',
  thinkingTranslateTiming: 'settled',
  thinkingDebounceMs: 450,
  thinkingAgy3pEnabled: true,
  thinkingAgy3pModel: 'claude-sonnet-5-5-low',
  thinkingOpenAiBaseUrl: '',
  thinkingOpenAiApiKey: '',
  thinkingOpenAiModel: 'gpt-4o-mini',
  thinkingGeminiCliModel: 'gemini-2.5-flash-lite',
  thinkingStrataModelKey: '',
  thinkingStrataAutoStart: false,
});

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanStr(value, fallback = '', maxLen = 512) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function maskSecret(secret) {
  const s = cleanStr(secret, '', 512);
  if (!s) return '';
  if (s.length <= 8) return '••••';
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

export function normalizeAlterConfig(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const navMode = NAV_MODES.includes(r.navMode) ? r.navMode : DEFAULT_ALTER_CONFIG.navMode;
  const thinkingDisplayMode = THINKING_DISPLAY_MODES.includes(r.thinkingDisplayMode)
    ? r.thinkingDisplayMode
    : DEFAULT_ALTER_CONFIG.thinkingDisplayMode;
  const thinkingTranslateTiming = THINKING_TRANSLATE_TIMINGS.includes(r.thinkingTranslateTiming)
    ? r.thinkingTranslateTiming
    : DEFAULT_ALTER_CONFIG.thinkingTranslateTiming;
  return {
    hostPerfEnabled: r.hostPerfEnabled !== false,
    styleReindexEnabled: r.styleReindexEnabled !== false,
    pauseAnimOnBlur: r.pauseAnimOnBlur === true,
    navMode,
    codeBlockFoldEnabled: r.codeBlockFoldEnabled !== false,
    codeFoldMinLines: clampInt(r.codeFoldMinLines, 20, 200, DEFAULT_ALTER_CONFIG.codeFoldMinLines),
    altTurnNavEnabled: r.altTurnNavEnabled !== false,
    middleAutoscrollEnabled: r.middleAutoscrollEnabled !== false,
    scrollFloorHealEnabled: r.scrollFloorHealEnabled !== false,
    overlayScrollbarClipEnabled: r.overlayScrollbarClipEnabled !== false,
    contextMenuEnabled: r.contextMenuEnabled !== false,
    thinkingTranslateEnabled: r.thinkingTranslateEnabled === true,
    thinkingDisplayMode,
    thinkingTranslateTiming,
    thinkingDebounceMs: clampInt(r.thinkingDebounceMs, 150, 3000, DEFAULT_ALTER_CONFIG.thinkingDebounceMs),
    thinkingAgy3pEnabled: r.thinkingAgy3pEnabled !== false,
    thinkingAgy3pModel: cleanStr(r.thinkingAgy3pModel, DEFAULT_ALTER_CONFIG.thinkingAgy3pModel, 120) || DEFAULT_ALTER_CONFIG.thinkingAgy3pModel,
    thinkingOpenAiBaseUrl: cleanStr(r.thinkingOpenAiBaseUrl, DEFAULT_ALTER_CONFIG.thinkingOpenAiBaseUrl, 512),
    thinkingOpenAiApiKey: cleanStr(r.thinkingOpenAiApiKey, DEFAULT_ALTER_CONFIG.thinkingOpenAiApiKey, 512),
    thinkingOpenAiModel: cleanStr(r.thinkingOpenAiModel, DEFAULT_ALTER_CONFIG.thinkingOpenAiModel, 160) || DEFAULT_ALTER_CONFIG.thinkingOpenAiModel,
    thinkingGeminiCliModel: cleanStr(r.thinkingGeminiCliModel, DEFAULT_ALTER_CONFIG.thinkingGeminiCliModel, 160) || DEFAULT_ALTER_CONFIG.thinkingGeminiCliModel,
    thinkingStrataModelKey: cleanStr(r.thinkingStrataModelKey, DEFAULT_ALTER_CONFIG.thinkingStrataModelKey, 160),
    thinkingStrataAutoStart: r.thinkingStrataAutoStart === true,
  };
}

export function sanitizeAlterConfigForClient(cfg = {}) {
  const normalized = normalizeAlterConfig(cfg);
  const { thinkingOpenAiApiKey, ...rest } = normalized;
  return {
    ...rest,
    hasOpenAiApiKey: Boolean(thinkingOpenAiApiKey),
    openAiApiKeyMask: maskSecret(thinkingOpenAiApiKey),
  };
}

function readJsonSafe(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function atomicWriteJson(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, filePath);
}

export function createAlterConfigStore(configPath = DEFAULT_ALTER_CONFIG_PATH) {
  let cached = null;
  const read = () => {
    const disk = readJsonSafe(configPath);
    cached = normalizeAlterConfig(disk || {});
    return { ...cached };
  };
  const update = (patch = {}) => {
    const current = read();
    const rawPatch = patch && typeof patch === 'object' ? { ...patch } : {};
    if (rawPatch.clearOpenAiApiKey === true) {
      rawPatch.thinkingOpenAiApiKey = '';
      delete rawPatch.clearOpenAiApiKey;
    } else if (rawPatch.thinkingOpenAiApiKey === undefined) {
      rawPatch.thinkingOpenAiApiKey = current.thinkingOpenAiApiKey;
    }
    const next = normalizeAlterConfig({
      ...current,
      ...rawPatch,
    });
    atomicWriteJson(configPath, next);
    cached = next;
    return { ...next };
  };
  return { path: configPath, read, update };
}
