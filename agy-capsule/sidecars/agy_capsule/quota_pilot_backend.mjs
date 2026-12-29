import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_STATE_PATH,
  atomicWriteJson,
  createPilotConfigStore,
  readJsonSafe,
} from './quota_pilot_config.mjs';
import {
  computeBqDataLagHours,
  computeCreditSummary,
  computePrepaySummary,
  createServiceAccountTokenProvider,
  estimateGeminiApiCostUsd,
  formatLocalYmd,
  loadServiceAccountMeta,
  queryBigQueryBilling,
} from './quota_pilot_bq.mjs';
import {
  launchDetachedRelaunch,
  resolveAgyCliExe,
  resolveAntigravityExe,
  resolveStandaloneNodeExe,
  sendWindowsNotification,
} from './quota_pilot_switcher.mjs';
import { DEFAULT_BYOK_VAULT_PATH, createByokVault } from './quota_pilot_byok_vault.mjs';
import {
  DEFAULT_CODEX_CACHE_MAX_AGE_MS,
  DEFAULT_OVERSEER_RATE_LIMITS_PATH,
  computeDispatchBalanceAdvice,
  probeCodexQuota,
  readOverseerRateLimitsCache,
  summarizeCodexQuota,
} from './quota_pilot_codex.mjs';

const CLI_QUOTA_POLL_MS = 3 * 60 * 1000;
const CODEX_QUOTA_POLL_MS = 5 * 60 * 1000;
const BQ_POLL_MS = 2 * 60 * 60 * 1000;

export function parseAgyUsageJson(stdout) {
  const parsed = JSON.parse(String(stdout || '{}'));
  const groups = parsed?.command?.data?.groups;
  if (!Array.isArray(groups)) return null;
  const normalized = [];
  for (const g of groups) {
    const rawName = String(g?.name || '');
    const lower = rawName.toLowerCase();
    const key = lower.includes('claude') || lower.includes('gpt') ? '3p' : 'gemini';
    const entry = { key, name: rawName, fiveHour: null, weekly: null };
    for (const b of g?.buckets || []) {
      const frac = Number(b?.remaining_fraction);
      if (!Number.isFinite(frac)) continue;
      const item = {
        id: String(b?.id || ''),
        remainingFraction: Math.max(0, Math.min(1, frac)),
        pct: Math.round(Math.max(0, Math.min(1, frac)) * 100),
        resetTime: String(b?.reset_time || ''),
      };
      if (b?.window === '5h' || /5h|five/i.test(String(b?.id || b?.name || ''))) entry.fiveHour = item;
      else if (b?.window === 'weekly' || /week/i.test(String(b?.id || b?.name || ''))) entry.weekly = item;
    }
    normalized.push(entry);
  }
  return normalized;
}

export function normalizeHostQuotaGroups(groups) {
  if (!Array.isArray(groups) || groups.length === 0) return null;
  const out = [];
  for (const g of groups) {
    const rawName = String(g?.displayName || g?.name || g?.modelGroup || '');
    const lower = rawName.toLowerCase();
    const key = lower.includes('claude') || lower.includes('gpt') ? '3p' : 'gemini';
    const entry = { key, name: rawName || (key === '3p' ? 'Claude and GPT models' : 'Gemini Models'), fiveHour: null, weekly: null };
    for (const b of g?.buckets || []) {
      const rawFrac = b?.remaining?.case === 'remainingFraction' ? b.remaining.value : (b?.remainingFraction ?? b?.remaining_fraction);
      const frac = Number(rawFrac);
      if (!Number.isFinite(frac)) continue;
      const reset = String(b?.resetTime || b?.reset_time || '');
      const win = String(b?.window || b?.quotaWindow || '').toLowerCase();
      const label = String(b?.displayName || b?.name || b?.id || '').toLowerCase();
      const item = {
        id: String(b?.id || ''),
        remainingFraction: Math.max(0, Math.min(1, frac)),
        pct: Math.round(Math.max(0, Math.min(1, frac)) * 100),
        resetTime: reset,
      };
      if (win.includes('5') || win.includes('five') || label.includes('5') || label.includes('five')) entry.fiveHour = item;
      else if (win.includes('week') || label.includes('week')) entry.weekly = item;
    }
    if (entry.fiveHour || entry.weekly) out.push(entry);
  }
  return out.length ? out : null;
}

export function normalizeSubscriptionPlan(userTier = null) {
  const id = String(userTier?.id || '').trim().toLowerCase();
  const rawName = String(userTier?.name || '').trim();
  if (!id && !rawName) return null;
  // Cloud pay-as-you-go / enterprise ADC / BYOK are not personal L1 subscription plans.
  if (id.includes('paygo') || id.includes('enterprise') || id.includes('adc') || /pay as you go|enterprise/i.test(rawName)) {
    return null;
  }
  if (id.includes('ultra') || /\bultra\b/i.test(rawName)) {
    return { id: id || 'g1-ultra-tier', name: rawName || 'Google AI Ultra', shortName: 'Ultra', detected: true };
  }
  if (id.includes('pro') || /\bpro\b/i.test(rawName)) {
    return { id: id || 'g1-pro-tier', name: rawName || 'Google AI Pro', shortName: 'Pro', detected: true };
  }
  if (id.includes('plus') || /\bplus\b/i.test(rawName)) {
    return { id: id || 'g1-plus-tier', name: rawName || 'Google AI Plus', shortName: 'Plus', detected: true };
  }
  if (id.includes('standard') || id.includes('free') || /\bfree\b/i.test(rawName)) {
    return { id: id || 'standard-tier', name: rawName || 'Google AI Free', shortName: 'Free', detected: true };
  }
  const short = rawName.replace(/^Google\s+AI\s+/i, '').trim().slice(0, 12) || '订阅';
  return { id, name: rawName || short, shortName: short, detected: true };
}

export const DEFAULT_SUBSCRIPTION_PLAN = Object.freeze({
  id: '',
  name: 'Google 订阅方案',
  shortName: '订阅',
  detected: false,
});

