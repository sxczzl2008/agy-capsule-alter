import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildVertexGuidePrompt, createPilotConfigStore, DEFAULT_PILOT_CONFIG, normalizePilotConfig } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_config.mjs';
import {
  addMonthsYmd,
  classifyCreditPool,
  computeBqDataLagHours,
  computeCreditSummary,
  computePrepaySummary,
  estimateGeminiApiCostUsd,
  queryBigQueryBilling,
  resolvePlanMonthlyCreditUsd,
} from '../agy-capsule/sidecars/agy_capsule/quota_pilot_bq.mjs';
import {
  DEFAULT_SUBSCRIPTION_PLAN,
  createQuotaPilotBackend,
  detectActiveMode,
  normalizeSubscriptionPlan,
  parseAgyUsageJson,
  shouldAutoPollCliQuota,
} from '../agy-capsule/sidecars/agy_capsule/quota_pilot_backend.mjs';
import {
  buildCodexProbeArgs,
  computeDispatchBalanceAdvice,
  parseCodexRateLimitsRpc,
  readOverseerRateLimitsCache,
} from '../agy-capsule/sidecars/agy_capsule/quota_pilot_codex.mjs';
import {
  ANTIGRAVITY_BYOK_TARGET,
  createByokVault,
  fingerprintApiKey,
  maskApiKey,
} from '../agy-capsule/sidecars/agy_capsule/quota_pilot_byok_vault.mjs';
import { evaluateHookEvent, isNativeGeminiModel } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_hook.mjs';
import { QUOTA_PILOT_CSS, QUOTA_PILOT_HTML, renderQuotaPilotUi } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_ui.mjs';
import { QUOTA_PILOT_SIDEBAR_SCRIPT } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_sidebar.mjs';
import { buildRuntimeBundle, toView } from '../agy-capsule/sidecars/agy_capsule/deck_injector.mjs';
import { BYOK_UI_HTML, UI_HTML } from '../agy-capsule/sidecars/agy_capsule/server.mjs';

test('normalizePilotConfig clamps numbers, sanitizes dates, and keeps safe neutral defaults', () => {
  const def = normalizePilotConfig({});
  assert.equal(def.projectId, '');
  assert.equal(def.credentialsPath, '');
  assert.equal(def.datasetId, 'billing_export');
  assert.equal(def.blockThirdPartyInVertex, true);
  assert.equal(def.autoSwitchOnZero, false);
  assert.equal(def.autoFallbackToByok, true);
  assert.equal(DEFAULT_PILOT_CONFIG.monthlyLimitAuto, true);
  assert.equal(def.monthlyLimitAuto, true);
  assert.equal(normalizePilotConfig({ monthlyLimitAuto: false }).monthlyLimitAuto, false);
  assert.equal(def.includeFutureMonthlyInTarget, false);
  assert.equal(def.trialUrgencyDays, 14);
  assert.equal(def.monthlyUrgencyDays, 14);
  assert.equal(def.monthlyRolloverMonths, 12);
  assert.deepEqual(def.monthlyGrants, []);

  const clamped = normalizePilotConfig({
    projectId: 'my-proj\n\r',
    warnThresholdPct: 99,
    countdownSec: -3,
    trialUrgencyDays: 99,
    monthlyUrgencyDays: -1,
    monthlyRolloverMonths: 55,
    includeFutureMonthlyInTarget: 'true',
    monthlyGrants: [null, { grantDate: '2032-02-30' }, { label: 'a'.repeat(60), amountUsd: 12345 },
      ...Array(30).fill({ amountUsd: -5, expiryDate: '2032-02-29' })],
    trialExpiryDate: 'not-a-date',
    monthlyBaselineDate: '2026-12-10',
  });
  assert.equal(clamped.projectId, 'my-proj');
  assert.equal(clamped.warnThresholdPct, 50);
  assert.equal(clamped.countdownSec, 0);
  assert.equal(clamped.trialUrgencyDays, 90);
  assert.equal(clamped.monthlyUrgencyDays, 1);
  assert.equal(clamped.monthlyRolloverMonths, 36);
  assert.equal(clamped.includeFutureMonthlyInTarget, false);
  assert.equal(clamped.monthlyGrants.length, 24);
  assert.deepEqual(clamped.monthlyGrants[0], { label: 'a'.repeat(48), amountUsd: 10000, grantDate: '', expiryDate: '' });
  assert.deepEqual(clamped.monthlyGrants[1], { label: '', amountUsd: 0, grantDate: '', expiryDate: '2032-02-29' });
  assert.equal(clamped.trialExpiryDate, '');
  assert.equal(clamped.monthlyBaselineDate, '2026-12-10');
});

