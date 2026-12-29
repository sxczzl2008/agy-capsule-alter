import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cleanDate } from './quota_pilot_config.mjs';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const BQ_SCOPE = 'https://www.googleapis.com/auth/bigquery.readonly';
const BQ_API_BASE = 'https://bigquery.googleapis.com/bigquery/v2/projects';

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function loadServiceAccountMeta(saPath) {
  if (!saPath || !existsSync(saPath)) return null;
  const raw = JSON.parse(readFileSync(saPath, 'utf8'));
  if (raw?.type !== 'service_account' || !raw.client_email || !raw.private_key) return null;
  return {
    clientEmail: String(raw.client_email),
    privateKey: String(raw.private_key),
    projectId: String(raw.project_id || ''),
    tokenUri: String(raw.token_uri || TOKEN_URL),
  };
}

export function createServiceAccountTokenProvider({ fetchImpl = fetch, now = Date.now } = {}) {
  const cache = new Map();
  return async function getAccessToken(saPath) {
    const meta = loadServiceAccountMeta(saPath);
    if (!meta) throw new Error('Service account JSON missing or invalid');
    const cached = cache.get(saPath);
    if (cached && cached.expiresAt - 120_000 > now()) return { token: cached.token, meta };

    const iat = Math.floor(now() / 1000);
    const exp = iat + 3600;
    const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64url(JSON.stringify({
      iss: meta.clientEmail,
      scope: BQ_SCOPE,
      aud: meta.tokenUri,
      iat,
      exp,
    }));
    const unsigned = `${header}.${claim}`;
    const signer = createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    const sig = b64url(signer.sign(meta.privateKey));
    const assertion = `${unsigned}.${sig}`;

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });
    const res = await fetchImpl(meta.tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`OAuth token HTTP ${res.status}: ${txt.slice(0, 180)}`);
    }
    const json = await res.json();
    if (!json?.access_token) throw new Error('OAuth token response missing access_token');
    const expiresAt = now() + (Number(json.expires_in) || 3600) * 1000;
    cache.set(saPath, { token: json.access_token, expiresAt });
    return { token: json.access_token, meta };
  };
}

