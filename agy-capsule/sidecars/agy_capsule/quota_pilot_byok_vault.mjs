import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PILOT_DATA_DIR, atomicWriteJson, readJsonSafe } from './quota_pilot_config.mjs';

export const DEFAULT_BYOK_VAULT_PATH = join(PILOT_DATA_DIR, 'gemini-byok-vault.json');
export const ANTIGRAVITY_BYOK_TARGET = 'antigravity.byok:gemini_api_key';
export const ANTIGRAVITY_BYOK_USER = 'gemini_api_key';

const GEMINI_MODELS_TEST_URL = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=5';
const DPAPI_PREFIX = 'dpapi-b64:';

const PS_WIN32_CRED_DEF = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class AgyByokCred {
    public const uint CRED_TYPE_GENERIC = 1;
    public const uint CRED_PERSIST_LOCAL_MACHINE = 2;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIAL {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CredReadW(string target, uint type, uint flags, out IntPtr pCred);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CredWriteW([In] ref CREDENTIAL cred, uint flags);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool CredDeleteW(string target, uint type, uint flags);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern void CredFree(IntPtr buffer);

    public static byte[] ReadBytes(string target) {
        IntPtr pCred;
        if (!CredReadW(target, CRED_TYPE_GENERIC, 0, out pCred)) {
            int err = Marshal.GetLastWin32Error();
            if (err == 1168) return null;
            throw new System.ComponentModel.Win32Exception(err);
        }
        try {
            CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(pCred, typeof(CREDENTIAL));
            byte[] data = new byte[cred.CredentialBlobSize];
            if (cred.CredentialBlobSize > 0 && cred.CredentialBlob != IntPtr.Zero) {
                Marshal.Copy(cred.CredentialBlob, data, 0, (int)cred.CredentialBlobSize);
            }
            return data;
        } finally {
            CredFree(pCred);
        }
    }

    public static void WriteBytes(string target, string user, byte[] bytes) {
        IntPtr ptr = Marshal.AllocCoTaskMem(bytes.Length);
        try {
            if (bytes.Length > 0) Marshal.Copy(bytes, 0, ptr, bytes.Length);
            CREDENTIAL cred = new CREDENTIAL();
            cred.Flags = 0;
            cred.Type = CRED_TYPE_GENERIC;
            cred.TargetName = target;
            cred.UserName = user;
            cred.CredentialBlobSize = (uint)bytes.Length;
            cred.CredentialBlob = ptr;
            cred.Persist = CRED_PERSIST_LOCAL_MACHINE;
            if (!CredWriteW(ref cred, 0)) {
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            }
        } finally {
            if (bytes.Length > 0) {
                byte[] zeros = new byte[bytes.Length];
                Marshal.Copy(zeros, 0, ptr, bytes.Length);
            }
            Marshal.FreeCoTaskMem(ptr);
        }
    }

    public static bool DeleteTarget(string target) {
        if (!CredDeleteW(target, CRED_TYPE_GENERIC, 0)) {
            int err = Marshal.GetLastWin32Error();
            if (err == 1168) return false;
            throw new System.ComponentModel.Win32Exception(err);
        }
        return true;
    }
}
"@
`;

function psSingleQuote(str) {
  return `'${String(str || '').replace(/'/g, "''")}'`;
}

export function cleanApiKey(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

export function cleanKeyLabel(raw, fallback = 'Gemini API 密钥') {
  if (typeof raw !== 'string') return fallback;
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 48);
  return s || fallback;
}

export function maskApiKey(secret) {
  const s = cleanApiKey(secret);
  if (!s) return '';
  if (s.length <= 8) return '••••';
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

export function fingerprintApiKey(secret) {
  const s = cleanApiKey(secret);
  if (!s) return '';
  return createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16);
}

function runPowerShellBuffer(script, stdinBuf = Buffer.alloc(0)) {
  if (process.platform !== 'win32') {
    throw new Error('Windows DPAPI / 凭据管理器仅支持 Windows 平台');
  }
  const fullScript = `$ProgressPreference = 'SilentlyContinue'\n${script}`;
  const encoded = Buffer.from(fullScript, 'utf16le').toString('base64');
  return execFileSync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-WindowStyle',
    'Hidden',
    '-EncodedCommand',
    encoded,
  ], {
    input: stdinBuf,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    timeout: 15_000,
    maxBuffer: 1024 * 1024,
  });
}