test('createPilotConfigStore persists atomically outside repo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-cfg-'));
  try {
    const store = createPilotConfigStore(join(dir, 'quota-pilot-config.json'));
    assert.equal(store.read().projectId, '');
    const saved = store.update({ projectId: 'demo-proj', safetyFloorUsd: 7.5, autoSwitchOnZero: true });
    assert.equal(saved.projectId, 'demo-proj');
    assert.equal(saved.safetyFloorUsd, 7.5);
    assert.equal(store.read().autoSwitchOnZero, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('resolvePlanMonthlyCreditUsd distinguishes detected tiers, name variants and unknown subscriptions', () => {
  for (const [id, name, amount] of [
    ['g1-ultra-lite-tier', 'Google AI Ultra', 40],
    ['g1-ultra-tier', 'Google AI Ultra 5X', 40],
    ['g1-ultra-tier', 'Google AI Ultra 20x', 100],
    ['g1-pro-tier', '', 10],
    ['g1-plus-tier', '', 0],
    ['standard-tier', '', 0],
    ['FREE', '', 0],
    ['', 'Ultra Lite', 40],
    ['', 'Ultra', 100],
    ['', 'Google AI PRO', 10],
    ['', 'Plus', 0],
    ['', 'Free', 0],
    ['', 'Professional', null],
    ['other', 'Other', null],
  ]) {
    assert.equal(resolvePlanMonthlyCreditUsd({ id, name, detected: true }), amount, id + ' ' + name);
  }
  assert.equal(resolvePlanMonthlyCreditUsd(), null);
  assert.equal(resolvePlanMonthlyCreditUsd({ id: 'g1-pro-tier', detected: false }), null);
  assert.equal(resolvePlanMonthlyCreditUsd({ name: 'Ultra' }), null);
});

test('monthly grants follow upgrades and downgrades without rewriting actual credit balances', () => {
  const cfg = normalizePilotConfig({
    monthlyLimitAuto: true, monthlyPoolLimitUsd: 27, monthlyBaselineRemainingUsd: 52,
    trialBaselineRemainingUsd: 20, trialExpiryDate: '2030-03-01', includeFutureMonthlyInTarget: true,
  });
  const now = new Date(2030, 0, 10).getTime();
  const bq = { monthlyCreditUsedUsd: 4, trialCreditUsedUsd: 3 };
  for (const [id, rate] of [['g1-pro-tier', 10], ['g1-ultra-lite-tier', 40], ['g1-ultra-tier', 100], ['standard-tier', 0]]) {
    const plan = normalizeSubscriptionPlan({ id });
    const credits = computeCreditSummary(cfg, bq, now, { plan });
    assert.equal(credits.monthlyLimitAuto, true);
    assert.equal(credits.monthlyLimitSource, 'plan');
    assert.equal(credits.planMonthlyCreditUsd, rate);
    assert.equal(credits.monthlyPoolLimitUsd, rate);
    assert.equal(credits.futureMonthlyUsd, 2 * rate);
    assert.equal(credits.totalRemainingUsd, 65);
    const custom = computeCreditSummary({ ...cfg, monthlyLimitAuto: false }, bq, now, { plan });
    assert.equal(custom.monthlyLimitAuto, false);
    assert.equal(custom.monthlyLimitSource, 'custom');
    assert.equal(custom.planMonthlyCreditUsd, rate);
    assert.equal(custom.monthlyPoolLimitUsd, 27);
    assert.equal(custom.futureMonthlyUsd, 54);
    assert.equal(custom.totalRemainingUsd, 65);
  }
  const legacy = computeCreditSummary(cfg, bq, now);
  assert.equal(legacy.monthlyLimitSource, 'config');
  assert.equal(legacy.monthlyPoolLimitUsd, 27);
  assert.equal(legacy.planMonthlyCreditUsd, null);
  for (const plan of [null, DEFAULT_SUBSCRIPTION_PLAN, { detected: true, id: 'unknown' }]) {
    const unknown = computeCreditSummary(cfg, bq, now, { plan });
    assert.equal(unknown.monthlyLimitSource, 'unknown');
    assert.equal(unknown.monthlyPoolLimitUsd, 0);
    assert.equal(unknown.futureMonthlyUsd, 0);
    assert.equal(unknown.totalRemainingUsd, 65);
  }
});

test('Vertex prompt includes only the trimmed plan label as personal context', () => {
  const prompt = buildVertexGuidePrompt('  Google AI Ultra 5x  ');
  assert.equal(prompt.split('\n').length, 3);
  assert.equal(prompt.match(/「Google AI Ultra 5x」/g).length, 2);
  assert.equal(buildVertexGuidePrompt('  '), buildVertexGuidePrompt());
  assert.equal(prompt.replaceAll('Google AI Ultra 5x', 'Google AI 订阅'), buildVertexGuidePrompt());
  assert.match(prompt, /Vertex AI 与 Gemini Developer API/);
  assert.match(prompt, /Vertex 模式拦截第三方模型/);
  assert.doesNotMatch(prompt, /@|[A-Z]:\\|\/Users\/|\.json\b|g1-\w+-tier|\b\d{6,}\b|private_key/i);
});

test('classifyCreditPool and computeCreditSummary compute burn rates, rollover, and alerts accurately', () => {
  assert.equal(classifyCreditPool('Google Developer Program premium benefit', 'CREDIT_TYPE_MONTHLY'), 'monthly');
  assert.equal(classifyCreditPool('GCP Free Credit', 'FREE_TRIAL'), 'trial');
  assert.equal(classifyCreditPool('50% promotional discount for Gemini 4 SKUs', 'DISCOUNT'), 'discount');
  assert.equal(classifyCreditPool('monthly promotional discount', ' discount '), 'discount');
  assert.equal(classifyCreditPool('Other Promo'), 'other');

  const cfg = normalizePilotConfig({
    monthlyPoolLimitUsd: 40,
    monthlyBaselineRemainingUsd: 18.64,
    monthlyBaselineDate: '2026-12-10',
    trialPoolLimitUsd: 300,
    trialBaselineRemainingUsd: 300,
    trialExpiryDate: '2027-02-10',
    includeFutureMonthlyInTarget: true,
    safetyFloorUsd: 5,
  });
  const nowDec10 = new Date(2026, 11, 10, 12).getTime();
  const sum = computeCreditSummary(cfg, { monthlyCreditUsedUsd: 3.64, trialCreditUsedUsd: 10, netCashCostUsd: 0 }, nowDec10);
  assert.equal(sum.monthRolled, false);
  assert.equal(sum.monthlyRemainingUsd, 15);
  assert.equal(sum.trialRemainingUsd, 290);
  assert.equal(sum.totalRemainingUsd, 305);
  assert.equal(sum.trialDaysLeft, 62);
  assert.equal(sum.futureMonthlyUsd, 80); // Jan + Feb
  assert.equal(sum.combinedDailyTargetUsd, Math.round(((15 + 290 + 80) / 62) * 100) / 100);
  assert.equal(sum.cashAlert, false);
  assert.equal(sum.belowSafetyFloor, false);

  // Calendar boundaries never reset the calibrated balance.
  const nowJan05 = Date.UTC(2027, 0, 5, 5, 0, 0);
  const rolled = computeCreditSummary(cfg, { monthlyCreditUsedUsd: 5, trialCreditUsedUsd: 0, netCashCostUsd: 0.25 }, nowJan05);
  assert.equal(rolled.monthRolled, false);
  assert.equal(rolled.monthlyRemainingUsd, 13.64);
  assert.equal(rolled.monthlyLagWarning, false);
  assert.equal(rolled.monthlyDaysLeft, null);
  assert.equal(rolled.monthlyDailyTargetUsd, null);
  assert.equal(rolled.cashAlert, true);
});

test('trial-only targets and urgency follow local dates, custom thresholds and pool sizes', () => {
  const now = new Date(2031, 0, 31, 23).getTime();
  const summary = patch => computeCreditSummary(normalizePilotConfig({
    trialPoolLimitUsd: 120, trialBaselineRemainingUsd: 104, trialExpiryDate: '2031-02-10',
    ...patch,
  }), { trialCreditUsedUsd: 3 }, now);
  for (const monthlyPoolLimitUsd of [10, 100]) {
    for (const trialUrgencyDays of [20, 7]) {
      const c = summary({ monthlyPoolLimitUsd, monthlyBaselineRemainingUsd: monthlyPoolLimitUsd, trialUrgencyDays });
      assert.equal(c.primaryPool, 'trial');
      assert.equal(c.trialDaysLeft, 10);
      assert.equal(c.trialDailyTargetUsd, 10.1);
      assert.equal(c.combinedDailyTargetUsd, c.trialDailyTargetUsd);
      assert.equal(c.trialUrgencyWarning, trialUrgencyDays === 20);
      assert.equal(c.futureMonthlyUsd, 0);
      assert.equal(c.monthlyLagWarning, false);
      assert.equal(c.monthlyExpiryDaysLeft, null);
      assert.equal(c.monthlyExpiryWarning, false);
      assert.equal(c.totalRemainingUsd, c.trialRemainingUsd + c.monthlyRemainingUsd);
    }
    const optIn = summary({ monthlyPoolLimitUsd, includeFutureMonthlyInTarget: true });
    assert.equal(optIn.futureMonthlyUsd, monthlyPoolLimitUsd);
    assert.equal(optIn.trialDailyTargetUsd, 10.1);
    assert.equal(optIn.combinedDailyTargetUsd, (optIn.totalRemainingUsd + monthlyPoolLimitUsd) / 10);
  }
  const disabled = { trialPoolLimitUsd: 0, trialBaselineRemainingUsd: 0 };
  assert.equal(summary(disabled).primaryPool, 'monthly');
  assert.equal(summary(disabled).trialDailyTargetUsd, 0);
  assert.equal(summary(disabled).trialUrgencyWarning, false);
  assert.equal(summary({ ...disabled, monthlyBaselineRemainingUsd: 0 }).primaryPool, 'none');
  assert.equal(summary({ trialBaselineRemainingUsd: 8, safetyFloorUsd: 5 }).trialUrgencyWarning, false);
  assert.equal(summary({ trialExpiryDate: '2031-01-30' }).trialDaysLeft, 1);
  const noDate = summary({ trialExpiryDate: '', includeFutureMonthlyInTarget: true });
  assert.equal(noDate.trialDailyTargetUsd, null);
  assert.equal(noDate.combinedDailyTargetUsd, null);
  assert.equal(noDate.trialUrgencyWarning, false);
});

test('rolling expiry clamps UTC month ends, honors overrides and prefers funded batches with dates', () => {
  assert.equal(addMonthsYmd('2032-02-29', 12), '2033-02-28');
  assert.equal(addMonthsYmd('2031-12-31', 2), '2032-02-29');
  assert.equal(addMonthsYmd('2031-02-29', 1), '');
  const now = new Date(2032, 1, 20, 12).getTime();
  const summary = patch => computeCreditSummary(normalizePilotConfig({
    monthlyGrantDate: '2031-11-30', monthlyRolloverMonths: 3, monthlyUrgencyDays: 9, ...patch,
  }), null, now);
  assert.equal(summary().monthlyGrantExpiryDate, '2032-02-29');
  assert.equal(summary().monthlyExpiryDaysLeft, 9);
  assert.equal(summary().monthlyExpiryWarning, true);
  assert.equal(summary({ monthlyUrgencyDays: 8 }).monthlyExpiryWarning, false);
  assert.equal(summary({ monthlyBaselineRemainingUsd: 0 }).monthlyExpiryWarning, false);
  const override = { monthlyGrantExpiryDate: '2032-02-19' };
  assert.equal(summary(override).monthlyExpiryDaysLeft, 0);
  const batches = [
    { expiryDate: '2032-02-21' },
    { amountUsd: 12, expiryDate: '2032-04-01' },
    { amountUsd: 5, grantDate: '2031-11-24' },
    { amountUsd: 20 },
  ];
  assert.equal(summary({ ...override, monthlyGrants: batches }).monthlyGrantExpiryDate, '2032-02-24');
  assert.equal(summary({ monthlyGrants: batches.map(g => ({ ...g, amountUsd: 0 })) }).monthlyGrantExpiryDate, '2032-02-21');
});

test('queryBigQueryBilling handles awaiting_table and ok credit aggregation via REST mock', async () => {
  const cfg = normalizePilotConfig({ projectId: 'demo-proj', datasetId: 'billing_export', credentialsPath: 'mock.json', monthlyBaselineDate: '2026-12-10' });
  const getAccessToken = async () => ({ token: 'tok', meta: { projectId: 'demo-proj' } });

  const emptyRes = await queryBigQueryBilling(cfg, {
    getAccessToken,
    fetchImpl: async () => new Response(JSON.stringify({ tables: [] }), { status: 200 }),
  });
  assert.equal(emptyRes.status, 'awaiting_table');

  let calls = 0;
  const okRes = await queryBigQueryBilling(cfg, {
    getAccessToken,
    fetchImpl: async (url, init) => {
      calls += 1;
      if (url.includes('/tables')) {
        return new Response(JSON.stringify({ tables: [{ tableReference: { tableId: 'gcp_billing_export_v1_ABCDEF_123456' } }] }), { status: 200 });
      }
      const { query } = JSON.parse(init.body);
      assert.match(query, /WHERE DATE\(usage_start_time\) >= DATE\('2026-12-10'\)/);
      if (calls === 2) {
        return new Response(JSON.stringify({ rows: [{ f: [{ v: '20' }, { v: '-20' }, { v: '2027-01-10T10:00:00Z' }, { v: '5' }] }] }), { status: 200 });
      }
      return new Response(JSON.stringify({
        rows: [
          { f: [{ v: 'Google Developer Program premium benefit' }, { v: 'CREDIT_TYPE_MONTHLY' }, { v: '202612' }, { v: '-8.5' }] },
          { f: [{ v: 'Monthly' }, { v: 'PROMOTION' }, { v: '202701' }, { v: '-2.5' }] },
          { f: [{ v: '50% promotional discount for Gemini 4 SKUs' }, { v: 'DISCOUNT' }, { v: '202701' }, { v: '-3' }] },
          { f: [{ v: 'Other' }, { v: 'OTHER' }, { v: '202612' }, { v: '-2' }] },
          { f: [{ v: 'GCP Free Credit' }, { v: 'PROMOTION' }, { v: '' }, { v: '-4.0' }] },
        ],
      }), { status: 200 });
    },
  });
  assert.equal(okRes.status, 'ok');
  assert.equal(okRes.grossCostUsd, 20);
  assert.equal(okRes.netCashCostUsd, 0);
  assert.equal(okRes.monthlyCreditUsedUsd, 11);
  assert.equal(okRes.discountCreditUsedUsd, 3);
  assert.equal(okRes.otherCreditUsedUsd, 2);
  assert.equal(okRes.trialCreditUsedUsd, 4);
  const c = computeCreditSummary({ ...cfg, monthlyBaselineRemainingUsd: 17 }, okRes, new Date(2027, 0, 12).getTime());
  assert.equal(c.monthlyRemainingUsd, 6);
  assert.equal(c.trialRemainingUsd, cfg.trialBaselineRemainingUsd - 4);
});

test('parseAgyUsageJson extracts Gemini and 3p 5h/weekly buckets', () => {
  const sample = JSON.stringify({
    status: 'SUCCESS',
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Gemini Models',
            buckets: [
              { id: 'gemini-weekly', window: 'weekly', remaining_fraction: 0.7875, reset_time: '2026-12-12T23:44:56Z' },
              { id: 'gemini-5h', window: '5h', remaining_fraction: 0.142, reset_time: '2026-12-10T06:06:57Z' },
            ],
          },
          {
            name: 'Claude and GPT models',
            buckets: [
              { id: '3p-weekly', window: 'weekly', remaining_fraction: 1 },
              { id: '3p-5h', window: '5h', remaining_fraction: 1 },
            ],
          },
        ],
      },
    },
  });
  const parsed = parseAgyUsageJson(sample);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].key, 'gemini');
  assert.equal(parsed[0].fiveHour.pct, 14);
  assert.equal(parsed[0].weekly.pct, 79);
  assert.equal(parsed[1].key, '3p');
  assert.equal(detectActiveMode({ AGY_ADC_AUTH: 'true' }, false), 'vertex');
  assert.equal(detectActiveMode({}, false), 'ultra');
});

