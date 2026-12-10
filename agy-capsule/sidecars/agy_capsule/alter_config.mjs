import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const ALTER_DATA_DIR = join(homedir(), '.gemini', 'config', 'agy-capsule');
export const DEFAULT_ALTER_CONFIG_PATH = join(ALTER_DATA_DIR, 'alter-workbench-config.json');

export const NAV_MODES = Object.freeze(['timeline', 'outline', 'both', 'off']);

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
});

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeAlterConfig(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const navMode = NAV_MODES.includes(r.navMode) ? r.navMode : DEFAULT_ALTER_CONFIG.navMode;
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
    const next = normalizeAlterConfig({
      ...current,
      ...(patch && typeof patch === 'object' ? patch : {}),
    });
    atomicWriteJson(configPath, next);
    cached = next;
    return { ...next };
  };
  return { path: configPath, read, update };
}