export function detectActiveMode(env = process.env, cloudPaygo = false, bootByokActive = false) {
  if (String(env?.AGY_ADC_AUTH || '').toLowerCase() === 'true') return 'vertex';
  if (cloudPaygo === true) return 'vertex';
  if (bootByokActive === true) return 'byok';
  return 'ultra';
}

export function shouldAutoPollCliQuota({ activeMode, hasUltraGroups } = {}) {
  // In Vertex/BYOK mode the desktop host summary does not carry personal Ultra quota;
  // in Ultra mode with cached quota, rely on host pushes + manual refresh instead of waking agy.exe while idle.
  return activeMode !== 'ultra' || !hasUltraGroups;
}

function summarizeUltra(groups, observedAt, source) {
  if (!Array.isArray(groups) || !groups.length) {
    return { available: false, observedAt: observedAt || 0, source: source || 'none', gemini5hPct: null, geminiWkPct: null, gemini5hReset: '', geminiWkReset: '', minGeminiPct: null, groups: [] };
  }
  const gem = groups.find(g => g.key === 'gemini') || groups[0];
  const g5 = gem?.fiveHour?.pct ?? null;
  const gw = gem?.weekly?.pct ?? null;
  const nums = [g5, gw].filter(v => typeof v === 'number');
  return {
    available: true,
    observedAt: observedAt || Date.now(),
    source: source || 'host',
    gemini5hPct: g5,
    geminiWkPct: gw,
    gemini5hReset: gem?.fiveHour?.resetTime || '',
    geminiWkReset: gem?.weekly?.resetTime || '',
    minGeminiPct: nums.length ? Math.min(...nums) : null,
    groups,
  };
}

