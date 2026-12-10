import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..');

export const FORBIDDEN_FILENAMES = Object.freeze([
  'gemini-byok-vault.json',
  'quota-pilot-config.json',
  'quota-pilot-state.json',
  'quota-pilot-hook-memo.json',
  'alter-workbench-config.json',
  'alter-translate-cache.json',
  '.env',
]);

const FORBIDDEN_FILE_PATTERNS = Object.freeze([
  /^\.env(\..+)?$/i,
  /\.(pem|key|p12|pfx)$/i,
  /(service[-_]?account|credentials|byok[-_]?vault|secrets?)\.json$/i,
]);

const SYNTHETIC_TEST_MARKER = /(MOCK|DUMMY|FAKE|SELFTEST|THREEWAY_TEST|test-secret|example|demo|ABCDEF|xxxx|placeholder)/i;

const SECRET_RULES = Object.freeze([
  { name: 'google-api-key', re: /AIza[0-9A-Za-z_-]{20,}/g, allowSyntheticInTests: true },
  { name: 'openai-or-anthropic-key', re: /\bsk-(?:proj-|ant-)?[0-9A-Za-z_-]{16,}/g, allowSyntheticInTests: true },
  { name: 'dpapi-ciphertext', re: /dpapi-b64:[A-Za-z0-9+/=]{16,}/g, allowSyntheticInTests: false },
  { name: 'private-key-block', re: /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/g, allowSyntheticInTests: false },
  { name: 'gcp-private-key-id', re: /"private_key_id"\s*:\s*"[0-9a-f]{16,}"/gi, allowSyntheticInTests: false },
  { name: 'gcp-service-account-email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.iam\.gserviceaccount\.com/gi, allowSyntheticInTests: true },
  { name: 'gcp-numeric-project-id', re: /\bgen-lang-client-\d{6,}\b/g, allowSyntheticInTests: false },
  { name: 'gcp-billing-account-id', re: /\b[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}\b/g, allowSyntheticInTests: true },
]);

export function isForbiddenPrivatePath(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').trim();
  const base = basename(norm);
  if (!base) return false;
  if (FORBIDDEN_FILENAMES.includes(base.toLowerCase())) return true;
  return FORBIDDEN_FILE_PATTERNS.some(re => re.test(base));
}

export function scanTextForSecrets(text, relPath = '') {
  const findings = [];
  const norm = String(relPath || '').replace(/\\/g, '/');
  const isTestFile = /(^|\/)test\//.test(norm);
  const lines = String(text || '').split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || line.length > 50_000) continue;
    for (const rule of SECRET_RULES) {
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(line)) !== null) {
        const hit = m[0];
        if (isTestFile && rule.allowSyntheticInTests && (SYNTHETIC_TEST_MARKER.test(hit) || SYNTHETIC_TEST_MARKER.test(line))) {
          continue;
        }
        findings.push({
          file: norm || '<diff>',
          line: i + 1,
          rule: rule.name,
          preview: `${hit.slice(0, 6)}…(len=${hit.length})`,
        });
      }
    }
  }
  return findings;
}

function listTrackedFiles(repoRoot) {
  const out = execFileSync('git', ['-C', repoRoot, 'ls-files', '-z'], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  return out.split('\0').filter(Boolean);
}

export function auditRepositoryPrivacy(repoRoot = REPO_ROOT) {
  const files = listTrackedFiles(repoRoot);
  const findings = [];
  for (const rel of files) {
    if (isForbiddenPrivatePath(rel)) {
      findings.push({ file: rel, line: 0, rule: 'forbidden-private-file', preview: basename(rel) });
      continue;
    }
    const full = resolve(repoRoot, rel);
    try {
      const st = statSync(full);
      if (!st.isFile() || st.size > 2 * 1024 * 1024) continue;
      const buf = readFileSync(full);
      if (buf.includes(0)) continue; // skip binary assets
      findings.push(...scanTextForSecrets(buf.toString('utf8'), rel));
    } catch {}
  }
  return { ok: findings.length === 0, scannedFiles: files.length, findings };
}

export function auditGitRangePrivacy(rangeSpec, repoRoot = REPO_ROOT) {
  const rangeArgs = Array.isArray(rangeSpec) ? rangeSpec : [String(rangeSpec)];
  const findings = [];
  const names = execFileSync('git', ['-C', repoRoot, 'log', '--name-only', '--pretty=format:', ...rangeArgs], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  }).split(/\r?\n/).map(s => s.trim()).filter(Boolean);

  for (const rel of new Set(names)) {
    if (isForbiddenPrivatePath(rel)) {
      findings.push({ file: rel, line: 0, rule: 'forbidden-private-file-in-history', preview: basename(rel) });
    }
  }

  const patch = execFileSync('git', ['-C', repoRoot, 'log', '-p', '--no-color', ...rangeArgs], {
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  let currentFile = '';
  for (const line of patch.split(/\r?\n/)) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice(6).trim();
      continue;
    }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    findings.push(...scanTextForSecrets(line.slice(1), currentFile));
  }
  return { ok: findings.length === 0, findings };
}

async function readStdin() {
  if (process.stdin.isTTY) return '';
  let buf = '';
  for await (const chunk of process.stdin) buf += chunk;
  return buf;
}

async function runCli() {
  const args = process.argv.slice(2);
  const prePush = args.includes('--pre-push');
  const rangeIdx = args.indexOf('--range');
  const explicitRange = rangeIdx >= 0 ? args[rangeIdx + 1] : '';

  const allFindings = [];
  const repoAudit = auditRepositoryPrivacy(REPO_ROOT);
  allFindings.push(...repoAudit.findings);

  if (explicitRange) {
    const r = auditGitRangePrivacy([explicitRange], REPO_ROOT);
    allFindings.push(...r.findings);
  } else if (prePush) {
    const stdinText = (await readStdin()).trim();
    const zeroSha = '0000000000000000000000000000000000000000';
    for (const row of stdinText.split(/\r?\n/).filter(Boolean)) {
      const [, localSha, , remoteSha] = row.trim().split(/\s+/);
      if (!localSha || localSha === zeroSha) continue;
      const rangeArgs = (!remoteSha || remoteSha === zeroSha)
        ? [localSha, '--not', '--remotes']
        : [`${remoteSha}..${localSha}`];
      const r = auditGitRangePrivacy(rangeArgs, REPO_ROOT);
      allFindings.push(...r.findings);
    }
  }

  if (allFindings.length > 0) {
    console.error('[privacy-guard] BLOCKED: detected private credential / secret artifact:');
    for (const f of allFindings.slice(0, 30)) {
      console.error(`  - ${f.file}${f.line ? `:${f.line}` : ''} [${f.rule}] ${f.preview}`);
    }
    console.error('[privacy-guard] Personal API keys, DPAPI vaults, and local GCP configs must stay strictly outside Git.');
    process.exit(1);
  }

  console.log(`[privacy-guard] OK: scanned ${repoAudit.scannedFiles} tracked files, 0 private secret leaks.`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  runCli().catch((err) => {
    console.error(`[privacy-guard] ERROR: ${err?.message || err}`);
    process.exit(2);
  });
}
