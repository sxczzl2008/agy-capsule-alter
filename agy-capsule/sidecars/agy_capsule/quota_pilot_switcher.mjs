import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RELAUNCH_SCRIPT = join(HERE, 'quota_pilot_relaunch.mjs');

export function resolveAntigravityExe() {
  try {
    const wrapper = readFileSync(
      join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity', 'bin', 'agy-node.cmd'),
      'utf8',
    );
    const m = wrapper.match(/"((?:[a-zA-Z]:\\|\\\\)[^"\r\n]*\\Antigravity\.exe)"/);
    if (m && existsSync(m[1])) return m[1];
  } catch {}
  const fallback = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Programs', 'antigravity', 'Antigravity.exe');
  return existsSync(fallback) ? fallback : '';
}

export function resolveStandaloneNodeExe() {
  // Never use Antigravity.exe (ELECTRON_RUN_AS_NODE) to run the relauncher, because relauncher terminates Antigravity.exe!
  if (process.execPath && !/antigravity\.exe$/i.test(process.execPath) && existsSync(process.execPath)) {
    return process.execPath;
  }
  const candidates = [
    join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'),
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'nodejs', 'node.exe'),
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  try {
    const found = execFileSync('where.exe', ['node.exe'], { encoding: 'utf8', windowsHide: true, timeout: 3000 })
      .split(/\r?\n/)
      .map(s => s.trim())
      .find(p => p && existsSync(p) && !/antigravity\.exe$/i.test(p));
    if (found) return found;
  } catch {}
  return '';
}

export function resolveAgyCliExe() {
  const local = join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'agy', 'bin', 'agy.exe');
  if (existsSync(local)) return local;
  try {
    const found = execFileSync('where.exe', ['agy.exe'], { encoding: 'utf8', windowsHide: true, timeout: 3000 })
      .split(/\r?\n/)
      .map(s => s.trim())
      .find(p => p && existsSync(p));
    if (found) return found;
  } catch {}
  return '';
}

function psSingleQuote(str) {
  return `'${String(str || '').replace(/'/g, "''")}'`;
}

export function launchDetachedRelaunch({ mode, credentialsPath = '', keyId = '', vaultPath = '', delayMs = 300 } = {}) {
  if (process.platform !== 'win32') {
    return { ok: false, error: '当前无窗口脱离切换仅支持 Windows 桌面端' };
  }
  if (!['ultra', 'vertex', 'byok'].includes(mode)) {
    return { ok: false, error: `不支持的切换模式: ${mode}` };
  }
  if (mode === 'vertex' && (!credentialsPath || !existsSync(credentialsPath))) {
    return { ok: false, error: '未找到 GCP 服务账号 JSON 文件，请先在设置中配置有效路径' };
  }
  if (mode === 'byok' && !String(keyId || '').trim()) {
    return { ok: false, error: '未指定 Gemini API 密钥，请先在「Gemini API 密钥」面板添加并选择密钥' };
  }
  const appExe = resolveAntigravityExe();
  if (!appExe) {
    return { ok: false, error: '未自动定位到 Antigravity.exe 路径' };
  }
  const nodeExe = resolveStandaloneNodeExe();
  if (!nodeExe) {
    return { ok: false, error: '未找到独立 node.exe，无法脱离 Antigravity 进程执行重启' };
  }

  const argTokens = [
    `"${RELAUNCH_SCRIPT}"`,
    '--mode', mode,
    '--app-exe', `"${appExe}"`,
    '--delay-ms', String(Math.max(0, Number(delayMs) || 0)),
  ];
  if (mode === 'vertex' && credentialsPath) {
    argTokens.push('--credentials', `"${credentialsPath}"`);
  }
  if (mode === 'byok') {
    argTokens.push('--key-id', `"${String(keyId).trim()}"`);
    if (vaultPath) argTokens.push('--vault-path', `"${vaultPath}"`);
  }
  const argString = argTokens.join(' ');

  // Launch through explorer.exe COM Shell.Application with showCmd=0 (SW_HIDE):
  // 1. Zero black console window flash.
  // 2. Runs in Interactive Session 1 under explorer.exe, completely detached from Antigravity's Job Object!
  const psScript = `$sh = New-Object -ComObject Shell.Application; $sh.ShellExecute(${psSingleQuote(nodeExe)}, ${psSingleQuote(argString)}, ${psSingleQuote(HERE)}, '', 0)`;
  try {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript], {
      windowsHide: true,
      timeout: 8000,
    }, (err) => {
      if (err) {
        // Fallback to direct Node detached spawn if COM Shell.Application is unavailable.
        const args = [RELAUNCH_SCRIPT, '--mode', mode, '--app-exe', appExe, '--delay-ms', String(delayMs)];
        if (mode === 'vertex' && credentialsPath) args.push('--credentials', credentialsPath);
        if (mode === 'byok') {
          args.push('--key-id', String(keyId).trim());
          if (vaultPath) args.push('--vault-path', vaultPath);
        }
        const child = spawn(nodeExe, args, { detached: true, windowsHide: true, stdio: 'ignore' });
        child.unref();
      }
    });
    return { ok: true, mode, appExe };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

export function sendWindowsNotification(title, body) {
  if (process.platform !== 'win32') return;
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$n = New-Object System.Windows.Forms.NotifyIcon
$n.Icon = [System.Drawing.SystemIcons]::Information
$n.BalloonTipIcon = [System.Windows.Forms.ToolTipIcon]::Info
$n.BalloonTipTitle = $env:AGY_PILOT_NOTIFY_TITLE
$n.BalloonTipText = $env:AGY_PILOT_NOTIFY_BODY
$n.Visible = $true
$n.ShowBalloonTip(7000)
Start-Sleep -Milliseconds 5500
$n.Dispose()
`;
  try {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], {
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, AGY_PILOT_NOTIFY_TITLE: String(title || 'agy-capsule-alter'), AGY_PILOT_NOTIFY_BODY: String(body || '') },
    });
    child.unref();
  } catch {}
}
