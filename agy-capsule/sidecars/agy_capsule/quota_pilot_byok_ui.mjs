// Dedicated standalone Aux Pane UI for Gemini API Key Vault & 3-Way Main Route Switching (/byok).
// Strictly isolated from Thinking Translation settings to avoid mixing main-chat Gemini BYOK with translation APIs.

export const BYOK_VAULT_PANEL_VERSION = 1;

export function createByokVaultHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Gemini API 密钥保险箱</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: var(--background, #141416);
    --fg: var(--foreground, #ebebeb);
    --muted: var(--muted-foreground, #8e8e93);
    --border: color-mix(in srgb, var(--foreground, #ebebeb) 15%, transparent);
    --card: color-mix(in srgb, var(--foreground, #ebebeb) 3.5%, transparent);
    --layer2: color-mix(in srgb, var(--foreground, #ebebeb) 5.5%, transparent);
    --ultra: #2563eb;
    --vertex: #0d9488;
    --byok: #d97706;
    --ok: #16a34a;
    --warn: #d97706;
    --danger: #dc2626;
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: var(--background, #ffffff);
      --fg: var(--foreground, #18181b);
      --muted: var(--muted-foreground, #636366);
      --border: color-mix(in srgb, var(--foreground, #18181b) 14%, transparent);
      --card: color-mix(in srgb, var(--foreground, #18181b) 2.5%, transparent);
      --layer2: color-mix(in srgb, var(--foreground, #18181b) 4.5%, transparent);
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 14px;
    background: var(--bg);
    color: var(--fg);
    font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei UI", sans-serif;
    font-size: 12.5px;
    line-height: 1.55;
    font-variant-numeric: tabular-nums;
  }
  .wrap { display: flex; flex-direction: column; gap: 12px; max-width: 780px; margin: 0 auto; }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .head-left { display: flex; flex-direction: column; gap: 4px; }
  .title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .title-row h1 { margin: 0; font-size: 16px; font-weight: 650; letter-spacing: -0.01em; }
  .sub { margin: 0; font-size: 11.5px; color: var(--muted); }
  .scope-pill {
    display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px;
    font-size: 11px; font-weight: 600;
    background: color-mix(in srgb, var(--byok) 14%, transparent);
    color: var(--byok);
    border: 1px solid color-mix(in srgb, var(--byok) 35%, transparent);
  }
  .mode-badge {
    display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: 999px;
    font-size: 11.5px; font-weight: 600;
    background: color-mix(in srgb, var(--ultra) 15%, transparent);
    color: var(--ultra);
  }
  .mode-badge[data-mode="vertex"] { background: color-mix(in srgb, var(--vertex) 16%, transparent); color: var(--vertex); }
  .mode-badge[data-mode="byok"] { background: color-mix(in srgb, var(--byok) 16%, transparent); color: var(--byok); }
  .card { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--border); background: var(--card); }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .card-title { margin: 0; font-size: 13px; font-weight: 650; }
  .muted { font-size: 11.5px; color: var(--muted); }
  .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 8px; }
  .stat-box { padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--layer2); }
  .stat-k { font-size: 11px; color: var(--muted); }
  .stat-v { font-size: 13.5px; font-weight: 650; margin-top: 2px; }
  .stat-s { font-size: 11px; color: var(--muted); margin-top: 2px; }
  .route-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  @media (max-width: 500px) { .route-grid { grid-template-columns: 1fr; } }
  .route-btn {
    display: flex; flex-direction: column; align-items: flex-start; gap: 3px;
    padding: 9px 10px; border-radius: 8px; border: 1px solid var(--border);
    background: var(--layer2); color: var(--fg); cursor: pointer; text-align: left; font: inherit;
    transition: border-color .15s ease, background .15s ease;
  }
  .route-btn:hover:not(:disabled) { border-color: color-mix(in srgb, var(--fg) 35%, transparent); }
  .route-btn:disabled { opacity: 0.52; cursor: default; }
  .route-btn[data-active="true"][data-route="ultra"] { border-color: var(--ultra); background: color-mix(in srgb, var(--ultra) 12%, transparent); }
  .route-btn[data-active="true"][data-route="vertex"] { border-color: var(--vertex); background: color-mix(in srgb, var(--vertex) 12%, transparent); }
  .route-btn[data-active="true"][data-route="byok"] { border-color: var(--byok); background: color-mix(in srgb, var(--byok) 13%, transparent); }
  .route-name { font-size: 12.5px; font-weight: 650; display: flex; align-items: center; gap: 6px; width: 100%; justify-content: space-between; }
  .route-tag { font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, var(--fg) 10%, transparent); }
  .route-btn[data-active="true"] .route-tag { background: var(--fg); color: var(--bg); }
  .route-desc { font-size: 11px; color: var(--muted); line-height: 1.35; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    height: 29px; padding: 0 11px; border-radius: 7px; border: 1px solid var(--border);
    background: transparent; color: var(--fg); font: inherit; font-size: 12px; font-weight: 550; cursor: pointer;
  }
  .btn:hover:not(:disabled) { background: var(--layer2); }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .btn--primary { background: var(--byok); border-color: var(--byok); color: #fff; }
  .btn--primary:hover:not(:disabled) { filter: brightness(1.08); background: var(--byok); }
  .btn--ultra { background: var(--ultra); border-color: var(--ultra); color: #fff; }
  .btn--danger { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 42%, transparent); }
  .btn--danger:hover:not(:disabled) { background: color-mix(in srgb, var(--danger) 10%, transparent); }
  .btn--sm { height: 25px; padding: 0 8px; font-size: 11.5px; border-radius: 6px; }
  .banner {
    padding: 8px 10px; border-radius: 8px; font-size: 12px; line-height: 1.45;
    border: 1px solid var(--border); background: var(--layer2); white-space: pre-wrap; word-break: break-word;
  }
  .banner--warn { border-color: color-mix(in srgb, var(--warn) 45%, transparent); background: color-mix(in srgb, var(--warn) 10%, transparent); color: var(--warn); }
  .banner--err { border-color: color-mix(in srgb, var(--danger) 45%, transparent); background: color-mix(in srgb, var(--danger) 10%, transparent); color: var(--danger); }
  .banner--ok { border-color: color-mix(in srgb, var(--ok) 45%, transparent); background: color-mix(in srgb, var(--ok) 10%, transparent); color: var(--ok); }
  .cred-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
    padding: 8px 10px; border-radius: 8px; border: 1px dashed var(--border); background: var(--layer2); font-size: 11.5px;
  }
  .cred-bar code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; }
  .key-list { display: flex; flex-direction: column; gap: 8px; }
  .key-item {
    padding: 10px 11px; border-radius: 8px; border: 1px solid var(--border); background: var(--layer2);
    display: flex; flex-direction: column; gap: 7px;
  }
  .key-item[data-selected="true"] { border-color: color-mix(in srgb, var(--byok) 65%, transparent); }
  .key-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .key-title { display: inline-flex; align-items: center; gap: 6px; font-weight: 650; font-size: 12.5px; flex-wrap: wrap; }
  .key-mask { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--muted); }
  .chip {
    display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px; font-size: 10.5px; font-weight: 600;
    border: 1px solid var(--border); color: var(--muted);
  }
  .chip--default { color: var(--byok); border-color: color-mix(in srgb, var(--byok) 45%, transparent); background: color-mix(in srgb, var(--byok) 12%, transparent); }
  .chip--live { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 45%, transparent); background: color-mix(in srgb, var(--ok) 12%, transparent); }
  .key-meta { font-size: 11px; color: var(--muted); }
  .key-meta[data-ok="true"] { color: var(--ok); }
  .key-meta[data-ok="false"] { color: var(--danger); }
  .form-grid { display: grid; grid-template-columns: minmax(150px, 1fr) minmax(220px, 2fr); gap: 8px; }
  @media (max-width: 520px) { .form-grid { grid-template-columns: 1fr; } }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field label { font-size: 11.5px; color: var(--muted); }
  input[type="text"], input[type="password"] {
    width: 100%; height: 31px; padding: 5px 8px; border-radius: 6px; border: 1px solid var(--border);
    background: var(--bg); color: var(--fg); font: inherit; font-size: 12px;
  }
  .chk { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--muted); cursor: pointer; }
  .rename-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .rename-row input { flex: 1 1 160px; height: 26px; }
  .notes { margin: 0; padding-left: 17px; font-size: 11.5px; color: var(--muted); display: flex; flex-direction: column; gap: 4px; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<div class="wrap">
  <header class="head">
    <div class="head-left">
      <div class="title-row">
        <h1>Gemini API 密钥保险箱</h1>
        <span class="mode-badge" id="mode-badge" data-mode="ultra">L1 Ultra 订阅</span>
        <span class="scope-pill">主对话线路专用</span>
      </div>
      <p class="sub">集中加密保管个人 Google AI Studio 密钥，与「思考正文实时中译」的 API 配置完全分离，一键切换不再反复复制粘贴。</p>
    </div>
    <div class="row">
      <button type="button" class="btn btn--sm" id="btn-back" hidden>← 返回赠金领航</button>
      <button type="button" class="btn btn--sm" id="btn-refresh">刷新状态</button>
    </div>
  </header>

  <div class="banner banner--err" id="auth-err" hidden></div>

  <section class="card">
    <div class="card-head">
      <h2 class="card-title">主对话三态线路切换</h2>
      <span class="muted" id="route-hint">启动时锁定路由，每次切换约 5 秒无黑框重启并保留历史会话</span>
    </div>

    <div class="summary-grid">
      <div class="stat-box">
        <div class="stat-k">当前生效主对话线路</div>
        <div class="stat-v" id="stat-active">L1 Ultra 订阅</div>
        <div class="stat-s" id="stat-active-sub">--</div>
      </div>
      <div class="stat-box">
        <div class="stat-k">Ultra 订阅额度</div>
        <div class="stat-v" id="stat-ultra">--</div>
        <div class="stat-s" id="stat-ultra-sub">跨模式实时监测</div>
      </div>
      <div class="stat-box">
        <div class="stat-k">Vertex 赠金总余量</div>
        <div class="stat-v" id="stat-vertex">--</div>
        <div class="stat-s" id="stat-vertex-sub">月度 $40 + 90 天 $300</div>
      </div>
    </div>

    <div class="route-grid">
      <button type="button" class="route-btn" id="route-ultra" data-route="ultra" data-active="false">
        <span class="route-name"><span>L1 Ultra 订阅</span><span class="route-tag" id="tag-ultra">切换</span></span>
        <span class="route-desc">自动移除系统 BYOK 凭据，恢复 5h/周额度与 Claude/GPT 目录</span>
      </button>
      <button type="button" class="route-btn" id="route-vertex" data-route="vertex" data-active="false">
        <span class="route-name"><span>L2 Vertex 赠金</span><span class="route-tag" id="tag-vertex">切换</span></span>
        <span class="route-desc">走 GCP ADC 服务账号，优先消耗每月 $40 与 90 天 $300 赠金</span>
      </button>
      <button type="button" class="route-btn" id="route-byok" data-route="byok" data-active="false">
        <span class="route-name"><span>L3 Gemini API</span><span class="route-tag" id="tag-byok">切换</span></span>
        <span class="route-desc" id="desc-byok">自动注入下方默认密钥并重启，按个人 AI Studio API 计费</span>
      </button>
    </div>

    <div class="banner banner--warn" id="confirm-bar" hidden>
      <div class="row" style="justify-content:space-between;">
        <span id="confirm-text"></span>
        <div class="row">
          <button type="button" class="btn btn--sm btn--primary" id="btn-confirm-go">确认切至 Gemini API</button>
          <button type="button" class="btn btn--sm" id="btn-confirm-cancel">取消</button>
        </div>
      </div>
    </div>

    <div class="banner" id="switch-bar" hidden>
      <div class="row" style="justify-content:space-between;">
        <span id="switch-text"></span>
        <div class="row" id="switch-actions">
          <button type="button" class="btn btn--sm btn--primary" id="btn-switch-now" hidden>立即切换</button>
          <button type="button" class="btn btn--sm" id="btn-switch-cancel" hidden>取消</button>
        </div>
      </div>
    </div>

    <div class="cred-bar">
      <span id="cred-status">系统凭据 <code>antigravity.byok:gemini_api_key</code>：检测中…</span>
      <button type="button" class="btn btn--sm" id="btn-import-sys" hidden>一键导入当前系统密钥到保险箱</button>
    </div>
  </section>

  <section class="card">
    <div class="card-head">
      <h2 class="card-title">本地 DPAPI 加密保险箱（<span id="key-count">0</span> 把密钥）</h2>
      <span class="muted">Windows DPAPI CurrentUser 加密 · 仅存本机 · 页面不回传明文</span>
    </div>

    <div class="key-list" id="key-list"></div>

    <div style="border-top:1px solid var(--border); padding-top:10px; display:flex; flex-direction:column; gap:8px;">
      <div class="card-title" style="font-size:12.5px;">新增 Gemini API 密钥</div>
      <div class="form-grid">
        <div class="field">
          <label for="in-label">备注名称</label>
          <input id="in-label" type="text" placeholder="例如：主力 AI Studio / 备用号" autocomplete="off" />
        </div>
        <div class="field">
          <label for="in-key">Gemini API Key（仅支持 Google AI Studio 密钥）</label>
          <input id="in-key" type="password" placeholder="粘贴 AIza... 密钥，保存后仅显示前后掩码" autocomplete="off" />
        </div>
      </div>
      <div class="row" style="justify-content:space-between;">
        <label class="chk"><input id="in-default" type="checkbox" checked /> 保存后立即设为默认主用密钥</label>
        <div class="row">
          <button type="button" class="btn btn--sm" id="btn-add-only">加密存入保险箱</button>
          <button type="button" class="btn btn--sm btn--primary" id="btn-add-test">存入并测通</button>
        </div>
      </div>
      <div class="banner" id="vault-msg" hidden></div>
    </div>
  </section>

  <section class="card">
    <h2 class="card-title">边界与安全说明</h2>
    <ul class="notes">
      <li><strong>与思考中译完全分离</strong>：本窗口仅管主对话的官方 Gemini BYOK 密钥与线路切换，不会改动「赠金领航 → 设置」里的思维链中译 OpenAI 配置。</li>
      <li><strong>切回不丢密钥</strong>：切回 Ultra 或 Vertex 时会自动清理 Windows 凭据管理器中的 <code>antigravity.byok:gemini_api_key</code>，你的密钥仍安全加密保存在本保险箱中，下次一键注入即可。</li>
      <li><strong>零明文泄露</strong>：密钥经 Windows DPAPI 加密后存放在本机用户目录，不提交 Git、不回传到页面 DOM，重启切换脚本也不在命令行参数中传递明文。</li>
    </ul>
  </section>
</div>

<script>
(function initByokVaultPage() {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || window.sidecar?.token || '';
  if (params.get('from') === 'main') {
    const back = $('btn-back');
    if (back) {
      back.hidden = false;
      back.addEventListener('click', () => {
        const nextUrl = token ? ('/?token=' + encodeURIComponent(token)) : '/';
        window.location.href = nextUrl;
      });
    }
  }

  let latestState = null;
  let latestVault = { selectedKeyId: '', keys: [] };
  let busy = false;
  let pendingConfirm = null; // { keyId, label }
  let editingId = '';
  let confirmDeleteId = '';

  const fmtUsd = (n) => '$' + (Number(n) || 0).toFixed(2).replace(/\\.00$/, '');

  async function postApi(path, data = {}, timeoutMs = 15000) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['X-Sidecar-Token'] = token;
    const res = await (window.sidecar?.fetch || fetch)(path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
      headers,
      body: JSON.stringify(data),
    });
    if (res.status === 401 || res.status === 403) {
      const box = $('auth-err');
      if (box) {
        box.hidden = false;
        box.textContent = '侧边栏令牌鉴权失败，请关闭后重新从反重力右侧「+」菜单打开「Gemini API 密钥」面板。';
      }
      throw new Error('HTTP ' + res.status);
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  function showVaultMsg(text, tone = '') {
    const el = $('vault-msg');
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = '';
      el.className = 'banner';
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.className = 'banner' + (tone ? (' banner--' + tone) : '');
  }

  function modeTitle(mode) {
    if (mode === 'vertex') return 'L2 GCP Vertex 赠金';
    if (mode === 'byok') return 'L3 Gemini API';
    return 'L1 Ultra 订阅';
  }

  function needsByokGuard(st) {
    const ultraMin = st?.ultra?.minGeminiPct;
    const hasUltra = st?.ultra?.available && typeof ultraMin === 'number' && ultraMin > 0;
    const creditTotal = Number(st?.credits?.totalRemainingUsd) || 0;
    const floor = Number(st?.credits?.safetyFloorUsd) || 5;
    const hasVertex = Boolean(st?.configured && st?.credentialsExist && creditTotal > floor && !st?.credits?.cashAlert);
    const parts = [];
    if (hasUltra) parts.push('Ultra 剩余 ' + ultraMin + '%');
    if (hasVertex) parts.push('Vertex 赠金尚余 ' + fmtUsd(creditTotal));
    return parts.length ? parts.join('、') : '';
  }

  function renderAll(payload) {
    if (!payload) return;
    if (payload.state) latestState = payload.state;
    if (payload.vault) latestVault = payload.vault;
    const st = latestState || {};
    const byok = st.byok || {};
    const sw = st.switchState || {};
    const mode = st.activeMode || 'ultra';

    const badge = $('mode-badge');
    if (badge) {
      badge.dataset.mode = mode;
      badge.textContent = modeTitle(mode);
    }

    $('stat-active').textContent = modeTitle(mode);
    $('stat-active-sub').textContent = mode === 'byok'
      ? ('当前密钥：' + (byok.activeKeyLabel || byok.activeKeyMask || '系统已存密钥'))
      : mode === 'vertex'
        ? '仅允许 Google 原生 Gemini 模型（防误扣卡）'
        : '走个人 Google AI Ultra 5h / 周限额';

    const u = st.ultra || {};
    $('stat-ultra').textContent = u.available
      ? ('5h ' + (u.gemini5hPct ?? '--') + '% · 周 ' + (u.geminiWkPct ?? '--') + '%')
      : '等待快照';
    $('stat-ultra-sub').textContent = u.available
      ? ('数据来源：' + (u.source === 'cli' ? 'agy CLI 实时探测' : '宿主实时同步'))
      : '点右上角「刷新状态」拉取';

    const c = st.credits || {};
    $('stat-vertex').textContent = st.configured ? fmtUsd(c.totalRemainingUsd) : '未配置';
    $('stat-vertex-sub').textContent = st.configured
      ? ('本月 ' + fmtUsd(c.monthlyRemainingUsd) + ' + 90天 ' + fmtUsd(c.trialRemainingUsd))
      : '可在「赠金领航」设置 GCP 服务账号';

    const switching = sw.status === 'switching';
    const hasKey = (latestVault.keys || []).length > 0;
    const selKey = (latestVault.keys || []).find(k => k.id === latestVault.selectedKeyId) || null;

    const btnUltra = $('route-ultra');
    const btnVertex = $('route-vertex');
    const btnByok = $('route-byok');
    btnUltra.dataset.active = String(mode === 'ultra');
    btnVertex.dataset.active = String(mode === 'vertex');
    btnByok.dataset.active = String(mode === 'byok');

    btnUltra.disabled = switching || mode === 'ultra';
    btnVertex.disabled = switching || mode === 'vertex' || !st.configured || !st.credentialsExist || Boolean(c.cashAlert);
    const sameActiveKey = mode === 'byok' && selKey && byok.activeKeyId === selKey.id;
    btnByok.disabled = switching || !hasKey || sameActiveKey;

    $('tag-ultra').textContent = mode === 'ultra' ? '当前生效' : '一键切回';
    $('tag-vertex').textContent = mode === 'vertex' ? '当前生效' : (!st.configured ? '未配置' : '一键切换');
    $('tag-byok').textContent = mode === 'byok'
      ? (sameActiveKey ? '当前生效' : '切换为默认Key')
      : (hasKey ? '一键切换' : '请先录入');
    $('desc-byok').textContent = selKey
      ? ('默认主用：' + selKey.label + '（' + selKey.mask + '），一键注入并重启')
      : '请先在下方保险箱存入至少一把 Google AI Studio 密钥';

    const swBar = $('switch-bar');
    if (sw.status === 'countdown' || sw.status === 'switching' || (sw.status === 'error' && sw.message)) {
      swBar.hidden = false;
      swBar.className = 'banner' + (sw.status === 'error' ? ' banner--err' : ' banner--warn');
      $('switch-text').textContent = sw.message || '';
      $('btn-switch-now').hidden = sw.status !== 'countdown';
      $('btn-switch-cancel').hidden = sw.status !== 'countdown';
    } else {
      swBar.hidden = true;
    }

    const credEl = $('cred-status');
    const impBtn = $('btn-import-sys');
    if (byok.systemCredPresent) {
      const labelTxt = byok.systemCredMatchedLabel
        ? (byok.systemCredMatchedLabel + ' · ' + byok.systemCredMask)
        : ('外部手动密钥 · ' + byok.systemCredMask);
      const pendingTxt = byok.pendingRelaunch ? '（与当前运行模式不一致，重启后生效）' : '';
      credEl.innerHTML = '系统凭据 <code>antigravity.byok:gemini_api_key</code>：<strong>已注入</strong>（' + escapeHtml(labelTxt) + '）' + escapeHtml(pendingTxt);
      impBtn.hidden = !byok.systemCredExternal;
    } else {
      const pendingTxt = byok.pendingRelaunch ? '（当前仍在旧 BYOK 会话中，切 Ultra/Vertex 重启后解除）' : '（Ultra / Vertex 洁净态）';
      credEl.innerHTML = '系统凭据 <code>antigravity.byok:gemini_api_key</code>：未注入' + escapeHtml(pendingTxt);
      impBtn.hidden = true;
    }

    renderConfirmBar();
    renderKeyList(st);
  }

  function renderConfirmBar() {
    const bar = $('confirm-bar');
    if (!pendingConfirm) {
      bar.hidden = true;
      return;
    }
    const reason = needsByokGuard(latestState);
    bar.hidden = false;
    $('confirm-text').textContent = '提醒：当前 ' + reason + '，切入 L3 Gemini API 将按个人 AI Studio API 计费。确认使用「' + pendingConfirm.label + '」重启切换吗？';
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function renderKeyList(st) {
    const listEl = $('key-list');
    const keys = Array.isArray(latestVault.keys) ? latestVault.keys : [];
    $('key-count').textContent = String(keys.length);
    listEl.textContent = '';

    if (!keys.length) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.style.padding = '6px 2px';
      empty.textContent = '保险箱尚无密钥。在下方录入 Google AI Studio 密钥后，即可在底栏胶囊和本窗口一键三态切换。';
      listEl.appendChild(empty);
      return;
    }

    const activeId = st?.activeMode === 'byok' ? (st?.byok?.activeKeyId || '') : '';
    const switching = st?.switchState?.status === 'switching';

    for (const k of keys) {
      const isSelected = k.id === latestVault.selectedKeyId;
      const isLive = Boolean(activeId && activeId === k.id);

      const item = document.createElement('div');
      item.className = 'key-item';
      item.dataset.selected = String(isSelected);

      const top = document.createElement('div');
      top.className = 'key-top';

      const title = document.createElement('div');
      title.className = 'key-title';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = k.label;
      title.appendChild(nameSpan);

      const maskSpan = document.createElement('span');
      maskSpan.className = 'key-mask';
      maskSpan.textContent = k.mask || '••••';
      title.appendChild(maskSpan);

      if (isSelected) {
        const chip = document.createElement('span');
        chip.className = 'chip chip--default';
        chip.textContent = '默认主用';
        title.appendChild(chip);
      }
      if (isLive) {
        const live = document.createElement('span');
        live.className = 'chip chip--live';
        live.textContent = '当前生效';
        title.appendChild(live);
      }

      const actions = document.createElement('div');
      actions.className = 'row';

      if (!isSelected) {
        const btnDef = mkBtn('设为默认', 'btn btn--sm', () => void doSelectKey(k.id), busy);
        actions.appendChild(btnDef);
      }

      const btnUse = mkBtn(isLive ? '生效中' : '用此 Key 切 API', 'btn btn--sm btn--primary', () => {
        initiateSwitch('byok', k.id, k.label);
      }, busy || switching || isLive);
      actions.appendChild(btnUse);

      const btnTest = mkBtn('测通', 'btn btn--sm', () => void doTestKey(k.id, k.label), busy);
      actions.appendChild(btnTest);

      const btnRen = mkBtn(editingId === k.id ? '取消改名' : '改名', 'btn btn--sm', () => {
        editingId = editingId === k.id ? '' : k.id;
        confirmDeleteId = '';
        renderKeyList(latestState);
      }, busy);
      actions.appendChild(btnRen);

      const isConfirmDel = confirmDeleteId === k.id;
      const btnDel = mkBtn(isConfirmDel ? '确认删除' : '删除', 'btn btn--sm btn--danger', () => {
        if (confirmDeleteId !== k.id) {
          confirmDeleteId = k.id;
          editingId = '';
          renderKeyList(latestState);
        } else {
          confirmDeleteId = '';
          void doDeleteKey(k.id, k.label);
        }
      }, busy);
      actions.appendChild(btnDel);

      top.appendChild(title);
      top.appendChild(actions);
      item.appendChild(top);

      if (editingId === k.id) {
        const renRow = document.createElement('div');
        renRow.className = 'rename-row';
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = k.label;
        inp.placeholder = '输入新的备注名称';
        const saveBtn = mkBtn('保存名称', 'btn btn--sm btn--primary', () => void doRenameKey(k.id, inp.value), busy);
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') void doRenameKey(k.id, inp.value);
          if (e.key === 'Escape') { editingId = ''; renderKeyList(latestState); }
        });
        renRow.appendChild(inp);
        renRow.appendChild(saveBtn);
        item.appendChild(renRow);
      }

      const meta = document.createElement('div');
      meta.className = 'key-meta';
      if (k.lastTestedAt) {
        meta.dataset.ok = String(Boolean(k.lastTestOk));
        meta.textContent = (k.lastTestOk ? '✓ ' : '✗ ') + (k.lastTestMessage || (k.lastTestOk ? '连通正常' : '测试失败'));
      } else {
        meta.textContent = '尚未测通（点击「测通」仅发只读模型列表校验，不消耗生成额度）';
      }
      item.appendChild(meta);

      listEl.appendChild(item);
    }
  }

  function mkBtn(text, cls, onClick, disabled) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.disabled = Boolean(disabled);
    b.addEventListener('click', onClick);
    return b;
  }

  async function refreshState(refreshSystem = false) {
    try {
      const data = await postApi('/api/quota-pilot/byok/state', { refreshSystem }, 15000);
      renderAll(data);
    } catch {}
  }

  function initiateSwitch(mode, keyId = '', keyLabel = '') {
    if (mode === 'byok') {
      const sel = (latestVault.keys || []).find(k => k.id === (keyId || latestVault.selectedKeyId));
      if (!sel) {
        showVaultMsg('请先在下方保险箱新增至少一把 Gemini API Key。', 'err');
        return;
      }
      const guardReason = needsByokGuard(latestState);
      if (guardReason && latestState?.activeMode !== 'byok') {
        pendingConfirm = { keyId: sel.id, label: keyLabel || sel.label };
        renderConfirmBar();
        return;
      }
      pendingConfirm = null;
      void dispatchSwitch('byok', sel.id);
      return;
    }
    pendingConfirm = null;
    renderConfirmBar();
    void dispatchSwitch(mode, '');
  }

  async function dispatchSwitch(mode, keyId = '') {
    try {
      const res = await postApi('/api/quota-pilot/action', { type: 'switch', mode, keyId }, 10000);
      if (res?.state) renderAll({ state: res.state });
      if (res && res.ok === false && res.error) showVaultMsg(res.error, 'err');
    } catch (err) {
      showVaultMsg('发起切换失败: ' + (err?.message || err), 'err');
    }
  }

  async function doAddKey(andTest) {
    const labelEl = $('in-label');
    const keyEl = $('in-key');
    const defEl = $('in-default');
    const apiKey = (keyEl?.value || '').trim();
    const label = (labelEl?.value || '').trim();
    if (!apiKey) {
      showVaultMsg('请先粘贴 Gemini API Key。', 'err');
      keyEl?.focus();
      return;
    }
    busy = true;
    showVaultMsg('正在用 Windows DPAPI 加密写入本机保险箱…');
    renderKeyList(latestState);
    try {
      const data = await postApi('/api/quota-pilot/byok/add', {
        label,
        apiKey,
        setAsSelected: Boolean(defEl?.checked),
      }, 20000);
      if (!data.ok) {
        showVaultMsg(data.error || '存入失败', 'err');
        return;
      }
      if (keyEl) keyEl.value = '';
      if (labelEl) labelEl.value = '';
      renderAll(data);
      const savedKey = data.key;
      if (andTest && savedKey?.id) {
        showVaultMsg('已加密保存「' + savedKey.label + '」，正在请求 Gemini 官方接口校验连通性…');
        const t = await postApi('/api/quota-pilot/byok/test', { keyId: savedKey.id }, 20000);
        renderAll(t);
        showVaultMsg(t.ok ? ('✓ ' + savedKey.label + ' ' + t.message) : ('已存入但测通失败：' + (t.message || t.error)), t.ok ? 'ok' : 'warn');
      } else {
        showVaultMsg(
          (data.deduplicated ? '✓ 检测到同指纹密钥，已更新备注并加密保存：' : '✓ 已加密存入本机保险箱：') + (savedKey?.label || '') + '（' + (savedKey?.mask || '') + '）',
          'ok',
        );
      }
    } catch (err) {
      showVaultMsg('存入异常: ' + (err?.message || err), 'err');
    } finally {
      busy = false;
      renderKeyList(latestState);
    }
  }

  async function doSelectKey(keyId) {
    busy = true;
    try {
      const data = await postApi('/api/quota-pilot/byok/select', { keyId });
      renderAll(data);
      if (data.ok) showVaultMsg('已切换默认主用密钥（不会立即重启，点「L3 Gemini API」即按此密钥重启生效）。', 'ok');
    } catch (err) {
      showVaultMsg('设置默认密钥失败: ' + (err?.message || err), 'err');
    } finally {
      busy = false;
      renderKeyList(latestState);
    }
  }

  async function doRenameKey(keyId, label) {
    busy = true;
    try {
      const data = await postApi('/api/quota-pilot/byok/rename', { keyId, label });
      if (!data.ok) {
        showVaultMsg(data.error || '改名失败', 'err');
      } else {
        editingId = '';
        renderAll(data);
        showVaultMsg('已更新备注名称。', 'ok');
      }
    } catch (err) {
      showVaultMsg('改名失败: ' + (err?.message || err), 'err');
    } finally {
      busy = false;
      renderKeyList(latestState);
    }
  }

  async function doDeleteKey(keyId, label) {
    busy = true;
    try {
      const data = await postApi('/api/quota-pilot/byok/delete', { keyId });
      renderAll(data);
      showVaultMsg(data.ok ? ('已从保险箱移除「' + label + '」。') : (data.error || '删除失败'), data.ok ? 'ok' : 'err');
    } catch (err) {
      showVaultMsg('删除失败: ' + (err?.message || err), 'err');
    } finally {
      busy = false;
      renderKeyList(latestState);
    }
  }

  async function doTestKey(keyId, label) {
    busy = true;
    showVaultMsg('正在校验「' + label + '」连通性（只读 models 列表，不产生推理计费）…');
    renderKeyList(latestState);
    try {
      const data = await postApi('/api/quota-pilot/byok/test', { keyId }, 20000);
      renderAll(data);
      showVaultMsg(data.ok ? ('✓ ' + label + ' ' + data.message) : ('✗ ' + label + '：' + (data.message || data.error)), data.ok ? 'ok' : 'err');
    } catch (err) {
      showVaultMsg('测通异常: ' + (err?.message || err), 'err');
    } finally {
      busy = false;
      renderKeyList(latestState);
    }
  }

  async function doImportSystemKey() {
    busy = true;
    showVaultMsg('正在从 Windows 凭据管理器导入当前密钥到 DPAPI 保险箱…');
    try {
      const data = await postApi('/api/quota-pilot/byok/import-system', { label: '从系统导入的 Gemini Key' }, 20000);
      renderAll(data);
      showVaultMsg(data.ok ? ('✓ 已导入到保险箱：' + (data.key?.mask || '')) : (data.error || '导入失败'), data.ok ? 'ok' : 'err');
    } catch (err) {
      showVaultMsg('导入失败: ' + (err?.message || err), 'err');
    } finally {
      busy = false;
      renderKeyList(latestState);
    }
  }

  $('btn-refresh').addEventListener('click', async () => {
    showVaultMsg('正在刷新额度与 Windows 凭据管理器状态…');
    try { await postApi('/api/quota-pilot/action', { type: 'refresh' }, 20000); } catch {}
    await refreshState(true);
    showVaultMsg('状态已刷新。', 'ok');
  });
  $('route-ultra').addEventListener('click', () => initiateSwitch('ultra'));
  $('route-vertex').addEventListener('click', () => initiateSwitch('vertex'));
  $('route-byok').addEventListener('click', () => initiateSwitch('byok'));
  $('btn-confirm-go').addEventListener('click', () => {
    const req = pendingConfirm;
    pendingConfirm = null;
    renderConfirmBar();
    if (req) void dispatchSwitch('byok', req.keyId);
  });
  $('btn-confirm-cancel').addEventListener('click', () => {
    pendingConfirm = null;
    renderConfirmBar();
  });
  $('btn-switch-now').addEventListener('click', async () => {
    const sw = latestState?.switchState || {};
    try {
      const res = await postApi('/api/quota-pilot/action', { type: 'switchNow', mode: sw.targetMode, keyId: sw.targetKeyId || '' });
      if (res?.state) renderAll({ state: res.state });
    } catch {}
  });
  $('btn-switch-cancel').addEventListener('click', async () => {
    try {
      const res = await postApi('/api/quota-pilot/action', { type: 'cancelSwitch' });
      if (res?.state) renderAll({ state: res.state });
    } catch {}
  });
  $('btn-import-sys').addEventListener('click', () => void doImportSystemKey());
  $('btn-add-only').addEventListener('click', () => void doAddKey(false));
  $('btn-add-test').addEventListener('click', () => void doAddKey(true));
  $('in-key').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void doAddKey(false);
  });

  void refreshState(true);
  setInterval(() => {
    if (document.hidden) return;
    const active = latestState?.switchState?.status === 'countdown' || latestState?.switchState?.status === 'switching';
    if (active) void refreshState(false);
  }, 1500);
  setInterval(() => {
    if (!document.hidden) void refreshState(false);
  }, 15000);
})();
</script>
</body>
</html>`;
}