test('PreInvocation hook blocks third-party models in Vertex mode and allows native Gemini models', () => {
  assert.equal(isNativeGeminiModel('gemini-4-neon-xhigh'), true);
  assert.equal(isNativeGeminiModel('gemini-5-pro'), true);
  assert.equal(isNativeGeminiModel('gemini-pro-orchestrator'), true);
  assert.equal(isNativeGeminiModel('claude-opus-5-5-high'), false);
  assert.equal(isNativeGeminiModel('gpt-6.2-sol'), false);

  const blocked = evaluateHookEvent(
    { hookEventName: 'PreInvocation', modelName: 'claude-opus-5-5-high', invocationNum: 0 },
    { env: { AGY_ADC_AUTH: 'true' }, config: { blockThirdPartyInVertex: true } },
  );
  assert.equal(blocked.output.terminationBehavior, 'terminate');
  assert.match(blocked.output.injectSteps[0].errorMessage.userMessage, /claude-opus-5-5-high/);
  const translator = { AGY_ALTER_ULTRA_3P_TRANSLATOR: '1' };
  const invoke = env => evaluateHookEvent(
    { hookEventName: 'PreInvocation', modelName: 'gpt-example' },
    { env, state: { activeMode: 'vertex' }, config: { enabled: false } },
  ).output;
  assert.equal(invoke({}).terminationBehavior, 'terminate');
  assert.equal(invoke({ ...translator, AGY_ADC_AUTH: 'true' }).terminationBehavior, 'terminate');
  assert.equal(invoke({ ...translator, GOOGLE_APPLICATION_CREDENTIALS: 'fixture.json' }).terminationBehavior, 'terminate');
  assert.deepEqual(invoke(translator), {});

  const allowed = evaluateHookEvent(
    { hookEventName: 'PreInvocation', modelName: 'gemini-4-neon-xhigh', invocationNum: 0 },
    { env: { AGY_ADC_AUTH: 'true' }, config: { blockThirdPartyInVertex: true } },
  );
  assert.deepEqual(allowed.output, {});
});

test('PreInvocation hook emits deduplicated Ultra warning once per tier and Stop hook triggers auto-switch only at safe idle zero', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-sa-'));
  const fakeSa = join(dir, 'sa.json');
  writeFileSync(fakeSa, '{}');
  try {
    const now = Date.now();
    const lowState = {
      activeMode: 'ultra',
      ultra: {
        available: true,
        observedAt: now - 10_000,
        minGeminiPct: 12,
        groups: [{ key: 'gemini', fiveHour: { pct: 12 }, weekly: { pct: 70 } }],
      },
      credits: { cashAlert: false, belowSafetyFloor: false },
    };
    const r1 = evaluateHookEvent(
      { hookEventName: 'PreInvocation', modelName: 'gemini-4-neon', invocationNum: 0, conversationId: 'conv-1' },
      { env: {}, config: { warnThresholdPct: 20 }, state: lowState, memo: {}, now },
    );
    assert.equal(r1.output.injectSteps.length, 1);
    assert.match(r1.output.injectSteps[0].systemMessage.systemMessage, /优先切入 GCP Vertex AI/);
    const r2 = evaluateHookEvent(
      { hookEventName: 'PreInvocation', modelName: 'gemini-4-neon', invocationNum: 0, conversationId: 'conv-1' },
      { env: {}, config: { warnThresholdPct: 20 }, state: lowState, memo: r1.memo, now },
    );
    assert.deepEqual(r2.output, {});

    const zeroState = {
      ...lowState,
      ultra: { ...lowState.ultra, minGeminiPct: 0, groups: [{ key: 'gemini', fiveHour: { pct: 0 }, weekly: { pct: 70 } }] },
    };
    const notIdle = evaluateHookEvent(
      { hookEventName: 'Stop', fullyIdle: false, terminationReason: 'ERROR', error: 'quota exceeded' },
      { env: {}, config: { autoSwitchOnZero: true, credentialsPath: fakeSa }, state: zeroState, memo: {}, now },
    );
    assert.equal(notIdle.sideEffects.length, 0);

    const idleZero = evaluateHookEvent(
      { hookEventName: 'Stop', fullyIdle: true, terminationReason: 'ERROR', error: '429 quota exceeded' },
      { env: {}, config: { autoSwitchOnZero: true, credentialsPath: fakeSa, countdownSec: 5 }, state: zeroState, memo: {}, now },
    );
    assert.equal(idleZero.output.decision, 'allow');
    assert.equal(idleZero.sideEffects.length, 1);
    assert.equal(idleZero.sideEffects[0].type, 'autoSwitchVertex');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Stop prioritizes Vertex, returns to fresh Ultra and gates every BYOK fallback on wallet safety', () => {
  const now = Date.now();
  const ultra = { available: true, observedAt: now - 1000, minGeminiPct: 0 };
  const byok = { selectedKeyId: ' fixture ', selectedKeyLabel: 'demo' };
  const prepay = { enabled: true, safeSpendableUsd: 2 };
  const stop = ({ state, config, input, memo } = {}) => evaluateHookEvent(
    { hookEventName: 'Stop', fullyIdle: true, ...input },
    { env: {}, now, memo, config: { autoSwitchOnZero: true, countdownSec: 3, ...config },
      state: { activeMode: 'ultra', ultra, byok, prepay, ...state } },
  );
  const config = { credentialsPath: process.execPath };
  const fallback = [{ type: 'autoSwitchByok', keyId: 'fixture', keyLabel: 'demo', delayMs: 3000 }];
  const recovered = { ...ultra, minGeminiPct: 1 };
  const error = { terminationReason: 'ERROR', error: '429 quota exceeded' };
  const vertex = { activeMode: 'vertex' };
  assert.deepEqual(stop({ config }).sideEffects, [{ type: 'autoSwitchVertex', credentialsPath: process.execPath, delayMs: 3000 }]);
  assert.deepEqual(stop().sideEffects, fallback);
  assert.deepEqual(stop({ state: { ultra: recovered } }).sideEffects, []);
  assert.deepEqual(stop({ state: { ultra: recovered }, input: error }).sideEffects, fallback);
  assert.deepEqual(stop({ state: vertex }).sideEffects, []);
  assert.deepEqual(stop({ state: vertex, input: error }).sideEffects, fallback);
  for (const credits of [{ cashAlert: true }, { belowSafetyFloor: true }]) {
    assert.deepEqual(stop({ config, state: { credits } }).sideEffects, fallback);
    assert.deepEqual(stop({ state: { ...vertex, credits } }).sideEffects, fallback);
    assert.deepEqual(stop({ state: { ...vertex, credits, ultra: recovered } }).sideEffects, [{ type: 'autoSwitchUltra', delayMs: 3000 }]);
    assert.deepEqual(stop({ state: { ...vertex, credits, ultra: { ...recovered, observedAt: now - 16 * 60_000 } } }).sideEffects, fallback);
  }
  for (const activeMode of ['ultra', 'vertex']) {
    const state = { activeMode, credits: { cashAlert: true, monthlyRemainingUsd: 10 } };
    for (const flag of ['autoRechargeRisk', 'autoRechargeCritical', 'lowBalanceWarning']) {
      const blocked = stop({ state: { ...state, prepay: { ...prepay, [flag]: true } } });
      assert.deepEqual(blocked.sideEffects, []);
      assert.equal(blocked.memo.lastAutoSwitchAt, 0);
    }
    for (const config of [{ autoFallbackToByok: false }, { autoSwitchOnZero: false }, { enabled: false }]) {
      assert.deepEqual(stop({ state, config }).sideEffects, []);
    }
    assert.deepEqual(stop({ state: { ...state, byok: { selectedKeyId: '  ' } } }).sideEffects, []);
    assert.deepEqual(stop({ state, input: { fullyIdle: false } }).sideEffects, []);
    assert.deepEqual(stop({ state, memo: stop().memo }).sideEffects, []);
  }
  const empty = { enabled: true, safeSpendableUsd: 0 };
  assert.deepEqual(stop({ state: { prepay: empty } }).sideEffects, []);
  assert.deepEqual(stop({ state: { prepay: empty, credits: { monthlyRemainingUsd: 1 } } }).sideEffects, fallback);
  assert.deepEqual(stop({ state: { prepay: { enabled: false } } }).sideEffects, fallback);
  assert.deepEqual(stop({ state: { activeMode: 'byok' }, input: error }).sideEffects, []);
  for (const balance of [10, 15, 15.01]) {
    const wallet = computePrepaySummary(normalizePilotConfig({
      prepayEnabled: true, prepayAutoRechargeEnabled: true, prepayBaselineBalanceUsd: balance,
    }), {});
    assert.equal(wallet.autoRechargeGuardLineUsd, 15);
    assert.deepEqual(stop({ state: { prepay: wallet } }).sideEffects, balance > 15 ? fallback : []);
  }
});

test('backend exposes lifecycle settings and deduplicates each expiry alert per local day', t => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-expiry-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const messages = [];
  let day = 20;
  const backend = createQuotaPilotBackend({
    configPath: join(dir, 'cfg.json'), statePath: join(dir, 'state.json'), vaultPath: join(dir, 'vault.json'),
    env: {}, bootSystemByok: { present: false }, now: () => new Date(2032, 1, day, 0, 1).getTime(),
    notifyImpl: (...args) => messages.push(args),
  });
  t.after(() => backend.dispose());
  backend.updateConfig({
    trialBaselineRemainingUsd: 21, trialExpiryDate: '2032-02-27', trialUrgencyDays: 7,
    monthlyRolloverMonths: 2, monthlyGrantDate: '2031-12-31', monthlyBaselineRemainingUsd: 8,
    autoFallbackToByok: false,
  });
  const { configSummary, activeMode, credits } = backend.getState();
  assert.equal(activeMode, 'ultra');
  assert.equal(credits.totalRemainingUsd, 29);
  assert.equal(configSummary.trialUrgencyDays, 7);
  assert.equal(configSummary.monthlyRolloverMonths, 2);
  assert.equal(configSummary.autoFallbackToByok, false);
  assert.equal(configSummary.includeFutureMonthlyInTarget, false);
  assert.equal(configSummary.blockThirdPartyInVertex, true);
  assert.equal(configSummary.prepayEnabled, false);
  backend.observeHostQuota([]);
  backend.observeHostQuota([]);
  assert.deepEqual(messages.map(m => m[0]), ['试用赠金到期临近提醒', '月度滚存赠金临期提醒']);
  assert.match(messages[0][1], /2032-02-27.*7 天.*\$21\.00.*\$3\.00.*Vertex AI/);
  assert.match(messages[1][1], /2032-02-29.*9 天.*\$8\.00/);
  day++;
  backend.observeHostQuota([]);
  assert.equal(messages.length, 4);
  day = 29;
  backend.updateConfig({ trialExpiryDate: '', monthlyGrantDate: '' });
  backend.observeHostQuota([]);
  assert.equal(messages.length, 4);
});