export function protectDpapi(plaintext) {
  const clean = cleanApiKey(plaintext);
  if (!clean) throw new Error('API Key 不能为空');
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$ms = New-Object System.IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($ms)
$bytes = $ms.ToArray()
if ($bytes.Length -eq 0) { throw 'Empty input' }
$enc = [System.Security.Cryptography.ProtectedData]::Protect($bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Out.Write([Convert]::ToBase64String($enc))
`;
  const out = runPowerShellBuffer(script, Buffer.from(clean, 'utf8')).toString('utf8').trim();
  if (!out) throw new Error('DPAPI 加密返回为空');
  return `${DPAPI_PREFIX}${out}`;
}

export function unprotectDpapi(cipher) {
  const raw = String(cipher || '').trim();
  if (!raw.startsWith(DPAPI_PREFIX)) {
    throw new Error('不支持的密钥密文格式');
  }
  const b64 = raw.slice(DPAPI_PREFIX.length);
  if (!b64) throw new Error('密钥密文为空');
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$ms = New-Object System.IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($ms)
$b64 = [System.Text.Encoding]::UTF8.GetString($ms.ToArray()).Trim()
$enc = [Convert]::FromBase64String($b64)
$plain = [System.Security.Cryptography.ProtectedData]::Unprotect($enc, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
$stdout = [Console]::OpenStandardOutput()
$stdout.Write($plain, 0, $plain.Length)
$stdout.Flush()
`;
  const plainBuf = runPowerShellBuffer(script, Buffer.from(b64, 'utf8'));
  const plain = cleanApiKey(plainBuf.toString('utf8'));
  if (!plain) throw new Error('DPAPI 解密结果为空');
  return plain;
}

export function readSystemByokSecret(target = ANTIGRAVITY_BYOK_TARGET) {
  if (process.platform !== 'win32') return null;
  const script = `
$ErrorActionPreference = 'Stop'
${PS_WIN32_CRED_DEF}
$bytes = [AgyByokCred]::ReadBytes(${psSingleQuote(target)})
if ($null -eq $bytes) { exit 0 }
$stdout = [Console]::OpenStandardOutput()
$stdout.Write($bytes, 0, $bytes.Length)
$stdout.Flush()
`;
  const buf = runPowerShellBuffer(script);
  if (!buf || buf.length === 0) return null;
  const text = cleanApiKey(buf.toString('utf8'));
  return text || null;
}

export function readSystemByokStatus(target = ANTIGRAVITY_BYOK_TARGET) {
  try {
    const secret = readSystemByokSecret(target);
    if (!secret) {
      return { present: false, mask: '', fingerprint: '', target };
    }
    return {
      present: true,
      mask: maskApiKey(secret),
      fingerprint: fingerprintApiKey(secret),
      target,
    };
  } catch (error) {
    return {
      present: false,
      mask: '',
      fingerprint: '',
      target,
      error: String(error?.message || error).slice(0, 200),
    };
  }
}

export function writeSystemByokSecret(apiKey, { target = ANTIGRAVITY_BYOK_TARGET, user = ANTIGRAVITY_BYOK_USER } = {}) {
  const clean = cleanApiKey(apiKey);
  if (!clean) throw new Error('写入系统凭据失败：API Key 不能为空');
  const script = `
$ErrorActionPreference = 'Stop'
${PS_WIN32_CRED_DEF}
$ms = New-Object System.IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($ms)
$bytes = $ms.ToArray()
if ($bytes.Length -eq 0) { throw 'Empty secret' }
[AgyByokCred]::WriteBytes(${psSingleQuote(target)}, ${psSingleQuote(user)}, $bytes)
`;
  runPowerShellBuffer(script, Buffer.from(clean, 'utf8'));
  return { ok: true, target, mask: maskApiKey(clean), fingerprint: fingerprintApiKey(clean) };
}

export function deleteSystemByokSecret(target = ANTIGRAVITY_BYOK_TARGET) {
  if (process.platform !== 'win32') return { ok: true, existed: false, target };
  const script = `
$ErrorActionPreference = 'Stop'
${PS_WIN32_CRED_DEF}
$deleted = [AgyByokCred]::DeleteTarget(${psSingleQuote(target)})
if ($deleted) { [Console]::Out.Write('1') } else { [Console]::Out.Write('0') }
`;
  const out = runPowerShellBuffer(script).toString('utf8').trim();
  return { ok: true, existed: out === '1', target };
}

function normalizeVaultDoc(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawKeys = Array.isArray(src.keys) ? src.keys : [];
  const seen = new Set();
  const keys = [];
  for (const k of rawKeys) {
    if (!k || typeof k !== 'object') continue;
    const id = String(k.id || '').trim();
    const cipher = String(k.cipher || '').trim();
    if (!id || !cipher || seen.has(id)) continue;
    seen.add(id);
    keys.push({
      id,
      label: cleanKeyLabel(k.label, 'Gemini API 密钥'),
      mask: String(k.mask || '••••').slice(0, 24),
      fingerprint: String(k.fingerprint || '').slice(0, 32),
      cipher,
      createdAt: Number(k.createdAt) || 0,
      updatedAt: Number(k.updatedAt) || 0,
      lastTestedAt: Number(k.lastTestedAt) || 0,
      lastTestOk: typeof k.lastTestOk === 'boolean' ? k.lastTestOk : null,
      lastTestMessage: String(k.lastTestMessage || '').slice(0, 180),
    });
  }
  let selectedKeyId = typeof src.selectedKeyId === 'string' ? src.selectedKeyId.trim() : '';
  if (!keys.some(k => k.id === selectedKeyId)) {
    selectedKeyId = keys[0]?.id || '';
  }
  return { version: 1, selectedKeyId, keys };
}

export function createByokVault({
  vaultPath = DEFAULT_BYOK_VAULT_PATH,
  protectFn = protectDpapi,
  unprotectFn = unprotectDpapi,
  credBridge = {
    readStatus: readSystemByokStatus,
    readSecret: readSystemByokSecret,
    writeSecret: writeSystemByokSecret,
    deleteSecret: deleteSystemByokSecret,
  },
  fetchImpl = fetch,
  now = Date.now,
} = {}) {
  function load() {
    if (!existsSync(vaultPath)) return { version: 1, selectedKeyId: '', keys: [] };
    return normalizeVaultDoc(readJsonSafe(vaultPath, null));
  }

  function save(doc) {
    const normalized = normalizeVaultDoc(doc);
    atomicWriteJson(vaultPath, normalized);
    return normalized;
  }

  function sanitizeDoc(doc) {
    return {
      version: 1,
      selectedKeyId: doc.selectedKeyId,
      keys: doc.keys.map(({ cipher: _cipher, ...pub }) => pub),
    };
  }

  function getSummary() {
    return sanitizeDoc(load());
  }

  function addKey({ label = '', apiKey = '', setAsSelected = true } = {}) {
    const clean = cleanApiKey(apiKey);
    if (!clean) return { ok: false, error: '请输入有效的 Gemini API Key' };
    if (/\s/.test(clean)) return { ok: false, error: 'API Key 不能包含空格或换行符' };
    if (clean.length < 12) return { ok: false, error: 'API Key 长度过短，请确认是否粘贴完整' };

    const doc = load();
    const fp = fingerprintApiKey(clean);
    const mask = maskApiKey(clean);
    const ts = now();
    const existing = doc.keys.find(k => k.fingerprint && k.fingerprint === fp);
    const cipher = protectFn(clean);

    if (existing) {
      existing.label = cleanKeyLabel(label, existing.label);
      existing.mask = mask;
      existing.cipher = cipher;
      existing.updatedAt = ts;
      if (setAsSelected !== false) doc.selectedKeyId = existing.id;
      const saved = save(doc);
      return {
        ok: true,
        deduplicated: true,
        key: sanitizeDoc(saved).keys.find(k => k.id === existing.id),
        vault: sanitizeDoc(saved),
      };
    }

    const id = `key_${randomBytes(6).toString('hex')}`;
    const defaultLabel = `Gemini Key ${doc.keys.length + 1}`;
    const entry = {
      id,
      label: cleanKeyLabel(label, defaultLabel),
      mask,
      fingerprint: fp,
      cipher,
      createdAt: ts,
      updatedAt: ts,
      lastTestedAt: 0,
      lastTestOk: null,
      lastTestMessage: '',
    };
    doc.keys.push(entry);
    if (setAsSelected !== false || !doc.selectedKeyId) doc.selectedKeyId = id;
    const saved = save(doc);
    return {
      ok: true,
      deduplicated: false,
      key: sanitizeDoc(saved).keys.find(k => k.id === id),
      vault: sanitizeDoc(saved),
    };
  }

  function selectKey(keyId) {
    const doc = load();
    const target = doc.keys.find(k => k.id === String(keyId || '').trim());
    if (!target) return { ok: false, error: '未找到指定的密钥记录' };
    doc.selectedKeyId = target.id;
    const saved = save(doc);
    return { ok: true, vault: sanitizeDoc(saved) };
  }

  function renameKey(keyId, label) {
    const doc = load();
    const target = doc.keys.find(k => k.id === String(keyId || '').trim());
    if (!target) return { ok: false, error: '未找到指定的密钥记录' };
    const clean = cleanKeyLabel(label, '');
    if (!clean) return { ok: false, error: '备注名称不能为空' };
    target.label = clean;
    target.updatedAt = now();
    const saved = save(doc);
    return { ok: true, vault: sanitizeDoc(saved) };
  }

  function deleteKey(keyId) {
    const doc = load();
    const id = String(keyId || '').trim();
    const before = doc.keys.length;
    doc.keys = doc.keys.filter(k => k.id !== id);
    if (doc.keys.length === before) return { ok: false, error: '未找到指定的密钥记录' };
    if (doc.selectedKeyId === id) doc.selectedKeyId = doc.keys[0]?.id || '';
    const saved = save(doc);
    return { ok: true, vault: sanitizeDoc(saved) };
  }

  function revealSecret(keyId = '') {
    const doc = load();
    const id = String(keyId || doc.selectedKeyId || '').trim();
    const target = doc.keys.find(k => k.id === id);
    if (!target) return { ok: false, error: '未在保险箱中找到可用的 Gemini API Key' };
    try {
      const secret = unprotectFn(target.cipher);
      return { ok: true, id: target.id, label: target.label, mask: target.mask, fingerprint: target.fingerprint, secret };
    } catch (error) {
      return { ok: false, error: `密钥解密失败: ${error?.message || error}` };
    }
  }

  function importSystemKey(label = '') {
    let secret = null;
    try {
      secret = credBridge.readSecret();
    } catch (error) {
      return { ok: false, error: `读取系统凭据失败: ${error?.message || error}` };
    }
    if (!secret) return { ok: false, error: '系统凭据管理器中当前未保存 antigravity.byok 密钥' };
    return addKey({ label: cleanKeyLabel(label, '从系统导入的 Gemini Key'), apiKey: secret, setAsSelected: true });
  }

  async function testKey(keyId = '') {
    const revealed = revealSecret(keyId);
    if (!revealed.ok) return revealed;
    const started = now();
    let ok = false;
    let message = '';
    let modelCount = 0;
    let sampleModels = [];
    try {
      const res = await fetchImpl(GEMINI_MODELS_TEST_URL, {
        method: 'GET',
        headers: {
          'x-goog-api-key': revealed.secret,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12_000),
      });
      const elapsedMs = Math.max(0, now() - started);
      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        const models = Array.isArray(body?.models) ? body.models : [];
        modelCount = models.length;
        sampleModels = models
          .map(m => String(m?.name || '').replace(/^models\//, ''))
          .filter(Boolean)
          .slice(0, 3);
        ok = true;
        message = sampleModels.length
          ? `测通 (${elapsedMs}ms) · 可见 ${sampleModels.join(', ')}`
          : `测通 (${elapsedMs}ms)`;
      } else {
        const errBody = await res.json().catch(() => ({}));
        const detail = String(errBody?.error?.message || res.statusText || `HTTP ${res.status}`).slice(0, 120);
        message = `HTTP ${res.status}: ${detail}`;
      }
    } catch (error) {
      message = `网络请求失败: ${String(error?.message || error).slice(0, 120)}`;
    }

    const doc = load();
    const target = doc.keys.find(k => k.id === revealed.id);
    if (target) {
      target.lastTestedAt = now();
      target.lastTestOk = ok;
      target.lastTestMessage = message;
      save(doc);
    }
    return {
      ok,
      id: revealed.id,
      label: revealed.label,
      mask: revealed.mask,
      elapsedMs: Math.max(0, now() - started),
      modelCount,
      sampleModels,
      message,
      vault: getSummary(),
    };
  }

  function readSystemStatus() {
    return credBridge.readStatus();
  }

  function injectKeyToSystem(keyId = '') {
    const revealed = revealSecret(keyId);
    if (!revealed.ok) return revealed;
    try {
      const written = credBridge.writeSecret(revealed.secret);
      return { ok: true, id: revealed.id, label: revealed.label, ...written };
    } catch (error) {
      return { ok: false, error: `写入系统凭据失败: ${error?.message || error}` };
    }
  }

  function clearSystemKey() {
    try {
      return credBridge.deleteSecret();
    } catch (error) {
      return { ok: false, error: `移除系统凭据失败: ${error?.message || error}` };
    }
  }

  return {
    path: vaultPath,
    getSummary,
    addKey,
    selectKey,
    renameKey,
    deleteKey,
    revealSecret,
    importSystemKey,
    testKey,
    readSystemStatus,
    injectKeyToSystem,
    clearSystemKey,
  };
}
