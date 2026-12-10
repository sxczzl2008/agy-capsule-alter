import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPilotConfigStore, normalizePilotConfig } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_config.mjs';
import { classifyCreditPool, computeCreditSummary, queryBigQueryBilling } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_bq.mjs';
import { detectActiveMode, parseAgyUsageJson } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_backend.mjs';
import { evaluateHookEvent, isNativeGeminiModel } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_hook.mjs';
import { buildRuntimeBundle } from '../agy-capsule/sidecars/agy_capsule/deck_injector.mjs';
import { UI_HTML } from '../agy-capsule/sidecars/agy_capsule/server.mjs';

test('normalizePilotConfig clamps numbers, sanitizes dates, and keeps safe neutral defaults', () => {
  const def = normalizePilotConfig({});
  assert.equal(def.projectId, '');
  assert.equal(def.credentialsPath, '');
  assert.equal(def.datasetId, 'billing_export');
  assert.equal(def.blockThirdPartyInVertex, true);
  assert.equal(def.autoSwitchOnZero, false);

  const clamped = normalizePilotConfig({
    projectId: 'my-proj\n\r',
    warnThresholdPct: 99,
    countdownSec: -3,
    trialExpiryDate: 'not-a-date',
    monthlyBaselineDate: '2026-12-10',
  });
  assert.equal(clamped.projectId, 'my-proj');
  assert.equal(clamped.warnThresholdPct, 50);
  assert.equal(clamped.countdownSec, 0);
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

test('classifyCreditPool and computeCreditSummary compute burn rates, rollover, and alerts accurately', () => {
  assert.equal(classifyCreditPool('Google Developer Program premium benefit', 'CREDIT_TYPE_MONTHLY'), 'monthly');
  assert.equal(classifyCreditPool('GCP Free Credit', 'FREE_TRIAL'), 'trial');
  assert.equal(classifyCreditPool('Other Promo', 'DISCOUNT'), 'other');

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
  const nowDec10 = Date.UTC(2026, 11, 10, 5, 0, 0);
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

  // Month rollover resets monthly anchor to full $40
  const nowJan05 = Date.UTC(2027, 0, 5, 5, 0, 0);
  const rolled = computeCreditSummary(cfg, { monthlyCreditUsedUsd: 5, trialCreditUsedUsd: 0, netCashCostUsd: 0.25 }, nowJan05);
  assert.equal(rolled.monthRolled, true);
  assert.equal(rolled.monthlyRemainingUsd, 35);
  assert.equal(rolled.cashAlert, true);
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
    fetchImpl: async (url) => {
      calls += 1;
      if (url.includes('/tables')) {
        return new Response(JSON.stringify({ tables: [{ tableReference: { tableId: 'gcp_billing_export_v1_ABCDEF_123456' } }] }), { status: 200 });
      }
      if (calls === 2) {
        return new Response(JSON.stringify({ rows: [{ f: [{ v: '12.5' }, { v: '-12.5' }, { v: '2026-12-10T10:00:00Z' }, { v: '4' }] }] }), { status: 200 });
      }
      return new Response(JSON.stringify({
        rows: [
          { f: [{ v: 'Google Developer Program premium benefit' }, { v: 'CREDIT_TYPE_MONTHLY' }, { v: '' }, { v: '-8.5' }] },
          { f: [{ v: 'GCP Free Credit' }, { v: 'PROMOTION' }, { v: '' }, { v: '-4.0' }] },
        ],
      }), { status: 200 });
    },
  });
  assert.equal(okRes.status, 'ok');
  assert.equal(okRes.grossCostUsd, 12.5);
  assert.equal(okRes.netCashCostUsd, 0);
  assert.equal(okRes.monthlyCreditUsedUsd, 8.5);
  assert.equal(okRes.trialCreditUsedUsd, 4);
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

test('runtime bundle and sidebar HTML wire Quota Pilot cleanly without syntax errors', () => {
  const { code } = buildRuntimeBundle(123456);
  assert.match(code, /grpPilot/);
  assert.match(code, /applyPilotState/);
  assert.match(code, /ackPilotAction/);
  // Verify generated runtime bundle parses as valid JavaScript!
  assert.doesNotThrow(() => new Function(code));
  assert.match(UI_HTML, /qp-stats-card/);
  assert.match(UI_HTML, /qp-settings-card/);
  assert.match(UI_HTML, /\/api\/quota-pilot\/state/);
});
