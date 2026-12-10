// Clean-room MIT Strata local model bridge for agy-capsule-alter.
// Shares the same local config file (%USERPROFILE%\.gemini\config\agy-local-model\config.json)
// with the paired agy-local-model plugin, with zero hardcoded personal paths.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const IGNORED_JSON = new Set([
  'bundle.json',
  'settings.json',
  'app-settings.json',
  'update_keys.json',
  'package.json',
  'tsconfig.json',
]);

export function resolveSharedStrataConfigPath(customDataDir = null) {
  const dir = customDataDir
    ? resolve(customDataDir)
    : (process.env.AGY_LOCAL_MODEL_DATA_DIR
        ? resolve(process.env.AGY_LOCAL_MODEL_DATA_DIR)
        : join(homedir(), '.gemini', 'config', 'agy-local-model'));
  return join(dir, 'config.json');
}

function readJsonQuiet(filePath) {
  if (!filePath || !existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function atomicWriteJson(filePath, data) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  renameSync(tmp, filePath);
}

function compareSemverDesc(a, b) {
  const pa = String(a).replace(/^v/i, '').split(/[.-]/).map(x => (Number.isFinite(Number(x)) ? Number(x) : x));
  const pb = String(b).replace(/^v/i, '').split(/[.-]/).map(x => (Number.isFinite(Number(x)) ? Number(x) : x));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va === vb) continue;
    return vb > va ? 1 : -1;
  }
  return 0;
}

function readRememberedStrataInstalls(env = process.env) {
  const home = homedir();
  const appData = env.APPDATA || join(home, 'AppData', 'Roaming');
  const localAppData = env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const dshHint = env.DSH_HOME ? join(env.DSH_HOME, 'local-model-control', 'config.json') : '';
  const files = [
    env.STRATA_SETTINGS_FILE,
    join(appData, 'Strata', 'settings.json'),
    join(localAppData, 'Strata', 'app-settings.json'),
    join(home, '.config', 'strata', 'settings.json'),
  ].filter(Boolean);

  const dirs = [];
  for (const f of files) {
    const data = readJsonQuiet(f);
    if (Array.isArray(data?.installs)) {
      for (const item of data.installs) {
        if (typeof item === 'string' && item.trim()) dirs.push(resolve(item.trim()));
      }
    }
  }
  const dshCfg = dshHint ? readJsonQuiet(dshHint) : null;
  if (typeof dshCfg?.strataRoot === 'string' && dshCfg.strataRoot.trim()) {
    dirs.push(resolve(dshCfg.strataRoot.trim()));
  }
  return dirs;
}

function probeRuntimeUnderRoot(rootDir) {
  if (!rootDir || !existsSync(rootDir)) return null;
  for (const appBase of [join(rootDir, 'runtime', 'app'), join(rootDir, 'app')]) {
    if (!existsSync(appBase)) continue;
    try {
      const vers = readdirSync(appBase, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name)
        .sort(compareSemverDesc);
      for (const ver of vers) {
        const controlDir = join(appBase, ver, 'control');
        const controlEntry = join(controlDir, 'strata.py');
        const pyWin = join(controlDir, 'python', 'python.exe');
        const pyPosix = join(controlDir, 'python', 'bin', 'python3');
        const controlPython = existsSync(pyWin) ? pyWin : (existsSync(pyPosix) ? pyPosix : '');
        if (existsSync(controlEntry) && controlPython) {
          const compCandidates = [
            join(rootDir, 'runtime', 'components', ver),
            join(rootDir, 'components', ver),
            join(rootDir, 'runtime', 'components'),
            join(rootDir, 'components'),
          ];
          return {
            strataRoot: rootDir,
            version: ver,
            controlDir,
            controlEntry,
            controlPython,
            componentsDir: compCandidates.find(c => existsSync(c)) || compCandidates[0],
            strataHome: existsSync(join(rootDir, 'runtime', 'home')) ? join(rootDir, 'runtime', 'home') : join(rootDir, 'home'),
            strataModelsDir: existsSync(join(rootDir, 'runtime', 'models')) ? join(rootDir, 'runtime', 'models') : join(rootDir, 'models'),
          };
        }
      }
    } catch {}
  }
  const directControl = existsSync(join(rootDir, 'control', 'strata.py'))
    ? join(rootDir, 'control')
    : (existsSync(join(rootDir, 'strata.py')) ? rootDir : null);
  if (directControl) {
    const pyWin = join(directControl, 'python', 'python.exe');
    const pyPosix = join(directControl, 'python', 'bin', 'python3');
    return {
      strataRoot: rootDir,
      version: 'local',
      controlDir: directControl,
      controlEntry: join(directControl, 'strata.py'),
      controlPython: existsSync(pyWin) ? pyWin : (existsSync(pyPosix) ? pyPosix : 'python'),
      componentsDir: join(rootDir, 'components'),
      strataHome: join(rootDir, 'home'),
      strataModelsDir: join(rootDir, 'models'),
    };
  }
  return null;
}

