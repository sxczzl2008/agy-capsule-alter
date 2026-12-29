# agy-capsule-alter

[简体中文](./README.md) | **English** | [Changelog](./CHANGELOG.md)

> **Notice**: This repository is a **personal customized fork** built on top of [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) (MIT License), not an official upstream release.  
> All upstream context, quota, cache, generation-speed, and usage-history features remain intact; see the [upstream README](https://github.com/Lumidarin/agy-capsule#readme) for original documentation.

## What This Fork Adds

Designed with minimal upstream touchpoints (keeping new logic in standalone `quota_pilot_*.mjs` / `alter_*.mjs` modules and `hooks.json`, never modifying `Antigravity.exe` or `app.asar`) to support a mixed **Google AI Ultra + GCP Vertex AI Credit + Personal Gemini API (BYOK)** workflow on Windows, plus long-session workbench & thinking-translation enhancements:

1. **Composer Footer "Quota Pilot" Pill & 3-Way Windowless Route Switching (`Subscription` ↔ `Vertex` ↔ `Gemini API`)**
   - Dynamically detects the logged-in Google AI subscription tier via local `GetUserStatus` on every launch (plus a gentle 6h TTL and manual refresh, zero aggressive polling) across **Free / Plus / Pro / Ultra 5x / Ultra 20x**, automatically deriving each tier's monthly developer credit rate (`$0 / $10 / $40 / $100`, with manual override). When GCP is not configured, credit progress bars collapse into a single muted card to save space, paired with an unobtrusive collapsed "What is Vertex AI / GCP credits?" disclosure inside the sidebar Settings tab (under GCP Vertex AI settings, keeping the compact footer popover uncluttered) that copies a plan-aware onboarding prompt to clipboard so users can ask their AI for up-to-date setup steps. All four pools remain color-coded by eligible route across the capsule, popover, sidebar, and `/byok` panel: **Blue** (L1 subscription 5h/weekly quota only), **Teal** (GCP trial credit for Vertex only, prioritized #1 with standalone expiry daily burn target & configurable urgency threshold), **Teal→Amber gradient** (rolling monthly developer credit valid 12 months by default across Vertex & Gemini API, configurable cap/window/expiry), and **Amber** (self-funded Gemini API prepay wallet).
   - Polls `agy usage --json` (with `AGY_ADC_AUTH` stripped) so 5h/weekly recovery countdowns stay live even while Antigravity runs in Vertex AI or Gemini API mode.
   - Switches cleanly on Windows via a detached hidden Node relauncher (`explorer.exe` `Shell.Application` in Interactive Session 1), preserving loopback-only `--remote-debugging-port=0 --remote-debugging-address=127.0.0.1` and resetting stale `config.json` `enableAdc` flags:
     - **L1 Ultra / L2 Vertex**: automatically clears `antigravity.byok:gemini_api_key` from Windows Credential Manager (while keeping your encrypted keys intact in the local vault) and relaunches with or without `AGY_ADC_AUTH=true`.
     - **L3 Gemini API (BYOK)**: decrypts the selected key from the local DPAPI vault before stopping Antigravity (never passes plaintext keys in CLI arguments), writes the exact UTF-8 Windows Generic Credential (`antigravity.byok:gemini_api_key`), and relaunches.
2. **Dedicated "Gemini API Key Vault" Aux Pane (`/byok`, Isolated from Thinking Translation)**
   - Registers a separate auxiliary-pane view (`/byok`) dedicated exclusively to main-chat Gemini API keys and 3-way route switching — completely separated from the Thinking Translation OpenAI settings.
   - Encrypts multiple named Google AI Studio keys locally with **Windows DPAPI (`CurrentUser`)**; supports rename, default selection, fingerprint deduplication, one-click import of an existing system credential, and read-only connectivity tests via the `x-goog-api-key` header (never in URLs).
   - Includes a gentle two-click confirmation when switching to L3 Gemini API while Ultra quota or GCP credits still have remaining balance.
   - **Pool 4 — Self-Funded Prepay Wallet Watch (Mode A)**: Tracks prepaid Gemini API balance strictly separated from free credits (never distorting free-credit burn targets), calculates safe spendable headroom after subtracting both the **auto-recharge trigger threshold** and a **backend billing lag buffer** (covering multi-hour to 24h BigQuery export lag + pre-deduction holds), surfaces live BigQuery lag hours, official billing cutoff timestamps, and refresh-semantics notices across the popover, sidebar, and `/byok` panel, combines service-split BigQuery billing with real-time local SQLite token estimates without double-counting, and supports one-click balance calibration and top-up logging (with clear 1-year prepay validity labeling).
3. **Zero-Dependency Node BigQuery Billing Reconciliation & Guardrail Hooks (`hooks.json`)**
   - Uses Node built-in `node:crypto` (RS256 JWT) + `fetch` to query `gcp_billing_export_v1_*` (`cost` and `UNNEST(credits)`) with `X-Goog-User-Project`, separating `DISCOUNT` promos from trial credits, accumulating cross-month rolling developer credits continuously, computing standalone trial burn targets, and raising net cash-cost alerts.
   - `PreInvocation`: Hard-blocks third-party models (e.g. Claude/GPT) while in L2 Vertex AI mode so usage stays on first-party Gemini models covered by GCP trial credits; emits deduplicated low-quota alerts in Ultra mode; stays silent in BYOK mode.
   - `Stop`: Optional zero-quota auto-switch at safe `fullyIdle` stops following a strict 3-tier priority **`Subscription → GCP Vertex AI → Gemini Developer API`**, gating BYOK fallback on active prepay safety guardrails.
4. **Workbench Enhancements, Host Performance & 5-Tier Thinking Translation**
   - Independent toggles for host animation throttling, Tailwind group-selector reindexing, sticky/collapsible long code blocks, 4-mode prompt navigation (right timeline / left outline modal / both / off), `Alt+↑/↓` turn jumps, Windows middle-click smooth scroll, and conversation context menu (`/btw`, `/plan`, thinking translation toggle; `Shift+Right-Click` for native menu).
   - Non-destructive Chinese thinking-body translation (OFF by default; defaults to settled-only timing to avoid burning quota on auto-collapsed streaming thoughts, with an explicit opt-in streaming mode), supporting Immersive Chinese / Bilingual / Original views and a strict 5-tier fallback chain (`1. AGY 3P Claude` → `2. OpenAI API` → `3. Gemini CLI` → `4. Local Strata` → `5. Free`), plus lightweight cross-plugin bridging to the standalone [sxczzl2008/agy-local-model](https://github.com/sxczzl2008/agy-local-model) plugin.

## Privacy, Key Isolation & Non-Push Safeguards

Four built-in safeguards strictly prevent personal API keys, DPAPI vaults, or private local configs from ever being synced or pushed to GitHub:

1. **Out-of-Repo Storage**: All user credentials and personal configs live exclusively under `%USERPROFILE%\.gemini\config\agy-capsule\` (`gemini-byok-vault.json`, `quota-pilot-config.json`, `alter-workbench-config.json`) — strictly outside both the Git repository and the deployed plugin folder.
2. **`.gitignore` + Deploy Exclusions**: `.gitignore` and `scripts/sync-alter.ps1` (`robocopy /XF`) explicitly exclude all private vault/config/key/credential files.
3. **Automated Privacy Guard Test (`test/privacy-guard.test.mjs`)**: Runs `scripts/check-privacy.mjs` on every test run and deployment to reject any tracked API keys, DPAPI ciphertext blobs, private keys, or personal GCP config files and verify all default storage paths resolve outside the repository.
4. **Git `pre-push` Hook (`scripts/install-git-hooks.ps1`)**: Installs a local `.git/hooks/pre-push` hook that scans every outgoing commit range and blocks `git push` if any personal credential or private file is detected.

## Install, Enable Privacy Hook & Sync Upstream (Windows)

```powershell
# Run privacy audit + full test suite and deploy to %USERPROFILE%\.gemini\config\plugins\agy-capsule-alter
.\install-alter.bat

# (Recommended) Install local git pre-push privacy guard hook
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-git-hooks.ps1

# Pull upstream Lumidarin/agy-capsule updates, run checks/tests, and redeploy
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\sync-alter.ps1 -SyncUpstream
```

## License & Attribution

Based on [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) by Lumidarin and contributors. Licensed under the [MIT License](./LICENSE).
