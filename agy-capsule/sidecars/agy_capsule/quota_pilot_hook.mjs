import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_STATE_PATH,
  PILOT_DATA_DIR,
  atomicWriteJson,
  normalizePilotConfig,
  readJsonSafe,
} from './quota_pilot_config.mjs';
import { launchDetachedRelaunch, sendWindowsNotification } from './quota_pilot_switcher.mjs';

const HOOK_MEMO_PATH = join(PILOT_DATA_DIR, 'quota-pilot-hook-memo.json');
const QUOTA_ERROR_RE = /quota|rate.?limit|resource_exhausted|429|limit.?reached|exceeded/i;

export function isNativeGeminiModel(modelName) {
  const name = String(modelName || '').trim().toLowerCase();
  if (!name) return true; // Empty / unspecified -> let host default handle it.
  // First-party Google Gemini models and Vertex orchestrator all start with "gemini-".
  return name.startsWith('gemini-') || name === 'gemini';
}

function canFallbackToByok(cfg, state) {
  const keyId = String(state?.byok?.selectedKeyId || '').trim();
  if (cfg.autoFallbackToByok !== true || !keyId) return { ok: false };
  const prepay = state?.prepay;
  if (prepay?.enabled === true) {
    if (prepay.autoRechargeCritical || prepay.autoRechargeRisk || prepay.lowBalanceWarning) return { ok: false };
    if (!(Number(state?.credits?.monthlyRemainingUsd || 0) > 0 || Number(prepay.safeSpendableUsd || 0) > 0)) return { ok: false };
  }
  return { ok: true, keyId, keyLabel: String(state.byok.selectedKeyLabel || '') };
}

