import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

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

export function countFutureMonthsBefore(expiryYmd, nowTs = Date.now()) {
  const expMs = parseDateUtcMs(expiryYmd);
  if (!expMs) return 0;
  const now = new Date(nowTs);
  const exp = new Date(expMs);
  let months = (exp.getUTCFullYear() - now.getFullYear()) * 12 + (exp.getUTCMonth() - now.getMonth());
  return Math.max(0, months);
}

export function classifyCreditPool(creditName = '', creditType = '') {
  const hay = `${creditName} ${creditType}`.toLowerCase();
  if (hay.includes('developer program') || hay.includes('credit_type_monthly') || hay.includes('monthly')) {
    return 'monthly';
  }
  if (hay.includes('free credit') || hay.includes('free trial') || hay.includes('starter') || hay.includes('promotional')) {
    return 'trial';
  }
  return 'other';
}

export function computeCreditSummary(config, bqObs = null, nowTs = Date.now()) {
  const todayYmd = formatLocalYmd(nowTs);
  const currentYm = todayYmd.slice(0, 7);
  const baselineYm = (config.monthlyBaselineDate || '').slice(0, 7);

  // If we moved into a new calendar month after the recorded baseline, the monthly pool refreshed.
  const monthRolled = Boolean(baselineYm && baselineYm !== currentYm);
  const monthlyAnchor = monthRolled ? config.monthlyPoolLimitUsd : config.monthlyBaselineRemainingUsd;
  const monthlyUsedBq = Math.max(0, Number(bqObs?.monthlyCreditUsedUsd || 0));
  const trialUsedBq = Math.max(0, Number(bqObs?.trialCreditUsedUsd || 0));

  const monthlyRemainingUsd = Math.max(0, round2(monthlyAnchor - monthlyUsedBq));
  const trialRemainingUsd = Math.max(0, round2(config.trialBaselineRemainingUsd - trialUsedBq));
  const totalRemainingUsd = round2(monthlyRemainingUsd + trialRemainingUsd);

  const monthDaysLeft = daysLeftInMonth(nowTs);
  const monthlyDailyTargetUsd = round2(monthlyRemainingUsd / monthDaysLeft);

  let trialDaysLeft = null;
  let futureMonthlyUsd = 0;
  let combinedDailyTargetUsd = null;
  const expMs = parseDateUtcMs(config.trialExpiryDate);
  if (expMs) {
    const todayMs = parseDateUtcMs(todayYmd);
    trialDaysLeft = Math.max(1, Math.ceil((expMs - todayMs) / 86_400_000));
    futureMonthlyUsd = config.includeFutureMonthlyInTarget
      ? round2(countFutureMonthsBefore(config.trialExpiryDate, nowTs) * config.monthlyPoolLimitUsd)
      : 0;
    combinedDailyTargetUsd = round2((monthlyRemainingUsd + trialRemainingUsd + futureMonthlyUsd) / trialDaysLeft);
  }

  const netCashCostUsd = round2(Number(bqObs?.netCashCostUsd || 0));
  const grossCostUsd = round2(Number(bqObs?.grossCostUsd || 0));
  const cashAlert = netCashCostUsd > 0.01;
  const belowSafetyFloor = totalRemainingUsd <= Number(config.safetyFloorUsd || 0);
  const monthlyLagWarning = monthDaysLeft <= 6 && config.monthlyPoolLimitUsd > 0
    && (monthlyRemainingUsd / config.monthlyPoolLimitUsd) > 0.3;

  return {
    monthlyPoolLimitUsd: config.monthlyPoolLimitUsd,
    monthlyRemainingUsd,
    monthlyUsedBqUsd: round2(monthlyUsedBq),
    monthlyDaysLeft: monthDaysLeft,
    monthlyDailyTargetUsd,
    monthRolled,
    trialPoolLimitUsd: config.trialPoolLimitUsd,
    trialRemainingUsd,
    trialUsedBqUsd: round2(trialUsedBq),
    trialExpiryDate: config.trialExpiryDate || '',
    trialDaysLeft,
    futureMonthlyUsd,
    combinedDailyTargetUsd,
    totalRemainingUsd,
    grossCostUsd,
    netCashCostUsd,
    cashAlert,
    belowSafetyFloor,
    monthlyLagWarning,
    safetyFloorUsd: config.safetyFloorUsd,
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
  const currentMonth = formatLocalYmd().slice(0, 7).replace('-', '');

  const summarySql = `
    SELECT
      ROUND(IFNULL(SUM(cost), 0), 6) AS gross_cost,
      ROUND(IFNULL(SUM((SELECT IFNULL(SUM(c.amount), 0) FROM UNNEST(credits) c)), 0), 6) AS total_credits,
      MAX(CAST(usage_end_time AS STRING)) AS latest_usage_end,
      COUNT(*) AS row_count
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
    LIMIT 60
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

  let monthlyCreditUsedUsd = 0;
  let trialCreditUsedUsd = 0;
  let otherCreditUsedUsd = 0;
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
      if (!invMonth || invMonth === currentMonth) monthlyCreditUsedUsd += consumed;
    } else if (pool === 'trial') {
      trialCreditUsedUsd += consumed;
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
    monthlyCreditUsedUsd: round2(monthlyCreditUsedUsd),
    trialCreditUsedUsd: round2(trialCreditUsedUsd),
    otherCreditUsedUsd: round2(otherCreditUsedUsd),
    breakdown,
    latestUsageEnd,
    queriedAt: Date.now(),
  };
}
