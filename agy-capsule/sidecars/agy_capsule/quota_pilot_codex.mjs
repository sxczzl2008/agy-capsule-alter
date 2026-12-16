// Non-PII Codex 5h/weekly quota reader & Antigravity-vs-Codex dispatch balance advisor.
// Zero console flashes on Windows (uses windowsHide: true, never invokes PowerShell/cmd.exe).

import { execFile, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const DEFAULT_OVERSEER_RATE_LIMITS_PATH = join(
  homedir(),
  '.gemini',
  'antigravity',
  'plugin_data',
  'agy-whip-codex',
  'rate-limits.json',
);

export const DEFAULT_CODEX_CACHE_MAX_AGE_MS = 4 * 60 * 1000;
const PROBE_TIMEOUT_MS = 9_000;
const HEADLESS_DISABLED_MCP_SERVERS = ['node_repl', 'windows_mcp'];

function isRecord(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function positiveNumber(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function nonNegativeBalance(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function sanitizePlanType(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^[A-Za-z0-9_-]{1,32}$/.test(s) ? s : '';
}

function isFileSafe(p) {
  if (!p || typeof p !== 'string') return false;
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function readCodexConfigText(env = process.env) {
  const codexHome = env.CODEX_HOME || join(homedir(), '.codex');
  const cfgPath = join(codexHome, 'config.toml');
  try {
    return existsSync(cfgPath) ? readFileSync(cfgPath, 'utf8') : '';
  } catch {
    return '';
  }
}

function isValidCodexDesktopBinary(candidate) {
  if (!isFileSafe(candidate)) return false;
  return isFileSafe(join(dirname(candidate), 'codex-code-mode-host.exe'));
}

export function buildCodexProbeArgs(configText = '') {
  const args = ['app-server', '--stdio', '-c', 'notify=[]'];
  for (const name of HEADLESS_DISABLED_MCP_SERVERS) {
    const re = new RegExp(`^\\s*\\[mcp_servers\\.(?:${name}|"${name}"|'${name}')\\]`, 'm');
    if (re.test(configText)) {
      args.push('-c', `mcp_servers.${name}.enabled=false`);
    }
  }
  return args;
}

export function resolveCodexProbeLaunchSpec({ env = process.env, platform = process.platform } = {}) {
  const configText = readCodexConfigText(env);
  const args = buildCodexProbeArgs(configText);

  const override = env.CODEX_BINARY_PATH;
  if (override && isFileSafe(override)) {
    return { command: override, args };
  }

  if (platform === 'win32') {
    const single = configText.match(/CODEX_CLI_PATH\s*=\s*'([^']+)'/);
    const dbl = configText.match(/CODEX_CLI_PATH\s*=\s*"([^"]+)"/);
    const configured = single ? single[1] : dbl ? dbl[1].replace(/\\\\/g, '\\') : '';
    if (isValidCodexDesktopBinary(configured)) {
      return { command: configured, args };
    }

    const localAppData = env.LOCALAPPDATA;
    if (localAppData) {
      const binRoot = join(localAppData, 'OpenAI', 'Codex', 'bin');
      try {
        if (existsSync(binRoot)) {
          const candidates = readdirSync(binRoot, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => join(binRoot, d.name, 'codex.exe'))
            .filter(isValidCodexDesktopBinary)
            .map(p => ({ p, mtime: statSync(p).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime);
          if (candidates[0]?.p) return { command: candidates[0].p, args };
        }
      } catch {}
    }

    const codexHome = env.CODEX_HOME || join(homedir(), '.codex');
    const pluginServer = join(codexHome, 'plugins', '.plugin-appserver', 'codex.exe');
    if (isValidCodexDesktopBinary(pluginServer)) {
      return { command: pluginServer, args };
    }

    const programFiles = env.ProgramW6432 || env.ProgramFiles;
    if (programFiles) {
      const winApps = join(programFiles, 'WindowsApps');
      try {
        if (existsSync(winApps)) {
          const dirs = readdirSync(winApps)
            .filter(d => d.startsWith('OpenAI.Codex_'))
            .map(d => join(winApps, d, 'app', 'resources', 'codex.exe'))
            .filter(isFileSafe)
            .map(p => ({ p, mtime: statSync(p).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime);
          if (dirs[0]?.p) return { command: dirs[0].p, args };
        }
      } catch {}
    }

    const appData = env.APPDATA;
    const codexJs = appData ? join(appData, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js') : '';
    if (codexJs && isFileSafe(codexJs)) {
      return { command: process.execPath, args: [codexJs, ...args] };
    }
    return null;
  }

  return { command: 'codex', args };
}

export function formatCodexWindowLabel(windowDurationMins, fallback = '窗口') {
  if (!Number.isFinite(windowDurationMins) || windowDurationMins <= 0) return fallback;
  if (windowDurationMins === 10_080) return '周';
  if (windowDurationMins < 60) return `${Math.round(windowDurationMins)}m`;
  if (windowDurationMins < 1440) return `${Math.round(windowDurationMins / 60)}h`;
  return `${Math.round(windowDurationMins / 1440)}d`;
}

function buildNormalizedWindow(raw, observedAtMs, nowMs, fallbackLabel) {
  if (!isRecord(raw)) return null;
  let remainingPct = null;
  if (Number.isFinite(raw.remainingPercent)) {
    remainingPct = Math.round(Math.max(0, Math.min(100, raw.remainingPercent)));
  } else if (Number.isFinite(raw.usedPercent)) {
    remainingPct = Math.round(Math.max(0, Math.min(100, 100 - raw.usedPercent)));
  }
  if (remainingPct === null) return null;

  const windowDurationMins = positiveNumber(raw.windowDurationMins);
  const resetsAtSec = positiveNumber(raw.resetsAt);
  const resetPassed = resetsAtSec !== null ? nowMs / 1000 >= resetsAtSec : false;
  return {
    remainingPct,
    usedPct: 100 - remainingPct,
    windowDurationMins,
    label: formatCodexWindowLabel(windowDurationMins, fallbackLabel),
    resetsAtSec,
    resetsAt: resetsAtSec !== null ? new Date(resetsAtSec * 1000).toISOString() : '',
    resetPassed,
    observedAtMs: Number.isFinite(raw.observedAtMs) ? raw.observedAtMs : observedAtMs,
  };
}

function classifyWindows(primaryWin, secondaryWin) {
  let fiveHour = null;
  let weekly = null;
  const assign = (win, defaultSlot) => {
    if (!win) return;
    const mins = win.windowDurationMins;
    if (mins !== null) {
      if (mins <= 1440) {
        if (!fiveHour) fiveHour = win;
        else if (!weekly) weekly = win;
      } else {
        if (!weekly) weekly = win;
        else if (!fiveHour) fiveHour = win;
      }
      return;
    }
    if (defaultSlot === 'fiveHour') {
      if (!fiveHour) fiveHour = win;
      else if (!weekly) weekly = win;
    } else {
      if (!weekly) weekly = win;
      else if (!fiveHour) fiveHour = win;
    }
  };
  assign(primaryWin, 'fiveHour');
  assign(secondaryWin, 'weekly');
  return { fiveHour, weekly };
}

export function summarizeCodexQuota(normalized, { nowMs = Date.now(), source = 'none' } = {}) {
  if (!normalized || normalized.status === 'unavailable' || normalized.status === 'unsupported') {
    return {
      available: false,
      status: normalized?.status || 'unavailable',
      observedAt: normalized?.observedAtMs || 0,
      source,
      planType: '',
      fiveHour: null,
      weekly: null,
      fiveHourPct: null,
      weeklyPct: null,
      fiveHourReset: '',
      weeklyReset: '',
      minPct: null,
      resetPassed: false,
      credits: null,
      resetCreditsAvailable: 0,
      resetCreditExpiresAt: '',
      pillText: '',
    };
  }

  const obsAt = Number(normalized.observedAtMs) || nowMs;
  const primary = buildNormalizedWindow(normalized.primary, obsAt, nowMs, '5h');
  const secondary = buildNormalizedWindow(normalized.secondary, obsAt, nowMs, '周');
  const { fiveHour, weekly } = classifyWindows(primary, secondary);
  const credits = isRecord(normalized.credits)
    ? {
        hasCredits: Boolean(normalized.credits.hasCredits),
        unlimited: Boolean(normalized.credits.unlimited),
        balance: nonNegativeBalance(normalized.credits.balance),
      }
    : null;
  const planType = sanitizePlanType(normalized.planType);
  const resetCreditsAvailable = Number.isSafeInteger(normalized.resetCreditsAvailable) && normalized.resetCreditsAvailable > 0
    ? normalized.resetCreditsAvailable
    : 0;
  const resetExpSec = positiveNumber(normalized.resetCreditExpiresAt);
  const resetCreditExpiresAt = resetExpSec !== null ? new Date(resetExpSec * 1000).toISOString() : '';

  const windows = [fiveHour, weekly].filter(Boolean);
  const available = windows.length > 0 || Boolean(credits?.unlimited);
  const activePcts = windows.filter(w => !w.resetPassed).map(w => w.remainingPct);
  const allPcts = windows.map(w => w.remainingPct);
  const minPct = activePcts.length ? Math.min(...activePcts) : (allPcts.length ? Math.min(...allPcts) : null);
  const resetPassed = windows.length > 0 && windows.some(w => w.resetPassed);

  let pillText = '';
  if (available) {
    if (fiveHour && weekly) {
      const fPart = fiveHour.resetPassed ? `${fiveHour.label}待刷` : `${fiveHour.label}${fiveHour.remainingPct}%`;
      const wPart = weekly.resetPassed ? `${weekly.label}待刷` : `${weekly.label}${weekly.remainingPct}%`;
      pillText = `CDX ${fPart}·${wPart}`;
    } else if (weekly) {
      pillText = weekly.resetPassed ? `CDX ${weekly.label}待刷新` : `CDX ${weekly.label}${weekly.remainingPct}%`;
    } else if (fiveHour) {
      pillText = fiveHour.resetPassed ? `CDX ${fiveHour.label}待刷新` : `CDX ${fiveHour.label}${fiveHour.remainingPct}%`;
    } else if (credits?.unlimited) {
      pillText = 'CDX 无限';
    }
  }

  return {
    available,
    status: available ? (resetPassed ? 'stale' : 'available') : 'unknown',
    observedAt: obsAt,
    source,
    planType,
    fiveHour,
    weekly,
    fiveHourPct: fiveHour ? fiveHour.remainingPct : null,
    weeklyPct: weekly ? weekly.remainingPct : null,
    fiveHourReset: fiveHour?.resetsAt || '',
    weeklyReset: weekly?.resetsAt || '',
    minPct,
    resetPassed,
    credits,
    resetCreditsAvailable,
    resetCreditExpiresAt,
    pillText,
  };
}

export function parseCodexRateLimitsRpc(raw, nowMs = Date.now()) {
  const selected = raw?.rateLimitsByLimitId?.codex ?? raw?.rateLimits;
  if (!isRecord(selected) || (selected.limitId != null && selected.limitId !== 'codex')) {
    return null;
  }

  let resetCreditsAvailable = 0;
  let resetCreditExpiresAt = null;
  if (isRecord(raw?.rateLimitResetCredits)) {
    const list = Array.isArray(raw.rateLimitResetCredits.credits) ? raw.rateLimitResetCredits.credits : [];
    let fromList = 0;
    for (const item of list) {
      if (!isRecord(item) || item.status !== 'available') continue;
      fromList += 1;
      const exp = positiveNumber(item.expiresAt);
      if (exp !== null && (resetCreditExpiresAt === null || exp < resetCreditExpiresAt)) {
        resetCreditExpiresAt = exp;
      }
    }
    const declared = Number.isSafeInteger(raw.rateLimitResetCredits.availableCount) && raw.rateLimitResetCredits.availableCount >= 0
      ? raw.rateLimitResetCredits.availableCount
      : null;
    resetCreditsAvailable = declared ?? fromList;
  }

  return summarizeCodexQuota({
    status: 'available',
    observedAtMs: nowMs,
    primary: selected.primary,
    secondary: selected.secondary,
    credits: selected.credits,
    planType: selected.planType,
    resetCreditsAvailable,
    resetCreditExpiresAt,
  }, { nowMs, source: 'app-server' });
}

export function readOverseerRateLimitsCache({
  cachePath = DEFAULT_OVERSEER_RATE_LIMITS_PATH,
  nowMs = Date.now(),
  maxAgeMs = DEFAULT_CODEX_CACHE_MAX_AGE_MS,
} = {}) {
  try {
    if (!cachePath || !existsSync(cachePath)) return null;
    const raw = JSON.parse(readFileSync(cachePath, 'utf8'));
    const samples = raw?.samples;
    if (!isRecord(samples) || samples.status !== 'available') return null;

    const obsTimes = [samples.primary?.observedAtMs, samples.secondary?.observedAtMs, raw?.refresh?.lastSuccessAtMs]
      .filter(v => Number.isFinite(v) && v > 0);
    const observedAtMs = obsTimes.length ? Math.max(...obsTimes) : 0;
    if (!observedAtMs || (maxAgeMs > 0 && nowMs - observedAtMs > maxAgeMs)) return null;

    const summary = summarizeCodexQuota({
      status: 'available',
      observedAtMs,
      primary: samples.primary,
      secondary: samples.secondary,
      credits: samples.credits,
      planType: samples.meta?.planType || '',
      resetCreditsAvailable: samples.meta?.resetCreditsAvailable || 0,
      resetCreditExpiresAt: samples.meta?.resetCreditExpiresAt || null,
    }, { nowMs, source: 'overseer-cache' });

    if (!summary.available || summary.resetPassed) return null;
    return summary;
  } catch {
    return null;
  }
}

function forceKillTree(child) {
  if (!child?.pid) return;
  try {
    child.kill();
  } catch {}
  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 4000 }, () => {});
    } catch {}
  }
}

export function probeCodexQuota({
  env = process.env,
  platform = process.platform,
  timeoutMs = PROBE_TIMEOUT_MS,
  now = Date.now,
  spawnImpl = spawn,
} = {}) {
  const spec = resolveCodexProbeLaunchSpec({ env, platform });
  if (!spec) {
    return Promise.resolve(summarizeCodexQuota({ status: 'unavailable' }, { nowMs: now(), source: 'none' }));
  }

  return new Promise(resolve => {
    let settled = false;
    let buf = '';
    let child = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child && child.exitCode === null && child.signalCode === null) {
        try { child.stdin?.end(); } catch {}
        const killTimer = setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) forceKillTree(child);
        }, 300);
        killTimer.unref?.();
        try { child.kill(); } catch {}
      }
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish(summarizeCodexQuota({ status: 'unavailable' }, { nowMs: now(), source: 'timeout' }));
    }, timeoutMs);
    timer.unref?.();

    try {
      child = spawnImpl(spec.command, spec.args, {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        env,
      });
    } catch {
      finish(summarizeCodexQuota({ status: 'unavailable' }, { nowMs: now(), source: 'spawn-error' }));
      return;
    }

    const send = (obj) => {
      try {
        child.stdin?.write(`${JSON.stringify(obj)}\n`);
      } catch {}
    };

    child.stdout?.setEncoding?.('utf8');
    child.stdout?.on('data', chunk => {
      buf += String(chunk || '');
      if (buf.length > 512 * 1024) {
        finish(summarizeCodexQuota({ status: 'unavailable' }, { nowMs: now(), source: 'overflow' }));
        return;
      }
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id === 1) {
          if (msg.error) {
            finish(summarizeCodexQuota({ status: 'unsupported' }, { nowMs: now(), source: 'app-server' }));
            return;
          }
          send({ method: 'initialized', params: {} });
          send({ jsonrpc: '2.0', id: 2, method: 'account/rateLimits/read', params: {} });
        } else if (msg.id === 2) {
          if (msg.error) {
            finish(summarizeCodexQuota({ status: 'unsupported' }, { nowMs: now(), source: 'app-server' }));
            return;
          }
          const parsed = parseCodexRateLimitsRpc(msg.result, now());
          finish(parsed || summarizeCodexQuota({ status: 'unsupported' }, { nowMs: now(), source: 'app-server' }));
          return;
        }
      }
    });

    child.on('error', () => {
      finish(summarizeCodexQuota({ status: 'unavailable' }, { nowMs: now(), source: 'error' }));
    });
    child.on('exit', () => {
      finish(summarizeCodexQuota({ status: 'unavailable' }, { nowMs: now(), source: 'exit' }));
    });

    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'agy-capsule-quota-probe', version: '1.0.0' }, capabilities: {} },
    });
  });
}

