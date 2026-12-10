import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  DEFAULT_BYOK_VAULT_PATH,
  createByokVault,
  deleteSystemByokSecret,
  writeSystemByokSecret,
} from './quota_pilot_byok_vault.mjs';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  const out = { mode: 'ultra', appExe: '', credentialsPath: '', keyId: '', vaultPath: '', delayMs: 0 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--mode' && argv[i + 1]) out.mode = argv[++i];
    else if (k === '--app-exe' && argv[i + 1]) out.appExe = argv[++i];
    else if (k === '--credentials' && argv[i + 1]) out.credentialsPath = argv[++i];
    else if (k === '--key-id' && argv[i + 1]) out.keyId = argv[++i];
    else if (k === '--vault-path' && argv[i + 1]) out.vaultPath = argv[++i];
    else if (k === '--delay-ms' && argv[i + 1]) out.delayMs = Math.max(0, Math.min(30_000, Number(argv[++i]) || 0));
  }
  return out;
}

function ensureEnableAdcFalse() {
  const cfgPath = join(homedir(), '.gemini', 'config', 'config.json');
  if (!existsSync(cfgPath)) return;
  try {
    const data = JSON.parse(readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
    if (data?.userSettings?.enableAdc === true) {
      data.userSettings.enableAdc = false;
      const tmp = `${cfgPath}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
      renameSync(tmp, cfgPath);
    }
  } catch {
    // Do not block relaunch if config.json is momentarily locked.
  }
}

function isAntigravityRunning() {
  try {
    const out = execFileSync('tasklist.exe', ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    });
    return /Antigravity\.exe/i.test(out);
  } catch {
    return false;
  }
}

async function stopAntigravityGracefully() {
  if (!isAntigravityRunning()) return;
  try {
    execFileSync('taskkill.exe', ['/IM', 'Antigravity.exe'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
  } catch {}
  const softDeadline = Date.now() + 8000;
  while (Date.now() < softDeadline && isAntigravityRunning()) {
    await sleep(300);
  }
  if (isAntigravityRunning()) {
    try {
      execFileSync('taskkill.exe', ['/F', '/IM', 'Antigravity.exe'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
    } catch {}
    const hardDeadline = Date.now() + 7000;
    while (Date.now() < hardDeadline && isAntigravityRunning()) {
      await sleep(300);
    }
  }
  // Small settle window so Windows releases single-instance lock & DevToolsActivePort.
  await sleep(600);
}

function resolveAppExe(provided) {
  if (provided && existsSync(provided)) return provided;
  const local = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Programs', 'antigravity', 'Antigravity.exe');
  if (existsSync(local)) return local;
  try {
    const wrapper = readFileSync(join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity', 'bin', 'agy-node.cmd'), 'utf8');
    const m = wrapper.match(/"((?:[a-zA-Z]:\\|\\\\)[^"\r\n]*\\Antigravity\.exe)"/);
    if (m && existsSync(m[1])) return m[1];
  } catch {}
  return local;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.delayMs > 0) await sleep(args.delayMs);
  const appExe = resolveAppExe(args.appExe);
  if (!existsSync(appExe)) process.exit(2);

  // Decrypt selected BYOK key BEFORE stopping Antigravity so a missing/corrupt vault never kills the live app.
  let byokSecret = '';
  if (args.mode === 'byok') {
    const vault = createByokVault({ vaultPath: args.vaultPath || DEFAULT_BYOK_VAULT_PATH });
    const revealed = vault.revealSecret(args.keyId);
    if (!revealed.ok || !revealed.secret) {
      process.exit(3);
    }
    byokSecret = revealed.secret;
  }

  ensureEnableAdcFalse();
  await stopAntigravityGracefully();

  if (args.mode === 'byok') {
    writeSystemByokSecret(byokSecret);
  } else {
    // Always remove antigravity.byok when entering Ultra or Vertex so the desktop app never locks into BYOK mode.
    // The encrypted key remains safely stored in our local DPAPI vault.
    try {
      deleteSystemByokSecret();
    } catch {}
  }

  const env = { ...process.env };
  delete env.AGY_ADC_AUTH;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.GEMINI_API_KEY;
  if (args.mode === 'vertex') {
    env.AGY_ADC_AUTH = 'true';
    if (args.credentialsPath) env.GOOGLE_APPLICATION_CREDENTIALS = args.credentialsPath;
  }

  // Always preserve loopback-only CDP flags so agy-capsule footer pills re-attach immediately.
  const child = spawn(appExe, ['--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1'], {
    cwd: dirname(appExe),
    env,
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  process.exit(0);
}

main().catch(() => process.exit(1));
