param(
    [switch]$SyncUpstream,
    [switch]$SkipTests,
    [switch]$SkipCdp,
    [string]$PluginsDirectory = (Join-Path $env:USERPROFILE '.gemini\config\plugins'),
    [string]$PluginDirName = 'agy-capsule-alter'
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

if ($SyncUpstream) {
    Write-Host "[Sync] Fetching upstream Lumidarin/agy-capsule..."
    Push-Location $RepoRoot
    try {
        git fetch upstream
        git merge upstream/main --no-edit
    } finally {
        Pop-Location
    }
}

if (-not $SkipTests) {
    Write-Host "[Privacy] Scanning repository for private API keys or local configs..."
    Push-Location $RepoRoot
    try {
        & node (Join-Path $RepoRoot 'scripts\check-privacy.mjs')
        if ($LASTEXITCODE -ne 0) { throw "Privacy guard failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }

    Write-Host "[Test] Running Node test suite..."
    Push-Location $RepoRoot
    try {
        $testFiles = Get-ChildItem -Path (Join-Path $RepoRoot 'test') -Filter '*.test.mjs' | Select-Object -ExpandProperty FullName
        & node --test @testFiles
        if ($LASTEXITCODE -ne 0) { throw "Tests failed with exit code $LASTEXITCODE" }
    } finally {
        Pop-Location
    }
}

$pluginRoot = [IO.Path]::GetFullPath($PluginsDirectory).TrimEnd('\', '/')
$destination = [IO.Path]::GetFullPath((Join-Path $pluginRoot $PluginDirName))
$source = (Resolve-Path -LiteralPath (Join-Path $RepoRoot 'agy-capsule')).Path

if ((Split-Path -Parent $destination) -ne $pluginRoot) {
    throw "Invalid plugin destination: $destination"
}

Write-Host "[Deploy] Syncing $source -> $destination ..."
New-Item -ItemType Directory -Path $destination -Force | Out-Null
$marker = Join-Path $destination '.update-in-progress'
Set-Content -LiteralPath $marker -Value 'Updating agy-capsule-alter' -Encoding ASCII
try {
    & robocopy.exe $source $destination /MIR /XJ /XF .update-in-progress gemini-byok-vault.json quota-pilot-config.json quota-pilot-state.json quota-pilot-hook-memo.json alter-workbench-config.json alter-translate-cache.json .env *.key *.pem /NFL /NDL /NJH /NJS /NP /R:2 /W:1 | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }

    # Brand deployed plugin.json so it never collides with stock agy-capsule or gets overwritten by upstream updater.
    $manifestPath = Join-Path $destination 'plugin.json'
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $manifest.name = $PluginDirName
    $manifest.displayName = "$PluginDirName · 赠金领航"
    $manifest.description = "Customized fork of agy-capsule with dynamic plan detection, color-coded 4-pool credit & Mode A prepay balance watch, Ultra/Pro/Free ↔ Vertex ↔ Gemini API (DPAPI Vault) 3-way switching, 5-tier thinking translation, and workbench enhancements."
    [IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 10) + "`n", [Text.UTF8Encoding]::new($false))

    # Brand deployed sidecar.json UI tab title and keep standalone node.exe if present.
    $sidecarPath = Join-Path $destination 'sidecars\agy_capsule\sidecar.json'
    $sidecar = Get-Content -LiteralPath $sidecarPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $sidecar.display_name = $PluginDirName
    if ($sidecar.ui_config) {
        $sidecar.ui_config.display_name = '赠金领航 (Alter)'
        $sidecar.ui_config.views = @(
            [ordered]@{
                entrypoint = 'SIDECAR_UI_ENTRYPOINT_AUX_PANE'
                path = '/'
                title = '赠金领航'
            },
            [ordered]@{
                entrypoint = 'SIDECAR_UI_ENTRYPOINT_AUX_PANE'
                path = '/byok'
                title = 'Gemini API 密钥'
            }
        )
    }
    [IO.File]::WriteAllText($sidecarPath, ($sidecar | ConvertTo-Json -Depth 10) + "`n", [Text.UTF8Encoding]::new($false))
} finally {
    Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
}

if (-not $SkipCdp) {
    $cdpScript = Join-Path $PSScriptRoot 'enable-cdp.ps1'
    if (Test-Path $cdpScript) {
        Write-Host "[CDP] Ensuring loopback-only --remote-debugging-port=0 on Antigravity shortcuts..."
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $cdpScript
    }
}

Write-Host "[OK] Deployed $PluginDirName to $destination"
Write-Host "Next: enable '$PluginDirName' in Antigravity Customizations/Plugins (if first install) and enable its sidecar if prompted."
