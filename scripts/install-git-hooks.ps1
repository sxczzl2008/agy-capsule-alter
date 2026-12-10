param(
    [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$ErrorActionPreference = 'Stop'
$hooksDir = Join-Path $RepoRoot '.git\hooks'
if (-not (Test-Path $hooksDir)) {
    throw "Git hooks directory not found: $hooksDir"
}

$hookPath = Join-Path $hooksDir 'pre-push'
$hookBody = @'
#!/bin/sh
# agy-capsule-alter privacy guard: block pushing any personal API key, DPAPI vault, or local GCP config.
REPO_ROOT="$(git rev-parse --show-toplevel)"
exec node "$REPO_ROOT/scripts/check-privacy.mjs" --pre-push
'@

# Write LF-only shell script so Git Bash executes cleanly on Windows.
[IO.File]::WriteAllText($hookPath, ($hookBody -replace "`r`n", "`n") + "`n", [Text.UTF8Encoding]::new($false))
Write-Host "[OK] Installed pre-push privacy guard hook at $hookPath"