export function createAlterStrataBridge(options = {}) {
  const customDataDir = options.dataDir || null;
  const envVars = options.env || process.env;
  const fetchImpl = options.fetch || globalThis.fetch;
  const spawnImpl = options.spawn || spawn;
  const execFileSyncImpl = options.execFileSync || execFileSync;
  const activeChildren = new Map();
  let operationState = { active: false, action: null, modelKey: null, message: '空闲', updatedAt: new Date().toISOString() };
  let lastSummary = null;
  let lastSummaryAt = 0;

  const readConfig = () => {
    const file = resolveSharedStrataConfigPath(customDataDir);
    const raw = readJsonQuiet(file) || {};
    return {
      strataRoot: typeof raw.strataRoot === 'string' ? raw.strataRoot.trim() : '',
      extraConfigDirs: Array.isArray(raw.extraConfigDirs)
        ? raw.extraConfigDirs.filter(d => typeof d === 'string' && d.trim()).map(d => d.trim())
        : [],
      singleGpuMutex: raw.singleGpuMutex !== false,
      preferredModelKey: typeof raw.preferredModelKey === 'string' ? raw.preferredModelKey.trim() : '',
      portAssignments: raw.portAssignments && typeof raw.portAssignments === 'object' ? raw.portAssignments : {},
      configFilePath: file,
    };
  };

  const writeConfigPatch = (patch = {}) => {
    const cur = readConfig();
    const next = {
      strataRoot: typeof patch.strataRoot === 'string' ? patch.strataRoot.trim() : cur.strataRoot,
      extraConfigDirs: Array.isArray(patch.extraConfigDirs)
        ? patch.extraConfigDirs.filter(d => typeof d === 'string' && d.trim()).map(d => resolve(d.trim()))
        : cur.extraConfigDirs,
      singleGpuMutex: typeof patch.singleGpuMutex === 'boolean' ? patch.singleGpuMutex : cur.singleGpuMutex,
      preferredModelKey: typeof patch.preferredModelKey === 'string' ? patch.preferredModelKey.trim() : cur.preferredModelKey,
      portAssignments: patch.portAssignments && typeof patch.portAssignments === 'object'
        ? { ...cur.portAssignments, ...patch.portAssignments }
        : cur.portAssignments,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(cur.configFilePath, next);
    return { ...next, configFilePath: cur.configFilePath };
  };

  const checkEnv = () => {
    const cfg = readConfig();
    const home = homedir();
    const localAppData = envVars.LOCALAPPDATA || join(home, 'AppData', 'Local');
    const remembered = readRememberedStrataInstalls(envVars);
    const candidates = [
      cfg.strataRoot,
      envVars.STRATA_ROOT,
      envVars.STRATA_INSTALL_DIR,
      join(localAppData, 'Strata'),
      ...remembered,
      join(home, '.local', 'share', 'strata'),
    ].filter(Boolean).map(p => resolve(p));

    let runtime = null;
    for (const c of candidates) {
      runtime = probeRuntimeUnderRoot(c);
      if (runtime) break;
    }
    const selectedRoot = runtime?.strataRoot || (cfg.strataRoot ? resolve(cfg.strataRoot) : (candidates[0] || ''));
    const configDirs = [
      ...cfg.extraConfigDirs,
      envVars.STRATA_INSTALL_DIR,
      selectedRoot ? join(selectedRoot, 'launchers') : '',
      selectedRoot ? join(selectedRoot, 'install') : '',
      selectedRoot ? join(selectedRoot, 'runtime', 'components', 'install') : '',
      runtime?.controlDir || '',
      join(localAppData, 'Strata', 'install'),
      ...remembered,
    ].filter(Boolean).map(p => resolve(p));
    const uniqueConfigDirs = [...new Set(configDirs)].filter(d => existsSync(d));
    const compatible = Boolean(runtime?.controlEntry && existsSync(runtime.controlEntry) && uniqueConfigDirs.length > 0);
    const pairedPluginDir = join(homedir(), '.gemini', 'config', 'plugins', 'agy-local-model');
    return {
      compatible,
      strataRoot: selectedRoot,
      version: runtime?.version || null,
      controlDir: runtime?.controlDir || null,
      controlEntry: runtime?.controlEntry || null,
      controlPython: runtime?.controlPython || null,
      componentsDir: runtime?.componentsDir || null,
      strataHome: runtime?.strataHome || null,
      strataModelsDir: runtime?.strataModelsDir || null,
      configDirs: uniqueConfigDirs,
      singleGpuMutex: cfg.singleGpuMutex,
      preferredModelKey: cfg.preferredModelKey,
      portAssignments: cfg.portAssignments,
      configFilePath: cfg.configFilePath,
      pairedPluginInstalled: existsSync(join(pairedPluginDir, 'plugin.json')),
    };
  };

  const discoverModels = () => {
    const env = checkEnv();
    const modelsMap = new Map();
    const usedPorts = new Set();
    const portAssignments = { ...(env.portAssignments || {}) };
    let dirty = false;
    const rawEntries = [];

    for (const dir of env.configDirs) {
      let entries = [];
      try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lower = entry.name.toLowerCase();
        if (!lower.endsWith('.json') || lower.endsWith('.shared-settings.json') || IGNORED_JSON.has(lower) || lower.startsWith('manifest')) continue;
        const fullPath = join(dir, entry.name);
        try {
          if (statSync(fullPath).size > 1024 * 1024) continue;
          const cfg = JSON.parse(readFileSync(fullPath, 'utf8'));
          if (!cfg || typeof cfg !== 'object' || typeof cfg.exe !== 'string' || !cfg.exe || typeof cfg.tokenizer !== 'string' || !Array.isArray(cfg.args)) continue;
          rawEntries.push({ dir, fileName: entry.name, fullPath, cfg });
          if (Number.isSafeInteger(cfg.port) && cfg.port > 0) usedPorts.add(cfg.port);
        } catch {}
      }
    }
    for (const p of Object.values(portAssignments)) {
      if (Number.isSafeInteger(p) && p > 0) usedPorts.add(p);
    }
    let nextPort = 18081;
    const allocPort = (key) => {
      if (Number.isSafeInteger(portAssignments[key]) && portAssignments[key] > 0) return portAssignments[key];
      while (usedPorts.has(nextPort)) nextPort++;
      usedPorts.add(nextPort);
      portAssignments[key] = nextPort;
      dirty = true;
      return nextPort;
    };

    for (const item of rawEntries) {
      const stem = item.fileName.slice(0, -5);
      const key = stem.replace(/^strata-/i, '').replace(/-migrated$/i, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'strata-model';
      if (modelsMap.has(key)) continue;
      const port = Number.isSafeInteger(item.cfg.port) && item.cfg.port > 0 ? item.cfg.port : allocPort(key);
      const host = typeof item.cfg.host === 'string' && item.cfg.host ? item.cfg.host : '127.0.0.1';
      const modelId = typeof item.cfg.model_name === 'string' && item.cfg.model_name.trim() ? item.cfg.model_name.trim() : stem;
      modelsMap.set(key, {
        key,
        stem,
        label: `${modelId} (${port})`,
        shortLabel: modelId,
        model: modelId,
        host,
        port,
        origin: `http://${host}:${port}`,
        endpoint: `http://${host}:${port}/v1`,
        configPath: item.fullPath,
        sharedPath: join(item.dir, `${stem}.shared-settings.json`),
        lockPath: join(item.dir, 'serial-runtime.lock'),
      });
    }
    if (dirty) {
      try { writeConfigPatch({ portAssignments }); } catch {}
    }
    return { env, models: [...modelsMap.values()] };
  };

  const probeModel = async (profile, timeoutMs = 600) => {
    if (!profile) return { online: false, loaded: false, statusText: '未发现模型' };
    try {
      const [hRes, sRes] = await Promise.all([
        fetchImpl(`${profile.origin}/health`, { signal: AbortSignal.timeout(timeoutMs) }).catch(() => null),
        fetchImpl(`${profile.origin}/v1/status`, { signal: AbortSignal.timeout(timeoutMs) }).catch(() => null),
      ]);
      if (!hRes || !hRes.ok) return { online: false, loaded: false, statusText: '未运行', port: profile.port };
      const health = await hRes.json().catch(() => ({}));
      const status = sRes?.ok ? await sRes.json().catch(() => ({})) : {};
      const loaded = health.loaded === true || status.loaded === true;
      return {
        online: true,
        loaded,
        statusText: loaded ? '运行中（已就绪）' : '启动加载中…',
        port: profile.port,
        modelName: status.model || health.model || profile.model,
      };
    } catch {
      return { online: false, loaded: false, statusText: '未运行', port: profile.port };
    }
  };

  const getSummary = async ({ force = false } = {}) => {
    if (!force && lastSummary && Date.now() - lastSummaryAt < 2500) {
      return { ...lastSummary, operation: { ...operationState } };
    }
    const { env, models } = discoverModels();
    const probes = await Promise.all(models.map(async m => ({ ...m, ...(await probeModel(m)) })));
    const running = probes.filter(m => m.online);
    const ready = probes.filter(m => m.online && m.loaded);
    const summary = {
      compatible: env.compatible,
      strataRoot: env.strataRoot,
      version: env.version,
      singleGpuMutex: env.singleGpuMutex,
      preferredModelKey: env.preferredModelKey,
      pairedPluginInstalled: env.pairedPluginInstalled,
      runningKeys: running.map(m => m.key),
      readyKeys: ready.map(m => m.key),
      runningLabel: running.length
        ? `运行中：${running.map(m => `${m.shortLabel} (${m.port})${m.loaded ? '' : ' 加载中'}`).join('、')}`
        : '当前未运行本地 Strata',
      models: probes.map(m => ({
        key: m.key,
        label: m.label,
        shortLabel: m.shortLabel,
        model: m.model,
        port: m.port,
        endpoint: m.endpoint,
        online: m.online,
        loaded: m.loaded,
        statusText: m.statusText,
      })),
      operation: { ...operationState },
    };
    lastSummary = summary;
    lastSummaryAt = Date.now();
    return summary;
  };

  const getCachedSummary = () => lastSummary ? { ...lastSummary, operation: { ...operationState } } : null;

  const resolveReadyEndpoint = async (preferredKey = '') => {
    const { models } = discoverModels();
    if (!models.length) return null;
    const ordered = [];
    const pref = preferredKey || readConfig().preferredModelKey;
    if (pref) {
      const hit = models.find(m => m.key === pref || m.stem === pref || m.model === pref);
      if (hit) ordered.push(hit);
    }
    for (const m of models) {
      if (!ordered.includes(m)) ordered.push(m);
    }
    for (const m of ordered) {
      const p = await probeModel(m, 550);
      if (p.online && p.loaded) {
        return { key: m.key, label: m.label, model: p.modelName || m.model, endpoint: m.endpoint, origin: m.origin, port: m.port };
      }
    }
    return null;
  };

  const stopModel = async (modelKey = null) => {
    const { models } = discoverModels();
    const targets = modelKey
      ? models.filter(m => m.key === modelKey || m.stem === modelKey || m.model === modelKey)
      : models;
    if (!targets.length) return await getSummary({ force: true });

    for (const profile of targets) {
      operationState = { active: true, action: 'stop', modelKey: profile.key, message: `正在停止 ${profile.label} 并释放显存…`, updatedAt: new Date().toISOString() };
      const child = activeChildren.get(profile.key);
      if (child && !child.killed) {
        try { child.kill('SIGINT'); } catch {}
      }
      activeChildren.delete(profile.key);

      if (process.platform === 'win32') {
        const port = Number(profile.port);
        const escapedCfg = profile.configPath.replace(/'/g, "''");
        const psScript = [
          `$targetPort = ${port}`,
          `$targetCfg = '${escapedCfg}'`,
          `$pids = New-Object System.Collections.Generic.HashSet[int]`,
          `Get-NetTCPConnection -LocalPort $targetPort -State Listen -ErrorAction SilentlyContinue | ForEach-Object { if ($_.OwningProcess -gt 4) { [void]$pids.Add([int]$_.OwningProcess) } }`,
          `$allProcs = @(Get-CimInstance Win32_Process -Filter "Name='strata.exe' OR Name='python.exe' OR Name='pwsh.exe'" -ErrorAction SilentlyContinue)`,
          `foreach ($p in $allProcs) { if ($p.CommandLine -and $p.CommandLine.IndexOf($targetCfg, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { [void]$pids.Add([int]$p.ProcessId) } }`,
          `$added = $true`,
          `while ($added) { $added = $false; foreach ($p in $allProcs) { if ($pids.Contains([int]$p.ParentProcessId) -and -not $pids.Contains([int]$p.ProcessId)) { [void]$pids.Add([int]$p.ProcessId); $added = $true } } }`,
          `foreach ($id in $pids) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }`,
        ].join('; ');
        for (const shellExe of ['pwsh.exe', 'powershell.exe']) {
          try {
            execFileSyncImpl(shellExe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', psScript], {
              timeout: 8000,
              windowsHide: true,
            });
            break;
          } catch {}
        }
      }
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        const p = await probeModel(profile, 400);
        if (!p.online) break;
        await new Promise(r => setTimeout(r, 300));
      }
      if (existsSync(profile.lockPath)) {
        try { unlinkSync(profile.lockPath); } catch {}
      }
    }
    operationState = { active: false, action: 'stop', modelKey: modelKey || null, message: '已停止本地 Strata 模型并释放显存', updatedAt: new Date().toISOString() };
    return await getSummary({ force: true });
  };

  const startModel = async (modelKey = null) => {
    const { env, models } = discoverModels();
    if (!env.compatible || !models.length) {
      throw new Error('未检测到本机 Strata 运行环境或模型配置，请先在配对插件「本地模型 (Strata)」中配置路径');
    }
    const targetKey = modelKey || env.preferredModelKey;
    const profile = (targetKey && models.find(m => m.key === targetKey || m.stem === targetKey || m.model === targetKey)) || models[0];
    const current = await getSummary({ force: true });
    const existing = current.models.find(m => m.key === profile.key);
    if (existing?.online && existing?.loaded) {
      operationState = { active: false, action: 'start', modelKey: profile.key, message: `${profile.label} 已运行就绪`, updatedAt: new Date().toISOString() };
      return current;
    }

    if (env.singleGpuMutex !== false) {
      for (const rk of current.runningKeys) {
        if (rk !== profile.key) await stopModel(rk);
      }
    }
    if (existsSync(profile.lockPath)) {
      try { unlinkSync(profile.lockPath); } catch {}
    }

    const argsList = ['-B', env.controlEntry, 'serve', '--config', profile.configPath, '--offline', '--output', 'jsonl'];
    const childEnv = {
      ...envVars,
      PYTHONDONTWRITEBYTECODE: '1',
      PYTHONUTF8: '1',
      ...(env.strataHome ? { STRATA_HOME: env.strataHome } : {}),
      ...(env.componentsDir ? { STRATA_COMPONENTS_DIR: env.componentsDir } : {}),
      ...(env.strataModelsDir ? { STRATA_MODELS_DIR: env.strataModelsDir } : {}),
    };
    operationState = { active: true, action: 'start', modelKey: profile.key, message: `正在启动 ${profile.label}，等待加载权重…`, updatedAt: new Date().toISOString() };
    const child = spawnImpl(env.controlPython, argsList, {
      cwd: env.controlDir || dirname(env.controlEntry),
      env: childEnv,
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
    });
    child.unref?.();
    activeChildren.set(profile.key, child);

    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const p = await probeModel(profile, 600);
      if (p.online && p.loaded) {
        if (existsSync(profile.sharedPath)) {
          try {
            const sharedObj = JSON.parse(readFileSync(profile.sharedPath, 'utf8'));
            await fetchImpl(`${profile.origin}/settings`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ defaults: sharedObj }),
              signal: AbortSignal.timeout(1500),
            });
          } catch {}
        }
        operationState = { active: false, action: 'start', modelKey: profile.key, message: `${profile.label} 已启动就绪`, updatedAt: new Date().toISOString() };
        return await getSummary({ force: true });
      }
      await new Promise(r => setTimeout(r, 900));
    }
    operationState = { active: false, action: 'start', modelKey: profile.key, message: `${profile.label} 正在后台加载权重，请稍后刷新状态`, updatedAt: new Date().toISOString() };
    return await getSummary({ force: true });
  };

  return {
    checkEnv,
    discoverModels,
    getSummary,
    getCachedSummary,
    resolveReadyEndpoint,
    startModel,
    stopModel,
    updateConfig: writeConfigPatch,
  };
}