export function computeDispatchBalanceAdvice(ultra, codex, nowMs = Date.now()) {
  if (!codex?.available || codex.resetPassed) return null;
  const cdxMin = typeof codex.minPct === 'number' ? codex.minPct : null;
  const cdxWk = typeof codex.weeklyPct === 'number' ? codex.weeklyPct : cdxMin;
  if (cdxMin === null) return null;

  const agyWk = typeof ultra?.geminiWkPct === 'number' ? ultra.geminiWkPct : null;
  const agy5h = typeof ultra?.gemini5hPct === 'number' ? ultra.gemini5hPct : null;
  const agyMin = typeof ultra?.minGeminiPct === 'number' ? ultra.minGeminiPct : agyWk;

  // Expiring Codex weekly quota within 24h while still >= 30% remaining
  if (codex.weekly?.resetsAtSec && typeof codex.weeklyPct === 'number' && codex.weeklyPct >= 30) {
    const hrsLeft = (codex.weekly.resetsAtSec * 1000 - nowMs) / 3_600_000;
    if (hrsLeft > 0 && hrsLeft <= 24) {
      return {
        level: 'codex',
        short: '优先消耗 Codex',
        text: `Codex 约 ${Math.max(1, Math.ceil(hrsLeft))}h 后重置且尚余 ${codex.weeklyPct}%，建议优先派给 Codex 避免浪费`,
      };
    }
  }

  if (agyMin !== null && agyMin <= 25 && cdxMin <= 25) {
    return {
      level: 'warn',
      short: '双边偏紧',
      text: `双边额度均偏紧（反重力 ${agyMin}% · Codex ${cdxMin}%），建议控制大上下文或切 Vertex 赠金`,
    };
  }

  if (cdxMin <= 15) {
    return {
      level: 'agy',
      short: '反重力主力',
      text: `Codex 剩余偏低 (${cdxMin}%)，建议暂由反重力主力施工`,
    };
  }

  if (cdxMin >= 85 && ((agyWk !== null && agyWk <= 75) || (agy5h !== null && agy5h <= 50))) {
    const agyDesc = agyWk !== null ? `反重力周 ${agyWk}%` : `反重力 5h ${agy5h}%`;
    const cdxDesc = codex.weeklyPct !== null ? `Codex 周 ${codex.weeklyPct}%` : `Codex ${cdxMin}%`;
    return {
      level: 'codex',
      short: '可分流 Codex',
      text: `${cdxDesc} 充裕而 ${agyDesc}，建议把独立编码/验收任务分流给 Codex 均衡消耗`,
    };
  }

  if (agyWk !== null && agyWk >= 85 && cdxWk !== null && cdxWk <= 35) {
    return {
      level: 'agy',
      short: '反重力主力',
      text: `反重力周额度充裕 (${agyWk}%)，建议反重力主力施工以保留 Codex (${cdxWk}%)`,
    };
  }

  return {
    level: 'balanced',
    short: '双边均衡',
    text: `双边水位均衡${agyWk !== null ? `（反重力周 ${agyWk}% · Codex ${cdxMin}%）` : `（Codex ${cdxMin}%）`}，按分工正常调度`,
  };
}
