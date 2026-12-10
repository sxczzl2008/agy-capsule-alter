import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  REPO_ROOT,
  auditRepositoryPrivacy,
  isForbiddenPrivatePath,
  scanTextForSecrets,
} from '../scripts/check-privacy.mjs';
import { DEFAULT_BYOK_VAULT_PATH } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_byok_vault.mjs';
import { DEFAULT_CONFIG_PATH, DEFAULT_STATE_PATH } from '../agy-capsule/sidecars/agy_capsule/quota_pilot_config.mjs';
import { DEFAULT_ALTER_CONFIG_PATH, sanitizeAlterConfigForClient } from '../agy-capsule/sidecars/agy_capsule/alter_config.mjs';

test('all private user vaults and personal configs resolve strictly outside the repo and plugin bundle', () => {
  const repoLower = resolve(REPO_ROOT).toLowerCase();
  const pluginLower = resolve(REPO_ROOT, 'agy-capsule').toLowerCase();
  const expectedDir = resolve(homedir(), '.gemini', 'config', 'agy-capsule').toLowerCase();

  for (const p of [DEFAULT_BYOK_VAULT_PATH, DEFAULT_CONFIG_PATH, DEFAULT_STATE_PATH, DEFAULT_ALTER_CONFIG_PATH]) {
    const abs = resolve(p).toLowerCase();
    assert.equal(abs.startsWith(repoLower), false, `${p} must not live inside repo`);
    assert.equal(abs.startsWith(pluginLower), false, `${p} must not live inside plugin dir`);
    assert.equal(abs.startsWith(expectedDir), true, `${p} must live under user local .gemini/config/agy-capsule`);
  }
});

test('privacy scanner detects forbidden vault files, API keys, DPAPI blobs, and GCP private keys', () => {
  assert.equal(isForbiddenPrivatePath('gemini-byok-vault.json'), true);
  assert.equal(isForbiddenPrivatePath('agy-capsule/quota-pilot-config.json'), true);
  assert.equal(isForbiddenPrivatePath('alter-workbench-config.json'), true);
  assert.equal(isForbiddenPrivatePath('my-service-account.json'), true);
  assert.equal(isForbiddenPrivatePath('.env.local'), true);
  assert.equal(isForbiddenPrivatePath('agy-capsule/plugin.json'), false);

  // Assemble synthetic patterns dynamically so this test file itself never holds literal secret-like strings.
  const fakeGoogleKey = ['AIza', 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p'].join('');
  const fakeDpapiBlob = ['dpapi-', 'b64:AQAAANCMnd8BFdERjHoAwECl'].join('');
  const fakeOpenAiKey = ['sk-', 'proj-1234567890abcdefghij'].join('');
  const fakeGcpProj = ['gen-lang-', 'client-9999999999'].join('');
  const leaks = scanTextForSecrets([
    `const key = "${fakeGoogleKey}";`,
    `const blob = "${fakeDpapiBlob}";`,
    `const oai = "${fakeOpenAiKey}";`,
    `const proj = "${fakeGcpProj}";`,
  ].join('\n'), 'agy-capsule/sidecars/agy_capsule/demo.mjs');
  assert.equal(leaks.length, 4);

  // Client sanitizer must strip plaintext OpenAI thinking key
  const pub = sanitizeAlterConfigForClient({ thinkingOpenAiApiKey: fakeOpenAiKey });
  assert.equal('thinkingOpenAiApiKey' in pub, false);
  assert.equal(pub.hasOpenAiApiKey, true);
});

test('repository tracked files contain zero private keys, DPAPI vaults, or personal credentials', () => {
  const res = auditRepositoryPrivacy(REPO_ROOT);
  assert.equal(res.ok, true, `Unexpected privacy findings: ${JSON.stringify(res.findings)}`);
  assert.ok(res.scannedFiles > 50);

  const gitignore = readFileSync(join(REPO_ROOT, '.gitignore'), 'utf8');
  assert.match(gitignore, /gemini-byok-vault\.json/);
  assert.match(gitignore, /quota-pilot-config\.json/);
  assert.match(gitignore, /alter-workbench-config\.json/);

  const syncScript = readFileSync(join(REPO_ROOT, 'scripts', 'sync-alter.ps1'), 'utf8');
  assert.match(syncScript, /check-privacy\.mjs/);
  assert.match(syncScript, /gemini-byok-vault\.json/);
});
