import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const PILOT_DATA_DIR = join(homedir(), '.gemini', 'config', 'agy-capsule');
export const DEFAULT_CONFIG_PATH = join(PILOT_DATA_DIR, 'quota-pilot-config.json');
export const DEFAULT_STATE_PATH = join(PILOT_DATA_DIR, 'quota-pilot-state.json');

export const DEFAULT_PILOT_CONFIG = Object.freeze({
  enabled: true,
  projectId: '',
  billingAccountId: '',
  datasetId: 'billing_export',
  location: 'global',
  credentialsPath: '',
  // Rolling Google Developer Program credits
  monthlyPoolLimitUsd: 40,
  monthlyBaselineRemainingUsd: 40,
  monthlyBaselineDate: '', // YYYY-MM-DD (local date when baseline was recorded)
  monthlyRolloverMonths: 12,
  monthlyGrantDate: '',
  monthlyGrantExpiryDate: '',
  monthlyGrants: [],
  monthlyUrgencyDays: 14,
  // GCP trial credits
  trialPoolLimitUsd: 300,
  trialBaselineRemainingUsd: 300,
  trialStartDate: '',      // YYYY-MM-DD
  trialExpiryDate: '',     // YYYY-MM-DD
  trialUrgencyDays: 14,
  includeFutureMonthlyInTarget: false,
  // Guardrails & automation
  safetyFloorUsd: 5,
  warnThresholdPct: 20,
  autoSwitchOnZero: false,
  autoFallbackToByok: true,
  countdownSec: 5,
  toastNotifications: true,
  blockThirdPartyInVertex: true,
  // Pool 4: Self-funded Gemini API Prepay Wallet (Mode A strict watch, isolated from free credits)
  prepayEnabled: false,
  prepayBaselineBalanceUsd: 0,
  prepayBaselineDate: '',        // YYYY-MM-DD
  prepayBaselineAt: 0,           // Epoch ms when balance was last calibrated/topped-up
  prepayLastTopupAmountUsd: 50,
  prepayExpiryDate: '',          // YYYY-MM-DD (typically last top-up date + 1 year)
  prepayAutoRechargeEnabled: false,
  prepayAutoRechargeThresholdUsd: 10,
  prepayAutoRechargeAmountUsd: 50,
  prepayLagBufferUsd: 5,         // Safety cushion for 1-6h BigQuery export lag & pre-deduction holds
});

function cleanStr(v, max = 260) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