test('runtime bundle, sidebar HTML, and isolated /byok vault page parse cleanly without mixing thinking translation', () => {
  const { code } = buildRuntimeBundle(123456);
  assert.match(code, /grpPilot/);
  assert.match(code, /applyPilotState/);
  assert.match(code, /ackPilotAction/);
  assert.match(code, /btnByok/);
  // Verify generated runtime bundle parses as valid JavaScript!
  assert.doesNotThrow(() => new Function(code));
  assert.match(UI_HTML, /qp-stats-card/);
  assert.match(UI_HTML, /qp-settings-card/);
  assert.match(UI_HTML, /qp-btn-byok-vault/);
  assert.match(UI_HTML, /\/api\/quota-pilot\/state/);

  // Verify standalone /byok page has valid inline JS and zero thinking-translation controls.
  assert.match(BYOK_UI_HTML, /Gemini API 密钥保险箱/);
  assert.match(BYOK_UI_HTML, /\/api\/quota-pilot\/byok\/add/);
  assert.doesNotMatch(BYOK_UI_HTML, /alt-tr-oai-key|alt-tr-card|thinkingOpenAi/);
  const scriptMatch = BYOK_UI_HTML.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1]);
  assert.doesNotThrow(() => new Function(scriptMatch[1]));
});

test('BYOK vault encrypts keys, deduplicates by fingerprint, tests via header (never URL), and bridges system credentials', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-byok-'));
  let mockSystemSecret = null;
  const mockCredBridge = {
    readStatus: () => (mockSystemSecret
      ? { present: true, mask: maskApiKey(mockSystemSecret), fingerprint: fingerprintApiKey(mockSystemSecret), target: ANTIGRAVITY_BYOK_TARGET }
      : { present: false, mask: '', fingerprint: '', target: ANTIGRAVITY_BYOK_TARGET }),
    readSecret: () => mockSystemSecret,
    writeSecret: (secret) => {
      mockSystemSecret = secret;
      return { ok: true, target: ANTIGRAVITY_BYOK_TARGET, mask: maskApiKey(secret), fingerprint: fingerprintApiKey(secret) };
    },
    deleteSecret: () => {
      const existed = Boolean(mockSystemSecret);
      mockSystemSecret = null;
      return { ok: true, existed, target: ANTIGRAVITY_BYOK_TARGET };
    },
  };
  const protectFn = (s) => `mock-enc:${Buffer.from(s, 'utf8').toString('base64')}`;
  const unprotectFn = (c) => Buffer.from(c.replace(/^mock-enc:/, ''), 'base64').toString('utf8');

  let seenUrl = '';
  let seenHeaderKey = '';
  const fetchImpl = async (url, init) => {
    seenUrl = String(url);
    seenHeaderKey = String(init?.headers?.['x-goog-api-key'] || '');
    if (seenHeaderKey.includes('INVALID')) {
      return new Response(JSON.stringify({ error: { message: 'API key not valid.' } }), { status: 400 });
    }
    return new Response(JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash' }, { name: 'models/gemini-2.5-pro' }] }), { status: 200 });
  };

  try {
    const vault = createByokVault({
      vaultPath: join(dir, 'gemini-byok-vault.json'),
      protectFn,
      unprotectFn,
      credBridge: mockCredBridge,
      fetchImpl,
    });

    const added = vault.addKey({ label: '主力 Key', apiKey: 'AIzaSyMOCK_PRIMARY_KEY_11112222' });
    assert.equal(added.ok, true);
    assert.equal(added.deduplicated, false);
    assert.equal(added.key.mask, 'AIza…2222');
    assert.equal('cipher' in added.key, false);

    // Same key deduplicates cleanly
    const dup = vault.addKey({ label: '主力 AI Studio', apiKey: 'AIzaSyMOCK_PRIMARY_KEY_11112222' });
    assert.equal(dup.ok, true);
    assert.equal(dup.deduplicated, true);
    assert.equal(dup.vault.keys.length, 1);
    assert.equal(dup.key.label, '主力 AI Studio');

    // Test connectivity uses x-goog-api-key header, never URL query string
    const tested = await vault.testKey(added.key.id);
    assert.equal(tested.ok, true);
    assert.equal(seenHeaderKey, 'AIzaSyMOCK_PRIMARY_KEY_11112222');
    assert.ok(!seenUrl.includes('AIzaSyMOCK_PRIMARY_KEY_11112222'));
    assert.match(tested.message, /gemini-2\.5-flash/);

    // Inject and clear system credential
    const inj = vault.injectKeyToSystem(added.key.id);
    assert.equal(inj.ok, true);
    assert.equal(mockSystemSecret, 'AIzaSyMOCK_PRIMARY_KEY_11112222');
    const clr = vault.clearSystemKey();
    assert.equal(clr.ok, true);
    assert.equal(clr.existed, true);
    assert.equal(mockSystemSecret, null);

    // Import an external system key into vault
    mockSystemSecret = 'AIzaSyMOCK_EXTERNAL_KEY_99998888';
    const imported = vault.importSystemKey('外部导入');
    assert.equal(imported.ok, true);
    assert.equal(imported.vault.keys.length, 2);
    assert.equal(imported.key.mask, 'AIza…8888');

    // Rename & delete
    const ren = vault.renameKey(imported.key.id, '备用号');
    assert.equal(ren.ok, true);
    assert.equal(ren.vault.keys.find(k => k.id === imported.key.id).label, '备用号');
    const del = vault.deleteKey(imported.key.id);
    assert.equal(del.ok, true);
    assert.equal(del.vault.keys.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('3-way backend detects BYOK at boot, switches without passing plaintext key, and skips Ultra warnings in BYOK hook', async () => {
  assert.equal(detectActiveMode({ AGY_ADC_AUTH: 'true' }, false, true), 'vertex');
  assert.equal(detectActiveMode({}, false, true), 'byok');
  assert.equal(detectActiveMode({}, false, false), 'ultra');

  const dir = mkdtempSync(join(tmpdir(), 'qp-3way-'));
  const protectFn = (s) => `mock-enc:${Buffer.from(s, 'utf8').toString('base64')}`;
  const unprotectFn = (c) => Buffer.from(c.replace(/^mock-enc:/, ''), 'base64').toString('utf8');
  const relaunchCalls = [];
  const vault = createByokVault({
    vaultPath: join(dir, 'vault.json'),
    protectFn,
    unprotectFn,
    credBridge: {
      readStatus: () => ({ present: false, mask: '', fingerprint: '', target: ANTIGRAVITY_BYOK_TARGET }),
      readSecret: () => null,
      writeSecret: () => ({ ok: true }),
      deleteSecret: () => ({ ok: true, existed: false }),
    },
  });

  try {
    const backend = createQuotaPilotBackend({
      configPath: join(dir, 'cfg.json'),
      statePath: join(dir, 'state.json'),
      byokVault: vault,
      bootSystemByok: { present: false, mask: '', fingerprint: '' },
      env: {},
      relaunchImpl: (opts) => {
        relaunchCalls.push(opts);
        return { ok: true, mode: opts.mode };
      },
    });
    backend.updateConfig({ countdownSec: 0 });
    assert.equal(backend.getState().activeMode, 'ultra');

    // Adding a key mid-session must NOT flip activeMode away from ultra
    const added = backend.addByokKey({ label: '主力 API', apiKey: 'AIzaSyTHREEWAY_TEST_KEY_55556666' });
    assert.equal(added.ok, true);
    assert.equal(backend.getState().activeMode, 'ultra');
    assert.equal(backend.getState().byok.keyCount, 1);

    // Switching to BYOK passes only keyId + vaultPath (zero plaintext secret)
    const sw = await backend.handleAction({ type: 'switch', mode: 'byok', immediate: true });
    assert.equal(sw.ok, true);
    assert.equal(relaunchCalls.length, 1);
    assert.equal(relaunchCalls[0].mode, 'byok');
    assert.equal(relaunchCalls[0].keyId, added.key.id);
    assert.equal(JSON.stringify(relaunchCalls[0]).includes('AIzaSyTHREEWAY_TEST_KEY_55556666'), false);

    // Hook in BYOK mode does not fire Ultra low-quota warning or Vertex auto-switch
    const byokHookState = {
      activeMode: 'byok',
      ultra: { available: true, observedAt: Date.now(), minGeminiPct: 0, groups: [{ key: 'gemini', fiveHour: { pct: 0 }, weekly: { pct: 0 } }] },
      credits: { cashAlert: false, belowSafetyFloor: false },
    };
    const pre = evaluateHookEvent(
      { hookEventName: 'PreInvocation', modelName: 'gemini-4-neon', invocationNum: 0 },
      { env: {}, config: { warnThresholdPct: 20 }, state: byokHookState, memo: {} },
    );
    assert.deepEqual(pre.output, {});
    const stp = evaluateHookEvent(
      { hookEventName: 'Stop', fullyIdle: true, terminationReason: 'ERROR', error: '429 quota exceeded' },
      { env: {}, config: { autoSwitchOnZero: true }, state: byokHookState, memo: {} },
    );
    assert.equal(stp.sideEffects.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Pool 4 prepay wallet stays isolated from free credits, accounts for auto-recharge + lag buffer, and avoids false Vertex cash lockout', () => {
  const cfg = normalizePilotConfig({
    monthlyPoolLimitUsd: 40,
    monthlyBaselineRemainingUsd: 18.64,
    monthlyBaselineDate: '2026-12-10',
    trialPoolLimitUsd: 300,
    trialBaselineRemainingUsd: 300,
    trialExpiryDate: '2027-02-10',
    safetyFloorUsd: 5,
    prepayEnabled: true,
    prepayBaselineBalanceUsd: 28.49,
    prepayBaselineDate: '2026-12-10',
    prepayBaselineAt: Date.UTC(2026, 11, 10, 8, 0, 0),
    prepayLastTopupAmountUsd: 50,
    prepayExpiryDate: '2027-11-16',
    prepayAutoRechargeEnabled: true,
    prepayAutoRechargeThresholdUsd: 10,
    prepayAutoRechargeAmountUsd: 50,
    prepayLagBufferUsd: 5,
  });

  const nowTs = Date.UTC(2026, 11, 10, 14, 0, 0); // 6h later
  // Case 1: Gemini API incurred $4 net cash spend (no Vertex cash spend) -> Vertex cashAlert stays FALSE, Mode A prepay watch fires!
  const bqGeminiOnly = {
    status: 'ok',
    grossCostUsd: 24,
    netCashCostUsd: 4,
    vertexNetCashCostUsd: 0,
    geminiApiNetCashCostUsd: 4,
    prepayCashSinceBaselineUsd: 4,
    monthlyCreditUsedUsd: 18.64,
    trialCreditUsedUsd: 0,
    latestUsageEnd: '2026-12-10T09:00:00Z', // 5h lag
    queriedAt: nowTs - 60_000,
  };
  const credits = computeCreditSummary(cfg, bqGeminiOnly, nowTs);
  assert.equal(credits.vertexCashAlert, false);
  assert.equal(credits.cashAlert, false);
  assert.equal(credits.monthlyRemainingUsd, 0);
  assert.equal(credits.totalRemainingUsd, 300);

  // Realtime ledger: 1 stale entry before latestUsageEnd (ignored), 1 fresh entry ($10.00) after latestUsageEnd
  const ledger = [
    { ts: Date.UTC(2026, 11, 10, 8, 30, 0), usd: 9.99 },
    { ts: Date.UTC(2026, 11, 10, 12, 0, 0), usd: 10.0 },
  ];
  const prepay = computePrepaySummary(cfg, credits, bqGeminiOnly, ledger, { activeMode: 'byok', nowTs });
  // Balance = 28.49 - 4.00 (BQ) - 10.00 (fresh realtime) = 14.49 <= 15 (threshold 10 + lag buffer 5)!
  assert.equal(prepay.bqCashSpentUsd, 4);
  assert.equal(prepay.realtimeRawUsd, 10);
  assert.equal(prepay.estimatedBalanceUsd, 14.49);
  assert.equal(prepay.autoRechargeGuardLineUsd, 15);
  assert.equal(prepay.safeSpendableUsd, 0);
  assert.equal(prepay.autoRechargeRisk, true);
  assert.equal(prepay.autoRechargeCritical, false);
  assert.equal(prepay.touchedWhileCreditsRemain, true);
  assert.equal(prepay.dataStaleWarning, true);
  assert.equal(prepay.totalPortfolioUsd, 314.49);

  // Case 2: Vertex AI itself incurs non-credit cash spend -> vertexCashAlert MUST trigger!
  const creditsVertexCash = computeCreditSummary(cfg, { ...bqGeminiOnly, vertexNetCashCostUsd: 1.25 }, nowTs);
  assert.equal(creditsVertexCash.vertexCashAlert, true);
  assert.equal(creditsVertexCash.cashAlert, true);

  // Pricing estimator sanity
  assert.equal(estimateGeminiApiCostUsd({ model: 'gemini-4-neon', uncached: 500_000, cacheRead: 1_000_000, output: 100_000 }), 2.4);
  assert.equal(estimateGeminiApiCostUsd({ model: 'gemini-4-hydrogen', uncached: 1_000_000, output: 1_000_000 }), 3.5);
});

test('backend observes BYOK conversation token deltas without double-counting history and supports top-up recording', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-prepay-be-'));
  let clock = Date.UTC(2026, 11, 10, 10, 0, 0);
  const protectFn = (s) => `mock-enc:${Buffer.from(s, 'utf8').toString('base64')}`;
  const unprotectFn = (c) => Buffer.from(c.replace(/^mock-enc:/, ''), 'base64').toString('utf8');
  const vault = createByokVault({
    vaultPath: join(dir, 'vault.json'),
    protectFn,
    unprotectFn,
    credBridge: {
      readStatus: () => ({ present: true, mask: 'AIza…1234', fingerprint: 'fp1', target: ANTIGRAVITY_BYOK_TARGET }),
      readSecret: () => null,
      writeSecret: () => ({ ok: true }),
      deleteSecret: () => ({ ok: true, existed: false }),
    },
  });

  try {
    const backend = createQuotaPilotBackend({
      configPath: join(dir, 'cfg.json'),
      statePath: join(dir, 'state.json'),
      byokVault: vault,
      bootSystemByok: { present: true, mask: 'AIza…1234', fingerprint: 'fp1' },
      env: {},
      now: () => clock,
    });
    backend.updateConfig({ monthlyBaselineRemainingUsd: 0, monthlyBaselineDate: '2026-12-10' });
    backend.updatePrepayConfig({
      prepayEnabled: true,
      prepayBaselineBalanceUsd: 28.49,
      prepayAutoRechargeEnabled: true,
      prepayAutoRechargeThresholdUsd: 10,
      prepayLagBufferUsd: 5,
      calibrateNow: true,
    });

    // First observation establishes watermark (does NOT bill historical tokens!)
    clock += 1000;
    backend.observeConversationUsage('conv-a', {
      generation: { model: 'gemini-4-neon' },
      conversationUsage: { uncached: 500_000, cacheRead: 0, cacheWrite: 0, output: 100_000, total: 600_000, requests: 3 },
    });
    assert.equal(backend.getState().prepay.realtimeRawUsd, 0);

    // Second observation bills ONLY the new delta: 500k uncached ($1) + 100k output ($1.2) = $2.20
    clock += 5000;
    backend.observeConversationUsage('conv-a', {
      generation: { model: 'gemini-4-neon' },
      conversationUsage: { uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 200_000, total: 1_200_000, requests: 4 },
    });
    assert.equal(backend.getState().prepay.realtimeRawUsd, 2.2);
    assert.equal(backend.getState().prepay.estimatedBalanceUsd, 26.29);
    assert.equal(backend.getState().prepay.safeSpendableUsd, 11.29);

    // Record a +$50 top-up: adds onto current estimated balance (26.29 + 50 = 76.29), clears old realtime ledger, extends expiry +1 year
    clock += 5000;
    const topup = backend.recordPrepayTopup({ amountUsd: 50, extendExpiryOneYear: true });
    assert.equal(topup.ok, true);
    assert.equal(topup.newBalanceUsd, 76.29);
    assert.equal(backend.getState().prepay.estimatedBalanceUsd, 76.29);
    assert.equal(backend.getState().prepay.realtimeRawUsd, 0);
    assert.equal(backend.getState().prepay.expiryDate, '2027-12-10');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('normalizeSubscriptionPlan adapts dynamically to Free, Plus, Pro, Ultra, and unknown plans without hardcoding Ultra', () => {
  assert.equal(DEFAULT_SUBSCRIPTION_PLAN.shortName, '订阅');
  assert.deepEqual(normalizeSubscriptionPlan({ id: 'g1-ultra-tier', name: 'Google AI Ultra' }), {
    id: 'g1-ultra-tier',
    name: 'Google AI Ultra',
    shortName: 'Ultra',
    detected: true,
  });
  assert.deepEqual(normalizeSubscriptionPlan({ id: 'g1-pro-tier', name: 'Google AI Pro' }), {
    id: 'g1-pro-tier',
    name: 'Google AI Pro',
    shortName: 'Pro',
    detected: true,
  });
  assert.deepEqual(normalizeSubscriptionPlan({ id: 'g1-plus-tier', name: 'Google AI Plus' }), {
    id: 'g1-plus-tier',
    name: 'Google AI Plus',
    shortName: 'Plus',
    detected: true,
  });
  assert.deepEqual(normalizeSubscriptionPlan({ id: 'standard-tier', name: 'Free' }), {
    id: 'standard-tier',
    name: 'Free',
    shortName: 'Free',
    detected: true,
  });
  assert.equal(normalizeSubscriptionPlan({ id: 'agy-business-paygo-tier', name: 'Pay As You Go' }), null);
  assert.equal(normalizeSubscriptionPlan(null), null);

  const dir = mkdtempSync(join(tmpdir(), 'qp-plan-'));
  const vault = createByokVault({
    vaultPath: join(dir, 'vault.json'),
    protectFn: s => `mock:${s}`,
    unprotectFn: c => c.slice(5),
    credBridge: {
      readStatus: () => ({ present: false, mask: '', fingerprint: '', target: ANTIGRAVITY_BYOK_TARGET }),
      readSecret: () => null,
      writeSecret: () => ({ ok: true }),
      deleteSecret: () => ({ ok: true, existed: false }),
    },
  });
  try {
    const backend = createQuotaPilotBackend({
      configPath: join(dir, 'cfg.json'),
      statePath: join(dir, 'state.json'),
      byokVault: vault,
      bootSystemByok: { present: false, mask: '', fingerprint: '' },
      env: {},
    });
    // Before detection, neutral fallback is NOT hardcoded to Ultra
    assert.equal(backend.getState().plan.shortName, '订阅');
    backend.observeHostQuota([{ displayName: 'Gemini Models', buckets: [{ window: '5h', remainingFraction: 0.8 }] }], false, Date.now(), { id: 'g1-pro-tier', name: 'Google AI Pro' });
    assert.equal(backend.getState().plan.shortName, 'Pro');
    assert.equal(backend.getState().plan.name, 'Google AI Pro');
    // Switching to Pay-as-you-go does NOT erase last known subscription plan
    backend.observeHostQuota([], true, Date.now(), { id: 'agy-business-paygo-tier', name: 'Pay As You Go' });
    assert.equal(backend.getState().plan.shortName, 'Pro');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('live host tier supersedes hydrated state and manual refresh and diagnostics each request it once', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-tier-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const statePath = join(dir, 'state.json');
  writeFileSync(statePath, JSON.stringify({ plan: normalizeSubscriptionPlan({ id: 'g1-pro-tier' }) }));
  let requests = 0;
  const backend = createQuotaPilotBackend({
    statePath, configPath: join(dir, 'config.json'), env: {},
    byokVault: { readSystemStatus: () => ({ present: false }), getSummary: () => ({ keys: [] }) },
    codexProbeImpl: async () => ({ available: false }),
    execFileImpl: (_file, _args, _opts, cb) => cb(null, ''),
    onForceTierRefresh: async () => {
      requests++;
      if (requests > 1) throw new Error('offline');
      await new Promise(resolve => setImmediate(resolve));
      backend.observeHostQuota([], false, Date.now(), { id: 'standard-tier' });
    },
  });
  t.after(() => backend.dispose());
  assert.equal(backend.getState().plan.hydrated, true);
  assert.equal(backend.getState().credits.monthlyPoolLimitUsd, 10);
  backend.observeHostQuota([], false, Date.now(), { id: 'g1-ultra-lite-tier' });
  assert.deepEqual(backend.getState().plan, normalizeSubscriptionPlan({ id: 'g1-ultra-lite-tier' }));
  assert.equal(backend.readDeckState().state.credits.monthlyPoolLimitUsd, 40);
  assert.equal(backend.getState().configSummary.monthlyLimitAuto, true);
  assert.equal(requests, 0);
  assert.equal((await backend.handleAction({ type: 'refresh' })).ok, true);
  assert.equal(requests, 1);
  assert.equal(backend.getState().credits.monthlyPoolLimitUsd, 0);
  assert.equal((await backend.handleAction({ type: 'diagnostics' })).ok, true);
  assert.equal(requests, 2);
  assert.equal((await backend.handleAction({ type: 'refresh' })).ok, true);
  assert.equal(requests, 3);
  assert.equal(backend.getState().plan.shortName, 'Free');
});

test('pollCliQuota disables agy CLI auto-updater and skips idle background polling in Ultra mode when cached', async () => {
  assert.equal(shouldAutoPollCliQuota({ activeMode: 'ultra', hasUltraGroups: true }), false);
  assert.equal(shouldAutoPollCliQuota({ activeMode: 'ultra', hasUltraGroups: false }), true);
  assert.equal(shouldAutoPollCliQuota({ activeMode: 'vertex', hasUltraGroups: true }), true);
  assert.equal(shouldAutoPollCliQuota({ activeMode: 'byok', hasUltraGroups: true }), true);

  const dir = mkdtempSync(join(tmpdir(), 'qp-cli-env-'));
  const execCalls = [];
  const vault = createByokVault({
    vaultPath: join(dir, 'vault.json'),
    protectFn: s => `mock:${s}`,
    unprotectFn: c => c.slice(5),
    credBridge: {
      readStatus: () => ({ present: false, mask: '', fingerprint: '', target: ANTIGRAVITY_BYOK_TARGET }),
      readSecret: () => null,
      writeSecret: () => ({ ok: true }),
      deleteSecret: () => ({ ok: true, existed: false }),
    },
  });
  try {
    const backend = createQuotaPilotBackend({
      configPath: join(dir, 'cfg.json'),
      statePath: join(dir, 'state.json'),
      byokVault: vault,
      bootSystemByok: { present: false, mask: '', fingerprint: '' },
      env: { AGY_ADC_AUTH: 'true', PATH: process.env.PATH || '' },
      execFileImpl: (file, args, opts, cb) => {
        execCalls.push({ file, args, opts });
        cb(null, JSON.stringify({
          status: 'SUCCESS',
          command: {
            name: 'usage',
            data: { groups: [{ name: 'Gemini Models', buckets: [{ id: 'gemini-5h', window: '5h', remaining_fraction: 0.9 }] }] },
          },
        }));
      },
    });
    const ok = await backend.pollCliQuota();
    assert.equal(ok, true);
    assert.equal(execCalls.length, 1);
    assert.deepEqual(execCalls[0].args, ['usage', '--json']);
    assert.equal(execCalls[0].opts.windowsHide, true);
    assert.equal('AGY_ADC_AUTH' in execCalls[0].opts.env, false);
    assert.equal(execCalls[0].opts.env.AGY_CLI_DISABLE_AUTO_UPDATE, 'true');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseCodexRateLimitsRpc handles single-weekly (prolite), dual-window (5h+weekly), resetPassed, and strips PII', () => {
  const nowMs = Date.UTC(2026, 11, 16, 15, 0, 0);
  const futureSec = Math.floor(nowMs / 1000) + 7 * 86400;
  const pastSec = Math.floor(nowMs / 1000) - 60;

  // Single weekly window (prolite)
  const prolite = parseCodexRateLimitsRpc({
    accountId: 'secret-account-id',
    rateLimits: {
      limitId: 'codex',
      planType: 'prolite',
      primary: { usedPercent: 0, windowDurationMins: 10080, resetsAt: futureSec },
      secondary: null,
      credits: { hasCredits: true, unlimited: false, balance: '50999.902788' },
    },
    rateLimitResetCredits: {
      availableCount: 1,
      credits: [{ id: 'secret-credit-id', status: 'available', expiresAt: futureSec + 3600 }],
    },
  }, nowMs);
  assert.equal(prolite.available, true);
  assert.equal(prolite.fiveHour, null);
  assert.equal(prolite.weekly?.remainingPct, 100);
  assert.equal(prolite.weeklyPct, 100);
  assert.equal(prolite.planType, 'prolite');
  assert.equal(prolite.credits?.balance, 50999.9);
  assert.equal(prolite.resetCreditsAvailable, 1);
  assert.equal(prolite.pillText, 'CDX 周100%');
  assert.equal(JSON.stringify(prolite).includes('secret'), false);

  // Dual window (5h + weekly)
  const dual = parseCodexRateLimitsRpc({
    rateLimits: {
      limitId: 'codex',
      planType: 'plus',
      primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: futureSec },
      secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: futureSec + 86400 },
    },
  }, nowMs);
  assert.equal(dual.fiveHourPct, 75);
  assert.equal(dual.weeklyPct, 60);
  assert.equal(dual.minPct, 60);
  assert.equal(dual.pillText, 'CDX 5h75%·周60%');

  // Expired reset window
  const expired = parseCodexRateLimitsRpc({
    rateLimits: {
      limitId: 'codex',
      primary: { usedPercent: 100, windowDurationMins: 10080, resetsAt: pastSec },
    },
  }, nowMs);
  assert.equal(expired.resetPassed, true);
  assert.equal(expired.status, 'stale');
  assert.equal(expired.pillText, 'CDX 周待刷新');

  // Headless args selectively disable configured MCP servers
  const args = buildCodexProbeArgs('[mcp_servers.node_repl]\ncommand = "x"\n');
  assert.deepEqual(args, ['app-server', '--stdio', '-c', 'notify=[]', '-c', 'mcp_servers.node_repl.enabled=false']);
});

test('readOverseerRateLimitsCache reuses fresh cache and rejects stale or expired records', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qp-cdx-cache-'));
  const cachePath = join(dir, 'rate-limits.json');
  const nowMs = Date.UTC(2026, 11, 16, 15, 0, 0);
  try {
    writeFileSync(cachePath, JSON.stringify({
      schemaVersion: 1,
      samples: {
        status: 'available',
        primary: { remainingPercent: 100, windowDurationMins: 10080, resetsAt: Math.floor(nowMs / 1000) + 86400, observedAtMs: nowMs - 60_000, order: 1 },
        secondary: null,
        credits: { hasCredits: true, unlimited: false, balance: 1200, order: 1 },
        meta: { planType: 'prolite', resetCreditsAvailable: 1, resetCreditExpiresAt: Math.floor(nowMs / 1000) + 172800, order: 1 },
      },
      refresh: { lastSuccessAtMs: nowMs - 60_000 },
    }));
    const fresh = readOverseerRateLimitsCache({ cachePath, nowMs, maxAgeMs: 240_000 });
    assert.equal(fresh?.available, true);
    assert.equal(fresh?.source, 'overseer-cache');
    assert.equal(fresh?.weeklyPct, 100);
    assert.equal(fresh?.planType, 'prolite');
    assert.equal(fresh?.resetCreditsAvailable, 1);

    const stale = readOverseerRateLimitsCache({ cachePath, nowMs: nowMs + 600_000, maxAgeMs: 240_000 });
    assert.equal(stale, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('computeDispatchBalanceAdvice enforces 15/45/75 Antigravity lines, 0% Codex floor, reset-rate comparison, and backend polling', async () => {
  const nowMs = Date.UTC(2026, 11, 16, 17, 10, 0);
  const isoInHours = (h) => new Date(nowMs + h * 3_600_000).toISOString();
  const secInHours = (h) => Math.floor((nowMs + h * 3_600_000) / 1000);
  const laterSec = secInHours(5 * 24);

  // 1. Middle zone (46%..74%): Antigravity below 75% abundant line -> prefer Codex to protect command reserve
  const advMid = computeDispatchBalanceAdvice(
    { geminiWkPct: 64, gemini5hPct: 92, minGeminiPct: 64, geminiWkReset: isoInHours(107) },
    { available: true, resetPassed: false, minPct: 98, weeklyPct: 98, weekly: { resetsAtSec: secInHours(160) } },
    nowMs,
  );
  assert.equal(advMid?.level, 'codex');
  assert.equal(advMid?.recommendedHeavy, 'codex');
  assert.equal(advMid?.metrics?.agyZone, 'normal');

  // 2. Floor line (<= 45%, including 5h quota): even if weekly is 85%, 5h at 45% triggers floor protection -> Codex
  const advFloor5h = computeDispatchBalanceAdvice(
    { geminiWkPct: 85, gemini5hPct: 45, minGeminiPct: 45, geminiWkReset: isoInHours(24) },
    { available: true, resetPassed: false, minPct: 12, weeklyPct: 12, weekly: { resetsAtSec: secInHours(96) } },
    nowMs,
  );
  assert.equal(advFloor5h?.level, 'codex');
  assert.equal(advFloor5h?.recommendedHeavy, 'codex');
  assert.equal(advFloor5h?.metrics?.agyZone, 'floor');
  assert.match(advFloor5h?.text || '', /45%/);

  // 3. Abundant zone (>= 75% on both weekly and 5h): Antigravity resets much sooner with higher workable daily rate -> AGY heavy
  const advAgyWins = computeDispatchBalanceAdvice(
    { geminiWkPct: 88, gemini5hPct: 90, minGeminiPct: 88, geminiWkReset: isoInHours(36) },
    { available: true, resetPassed: false, minPct: 70, weeklyPct: 70, weekly: { resetsAtSec: secInHours(144) } },
    nowMs,
  );
  assert.equal(advAgyWins?.level, 'agy');
  assert.equal(advAgyWins?.recommendedHeavy, 'agy');
  assert.equal(advAgyWins?.metrics?.agyZone, 'abundant');

  // 4. Abundant zone tie / close: both 85% and same 4d reset -> protect Antigravity, prefer Codex
  const advTie = computeDispatchBalanceAdvice(
    { geminiWkPct: 85, gemini5hPct: 85, minGeminiPct: 85, geminiWkReset: isoInHours(96) },
    { available: true, resetPassed: false, minPct: 85, weeklyPct: 85, weekly: { resetsAtSec: secInHours(96) } },
    nowMs,
  );
  assert.equal(advTie?.level, 'codex');
  assert.equal(advTie?.recommendedHeavy, 'codex');

  // 5. Codex expiring soon within 24h -> burn Codex first
  const advExpiring = computeDispatchBalanceAdvice(
    { geminiWkPct: 95, gemini5hPct: 95, minGeminiPct: 95, geminiWkReset: isoInHours(120) },
    { available: true, resetPassed: false, minPct: 60, weeklyPct: 60, weekly: { resetsAtSec: secInHours(5) } },
    nowMs,
  );
  assert.equal(advExpiring?.level, 'codex');
  assert.match(advExpiring?.text || '', /刷新/);

  // 6. Codex can burn all the way to 0% — 5% Codex still preferred over 60% Antigravity; 0% switches to Antigravity
  const advCdxLow = computeDispatchBalanceAdvice(
    { geminiWkPct: 60, gemini5hPct: 80, minGeminiPct: 60, geminiWkReset: isoInHours(96) },
    { available: true, resetPassed: false, minPct: 5, weeklyPct: 5, weekly: { resetsAtSec: secInHours(72) } },
    nowMs,
  );
  assert.equal(advCdxLow?.recommendedHeavy, 'codex');
  const advCdxZero = computeDispatchBalanceAdvice(
    { geminiWkPct: 60, gemini5hPct: 80, minGeminiPct: 60, geminiWkReset: isoInHours(96) },
    { available: true, resetPassed: false, minPct: 0, weeklyPct: 0, weekly: { resetsAtSec: secInHours(72) } },
    nowMs,
  );
  assert.equal(advCdxZero?.level, 'agy');
  assert.equal(advCdxZero?.recommendedHeavy, 'agy');

  // 7. Emergency line (<= 15% on either 5h or weekly): prioritize Vertex over Gemini API.
  const advEmergWithCdx = computeDispatchBalanceAdvice(
    { geminiWkPct: 60, gemini5hPct: 14, minGeminiPct: 14, geminiWkReset: isoInHours(96) },
    { available: true, resetPassed: false, minPct: 50, weeklyPct: 50, weekly: { resetsAtSec: secInHours(96) } },
    nowMs,
  );
  assert.equal(advEmergWithCdx?.level, 'emergency');
  assert.equal(advEmergWithCdx?.recommendedHeavy, 'codex');
  assert.match(advEmergWithCdx?.text || '', /15%.*优先切至 GCP Vertex AI.*次选 Gemini API/);

  const advEmergNoCdx = computeDispatchBalanceAdvice(
    { geminiWkPct: 12, gemini5hPct: 40, minGeminiPct: 12, geminiWkReset: isoInHours(96) },
    { available: false, status: 'unavailable' },
    nowMs,
  );
  assert.equal(advEmergNoCdx?.level, 'emergency');
  assert.equal(advEmergNoCdx?.recommendedHeavy, 'api');
  assert.equal(advEmergNoCdx.short, '紧急·优先切 Vertex');
  assert.match(advEmergNoCdx.text, /优先切至 GCP Vertex AI.*次选 Gemini API/);

  // 8. Bottom-bar secondary quota popover applies light-red emergency tint to Gemini group at <= 15% (5h or weekly) and never Claude
  const lowView = toView({
    prefs: { language: 'zh-CN' },
    quotaGroups: [
      { displayName: 'Gemini Models', buckets: [{ window: '5h', remainingFraction: 0.14 }, { window: 'weekly', remainingFraction: 0.64 }] },
      { displayName: 'Claude and GPT models', buckets: [{ window: '5h', remainingFraction: 0.10 }, { window: 'weekly', remainingFraction: 0.98 }] },
    ],
  });
  assert.match(lowView.quotaHtml, /data-pool="gemini models" data-emergency="true"/);
  assert.match(lowView.quotaHtml, /dk-q-emergency-note/);
  assert.match(lowView.quotaHtml, /优先切至 GCP Vertex AI 赠金（次选 Gemini API 或其他模式）/);
  assert.doesNotMatch(lowView.quotaHtml, /data-pool="claude and gpt models" data-emergency="true"/);

  const okView = toView({
    prefs: { language: 'zh-CN' },
    quotaGroups: [
      { displayName: 'Gemini Models', buckets: [{ window: '5h', remainingFraction: 0.92 }, { window: 'weekly', remainingFraction: 0.64 }] },
    ],
  });
  assert.doesNotMatch(okView.quotaHtml, /data-emergency="true"|dk-q-emergency-note/);

  const dir = mkdtempSync(join(tmpdir(), 'qp-cdx-backend-'));
  const cachePath = join(dir, 'rate-limits.json');
  const notifications = [];
  let probeCalls = 0;
  let clock = nowMs;
  const vault = createByokVault({
    vaultPath: join(dir, 'vault.json'),
    protectFn: s => `mock:${s}`,
    unprotectFn: c => c.slice(5),
    credBridge: {
      readStatus: () => ({ present: false, mask: '', fingerprint: '', target: ANTIGRAVITY_BYOK_TARGET }),
      readSecret: () => null,
      writeSecret: () => ({ ok: true }),
      deleteSecret: () => ({ ok: true, existed: false }),
    },
  });
  try {
    writeFileSync(cachePath, JSON.stringify({
      schemaVersion: 1,
      samples: {
        status: 'available',
        primary: { remainingPercent: 45, windowDurationMins: 10080, resetsAt: laterSec, observedAtMs: clock - 30_000, order: 1 },
        secondary: null,
        credits: null,
      },
    }));

    const backend = createQuotaPilotBackend({
      configPath: join(dir, 'cfg.json'),
      statePath: join(dir, 'state.json'),
      byokVault: vault,
      bootSystemByok: { present: false, mask: '', fingerprint: '' },
      codexCachePath: cachePath,
      codexProbeImpl: async () => {
        probeCalls += 1;
        return parseCodexRateLimitsRpc({
          rateLimits: {
            limitId: 'codex',
            planType: 'prolite',
            primary: { usedPercent: 0, windowDurationMins: 10080, resetsAt: laterSec },
          },
        }, clock);
      },
      notifyImpl: (title, body) => notifications.push({ title, body }),
      now: () => clock,
      env: {},
    });

    backend.observeHostQuota([{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.67 }, { window: '5h', remainingFraction: 0.81 }] }], false, clock);
    // First non-forced poll reuses fresh overseer cache without spawning probe
    const ok1 = await backend.pollCodexQuota({ forceProbe: false });
    assert.equal(ok1, true);
    assert.equal(probeCalls, 0);
    assert.equal(backend.readDeckState().state.codex.weeklyPct, 45);

    // Forced probe fetches fresh 100%, updates deck state + balanceAdvice, and emits reset notification
    clock += 1000;
    const ok2 = await backend.pollCodexQuota({ forceProbe: true });
    assert.equal(ok2, true);
    assert.equal(probeCalls, 1);
    const deck = backend.readDeckState().state;
    assert.equal(deck.codex.weeklyPct, 100);
    assert.equal(deck.codex.pillText, 'CDX 周100%');
    assert.equal(deck.balanceAdvice?.level, 'codex');
    assert.equal(notifications.some(n => n.title.includes('Codex 周额度已重置回满')), true);

    // Verify bundled UI and sidebar HTML contain Codex hooks and parse cleanly
    const { code } = buildRuntimeBundle(123456);
    assert.doesNotThrow(() => new Function(code));
    assert.ok(code.includes('pillCdx'));
    assert.ok(code.includes('codexSec'));
    assert.ok(code.includes('balanceAdvice'));
    assert.ok(UI_HTML.includes('qp-box-codex'));
    assert.ok(UI_HTML.includes('qp-balance-bar'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GCP guidance stays strictly in sidebar settings to preserve compact footer popover space', () => {
  assert.match(QUOTA_PILOT_HTML, /data-pilot="monthlySec"[\s\S]*data-pilot="gcpUnconfiguredSec" hidden/);
  const collapsed = QUOTA_PILOT_HTML.split('data-pilot="gcpUnconfiguredSec"')[1].split('data-pilot="prepaySec"')[0];
  assert.match(collapsed, /未配置 · 可选/);
  assert.doesNotMatch(collapsed, /dk-pilot-bar/);
  assert.doesNotMatch(QUOTA_PILOT_HTML, /dk-pilot-help|copyVertexGuideBtn|vertexHelp/);
  assert.doesNotMatch(QUOTA_PILOT_CSS, /dk-pilot-help/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-pool--unconf\s*\{\s*opacity: .72/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-btn\[data-dimmed="true"\]/);
  assert.match(UI_HTML, /id="qp-box-gcp-unconf"/);
  assert.match(UI_HTML, /id="qp-cfg-mlimit-auto" type="checkbox" checked/);
  assert.equal(UI_HTML.match(/<details class="qp-help">/g).length, 1);
  assert.equal(UI_HTML.match(/class="qp-help-copy"/g).length, 1);
  assert.match(UI_HTML, /id="qp-cfg-sa"[\s\S]*<details class="qp-help">[\s\S]*id="qp-cfg-mlimit-auto"/);
  assert.match(UI_HTML, /\.qp-help-copy\s*\{[^}]*color: light-dark\([^}]*border: 1px solid light-dark/);
  assert.match(BYOK_UI_HTML, /btnVertex.dataset.dimmed = String\(!st.configured\)/);
  assert.ok(UI_HTML.includes(buildVertexGuidePrompt.toString()));
  assert.ok(UI_HTML.includes("document.execCommand('copy')"));
  assert.equal(buildRuntimeBundle(1).code.includes('copyVertexGuideBtn'), false);
});

test('popover replaces both unconfigured pools with optional guidance and respects zero trial after setup', () => {
  const fields = Object.fromEntries([...QUOTA_PILOT_HTML.matchAll(/data-pilot="([^"]+)"/g)]
    .map(([, key]) => [key, { dataset: {}, setAttribute() {} }]));
  const grp = { dataset: {}, querySelector: selector => fields[selector.split('"')[1]] };
  const root = { querySelector: () => grp };
  const st = { configured: false, plan: { shortName: 'Pro' }, credits: { planMonthlyCreditUsd: 10, trialPoolLimitUsd: 300 } };
  renderQuotaPilotUi(root, st);
  assert.equal(fields.trialSec.hidden, true);
  assert.equal(fields.monthlySec.hidden, true);
  assert.equal(fields.gcpUnconfiguredSec.hidden, false);
  assert.match(fields.gcpUnconfMeta.textContent, /Pro 方案含每月 \+\$10/);
  assert.match(fields.bqText.textContent, /GCP 未配置/);
  assert.equal(fields.alertBox.hidden, true);
  assert.equal(fields.btnVertex.dataset.dimmed, 'true');
  st.credits.planMonthlyCreditUsd = 0;
  renderQuotaPilotUi(root, st);
  assert.doesNotMatch(fields.gcpUnconfMeta.textContent, /每月/);
  st.configured = true;
  renderQuotaPilotUi(root, st);
  assert.equal(fields.gcpUnconfiguredSec.hidden, true);
  assert.equal(fields.monthlySec.hidden, false);
  assert.equal(fields.trialSec.hidden, false);
  assert.equal(fields.btnVertex.dataset.dimmed, 'false');
  st.credits.trialPoolLimitUsd = 0;
  st.credits.trialRemainingUsd = 0;
  renderQuotaPilotUi(root, st);
  assert.equal(fields.trialSec.hidden, true);
});

test('sidebar sync preserves manual edits and settings guide button copies only the current plan, including fallback', async () => {
  const element = () => ({
    dataset: {}, addEventListener(type, handler) { this[type] = handler; }, focus() {},
  });
  const fields = Object.fromEntries([...UI_HTML.matchAll(/id="(qp-[^"]+)"/g)].map(([, key]) => [key, element()]));
  const buttons = [element()];
  const copied = [];
  let area;
  const document = {
    getElementById: id => fields[id],
    querySelectorAll: selector => selector === '.qp-help-copy' ? buttons : [],
    createElement: () => ({ style: {}, select() {}, remove() { area = null; } }),
    body: { appendChild(el) { area = el; } },
    execCommand(cmd) { assert.equal(cmd, 'copy'); copied.push(area.value); return true; },
  };
  const clipboard = { writeText: async text => copied.push(text) };
  const window = {};
  let restore;
  const init = new Function('document', 'window', 'navigator', 'setTimeout', QUOTA_PILOT_SIDEBAR_SCRIPT);
  init(document, window, { clipboard }, (fn, delay) => { assert.equal(delay, 2500); restore = fn; });
  const auto = fields['qp-cfg-mlimit-auto'];
  const limit = fields['qp-cfg-mlimit'];
  const sync = (name, rate, configured = false) => window.__agyQuotaPilotSync({
    plan: { name, id: 'ignored', shortName: name }, credits: { planMonthlyCreditUsd: rate }, configured,
  }, normalizePilotConfig({ monthlyPoolLimitUsd: 23, projectId: 'ignored' }));
  sync('Pro', 10);
  assert.equal(limit.disabled, true);
  assert.equal(limit.value, 10);
  assert.equal(fields['qp-box-gcp-unconf'].hidden, false);
  assert.equal(fields['qp-box-monthly'].hidden, true);
  assert.equal(fields['qp-box-trial'].hidden, true);
  assert.equal(fields['qp-btn-vertex'].dataset.dimmed, 'true');
  await buttons[0].click();
  assert.equal(buttons[0].textContent, '已复制，粘贴到对话框发给 AI 即可');
  restore();
  assert.equal(buttons[0].textContent, '复制 AI 引导提示词');
  auto.checked = false;
  auto.change();
  assert.equal(limit.disabled, false);
  assert.equal(limit.value, 23);
  limit.value = '32';
  sync('Ultra 5x', 40, true);
  assert.equal(limit.value, '32');
  assert.equal(fields['qp-box-gcp-unconf'].hidden, true);
  assert.equal(fields['qp-box-monthly'].hidden, false);
  assert.equal(fields['qp-box-trial'].hidden, false);
  auto.checked = true;
  auto.change();
  assert.equal(limit.value, 40);
  sync('Free', 0);
  assert.equal(limit.value, 0);
  clipboard.writeText = async () => { throw new Error('denied'); };
  await buttons[0].click();
  assert.deepEqual(copied, [buildVertexGuidePrompt('Pro'), buildVertexGuidePrompt('Free')]);
  assert.equal(area, null);
});

test('QUOTA_PILOT_CSS uses adaptive light-dark high-contrast alert/status/toggle colors', () => {
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-alert\[data-level="warn"\][^}]*color:\s*light-dark\(#92400e,\s*#fde047\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-alert\s*\{[^}]*color:\s*light-dark\(#b91c1c,\s*#fca5a5\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-status\s*\{[^}]*color:\s*light-dark\(#1d4ed8,\s*#93c5fd\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-status\[data-err="true"\][^}]*color:\s*light-dark\(#b91c1c,\s*#fca5a5\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-toggle\[data-active="true"\][^}]*color:\s*light-dark\(#0f766e,\s*#2dd4bf\)/);
  assert.doesNotMatch(QUOTA_PILOT_CSS, /(?:^|\n)\s*\.dk-pilot-pop\s*\{[^}]*color-scheme:\s*dark/i);
  assert.doesNotMatch(QUOTA_PILOT_CSS, /color:\s*#(fde047|fca5a5|93c5fd|2dd4bf)\s*;/i);
});

test('BigQuery billing lag hours and official delay explanations surface across backend, popover, sidebar, and /byok UI', () => {
  const nowTs = Date.UTC(2026, 11, 29, 4, 12, 0);
  assert.equal(computeBqDataLagHours({ latestUsageEnd: '2026-12-28 21:00:00+00' }, nowTs), 7.2);
  assert.equal(computeBqDataLagHours({ latestUsageEnd: '2026-12-28 21:00:00 UTC' }, nowTs), 7.2);
  assert.equal(computeBqDataLagHours({ latestUsageEnd: '2026-12-28T21:00:00Z' }, nowTs), 7.2);
  assert.equal(computeBqDataLagHours({ latestUsageEnd: '' }, nowTs), null);
  assert.equal(computeBqDataLagHours(null, nowTs), null);

  // Popover rendering checks
  const fields = Object.fromEntries([...QUOTA_PILOT_HTML.matchAll(/data-pilot="([^"]+)"/g)]
    .map(([, key]) => [key, { dataset: {}, setAttribute() {} }]));
  const grp = { dataset: {}, querySelector: selector => fields[selector.split('"')[1]] };
  const root = { querySelector: () => grp };

  renderQuotaPilotUi(root, { configured: false, prepay: { enabled: false }, bq: { status: 'unconfigured' } });
  assert.equal(fields.bqLagNote.hidden, true);

  renderQuotaPilotUi(root, {
    configured: true,
    bq: { status: 'ok', table: 'gcp_billing_export_v1_demo', latestUsageEnd: '2026-12-28 21:00:00+00', dataLagHours: 7.2 },
    credits: { trialPoolLimitUsd: 300, trialRemainingUsd: 293.66, monthlyPoolLimitUsd: 40, monthlyRemainingUsd: 18.63 },
    prepay: {
      enabled: true,
      estimatedBalanceUsd: 28.49,
      baselineBalanceUsd: 28.49,
      lastTopupAmountUsd: 50,
      autoRechargeEnabled: true,
      autoRechargeThresholdUsd: 10,
      lagBufferUsd: 5,
      safeSpendableUsd: 13.49,
      expiryDate: '2027-11-16',
      daysToExpiry: 322,
    },
  });
  assert.equal(fields.bqText.textContent, 'BigQuery 滞后约 7.2h');
  assert.equal(fields.bqLagNote.hidden, false);
  assert.match(fields.bqLagNote.textContent, /官方账单入账至/);
  assert.match(fields.bqLagNote.textContent, /统计延迟/);
  assert.match(fields.bqLagNote.textContent, /刷新仅同步官方已出账数据/);
  assert.match(fields.prepayMeta.textContent, /充值1年效期 · 剩 322 天/);
  assert.match(fields.prepayMeta.title, /2027-11-16/);

  // Sidebar rendering checks
  const mkEl = () => ({ dataset: {}, addEventListener() {}, focus() {} });
  const sbFields = Object.fromEntries([...UI_HTML.matchAll(/id="(qp-[^"]+)"/g)].map(([, key]) => [key, mkEl()]));
  const sbWindow = {};
  const initSb = new Function('document', 'window', 'navigator', 'setTimeout', QUOTA_PILOT_SIDEBAR_SCRIPT);
  initSb({ getElementById: id => sbFields[id], querySelectorAll: () => [] }, sbWindow, {}, () => {});

  sbWindow.__agyQuotaPilotSync({ configured: false, prepay: { enabled: false }, bq: { status: 'unconfigured' } }, null);
  assert.equal(sbFields['qp-s-bq-note'].hidden, true);

  sbWindow.__agyQuotaPilotSync({
    configured: true,
    bq: { status: 'ok', latestUsageEnd: '2026-12-28 21:00:00+00', dataLagHours: 7.2 },
    credits: { trialPoolLimitUsd: 300, trialRemainingUsd: 293.66, monthlyRemainingUsd: 18.63 },
    prepay: { enabled: true, estimatedBalanceUsd: 28.49, safeSpendableUsd: 13.49, autoRechargeEnabled: true, autoRechargeThresholdUsd: 10, lagBufferUsd: 5, totalPortfolioUsd: 340.78, daysToExpiry: 322 },
  }, null);
  assert.match(sbFields['qp-s-bq'].textContent, /BigQuery 滞后约 7\.2h/);
  assert.equal(sbFields['qp-s-bq-note'].hidden, false);
  assert.match(sbFields['qp-s-bq-note'].textContent, /官方 BigQuery 账单.*统计延迟.*刷新.*官方已出账数据/);
  assert.match(sbFields['qp-s-prepay'].textContent, /充值1年效期剩 322 天/);

  // /byok page copy checks
  assert.match(BYOK_UI_HTML, /官方预付充值日起1年有效，留空不显示/);
  assert.match(BYOK_UI_HTML, /刷新仅同步官方已出账数据/);
});