export function parseDateUtcMs(ymd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatLocalYmd(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function daysLeftInMonth(nowTs = Date.now()) {
  const d = new Date(nowTs);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return Math.max(1, lastDay - d.getDate() + 1);
}

export function addMonthsYmd(ymd, months) {
  const date = new Date(cleanDate(ymd));
  if (!Number.isFinite(date.getTime()) || !Number.isInteger(months)) return '';
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date.getUTCFullYear() >= 0 && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : '';
}

export function resolveEarliestMonthlyExpiry(config) {
  const months = Number(config.monthlyRolloverMonths || 12);
  if (!Array.isArray(config.monthlyGrants) || !config.monthlyGrants.length) {
    return cleanDate(config.monthlyGrantExpiryDate) || addMonthsYmd(config.monthlyGrantDate, months);
  }
  let earliest = '';
  let earliestFunded = '';
  for (const grant of config.monthlyGrants) {
    const expiry = cleanDate(grant.expiryDate) || addMonthsYmd(grant.grantDate, months);
    if (!expiry) continue;
    if (!earliest || expiry < earliest) earliest = expiry;
    if (grant.amountUsd > 0 && (!earliestFunded || expiry < earliestFunded)) earliestFunded = expiry;
  }
  return earliestFunded || earliest;
}

export function countFutureMonthsBefore(expiryYmd, nowTs = Date.now()) {
  const expMs = parseDateUtcMs(expiryYmd);
  if (!expMs) return 0;
  const now = new Date(nowTs);
  const exp = new Date(expMs);
  let months = (exp.getUTCFullYear() - now.getFullYear()) * 12 + (exp.getUTCMonth() - now.getMonth());
  return Math.max(0, months);
}

export function classifyCreditPool(creditName = '', creditType = '') {
  if (String(creditType || '').trim().toUpperCase() === 'DISCOUNT') return 'discount';
  const hay = `${creditName} ${creditType}`.toLowerCase();
  if (hay.includes('developer program') || hay.includes('credit_type_monthly') || hay.includes('monthly')) {
    return 'monthly';
  }
  if (hay.includes('free credit') || hay.includes('free trial') || hay.includes('starter') || hay.includes('promotional')) {
    return 'trial';
  }
  return 'other';
}

export function resolvePlanMonthlyCreditUsd(plan = null) {
  if (!plan || plan.detected !== true) return null;
  const id = String(plan.id || '').toLowerCase();
  const name = String(plan.name || '').toLowerCase();
  const hay = `${id} ${name}`;
  if (id.includes('ultra') || /\bultra\b/.test(name)) {
    return id.includes('lite') || /\b(lite|5x)\b/.test(hay) ? 40 : 100;
  }
  if (id.includes('pro') || /\bpro\b/.test(name)) return 10;
  if (id.includes('plus') || /\bplus\b/.test(name)) return 0;
  if (id.includes('free') || id.includes('standard') || /\bfree\b/.test(name)) return 0;
  return null;
}

export function computeCreditSummary(config, bqObs = null, nowTs = Date.now(), { plan } = {}) {
  const monthlyLimitAuto = config.monthlyLimitAuto !== false;
  const hasPlanArg = plan !== undefined;
  const planMonthlyCreditUsd = hasPlanArg ? resolvePlanMonthlyCreditUsd(plan) : null;
  const monthlyLimitSource = !monthlyLimitAuto ? 'custom' : !hasPlanArg ? 'config'
    : planMonthlyCreditUsd !== null ? 'plan' : 'unknown';
  const monthlyPoolLimitUsd = monthlyLimitAuto && hasPlanArg
    ? (planMonthlyCreditUsd ?? 0) : config.monthlyPoolLimitUsd;

  const todayMs = parseDateUtcMs(formatLocalYmd(nowTs));
  const monthlyAnchor = config.monthlyBaselineRemainingUsd;
  const monthlyUsedBq = Math.max(0, Number(bqObs?.monthlyCreditUsedUsd || 0));
  const trialUsedBq = Math.max(0, Number(bqObs?.trialCreditUsedUsd || 0));

  const monthlyRemainingUsd = Math.max(0, round2(monthlyAnchor - monthlyUsedBq));
  const trialRemainingUsd = Math.max(0, round2(config.trialBaselineRemainingUsd - trialUsedBq));
  const totalRemainingUsd = round2(monthlyRemainingUsd + trialRemainingUsd);

  const monthlyGrantExpiryDate = resolveEarliestMonthlyExpiry(config);
  const monthlyExpiryDaysLeft = monthlyGrantExpiryDate
    ? Math.max(0, Math.ceil((Date.parse(monthlyGrantExpiryDate) - todayMs) / 86_400_000)) : null;
  const monthlyUrgencyDays = Number(config.monthlyUrgencyDays || 14);
  const monthlyExpiryWarning = monthlyExpiryDaysLeft !== null && monthlyExpiryDaysLeft <= monthlyUrgencyDays && monthlyRemainingUsd > 0;

  const trialExpiryDate = cleanDate(config.trialExpiryDate);
  const trialDaysLeft = trialExpiryDate
    ? Math.max(1, Math.ceil((Date.parse(trialExpiryDate) - todayMs) / 86_400_000)) : null;
  const trialDailyTargetUsd = trialDaysLeft !== null ? round2(trialRemainingUsd / trialDaysLeft) : null;
  const trialUrgencyDays = Number(config.trialUrgencyDays || 14);
  const trialUrgencyWarning = trialDaysLeft !== null && trialDaysLeft <= trialUrgencyDays && trialRemainingUsd > Number(config.safetyFloorUsd || 0);
  const futureMonthlyUsd = config.includeFutureMonthlyInTarget && trialDaysLeft !== null
    ? round2(countFutureMonthsBefore(trialExpiryDate, nowTs) * monthlyPoolLimitUsd) : 0;
  const combinedDailyTargetUsd = config.includeFutureMonthlyInTarget && trialDaysLeft !== null
    ? round2((monthlyRemainingUsd + trialRemainingUsd + futureMonthlyUsd) / trialDaysLeft) : trialDailyTargetUsd;

  const netCashCostUsd = round2(Number(bqObs?.netCashCostUsd || 0));
  const grossCostUsd = round2(Number(bqObs?.grossCostUsd || 0));
  const hasServiceSplit = bqObs && typeof bqObs.vertexNetCashCostUsd === 'number';
  const vertexNetCashCostUsd = hasServiceSplit ? round2(Math.max(0, Number(bqObs.vertexNetCashCostUsd || 0))) : null;
  const geminiApiNetCashCostUsd = hasServiceSplit ? round2(Math.max(0, Number(bqObs.geminiApiNetCashCostUsd || 0))) : 0;
  // When Pool 4 prepay wallet is active and BigQuery reports per-service net cash, only Vertex AI cash spend triggers the Vertex credit-card lockout.
  const vertexCashAlert = hasServiceSplit
    ? vertexNetCashCostUsd > 0.01
    : (!config.prepayEnabled && netCashCostUsd > 0.01);
  const cashAlert = vertexCashAlert;
  const belowSafetyFloor = totalRemainingUsd <= Number(config.safetyFloorUsd || 0);

  return {
    monthlyPoolLimitUsd,
    planMonthlyCreditUsd,
    monthlyLimitAuto,
    monthlyLimitSource,
    monthlyRemainingUsd,
    monthlyUsedBqUsd: round2(monthlyUsedBq),
    monthlyDaysLeft: null,
    monthlyDailyTargetUsd: null,
    monthRolled: false,
    monthlyRolloverMonths: Number(config.monthlyRolloverMonths || 12),
    monthlyGrantDate: config.monthlyGrantDate || '',
    monthlyGrantExpiryDate,
    monthlyExpiryDaysLeft,
    monthlyUrgencyDays,
    monthlyExpiryWarning,
    trialPoolLimitUsd: config.trialPoolLimitUsd,
    trialRemainingUsd,
    trialUsedBqUsd: round2(trialUsedBq),
    trialExpiryDate,
    trialDaysLeft,
    trialDailyTargetUsd,
    trialUrgencyDays,
    trialUrgencyWarning,
    primaryPool: trialRemainingUsd > 0 ? 'trial' : monthlyRemainingUsd > 0 ? 'monthly' : 'none',
    futureMonthlyUsd,
    combinedDailyTargetUsd,
    totalRemainingUsd,
    grossCostUsd,
    netCashCostUsd,
    vertexNetCashCostUsd: vertexNetCashCostUsd ?? (config.prepayEnabled ? 0 : netCashCostUsd),
    geminiApiNetCashCostUsd,
    cashAlert,
    vertexCashAlert,
    belowSafetyFloor,
    monthlyLagWarning: false,
    safetyFloorUsd: config.safetyFloorUsd,
  };
}

// Conservative Gemini Developer API pricing (USD per 1M tokens) used ONLY to fill the 1-6h BigQuery lag window.
// Unknown models default to Pro-tier rates so we err on the safe side against triggering auto-recharge.
export function estimateGeminiApiCostUsd({
  model = '',
  uncached = 0,
  cacheRead = 0,
  cacheWrite = 0,
  output = 0,
  contextTokens = 0,
} = {}) {
  const m = String(model || '').toLowerCase();
  const u = Math.max(0, Number(uncached) || 0);
  const cr = Math.max(0, Number(cacheRead) || 0);
  const cw = Math.max(0, Number(cacheWrite) || 0);
  const out = Math.max(0, Number(output) || 0);
  if (u + cr + cw + out <= 0) return 0;

  let rates;
  if (m.includes('lite')) {
    rates = { input: 0.15, cacheRead: 0.015, cacheWrite: 0.15, output: 0.6 };
  } else if (m.includes('flash') || m.includes('hydrogen') || m.includes('argon')) {
    rates = { input: 0.5, cacheRead: 0.05, cacheWrite: 0.5, output: 3.0 };
  } else if ((Number(contextTokens) || 0) > 200_000) {
    rates = { input: 4.0, cacheRead: 0.4, cacheWrite: 4.0, output: 18.0 };
  } else {
    rates = { input: 2.0, cacheRead: 0.2, cacheWrite: 2.0, output: 12.0 };
  }
  const usd = (u * rates.input + cr * rates.cacheRead + cw * rates.cacheWrite + out * rates.output) / 1_000_000;
  return Math.round(usd * 10000) / 10000;
}

function parseBqTimestampMs(raw) {
  if (!raw) return 0;
  let s = String(raw).trim();
  if (!s) return 0;
  let ms = Date.parse(s);
  if (!Number.isFinite(ms)) {
    s = s.replace(' ', 'T').replace(/\s*UTC$/i, 'Z');
    ms = Date.parse(s);
  }
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

export function computeBqDataLagHours(bqObs, nowTs = Date.now()) {
  const validBqLatestMs = parseBqTimestampMs(bqObs?.latestUsageEnd);
  if (validBqLatestMs <= 0) return null;
  return Math.max(0, Math.round(((nowTs - validBqLatestMs) / 3_600_000) * 10) / 10);
}

export function computePrepaySummary(config, credits, bqObs = null, realtimeLedger = [], { activeMode = 'ultra', nowTs = Date.now() } = {}) {
  const enabled = config.prepayEnabled === true;
  const baselineBalanceUsd = round2(Math.max(0, Number(config.prepayBaselineBalanceUsd || 0)));
  const lastTopupAmountUsd = round2(Math.max(0, Number(config.prepayLastTopupAmountUsd || 0)));
  const thresholdUsd = round2(Math.max(0, Number(config.prepayAutoRechargeThresholdUsd || 0)));
  const rechargeAmountUsd = round2(Math.max(0, Number(config.prepayAutoRechargeAmountUsd || 0)));
  const lagBufferUsd = round2(Math.max(0, Number(config.prepayLagBufferUsd || 0)));
  const autoRechargeEnabled = config.prepayAutoRechargeEnabled === true;

  // BigQuery authoritative non-Vertex cash spend since prepay calibration.
  let bqCashSpentUsd = 0;
  if (bqObs && bqObs.status === 'ok') {
    if (typeof bqObs.prepayCashSinceBaselineUsd === 'number') {
      bqCashSpentUsd = round2(Math.max(0, bqObs.prepayCashSinceBaselineUsd));
    } else if (typeof bqObs.geminiApiNetCashCostUsd === 'number') {
      bqCashSpentUsd = round2(Math.max(0, bqObs.geminiApiNetCashCostUsd));
    }
  }

  // Only sum local BYOK realtime estimates strictly AFTER both calibration time and latest BigQuery usage_end_time.
  const validBqLatestMs = parseBqTimestampMs(bqObs?.latestUsageEnd);
  const cutoffMs = Math.max(Number(config.prepayBaselineAt || 0), validBqLatestMs);

  let realtimeRawUsd = 0;
  let realtimeEntryCount = 0;
  for (const entry of Array.isArray(realtimeLedger) ? realtimeLedger : []) {
    const ts = Number(entry?.ts || 0);
    const usd = Number(entry?.usd || 0);
    if (ts > cutoffMs && usd > 0) {
      realtimeRawUsd += usd;
      realtimeEntryCount += 1;
    }
  }
  realtimeRawUsd = round2(realtimeRawUsd);

  // Gemini API consumes remaining monthly $40 credit before deducting from the prepay wallet.
  const monthlyRoomUsd = Math.max(0, Number(credits?.monthlyRemainingUsd || 0));
  const realtimeSpillUsd = round2(Math.max(0, realtimeRawUsd - monthlyRoomUsd));

  const estimatedBalanceUsd = round2(Math.max(0, baselineBalanceUsd - bqCashSpentUsd - realtimeSpillUsd));
  const autoRechargeGuardLineUsd = round2(autoRechargeEnabled ? (thresholdUsd + lagBufferUsd) : lagBufferUsd);
  const safeSpendableUsd = round2(Math.max(0, estimatedBalanceUsd - autoRechargeGuardLineUsd));

  // Expiry countdown (typically top-up date + 1 year)
  let daysToExpiry = null;
  const expMs = parseDateUtcMs(config.prepayExpiryDate);
  if (expMs) {
    const todayMs = parseDateUtcMs(formatLocalYmd(nowTs));
    daysToExpiry = Math.max(0, Math.ceil((expMs - todayMs) / 86_400_000));
  }

  // BigQuery data freshness / backend delay visibility
  const dataLagHours = computeBqDataLagHours(bqObs, nowTs);
  const bqQueriedAgeH = bqObs?.queriedAt ? Math.max(0, (nowTs - Number(bqObs.queriedAt)) / 3_600_000) : null;
  const dataStaleWarning = enabled && (
    bqObs?.status === 'error'
    || (activeMode === 'byok' && ((dataLagHours !== null && dataLagHours >= 4) || (bqQueriedAgeH !== null && bqQueriedAgeH >= 4)))
  );

  // Mode A strict watch: warn immediately if prepay wallet was touched while free credits remain,
  // and raise high-priority warnings before hitting the auto-recharge trigger threshold (including lag buffer!).
  const freeCreditsLeft = Number(credits?.totalRemainingUsd || 0) > Number(credits?.safetyFloorUsd || 0);
  const touchedWhileCreditsRemain = enabled && freeCreditsLeft && (bqCashSpentUsd > 0.01 || realtimeSpillUsd > 0.01);
  const autoRechargeCritical = enabled && autoRechargeEnabled && estimatedBalanceUsd <= thresholdUsd;
  const autoRechargeRisk = enabled && autoRechargeEnabled && estimatedBalanceUsd <= autoRechargeGuardLineUsd;
  const lowBalanceWarning = enabled && !autoRechargeEnabled && estimatedBalanceUsd <= lagBufferUsd;
  const totalPortfolioUsd = round2(Number(credits?.totalRemainingUsd || 0) + (enabled ? estimatedBalanceUsd : 0));

  return {
    enabled,
    baselineBalanceUsd,
    baselineDate: config.prepayBaselineDate || '',
    baselineAt: Number(config.prepayBaselineAt || 0),
    lastTopupAmountUsd,
    expiryDate: config.prepayExpiryDate || '',
    daysToExpiry,
    bqCashSpentUsd,
    realtimeRawUsd,
    realtimeSpillUsd,
    realtimeEntryCount,
    estimatedBalanceUsd,
    autoRechargeEnabled,
    autoRechargeThresholdUsd: thresholdUsd,
    autoRechargeAmountUsd: rechargeAmountUsd,
    lagBufferUsd,
    autoRechargeGuardLineUsd,
    safeSpendableUsd,
    touchedWhileCreditsRemain,
    autoRechargeRisk,
    autoRechargeCritical,
    lowBalanceWarning,
    dataLagHours,
    dataStaleWarning,
    totalPortfolioUsd,
  };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function safeIdent(id) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(String(id || ''))) throw new Error(`Invalid BigQuery identifier: ${id}`);
  return id;
}

export async function queryBigQueryBilling(config, { getAccessToken, fetchImpl = fetch } = {}) {
  const project = String(config.projectId || '').trim();
  const dataset = String(config.datasetId || 'billing_export').trim();
  if (!project || !config.credentialsPath) {
    return { status: 'unconfigured', message: '未配置 GCP 项目 ID 或服务账号 JSON 路径' };
  }
  const { token } = await getAccessToken(config.credentialsPath);
  const headers = {
    Authorization: `Bearer ${token}`,
    'X-Goog-User-Project': project,
    'Content-Type': 'application/json',
  };
  const base = `${BQ_API_BASE}/${encodeURIComponent(project)}`;

  const tablesRes = await fetchImpl(`${base}/datasets/${encodeURIComponent(dataset)}/tables`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!tablesRes.ok) {
    const txt = await tablesRes.text().catch(() => '');
    return { status: 'error', httpStatus: tablesRes.status, message: txt.slice(0, 260) };
  }
  const tablesJson = await tablesRes.json();
  const tables = (tablesJson.tables || []).map(t => t?.tableReference?.tableId).filter(Boolean);
  const billingTable = tables.find(t => /^gcp_billing_export_v1_[A-Za-z0-9_]+$/.test(t));
  if (!billingTable) {
    return {
      status: 'awaiting_table',
      dataset,
      tables,
      monthlyCreditUsedUsd: 0,
      trialCreditUsedUsd: 0,
      grossCostUsd: 0,
      netCashCostUsd: 0,
      latestUsageEnd: null,
      queriedAt: Date.now(),
    };
  }

  const pId = safeIdent(project);
  const dId = safeIdent(dataset);
  const tId = safeIdent(billingTable);
  const baselineDate = /^\d{4}-\d{2}-\d{2}$/.test(config.monthlyBaselineDate || '')
    ? config.monthlyBaselineDate
    : '2020-01-01';

  const prepayBaselineAt = Number(config.prepayBaselineAt || 0);
  const prepayDateFallback = /^\d{4}-\d{2}-\d{2}$/.test(config.prepayBaselineDate || '')
    ? config.prepayBaselineDate
    : baselineDate;
  const prepaySinceCond = prepayBaselineAt > 0
    ? `usage_start_time >= TIMESTAMP_MILLIS(${Math.floor(prepayBaselineAt)})`
    : `DATE(usage_start_time) >= DATE('${prepayDateFallback}')`;

  const summarySql = `
    SELECT
      ROUND(IFNULL(SUM(cost), 0), 6) AS gross_cost,
      ROUND(IFNULL(SUM((SELECT IFNULL(SUM(c.amount), 0) FROM UNNEST(credits) c)), 0), 6) AS total_credits,
      MAX(CAST(usage_end_time AS STRING)) AS latest_usage_end,
      COUNT(*) AS row_count,
      ROUND(IFNULL(SUM(CASE
        WHEN LOWER(IFNULL(service.description, '')) LIKE '%vertex%' THEN cost + (SELECT IFNULL(SUM(c.amount), 0) FROM UNNEST(credits) c)
        ELSE 0 END), 0), 6) AS vertex_net_cash,
      ROUND(IFNULL(SUM(CASE
        WHEN LOWER(IFNULL(service.description, '')) LIKE '%gemini%' OR LOWER(IFNULL(service.description, '')) LIKE '%generative language%' THEN cost + (SELECT IFNULL(SUM(c.amount), 0) FROM UNNEST(credits) c)
        ELSE 0 END), 0), 6) AS gemini_api_net_cash,
      ROUND(IFNULL(SUM(CASE
        WHEN ${prepaySinceCond} AND NOT (LOWER(IFNULL(service.description, '')) LIKE '%vertex%') THEN cost + (SELECT IFNULL(SUM(c.amount), 0) FROM UNNEST(credits) c)
        ELSE 0 END), 0), 6) AS prepay_cash_since_baseline
    FROM \`${pId}.${dId}.${tId}\`
    WHERE DATE(usage_start_time) >= DATE('${baselineDate}')
  `;
  const creditsSql = `
    SELECT
      c.name AS credit_name,
      c.type AS credit_type,
      invoice.month AS invoice_month,
      ROUND(IFNULL(SUM(c.amount), 0), 6) AS credit_amount
    FROM \`${pId}.${dId}.${tId}\`, UNNEST(credits) AS c
    WHERE DATE(usage_start_time) >= DATE('${baselineDate}')
    GROUP BY credit_name, credit_type, invoice_month
  `;

  const runQuery = async (query) => {
    const r = await fetchImpl(`${base}/queries`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, useLegacySql: false }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(`BigQuery query HTTP ${r.status}: ${txt.slice(0, 220)}`);
    }
    return await r.json();
  };

  const [sumData, credData] = await Promise.all([runQuery(summarySql), runQuery(creditsSql)]);
  const sRow = sumData?.rows?.[0]?.f || [];
  const grossCostUsd = Number(sRow[0]?.v || 0);
  const totalCreditsUsd = Number(sRow[1]?.v || 0); // Credits are negative in GCP billing export
  const latestUsageEnd = sRow[2]?.v || null;
  const rowCount = Number(sRow[3]?.v || 0);
  const hasSplitCols = sRow.length >= 7;
  const vertexNetCashCostUsd = hasSplitCols ? Number(sRow[4]?.v || 0) : null;
  const geminiApiNetCashCostUsd = hasSplitCols ? Number(sRow[5]?.v || 0) : null;
  const prepayCashSinceBaselineUsd = hasSplitCols ? Number(sRow[6]?.v || 0) : null;

  let monthlyCreditUsedUsd = 0;
  let trialCreditUsedUsd = 0;
  let otherCreditUsedUsd = 0;
  let discountCreditUsedUsd = 0;
  const breakdown = [];
  for (const row of credData?.rows || []) {
    const f = row?.f || [];
    const name = String(f[0]?.v || '');
    const type = String(f[1]?.v || '');
    const invMonth = String(f[2]?.v || '');
    const amt = Number(f[3]?.v || 0); // negative means credit applied
    const consumed = Math.max(0, -amt);
    const pool = classifyCreditPool(name, type);
    if (pool === 'monthly') {
      monthlyCreditUsedUsd += consumed;
    } else if (pool === 'trial') {
      trialCreditUsedUsd += consumed;
    } else if (pool === 'discount') {
      discountCreditUsedUsd += consumed;
    } else {
      otherCreditUsedUsd += consumed;
    }
    breakdown.push({ name, type, invoiceMonth: invMonth, consumedUsd: round2(consumed), pool });
  }

  return {
    status: 'ok',
    dataset,
    table: billingTable,
    rowCount,
    grossCostUsd: round2(grossCostUsd),
    totalCreditsUsd: round2(totalCreditsUsd),
    netCashCostUsd: round2(grossCostUsd + totalCreditsUsd),
    ...(hasSplitCols ? {
      vertexNetCashCostUsd: round2(vertexNetCashCostUsd),
      geminiApiNetCashCostUsd: round2(geminiApiNetCashCostUsd),
      prepayCashSinceBaselineUsd: round2(prepayCashSinceBaselineUsd),
    } : {}),
    monthlyCreditUsedUsd: round2(monthlyCreditUsedUsd),
    trialCreditUsedUsd: round2(trialCreditUsedUsd),
    otherCreditUsedUsd: round2(otherCreditUsedUsd),
    discountCreditUsedUsd: round2(discountCreditUsedUsd),
    breakdown,
    latestUsageEnd,
    queriedAt: Date.now(),
  };
}