export function evaluateHookEvent(input = {}, {
  env = process.env,
  config = null,
  state = null,
  memo = null,
  now = Date.now(),
} = {}) {
  const cfg = normalizePilotConfig(config || {});
  const hookEvent = String(input?.hookEventName || '');
  const adcEnvOn = String(env?.AGY_ADC_AUTH || '').toLowerCase() === 'true';
  // Fail-closed carve-out ONLY for our stripped-ADC Ultra 3P thinking translator child process:
  // requires explicit marker AND zero ADC env vars so Vertex billing is never exposed.
  const isStrippedUltra3pTranslator = env?.AGY_ALTER_ULTRA_3P_TRANSLATOR === '1'
    && !adcEnvOn
    && !String(env?.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  const inVertex = !isStrippedUltra3pTranslator && (adcEnvOn || state?.activeMode === 'vertex');
  const inByok = !inVertex && state?.activeMode === 'byok';
  const nextMemo = { warned: { ...(memo?.warned || {}) }, lastAutoSwitchAt: Number(memo?.lastAutoSwitchAt || 0) };

  if (hookEvent === 'PreInvocation') {
    // 1. Hard guard: block non-Gemini 3rd-party models (Claude/GPT) in Vertex AI mode to prevent credit card billing.
    if (inVertex && cfg.blockThirdPartyInVertex) {
      const modelName = String(input?.modelName || '').trim();
      if (modelName && !isNativeGeminiModel(modelName)) {
        return {
          output: {
            injectSteps: [{
              errorMessage: {
                userMessage: `【赠金领航已拦截】当前处于 GCP Vertex AI 赠金模式，禁止调用第三方模型「${modelName}」（第三方模型不走 GCP 试用赠金，可能直接扣信用卡）。请改选 Google 原生 Gemini 模型（如 Gemini 4 Neon / Carbon / Hydrogen），或点击底栏胶囊切回订阅方案。`,
              },
            }],
            terminationBehavior: 'terminate',
          },
          memo: nextMemo,
          sideEffects: [],
        };
      }
    }

    // 2. Ultra 0-20% early warning (once per conversation + tier, invocationNum === 0 only; skip in Vertex or BYOK).
    if (!inVertex && !inByok && cfg.enabled && Number(input?.invocationNum) === 0) {
      const ultra = state?.ultra;
      const fresh = ultra?.available && ultra?.observedAt && (now - Number(ultra.observedAt) < 25 * 60 * 1000);
      if (fresh) {
        const modelLower = String(input?.modelName || '').toLowerCase();
        const groupKey = (modelLower.includes('claude') || modelLower.includes('gpt')) ? '3p' : 'gemini';
        const grp = (ultra.groups || []).find(g => g.key === groupKey) || (ultra.groups || [])[0];
        const p5 = grp?.fiveHour?.pct;
        const pw = grp?.weekly?.pct;
        const nums = [p5, pw].filter(v => typeof v === 'number');
        const minPct = nums.length ? Math.min(...nums) : null;
        if (typeof minPct === 'number' && minPct <= cfg.warnThresholdPct) {
          const tier = minPct <= 0 ? 0 : minPct <= 5 ? 5 : minPct <= 10 ? 10 : cfg.warnThresholdPct;
          const convId = String(input?.conversationId || 'global');
          const warnKey = `${convId}:${groupKey}`;
          const prevTier = nextMemo.warned[warnKey];
          if (prevTier === undefined || tier < prevTier) {
            nextMemo.warned[warnKey] = tier;
            // Prune memo to latest 64 entries.
            const keys = Object.keys(nextMemo.warned);
            if (keys.length > 64) {
              for (const k of keys.slice(0, keys.length - 64)) delete nextMemo.warned[k];
            }
            const label = groupKey === '3p' ? 'Claude/GPT' : 'Gemini';
            const planShort = state?.plan?.shortName || '订阅';
            const msg = tier === 0
              ? `[Quota Pilot] ${planShort} ${label} 额度已归零 (5h ${p5 ?? '--'}% / 周 ${pw ?? '--'}%)，请点击底栏胶囊优先切入 GCP Vertex AI 赠金模式。`
              : `[Quota Pilot] ${planShort} ${label} 剩余额度偏低 (${minPct}%：5h ${p5 ?? '--'}% / 周 ${pw ?? '--'}%)，建议通过底栏胶囊优先切入 GCP Vertex AI 赠金模式。`;
            return {
              output: {
                injectSteps: [{
                  systemMessage: {
                    systemMessage: msg,
                    metadata: { source: 'agy-capsule-alter-quota-pilot', tier },
                  },
                }],
              },
              memo: nextMemo,
              sideEffects: [],
            };
          }
        }
      }
    }
    return { output: {}, memo: nextMemo, sideEffects: [] };
  }

  if (hookEvent === 'Stop') {
    const sideEffects = [];
    const cooledDown = (now - nextMemo.lastAutoSwitchAt) > 60_000;
    if (!inByok && cfg.enabled && cfg.autoSwitchOnZero && input?.fullyIdle === true && cooledDown) {
      const errorHit = input?.terminationReason === 'ERROR' && QUOTA_ERROR_RE.test(String(input?.error || ''));
      const freshUltra = state?.ultra?.available && state?.ultra?.observedAt && (now - Number(state.ultra.observedAt) < 15 * 60 * 1000);
      const pct = freshUltra && typeof state.ultra.minGeminiPct === 'number' ? state.ultra.minGeminiPct : null;
      const zeroHit = pct !== null && pct <= 0;
      const creditsSafe = !state?.credits?.cashAlert && !state?.credits?.belowSafetyFloor;
      if (errorHit || (inVertex ? !creditsSafe : zeroHit)) {
        const delayMs = cfg.countdownSec * 1000;
        if (!inVertex && creditsSafe && cfg.credentialsPath && existsSync(cfg.credentialsPath)) {
          sideEffects.push({ type: 'autoSwitchVertex', credentialsPath: cfg.credentialsPath, delayMs });
        } else if (inVertex && pct !== null && pct > 0) {
          sideEffects.push({ type: 'autoSwitchUltra', delayMs });
        } else {
          const { ok, keyId, keyLabel } = canFallbackToByok(cfg, state);
          if (ok) sideEffects.push({ type: 'autoSwitchByok', keyId, keyLabel, delayMs });
        }
        if (sideEffects.length) nextMemo.lastAutoSwitchAt = now;
      }
    }
    return { output: { decision: 'allow' }, memo: nextMemo, sideEffects };
  }

  return { output: {}, memo: nextMemo, sideEffects: [] };
}

async function readStdin() {
  let buf = '';
  for await (const chunk of process.stdin) buf += chunk;
  return buf;
}

export async function runHookCli() {
  const raw = await readStdin();
  let input = {};
  try { input = raw.trim() ? JSON.parse(raw) : {}; } catch { input = {}; }

  const config = readJsonSafe(DEFAULT_CONFIG_PATH, {});
  const state = readJsonSafe(DEFAULT_STATE_PATH, null);
  const memo = readJsonSafe(HOOK_MEMO_PATH, {});
  const { output, memo: nextMemo, sideEffects } = evaluateHookEvent(input, { env: process.env, config, state, memo });

  try { atomicWriteJson(HOOK_MEMO_PATH, nextMemo); } catch {}
  for (const fx of sideEffects) {
    if (fx.type === 'autoSwitchVertex') {
      sendWindowsNotification('订阅额度归零 · 自动切入 Vertex 赠金', `${Math.round(fx.delayMs / 1000)} 秒后将自动无黑框重启并切入 GCP Vertex AI 模式。`);
      launchDetachedRelaunch({ mode: 'vertex', credentialsPath: fx.credentialsPath, delayMs: fx.delayMs });
    } else if (fx.type === 'autoSwitchByok') {
      sendWindowsNotification('Vertex 不可用 · 自动回退 Gemini API', `${Math.round(fx.delayMs / 1000)} 秒后将自动无黑框重启并回退至 Gemini Developer API（${fx.keyLabel || '默认密钥'}），继续消耗滚存赠金。`);
      launchDetachedRelaunch({ mode: 'byok', keyId: fx.keyId, delayMs: fx.delayMs });
    } else if (fx.type === 'autoSwitchUltra') {
      sendWindowsNotification('Vertex 赠金受限 · 自动切回订阅池', `${Math.round(fx.delayMs / 1000)} 秒后将自动无黑框重启并切回订阅方案。`);
      launchDetachedRelaunch({ mode: 'ultra', delayMs: fx.delayMs });
    }
  }
  process.stdout.write(JSON.stringify(output));
}

if (process.argv[1] && /quota_pilot_hook\.mjs$/i.test(process.argv[1])) {
  runHookCli().catch(() => {
    process.stdout.write('{}');
  });
}
