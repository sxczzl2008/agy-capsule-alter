import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPilotConfigStore, normalizePilotConfig } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_config.mjs';
import {
  classifyCreditPool,
  computeCreditSummary,
  computePrepaySummary,
  estimateGeminiApiCostUsd,
  queryBigQueryBilling,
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
import { QUOTA_PILOT_CSS } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_ui.mjs';
import { buildRuntimeBundle, toView } from '../agy-capsule/sidecars/agy_capsule/deck_injector.mjs';
import { BYOK_UI_HTML, UI_HTML } from '../agy-capsule/sidecars/agy_capsule/server.mjs';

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

  // 7. Emergency line (<= 15% on either 5h or weekly): warns to switch to API/other mode before heavy work
  const advEmergWithCdx = computeDispatchBalanceAdvice(
    { geminiWkPct: 60, gemini5hPct: 14, minGeminiPct: 14, geminiWkReset: isoInHours(96) },
    { available: true, resetPassed: false, minPct: 50, weeklyPct: 50, weekly: { resetsAtSec: secInHours(96) } },
    nowMs,
  );
  assert.equal(advEmergWithCdx?.level, 'emergency');
  assert.equal(advEmergWithCdx?.recommendedHeavy, 'codex');
  assert.match(advEmergWithCdx?.text || '', /15%.*API/);

  const advEmergNoCdx = computeDispatchBalanceAdvice(
    { geminiWkPct: 12, gemini5hPct: 40, minGeminiPct: 12, geminiWkReset: isoInHours(96) },
    { available: false, status: 'unavailable' },
    nowMs,
  );
  assert.equal(advEmergNoCdx?.level, 'emergency');
  assert.equal(advEmergNoCdx?.recommendedHeavy, 'api');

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
  assert.match(lowView.quotaHtml, /切换到 API 或其他模式/);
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

test('QUOTA_PILOT_CSS uses adaptive light-dark high-contrast alert/status/toggle colors', () => {
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-alert\[data-level="warn"\][^}]*color:\s*light-dark\(#92400e,\s*#fde047\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-alert\s*\{[^}]*color:\s*light-dark\(#b91c1c,\s*#fca5a5\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-status\s*\{[^}]*color:\s*light-dark\(#1d4ed8,\s*#93c5fd\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-status\[data-err="true"\][^}]*color:\s*light-dark\(#b91c1c,\s*#fca5a5\)/);
  assert.match(QUOTA_PILOT_CSS, /\.dk-pilot-toggle\[data-active="true"\][^}]*color:\s*light-dark\(#0f766e,\s*#2dd4bf\)/);
  assert.doesNotMatch(QUOTA_PILOT_CSS, /color:\s*#(fde047|fca5a5|93c5fd|2dd4bf)\s*;/i);
});
