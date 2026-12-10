# agy-capsule-alter

[简体中文](./README.md) | **English**

> **Notice**: This repository is a **personal customized fork** built on top of [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) (MIT License), not an official upstream release.  
> All upstream context, quota, cache, generation-speed, and usage-history features remain intact; see the [upstream README](https://github.com/Lumidarin/agy-capsule#readme) for original documentation.

## What This Fork Adds

Designed with minimal upstream touchpoints (only 3 upstream files lightly hooked; all new features live in standalone `quota_pilot_*.mjs` modules and `hooks.json`) to support a mixed **Google AI Ultra + GCP Vertex AI credit** workflow on Windows:

1. **Composer Footer "Quota Pilot" Pill & Popover**
   - Displays the active route (`Ultra` / `Vertex`), remaining GCP credit pools, and 0–20% low-quota warning states right beside the native quota pill.
   - Polls `agy usage --json` (with `AGY_ADC_AUTH` stripped) so Ultra 5h/weekly recovery countdowns stay live even while Antigravity is running in Vertex AI mode.
   - Tracks both recurring monthly credits and 90-day GCP free credits with target daily burn rate and cash-charge red alerts.
2. **Windowless Detached Route Switching (Windows)**
   - One-click switch between Ultra and GCP Vertex AI (`AGY_ADC_AUTH=true`) directly from the composer popover or sidebar — no terminal windows left open, launched cleanly in Interactive Session 1 via `explorer.exe` (`Shell.Application` hidden), automatically preserving loopback-only `--remote-debugging-port=0 --remote-debugging-address=127.0.0.1` and resetting stale `config.json` `enableAdc` flags.
3. **Zero-Dependency Node BigQuery Billing Reconciliation**
   - Uses Node built-in `node:crypto` (RS256 JWT) + `fetch` to query `gcp_billing_export_v1_*` (`cost` and `UNNEST(credits)`) with `X-Goog-User-Project`, plus one-click environment diagnostics in the sidebar.
4. **Lifecycle Guardrail Hooks (`hooks.json`)**
   - `PreInvocation`: Hard-blocks third-party models (e.g. Claude/GPT) while in Vertex AI mode so usage stays on first-party Gemini models covered by GCP trial credits; emits deduplicated low-quota alerts in Ultra mode.
   - `Stop`: Optional zero-quota auto-switch to Vertex AI when the agent reaches a safe `fullyIdle` stop point and remaining credits stay above the configured safety floor.

## Privacy & Local Configuration

No personal GCP project IDs, billing accounts, service account paths, keys, or balances are stored in this repository. All user settings live exclusively on the local machine at `%USERPROFILE%\.gemini\config\agy-capsule\quota-pilot-config.json` (editable via the sidebar Settings tab).

## Install & Sync Upstream (Windows)

```powershell
# Deploy to %USERPROFILE%\.gemini\config\plugins\agy-capsule-alter
.\install-alter.bat

# Pull upstream Lumidarin/agy-capsule updates, run tests, and redeploy
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\sync-alter.ps1 -SyncUpstream
```

## License & Attribution

Based on [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) by Lumidarin and contributors. Licensed under the [MIT License](./LICENSE).