export function createQuotaPilotBackend({
  configPath = DEFAULT_CONFIG_PATH,
  statePath = DEFAULT_STATE_PATH,
  vaultPath = DEFAULT_BYOK_VAULT_PATH,
  byokVault = null,
  bootSystemByok = null,
  env = process.env,
  onChange = () => {},
  onForceTierRefresh = null,
  fetchImpl = fetch,
  execFileImpl = execFile,
  notifyImpl = sendWindowsNotification,
  relaunchImpl = launchDetachedRelaunch,
  codexCachePath = DEFAULT_OVERSEER_RATE_LIMITS_PATH,
  codexProbeImpl = probeCodexQuota,
  now = Date.now,
} = {}) {
  const configStore = createPilotConfigStore(configPath);
  const vault = byokVault || createByokVault({ vaultPath, fetchImpl, now });
  const getAccessToken = createServiceAccountTokenProvider({ fetchImpl, now });

  // Antigravity locks BYOK routing at app startup; freeze the boot-time snapshot so editing the vault mid-session never falsifies activeMode.
  const initialSysByok = bootSystemByok && typeof bootSystemByok === 'object'
    ? { present: Boolean(bootSystemByok.present), mask: String(bootSystemByok.mask || ''), fingerprint: String(bootSystemByok.fingerprint || '') }
    : vault.readSystemStatus();
  const bootByok = {
    present: Boolean(initialSysByok?.present),
    mask: String(initialSysByok?.mask || ''),
    fingerprint: String(initialSysByok?.fingerprint || ''),
  };
  let sysByok = { ...bootByok };

  let cloudPaygoObserved = false;
  let subscriptionPlan = { ...DEFAULT_SUBSCRIPTION_PLAN };
  let ultraGroups = null;
  let ultraObservedAt = 0;
  let ultraSource = 'none';
  let bqObs = null;
  let bqBusy = false;
  let cliBusy = false;
  let codexBusy = false;
  let codexObs = summarizeCodexQuota({ status: 'unknown' }, { nowMs: 0, source: 'none' });
  let lastDiagnostics = null;
  let switchState = { status: 'idle', targetMode: '', targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '' };
  let switchTimer = null;
  let cliPollTimer = null;
  let codexPollTimer = null;
  let bqPollTimer = null;
  let startupTimer = null;
  let disposed = false;

  // Notification deduplication memory
  const notified = {
    ultraTier: null, // 20 | 10 | 5 | 0
    ultraRecoveredAt: 0,
    codexPrevWkPct: null,
    codexResetAt: 0,
    cashAlertSent: false,
    trialUrgencySentDay: '',
    monthlyExpirySentDay: '',
    prepayTouchedSent: false,
    prepayRiskTier: null, // 'risk' | 'critical' | null
  };

  let prepayRealtimeLedger = [];
  const convUsageWatermarks = new Map();

  // Seed last persisted BQ observation & unbilled realtime ledger if present so UI renders immediately before first live poll.
  const prevState = readJsonSafe(statePath, null);
  if (prevState?.bq && typeof prevState.bq === 'object') bqObs = prevState.bq;
  if (Array.isArray(prevState?.prepayRealtimeLedger)) {
    prepayRealtimeLedger = prevState.prepayRealtimeLedger
      .filter(e => e && Number.isFinite(Number(e.ts)) && Number(e.usd) > 0)
      .slice(-256);
  }
  if (prevState?.plan && prevState.plan.detected && prevState.plan.shortName) {
    subscriptionPlan = {
      id: String(prevState.plan.id || ''),
      name: String(prevState.plan.name || prevState.plan.shortName),
      shortName: String(prevState.plan.shortName),
      detected: true,
      hydrated: true,
    };
  }
  if (Array.isArray(prevState?.ultra?.groups) && prevState.ultra.groups.length) {
    ultraGroups = prevState.ultra.groups;
    ultraObservedAt = Number(prevState.ultra.observedAt) || 0;
    ultraSource = prevState.ultra.source || 'cache';
  }
  if (prevState?.codex && typeof prevState.codex === 'object' && prevState.codex.available) {
    codexObs = prevState.codex;
    if (typeof prevState.codex.weeklyPct === 'number') notified.codexPrevWkPct = prevState.codex.weeklyPct;
  }

  function getActiveMode() {
    return detectActiveMode(env, cloudPaygoObserved, bootByok.present);
  }

  function buildByokSummary() {
    const summary = vault.getSummary();
    const selected = summary.keys.find(k => k.id === summary.selectedKeyId) || null;
    const matchedBoot = bootByok.fingerprint
      ? summary.keys.find(k => k.fingerprint === bootByok.fingerprint) || null
      : null;
    const matchedSys = sysByok.fingerprint
      ? summary.keys.find(k => k.fingerprint === sysByok.fingerprint) || null
      : null;
    const pendingRelaunch = sysByok.present !== bootByok.present
      || (sysByok.present && bootByok.present && sysByok.fingerprint !== bootByok.fingerprint);
    return {
      keyCount: summary.keys.length,
      selectedKeyId: selected?.id || '',
      selectedKeyLabel: selected?.label || '',
      selectedKeyMask: selected?.mask || '',
      activeKeyId: matchedBoot?.id || '',
      activeKeyLabel: matchedBoot?.label || (bootByok.present ? `系统已存密钥 (${bootByok.mask || '••••'})` : ''),
      activeKeyMask: matchedBoot?.mask || (bootByok.present ? bootByok.mask : ''),
      systemCredPresent: Boolean(sysByok.present),
      systemCredMask: sysByok.mask || '',
      systemCredMatchedId: matchedSys?.id || '',
      systemCredMatchedLabel: matchedSys?.label || '',
      systemCredExternal: Boolean(sysByok.present && !matchedSys),
      pendingRelaunch,
    };
  }

  function refreshSystemByok() {
    const latest = vault.readSystemStatus();
    sysByok = {
      present: Boolean(latest?.present),
      mask: String(latest?.mask || ''),
      fingerprint: String(latest?.fingerprint || ''),
      ...(latest?.error ? { error: latest.error } : {}),
    };
    return sysByok;
  }

  function pruneRealtimeLedger(config) {
    const bqLatestMs = bqObs?.latestUsageEnd ? Date.parse(String(bqObs.latestUsageEnd)) : 0;
    const cutoff = Math.max(Number(config?.prepayBaselineAt || 0), Number.isFinite(bqLatestMs) ? bqLatestMs : 0);
    if (cutoff > 0 && prepayRealtimeLedger.length) {
      prepayRealtimeLedger = prepayRealtimeLedger.filter(e => Number(e.ts) > cutoff);
    }
    if (prepayRealtimeLedger.length > 256) {
      prepayRealtimeLedger = prepayRealtimeLedger.slice(-256);
    }
  }

  function getCodexView() {
    const ts = now();
    if (!codexObs?.available) return codexObs;
    const recalc = (w) => {
      if (!w) return null;
      const resetPassed = typeof w.resetsAtSec === 'number' && w.resetsAtSec > 0 ? ts / 1000 >= w.resetsAtSec : Boolean(w.resetPassed);
      return resetPassed === w.resetPassed ? w : { ...w, resetPassed };
    };
    const fiveHour = recalc(codexObs.fiveHour);
    const weekly = recalc(codexObs.weekly);
    const windows = [fiveHour, weekly].filter(Boolean);
    const resetPassed = windows.length > 0 && windows.some(w => w.resetPassed);
    if (fiveHour === codexObs.fiveHour && weekly === codexObs.weekly && resetPassed === codexObs.resetPassed) {
      return codexObs;
    }
    let pillText = codexObs.pillText;
    if (fiveHour && weekly) {
      const fPart = fiveHour.resetPassed ? `${fiveHour.label}待刷` : `${fiveHour.label}${fiveHour.remainingPct}%`;
      const wPart = weekly.resetPassed ? `${weekly.label}待刷` : `${weekly.label}${weekly.remainingPct}%`;
      pillText = `CDX ${fPart}·${wPart}`;
    } else if (weekly) {
      pillText = weekly.resetPassed ? `CDX ${weekly.label}待刷新` : `CDX ${weekly.label}${weekly.remainingPct}%`;
    } else if (fiveHour) {
      pillText = fiveHour.resetPassed ? `CDX ${fiveHour.label}待刷新` : `CDX ${fiveHour.label}${fiveHour.remainingPct}%`;
    }
    return {
      ...codexObs,
      status: resetPassed ? 'stale' : codexObs.status,
      fiveHour,
      weekly,
      resetPassed,
      pillText,
    };
  }

  function buildState() {
    const config = configStore.read();
    pruneRealtimeLedger(config);
    const activeMode = getActiveMode();
    const ts = now();
    const ultra = summarizeUltra(ultraGroups, ultraObservedAt, ultraSource);
    const codex = getCodexView();
    const balanceAdvice = computeDispatchBalanceAdvice(ultra, codex, ts);
    const credits = computeCreditSummary(config, bqObs, ts, { plan: subscriptionPlan });
    const prepay = computePrepaySummary(config, credits, bqObs, prepayRealtimeLedger, { activeMode, nowTs: ts });
    const configured = Boolean(config.projectId && config.credentialsPath);
    const credentialsExist = Boolean(config.credentialsPath && existsSync(config.credentialsPath));
    const byok = buildByokSummary();
    const bq = bqObs
      ? { ...bqObs, dataLagHours: computeBqDataLagHours(bqObs, ts) }
      : { status: configured ? 'pending' : 'unconfigured', dataLagHours: null };
    return {
      enabled: config.enabled,
      activeMode,
      plan: { ...subscriptionPlan },
      configured,
      credentialsExist,
      ultra,
      codex,
      balanceAdvice,
      credits,
      prepay,
      prepayRealtimeLedger,
      byok,
      bq,
      switchState: { ...switchState },
      configSummary: {
        projectId: config.projectId,
        datasetId: config.datasetId,
        autoSwitchOnZero: config.autoSwitchOnZero,
        warnThresholdPct: config.warnThresholdPct,
        countdownSec: config.countdownSec,
        safetyFloorUsd: config.safetyFloorUsd,
        blockThirdPartyInVertex: config.blockThirdPartyInVertex,
        toastNotifications: config.toastNotifications,
        includeFutureMonthlyInTarget: config.includeFutureMonthlyInTarget,
        trialUrgencyDays: config.trialUrgencyDays,
        monthlyUrgencyDays: config.monthlyUrgencyDays,
        monthlyLimitAuto: config.monthlyLimitAuto,
        monthlyRolloverMonths: config.monthlyRolloverMonths,
        autoFallbackToByok: config.autoFallbackToByok,
        prepayEnabled: config.prepayEnabled,
      },
      diagnostics: lastDiagnostics,
      updatedAt: ts,
    };
  }

  function persistAndNotifyUi() {
    const state = buildState();
    try {
      atomicWriteJson(statePath, state);
    } catch {}
    try {
      onChange(state);
    } catch {}
    return state;
  }

  function evaluateNotifications(state) {
    const config = configStore.read();
    if (!config.toastNotifications) return;
    const minPct = state.ultra?.minGeminiPct;

    const planShort = state.plan?.shortName || '订阅';
    if (state.activeMode === 'ultra' && typeof minPct === 'number') {
      const tier = minPct <= 0 ? 0 : minPct <= 5 ? 5 : minPct <= 10 ? 10 : minPct <= config.warnThresholdPct ? config.warnThresholdPct : null;
      if (tier === null) {
        notified.ultraTier = null;
      } else if (notified.ultraTier === null || tier < notified.ultraTier) {
        notified.ultraTier = tier;
        if (tier === 0) {
          notifyImpl(`${planShort} 额度已耗尽 (0%)`, '可点击输入框底栏胶囊一键切入 GCP Vertex 赠金模式继续工作。');
        } else {
          notifyImpl(`${planShort} 额度预警：剩余 ${minPct}%`, `Gemini 5h ${state.ultra.gemini5hPct ?? '--'}% / 周 ${state.ultra.geminiWkPct ?? '--'}%，随时可点底栏胶囊切入 Vertex 赠金。`);
        }
      }
    }

    if ((state.activeMode === 'vertex' || state.activeMode === 'byok') && typeof minPct === 'number' && minPct >= 95) {
      if (now() - notified.ultraRecoveredAt > 4 * 60 * 60 * 1000) {
        notified.ultraRecoveredAt = now();
        notifyImpl(`${planShort} 额度已回满`, `Gemini 5h ${state.ultra.gemini5hPct ?? '--'}% / 周 ${state.ultra.geminiWkPct ?? '--'}%，可点击底栏胶囊切回 ${planShort} 方案。`);
      }
    }

    if (state.credits?.cashAlert && !notified.cashAlertSent) {
      notified.cashAlertSent = true;
      notifyImpl('Vertex AI 现金计费红警！', `BigQuery 检测到 Vertex 线路非赠金净支出 $${state.credits.vertexNetCashCostUsd}，请核对是否误选第三方模型或赠金已耗尽。`);
    } else if (!state.credits?.cashAlert) {
      notified.cashAlertSent = false;
    }

    const p = state.prepay;
    if (p?.enabled) {
      const nextRisk = p.autoRechargeCritical ? 'critical' : p.autoRechargeRisk ? 'risk' : null;
      if (nextRisk === null) {
        notified.prepayRiskTier = null;
      } else if (notified.prepayRiskTier !== nextRisk && !(notified.prepayRiskTier === 'critical' && nextRisk === 'risk')) {
        notified.prepayRiskTier = nextRisk;
        if (nextRisk === 'critical') {
          notifyImpl(
            '【紧急】自有预付余额已触及自动充值门槛！',
            `估算仅剩 $${p.estimatedBalanceUsd.toFixed(2)}（门槛 $${p.autoRechargeThresholdUsd}），可能随时触发自动扣卡 $${p.autoRechargeAmountUsd}，建议立即切回 Ultra / Vertex。`,
          );
        } else {
          notifyImpl(
            '【防自动充值预警】自有预付余额进入延迟缓冲带',
            `估算剩 $${p.estimatedBalanceUsd.toFixed(2)}（安全可花 $${p.safeSpendableUsd.toFixed(2)}，已计入 $${p.lagBufferUsd} 延迟缓冲），逼近门槛 $${p.autoRechargeThresholdUsd}。`,
          );
        }
      }

      if (p.touchedWhileCreditsRemain && !notified.prepayTouchedSent) {
        notified.prepayTouchedSent = true;
        notifyImpl(
          'Mode A 守财提醒：已动用自有预付余额',
          `免费赠金尚余 $${state.credits.totalRemainingUsd.toFixed(2)}，但检测到自有预付钱包产生支出（BQ $${p.bqCashSpentUsd} / 实时估算 $${p.realtimeSpillUsd}），建议优先用完免费赠金。`,
        );
      } else if (!p.touchedWhileCreditsRemain) {
        notified.prepayTouchedSent = false;
      }
    }

    const today = formatLocalYmd(now());
    const c = state.credits;
    if (c?.trialUrgencyWarning && notified.trialUrgencySentDay !== today) {
      notified.trialUrgencySentDay = today;
      notifyImpl('试用赠金到期临近提醒', `试用赠金将于 ${c.trialExpiryDate} 到期（剩 ${c.trialDaysLeft} 天），当前还剩 $${c.trialRemainingUsd.toFixed(2)}，建议日均消耗 $${c.trialDailyTargetUsd.toFixed(2)}（优先走 Vertex AI）。`);
    }
    if (c?.monthlyExpiryWarning && notified.monthlyExpirySentDay !== today) {
      notified.monthlyExpirySentDay = today;
      notifyImpl('月度滚存赠金临期提醒', `最早一笔月度滚存赠金将于 ${c.monthlyGrantExpiryDate} 到期（剩 ${c.monthlyExpiryDaysLeft} 天），当前池剩余 $${c.monthlyRemainingUsd.toFixed(2)}。`);
    }

    const cdxWk = state.codex?.available && !state.codex?.resetPassed && typeof state.codex?.weeklyPct === 'number'
      ? state.codex.weeklyPct
      : null;
    if (cdxWk !== null) {
      if (notified.codexPrevWkPct !== null && notified.codexPrevWkPct <= 80 && cdxWk >= 98) {
        if (now() - notified.codexResetAt > 12 * 60 * 60 * 1000) {
          notified.codexResetAt = now();
          notifyImpl('Codex 周额度已重置回满', `Codex 周额度已回满至 ${cdxWk}%，可分流编码/验收任务以均衡反重力与 Codex 额度使用。`);
        }
      }
      notified.codexPrevWkPct = cdxWk;
    }
  }

  function observeConversationUsage(convId, snapshot) {
    if (!convId || !snapshot?.conversationUsage) return;
    if (getActiveMode() !== 'byok') return;
    const cu = snapshot.conversationUsage;
    const cur = {
      uncached: Math.max(0, Number(cu.uncached || 0)),
      cacheRead: Math.max(0, Number(cu.cacheRead || 0)),
      cacheWrite: Math.max(0, Number(cu.cacheWrite || 0)),
      output: Math.max(0, Number(cu.output || 0)),
      total: Math.max(0, Number(cu.total || 0)),
      requests: Math.max(0, Number(cu.requests || 0)),
    };
    const prev = convUsageWatermarks.get(convId);
    if (!prev) {
      if (convUsageWatermarks.size > 64) convUsageWatermarks.clear();
      convUsageWatermarks.set(convId, cur);
      return;
    }
    if (cur.requests <= prev.requests && cur.total <= prev.total) return;
    const dUncached = Math.max(0, cur.uncached - prev.uncached);
    const dCacheRead = Math.max(0, cur.cacheRead - prev.cacheRead);
    const dCacheWrite = Math.max(0, cur.cacheWrite - prev.cacheWrite);
    const dOutput = Math.max(0, cur.output - prev.output);
    convUsageWatermarks.set(convId, cur);

    const model = String(snapshot.generation?.model || snapshot.subagent?.model || '');
    const usd = estimateGeminiApiCostUsd({
      model,
      uncached: dUncached,
      cacheRead: dCacheRead,
      cacheWrite: dCacheWrite,
      output: dOutput,
      contextTokens: Number(snapshot.contextTokens || 0),
    });
    if (usd <= 0) return;

    prepayRealtimeLedger.push({
      ts: now(),
      usd,
      model: model.slice(0, 64),
      tokens: dUncached + dCacheRead + dCacheWrite + dOutput,
    });
    if (prepayRealtimeLedger.length > 256) prepayRealtimeLedger = prepayRealtimeLedger.slice(-256);
    const state = persistAndNotifyUi();
    evaluateNotifications(state);
  }

  function observeHostQuota(quotaGroups, cloudPaygo = false, at = now(), userTier = null) {
    cloudPaygoObserved = Boolean(cloudPaygo);
    const parsedPlan = normalizeSubscriptionPlan(userTier);
    if (parsedPlan) subscriptionPlan = parsedPlan;
    const parsed = normalizeHostQuotaGroups(quotaGroups);
    if (parsed) {
      ultraGroups = parsed;
      ultraObservedAt = at;
      ultraSource = 'host';
    }
    const state = persistAndNotifyUi();
    evaluateNotifications(state);
  }

  function pollCliQuota() {
    if (cliBusy || disposed) return Promise.resolve(false);
    const agyExe = resolveAgyCliExe();
    if (!agyExe) return Promise.resolve(false);
    cliBusy = true;
    const childEnv = { ...env };
    // Always strip AGY_ADC_AUTH so agy usage --json reads Ultra subscription quotas even while desktop runs in Vertex mode!
    delete childEnv.AGY_ADC_AUTH;
    // agy.exe checks exact string "true" for AGY_CLI_DISABLE_AUTO_UPDATE; disabling prevents detached --bg-updater -> --version console flashes on Windows.
    childEnv.AGY_CLI_DISABLE_AUTO_UPDATE = 'true';
    return new Promise(resolve => {
      execFileImpl(agyExe, ['usage', '--json'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15_000,
        env: childEnv,
      }, (err, stdout) => {
        cliBusy = false;
        if (!err && stdout) {
          try {
            const parsed = parseAgyUsageJson(stdout);
            if (parsed?.length) {
              ultraGroups = parsed;
              ultraObservedAt = now();
              ultraSource = 'cli';
              const state = persistAndNotifyUi();
              evaluateNotifications(state);
              resolve(true);
              return;
            }
          } catch {}
        }
        resolve(false);
      });
    });
  }

  async function pollCodexQuota({ forceProbe = false } = {}) {
    if (codexBusy || disposed) return false;
    codexBusy = true;
    try {
      const ts = now();
      if (!forceProbe && codexCachePath) {
        const cached = readOverseerRateLimitsCache({
          cachePath: codexCachePath,
          nowMs: ts,
          maxAgeMs: DEFAULT_CODEX_CACHE_MAX_AGE_MS,
        });
        if (cached?.available) {
          codexObs = cached;
          const state = persistAndNotifyUi();
          evaluateNotifications(state);
          return true;
        }
      }
      const probed = await codexProbeImpl({ env, now });
      if (probed?.available || !codexObs?.available) {
        codexObs = probed || summarizeCodexQuota({ status: 'unavailable' }, { nowMs: now(), source: 'none' });
        const state = persistAndNotifyUi();
        evaluateNotifications(state);
      }
      return Boolean(probed?.available);
    } catch {
      return false;
    } finally {
      codexBusy = false;
    }
  }

  async function refreshBigQuery() {
    if (bqBusy || disposed) return bqObs;
    const config = configStore.read();
    if (!config.projectId || !config.credentialsPath) {
      bqObs = { status: 'unconfigured', queriedAt: now() };
      persistAndNotifyUi();
      return bqObs;
    }
    bqBusy = true;
    try {
      bqObs = await queryBigQueryBilling(config, { getAccessToken, fetchImpl });
    } catch (error) {
      bqObs = { status: 'error', message: String(error?.message || error).slice(0, 260), queriedAt: now() };
    } finally {
      bqBusy = false;
    }
    const state = persistAndNotifyUi();
    evaluateNotifications(state);
    return bqObs;
  }

  function clearSwitchTimer() {
    if (switchTimer) {
      clearInterval(switchTimer);
      switchTimer = null;
    }
  }

  function modeDisplayLabel(mode, keyLabel = '') {
    if (mode === 'vertex') return 'Vertex 赠金';
    if (mode === 'byok') return keyLabel ? `Gemini API (${keyLabel})` : 'Gemini API';
    return subscriptionPlan.detected ? subscriptionPlan.name : '订阅方案';
  }

  function resolveByokTargetKey(requestedKeyId = '') {
    const summary = vault.getSummary();
    const id = String(requestedKeyId || summary.selectedKeyId || '').trim();
    const key = summary.keys.find(k => k.id === id) || null;
    return { key, summary };
  }

  function executeSwitchNow(targetMode, { keyId = '' } = {}) {
    clearSwitchTimer();
    const config = configStore.read();
    let resolvedKeyId = '';
    let resolvedKeyLabel = '';

    if (targetMode === 'vertex') {
      if (!config.credentialsPath || !existsSync(config.credentialsPath)) {
        switchState = { status: 'error', targetMode, targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '未找到服务账号 JSON，请先在侧边栏配置' };
        persistAndNotifyUi();
        return { ok: false, error: switchState.message };
      }
      const credits = computeCreditSummary(config, bqObs, now(), { plan: subscriptionPlan });
      if (credits.cashAlert) {
        switchState = { status: 'error', targetMode, targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '检测到非赠金现金支出，已中止切入 Vertex' };
        persistAndNotifyUi();
        return { ok: false, error: switchState.message };
      }
    } else if (targetMode === 'byok') {
      const { key } = resolveByokTargetKey(keyId);
      if (!key) {
        switchState = { status: 'error', targetMode, targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '尚未录入 Gemini API Key，请先打开「Gemini API 密钥」独立面板添加' };
        persistAndNotifyUi();
        return { ok: false, error: switchState.message };
      }
      resolvedKeyId = key.id;
      resolvedKeyLabel = key.label;
      // Persist selection so the UI remembers which key was activated.
      if (key.id !== vault.getSummary().selectedKeyId) {
        vault.selectKey(key.id);
      }
    }

    switchState = {
      status: 'switching',
      targetMode,
      targetKeyId: resolvedKeyId,
      targetKeyLabel: resolvedKeyLabel,
      remainingSec: 0,
      message: targetMode === 'vertex'
        ? '正在无黑框切入 Vertex AI…'
        : targetMode === 'byok'
          ? `正在注入「${resolvedKeyLabel}」并无黑框切入 Gemini API…`
          : `正在清除系统 BYOK 凭据并无黑框切回 ${subscriptionPlan.shortName} 方案…`,
    };
    persistAndNotifyUi();
    const res = relaunchImpl({
      mode: targetMode,
      credentialsPath: targetMode === 'vertex' ? config.credentialsPath : '',
      keyId: targetMode === 'byok' ? resolvedKeyId : '',
      vaultPath: targetMode === 'byok' ? vault.path : '',
      delayMs: 350,
    });
    if (!res.ok) {
      switchState = { status: 'error', targetMode, targetKeyId: resolvedKeyId, targetKeyLabel: resolvedKeyLabel, remainingSec: 0, message: res.error || '拉起重启失败' };
      persistAndNotifyUi();
    }
    return res;
  }

  function requestSwitch(targetMode, { immediate = false, keyId = '' } = {}) {
    if (!['ultra', 'vertex', 'byok'].includes(targetMode)) return { ok: false, error: '无效目标模式' };
    const currentMode = getActiveMode();
    let targetKeyId = '';
    let targetKeyLabel = '';

    if (targetMode === 'byok') {
      const { key } = resolveByokTargetKey(keyId);
      if (!key) {
        switchState = { status: 'error', targetMode, targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '请先在「Gemini API 密钥」面板添加至少一把 API Key' };
        persistAndNotifyUi();
        return { ok: false, error: switchState.message };
      }
      targetKeyId = key.id;
      targetKeyLabel = key.label;
      if (currentMode === 'byok' && bootByok.fingerprint && key.fingerprint === bootByok.fingerprint) {
        switchState = { status: 'idle', targetMode: '', targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: `当前已使用密钥「${key.label}」` };
        persistAndNotifyUi();
        return { ok: true, noop: true };
      }
    } else if (targetMode === currentMode) {
      switchState = { status: 'idle', targetMode: '', targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '当前已处于该模式' };
      persistAndNotifyUi();
      return { ok: true, noop: true };
    }

    const config = configStore.read();
    if (targetMode === 'vertex' && (!config.credentialsPath || !existsSync(config.credentialsPath))) {
      switchState = { status: 'error', targetMode, targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '请先在侧边栏设置 GCP 服务账号 JSON 路径' };
      persistAndNotifyUi();
      return { ok: false, error: switchState.message };
    }
    const sec = immediate ? 0 : Math.max(0, Number(config.countdownSec ?? 5));
    if (sec <= 0) return executeSwitchNow(targetMode, { keyId: targetKeyId });

    clearSwitchTimer();
    let left = sec;
    const label = modeDisplayLabel(targetMode, targetKeyLabel);
    switchState = { status: 'countdown', targetMode, targetKeyId, targetKeyLabel, remainingSec: left, message: `${left} 秒后切至 ${label}` };
    persistAndNotifyUi();
    switchTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        executeSwitchNow(targetMode, { keyId: targetKeyId });
      } else {
        switchState = { status: 'countdown', targetMode, targetKeyId, targetKeyLabel, remainingSec: left, message: `${left} 秒后切至 ${label}` };
        persistAndNotifyUi();
      }
    }, 1000);
    switchTimer.unref?.();
    return { ok: true, countdownSec: sec };
  }

  function cancelSwitch() {
    clearSwitchTimer();
    switchState = { status: 'idle', targetMode: '', targetKeyId: '', targetKeyLabel: '', remainingSec: 0, message: '' };
    persistAndNotifyUi();
    return { ok: true };
  }

  async function forceTierRefresh() {
    if (typeof onForceTierRefresh !== 'function') return;
    try {
      await onForceTierRefresh();
    } catch {
      // Retain the last known subscription while the host language server is offline.
    }
  }

  async function runDiagnostics() {
    const config = configStore.read();
    const appExe = resolveAntigravityExe();
    const nodeExe = resolveStandaloneNodeExe();
    const agyExe = resolveAgyCliExe();
    let enableAdcFlag = null;
    try {
      const cfg = JSON.parse(readFileSync(join(homedir(), '.gemini', 'config', 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
      enableAdcFlag = cfg?.userSettings?.enableAdc ?? false;
    } catch {}
    const saMeta = config.credentialsPath ? loadServiceAccountMeta(config.credentialsPath) : null;
    refreshSystemByok();
    const byokSum = buildByokSummary();
    const [cliOk, codexOk, bqResult] = await Promise.all([
      pollCliQuota(),
      pollCodexQuota({ forceProbe: true }),
      refreshBigQuery(),
      forceTierRefresh(),
    ]);
    lastDiagnostics = {
      checkedAt: now(),
      activeMode: getActiveMode(),
      appExeFound: Boolean(appExe),
      nodeExeFound: Boolean(nodeExe),
      agyCliFound: Boolean(agyExe),
      agyUsageOk: cliOk || ultraSource === 'cli',
      codexQuotaOk: Boolean(codexOk || codexObs?.available),
      configEnableAdc: enableAdcFlag,
      saValid: Boolean(saMeta),
      saProjectMatch: Boolean(saMeta && (!config.projectId || saMeta.projectId === config.projectId)),
      byokVaultCount: byokSum.keyCount,
      byokSystemPresent: byokSum.systemCredPresent,
      bqStatus: bqResult?.status || 'unknown',
      bqTable: bqResult?.table || '',
      bqError: bqResult?.status === 'error' ? bqResult.message : '',
    };
    persistAndNotifyUi();
    return lastDiagnostics;
  }

  async function handleAction(action = {}) {
    if (!action || typeof action !== 'object') return { ok: false };
    switch (action.type) {
      case 'switch':
        return requestSwitch(action.mode, { immediate: action.immediate === true, keyId: action.keyId || '' });
      case 'switchNow':
        return executeSwitchNow(action.mode || switchState.targetMode, { keyId: action.keyId || switchState.targetKeyId || '' });
      case 'cancelSwitch':
        return cancelSwitch();
      case 'refresh': {
        refreshSystemByok();
        const [cliOk, codexOk, bq] = await Promise.all([
          pollCliQuota(),
          pollCodexQuota({ forceProbe: true }),
          refreshBigQuery(),
          forceTierRefresh(),
        ]);
        persistAndNotifyUi();
        return { ok: true, cliOk, codexOk, bqStatus: bq?.status || 'unknown' };
      }
      case 'toggleAutoSwitch': {
        const next = configStore.update({ autoSwitchOnZero: Boolean(action.enabled) });
        persistAndNotifyUi();
        return { ok: true, config: next };
      }
      case 'diagnostics':
        return { ok: true, diagnostics: await runDiagnostics() };
      default:
        return { ok: false, error: 'unknown_action' };
    }
  }

  function getByokPayload({ refreshSystem = false } = {}) {
    if (refreshSystem) refreshSystemByok();
    const state = buildState();
    return {
      ok: true,
      state,
      config: configStore.read(),
      vault: vault.getSummary(),
      systemCred: { ...sysByok },
    };
  }

  function updatePrepayConfig(patch = {}) {
    if (!patch || typeof patch !== 'object') return { ok: false, error: '无效配置数据' };
    const current = configStore.read();
    const nextPatch = {};
    const fields = [
      'prepayEnabled',
      'prepayBaselineBalanceUsd',
      'prepayBaselineDate',
      'prepayLastTopupAmountUsd',
      'prepayExpiryDate',
      'prepayAutoRechargeEnabled',
      'prepayAutoRechargeThresholdUsd',
      'prepayAutoRechargeAmountUsd',
      'prepayLagBufferUsd',
    ];
    for (const k of fields) {
      if (k in patch) nextPatch[k] = patch[k];
    }
    const ts = now();
    const balanceChanged = 'prepayBaselineBalanceUsd' in nextPatch
      && Math.abs(Number(nextPatch.prepayBaselineBalanceUsd) - Number(current.prepayBaselineBalanceUsd)) > 0.001;
    if (patch.calibrateNow === true || balanceChanged || (nextPatch.prepayEnabled === true && !current.prepayBaselineAt)) {
      nextPatch.prepayBaselineAt = ts;
      if (!nextPatch.prepayBaselineDate) nextPatch.prepayBaselineDate = formatLocalYmd(ts);
      prepayRealtimeLedger = prepayRealtimeLedger.filter(e => Number(e.ts) > ts);
      notified.prepayTouchedSent = false;
      notified.prepayRiskTier = null;
    }
    const config = configStore.update(nextPatch);
    const state = persistAndNotifyUi();
    evaluateNotifications(state);
    return { ok: true, config, state, vault: vault.getSummary(), systemCred: { ...sysByok } };
  }

  function recordPrepayTopup({ amountUsd = 0, extendExpiryOneYear = true } = {}) {
    const add = Math.round((Number(amountUsd) || 0) * 100) / 100;
    if (!Number.isFinite(add) || add <= 0 || add > 50000) {
      return { ok: false, error: '充值金额必须大于 0' };
    }
    const currentState = buildState();
    const base = currentState.prepay?.enabled ? currentState.prepay.estimatedBalanceUsd : 0;
    const nextBalance = Math.round((base + add) * 100) / 100;
    const ts = now();
    const todayYmd = formatLocalYmd(ts);
    const patch = {
      prepayEnabled: true,
      prepayBaselineBalanceUsd: nextBalance,
      prepayBaselineDate: todayYmd,
      prepayBaselineAt: ts,
      prepayLastTopupAmountUsd: add,
    };
    if (extendExpiryOneYear !== false) {
      const d = new Date(ts);
      const nextY = d.getFullYear() + 1;
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      patch.prepayExpiryDate = `${nextY}-${mm}-${dd}`;
    }
    prepayRealtimeLedger = [];
    notified.prepayTouchedSent = false;
    notified.prepayRiskTier = null;
    const config = configStore.update(patch);
    const state = persistAndNotifyUi();
    return { ok: true, addedUsd: add, newBalanceUsd: nextBalance, config, state, vault: vault.getSummary(), systemCred: { ...sysByok } };
  }

  function addByokKey(payload = {}) {
    const res = vault.addKey(payload);
    if (res.ok) persistAndNotifyUi();
    return { ...res, state: buildState(), systemCred: { ...sysByok } };
  }

  function selectByokKey(keyId) {
    const res = vault.selectKey(keyId);
    if (res.ok) persistAndNotifyUi();
    return { ...res, state: buildState(), systemCred: { ...sysByok } };
  }

  function renameByokKey(keyId, label) {
    const res = vault.renameKey(keyId, label);
    if (res.ok) persistAndNotifyUi();
    return { ...res, state: buildState(), systemCred: { ...sysByok } };
  }

  function deleteByokKey(keyId) {
    const res = vault.deleteKey(keyId);
    if (res.ok) persistAndNotifyUi();
    return { ...res, state: buildState(), systemCred: { ...sysByok } };
  }

  function importSystemByokKey(label = '') {
    refreshSystemByok();
    const res = vault.importSystemKey(label);
    if (res.ok) persistAndNotifyUi();
    return { ...res, state: buildState(), systemCred: { ...sysByok } };
  }

  async function testByokKey(keyId = '') {
    const res = await vault.testKey(keyId);
    persistAndNotifyUi();
    return { ...res, state: buildState(), systemCred: { ...sysByok } };
  }

  function readDeckState() {
    const state = buildState();
    const compact = {
      enabled: state.enabled,
      activeMode: state.activeMode,
      plan: state.plan,
      configured: state.configured,
      credentialsExist: state.credentialsExist,
      ultra: {
        available: state.ultra.available,
        gemini5hPct: state.ultra.gemini5hPct,
        geminiWkPct: state.ultra.geminiWkPct,
        gemini5hReset: state.ultra.gemini5hReset,
        geminiWkReset: state.ultra.geminiWkReset,
        minGeminiPct: state.ultra.minGeminiPct,
        source: state.ultra.source,
      },
      codex: state.codex,
      balanceAdvice: state.balanceAdvice,
      credits: state.credits,
      prepay: state.prepay,
      byok: state.byok,
      bq: {
        status: state.bq?.status || 'pending',
        table: state.bq?.table || '',
        latestUsageEnd: state.bq?.latestUsageEnd || '',
        dataLagHours: state.bq?.dataLagHours ?? null,
        queriedAt: state.bq?.queriedAt || 0,
        message: state.bq?.status === 'error' ? (state.bq?.message || '') : '',
      },
      switchState: state.switchState,
      configSummary: state.configSummary,
    };
    return { state: compact, sig: JSON.stringify(compact) };
  }

  function start() {
    persistAndNotifyUi();
    startupTimer = setTimeout(() => {
      if (disposed) return;
      if (shouldAutoPollCliQuota({ activeMode: getActiveMode(), hasUltraGroups: Boolean(ultraGroups) })) void pollCliQuota();
      void pollCodexQuota({ forceProbe: false });
      void refreshBigQuery();
    }, 3500);
    startupTimer.unref?.();

    cliPollTimer = setInterval(() => {
      if (disposed) return;
      if (shouldAutoPollCliQuota({ activeMode: getActiveMode(), hasUltraGroups: Boolean(ultraGroups) })) {
        void pollCliQuota();
      }
    }, CLI_QUOTA_POLL_MS);
    cliPollTimer.unref?.();

    codexPollTimer = setInterval(() => {
      if (!disposed) void pollCodexQuota({ forceProbe: false });
    }, CODEX_QUOTA_POLL_MS);
    codexPollTimer.unref?.();

    bqPollTimer = setInterval(() => {
      if (!disposed) void refreshBigQuery();
    }, BQ_POLL_MS);
    bqPollTimer.unref?.();
  }

  function dispose() {
    disposed = true;
    clearSwitchTimer();
    clearTimeout(startupTimer);
    clearInterval(cliPollTimer);
    clearInterval(codexPollTimer);
    clearInterval(bqPollTimer);
  }

  return {
    start,
    dispose,
    getState: buildState,
    getConfig: () => configStore.read(),
    updateConfig: (patch) => {
      const next = configStore.update(patch);
      persistAndNotifyUi();
      return next;
    },
    observeHostQuota,
    observeConversationUsage,
    pollCliQuota,
    pollCodexQuota,
    refreshBigQuery,
    handleAction,
    readDeckState,
    runDiagnostics,
    getByokPayload,
    addByokKey,
    selectByokKey,
    renameByokKey,
    deleteByokKey,
    importSystemByokKey,
    testByokKey,
    updatePrepayConfig,
    recordPrepayTopup,
  };
}