export function cleanDate(v) {
  const s = cleanStr(v, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const ms = Date.parse(s);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(s) ? s : '';
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

export function normalizePilotConfig(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: r.enabled !== false,
    projectId: cleanStr(r.projectId, 128),
    billingAccountId: cleanStr(r.billingAccountId, 64),
    datasetId: cleanStr(r.datasetId, 128) || 'billing_export',
    location: cleanStr(r.location, 32) || 'global',
    credentialsPath: cleanStr(r.credentialsPath, 320),
    monthlyPoolLimitUsd: clampNum(r.monthlyPoolLimitUsd, 0, 10000, DEFAULT_PILOT_CONFIG.monthlyPoolLimitUsd),
    monthlyBaselineRemainingUsd: clampNum(r.monthlyBaselineRemainingUsd, 0, 10000, DEFAULT_PILOT_CONFIG.monthlyBaselineRemainingUsd),
    monthlyBaselineDate: cleanDate(r.monthlyBaselineDate),
    monthlyRolloverMonths: Math.round(clampNum(r.monthlyRolloverMonths, 1, 36, DEFAULT_PILOT_CONFIG.monthlyRolloverMonths)),
    monthlyGrantDate: cleanDate(r.monthlyGrantDate),
    monthlyGrantExpiryDate: cleanDate(r.monthlyGrantExpiryDate),
    monthlyGrants: (Array.isArray(r.monthlyGrants) ? r.monthlyGrants : [])
      .map(g => ({
        label: cleanStr(g?.label, 48),
        amountUsd: clampNum(g?.amountUsd, 0, 10000, 0),
        grantDate: cleanDate(g?.grantDate),
        expiryDate: cleanDate(g?.expiryDate),
      }))
      .filter(g => g.grantDate || g.expiryDate || g.amountUsd > 0)
      .slice(0, 24),
    monthlyUrgencyDays: Math.round(clampNum(r.monthlyUrgencyDays, 1, 90, DEFAULT_PILOT_CONFIG.monthlyUrgencyDays)),
    trialPoolLimitUsd: clampNum(r.trialPoolLimitUsd, 0, 100000, DEFAULT_PILOT_CONFIG.trialPoolLimitUsd),
    trialBaselineRemainingUsd: clampNum(r.trialBaselineRemainingUsd, 0, 100000, DEFAULT_PILOT_CONFIG.trialBaselineRemainingUsd),
    trialStartDate: cleanDate(r.trialStartDate),
    trialExpiryDate: cleanDate(r.trialExpiryDate),
    trialUrgencyDays: Math.round(clampNum(r.trialUrgencyDays, 1, 90, DEFAULT_PILOT_CONFIG.trialUrgencyDays)),
    includeFutureMonthlyInTarget: r.includeFutureMonthlyInTarget === true,
    safetyFloorUsd: clampNum(r.safetyFloorUsd, 0, 500, DEFAULT_PILOT_CONFIG.safetyFloorUsd),
    warnThresholdPct: Math.round(clampNum(r.warnThresholdPct, 1, 50, DEFAULT_PILOT_CONFIG.warnThresholdPct)),
    autoSwitchOnZero: r.autoSwitchOnZero === true,
    autoFallbackToByok: r.autoFallbackToByok !== false,
    countdownSec: Math.round(clampNum(r.countdownSec, 0, 15, DEFAULT_PILOT_CONFIG.countdownSec)),
    toastNotifications: r.toastNotifications !== false,
    blockThirdPartyInVertex: r.blockThirdPartyInVertex !== false,
    prepayEnabled: r.prepayEnabled === true,
    prepayBaselineBalanceUsd: clampNum(r.prepayBaselineBalanceUsd, 0, 100000, DEFAULT_PILOT_CONFIG.prepayBaselineBalanceUsd),
    prepayBaselineDate: cleanDate(r.prepayBaselineDate),
    prepayBaselineAt: Number.isFinite(Number(r.prepayBaselineAt)) && Number(r.prepayBaselineAt) > 0 ? Math.floor(Number(r.prepayBaselineAt)) : 0,
    prepayLastTopupAmountUsd: clampNum(r.prepayLastTopupAmountUsd, 0, 100000, DEFAULT_PILOT_CONFIG.prepayLastTopupAmountUsd),
    prepayExpiryDate: cleanDate(r.prepayExpiryDate),
    prepayAutoRechargeEnabled: r.prepayAutoRechargeEnabled === true,
    prepayAutoRechargeThresholdUsd: clampNum(r.prepayAutoRechargeThresholdUsd, 0, 5000, DEFAULT_PILOT_CONFIG.prepayAutoRechargeThresholdUsd),
    prepayAutoRechargeAmountUsd: clampNum(r.prepayAutoRechargeAmountUsd, 0, 5000, DEFAULT_PILOT_CONFIG.prepayAutoRechargeAmountUsd),
    prepayLagBufferUsd: clampNum(r.prepayLagBufferUsd, 0, 500, DEFAULT_PILOT_CONFIG.prepayLagBufferUsd),
  };
}

export function atomicWriteJson(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, filePath);
}

export function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

export function createPilotConfigStore(configPath = DEFAULT_CONFIG_PATH) {
  let cached = null;
  const read = () => {
    const disk = readJsonSafe(configPath, null);
    cached = normalizePilotConfig(disk || {});
    return cached;
  };
  const update = (patch = {}) => {
    const current = read();
    const next = normalizePilotConfig({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
    atomicWriteJson(configPath, next);
    cached = next;
    return next;
  };
  return { path: configPath, read, update };
}
