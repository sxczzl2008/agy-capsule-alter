// Sidebar card + settings section for Quota Burn Pilot (mounted in sidebar_ui.mjs with minimal diff).
import { VERTEX_GUIDE_SCRIPT, vertexHelpCss, vertexHelpHtml } from './quota_pilot_ui.mjs';

export const QUOTA_PILOT_SIDEBAR_CSS = `
    ${vertexHelpCss('qp')}
    .qp-card { grid-column: 1 / -1; margin-top: 8px; padding: 10px 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.28)) 85%, transparent); background: color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent); font-variant-numeric: tabular-nums; }
    .qp-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
    .qp-title { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; font-size: 13px; }
    .qp-badge { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: color-mix(in srgb, #388bfd 16%, transparent); color: #60a5fa; }
    .qp-badge[data-mode="vertex"] { background: color-mix(in srgb, #14b8a6 18%, transparent); color: #2dd4bf; }
    .qp-badge[data-mode="byok"] { background: color-mix(in srgb, #f59e0b 18%, transparent); color: #f59e0b; }
    .qp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 8px; margin-bottom: 8px; }
    .qp-box { position: relative; padding: 8px 9px 8px 11px; border-radius: 7px; background: color-mix(in srgb, var(--foreground, #ebebeb) 4%, transparent); border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.22)) 70%, transparent); }
    .qp-box::before { content: ""; position: absolute; left: 0; top: 5px; bottom: 5px; width: 3px; border-radius: 3px; background: #2563eb; }
    .qp-box[data-route="monthly"]::before { background: linear-gradient(180deg, #0d9488, #d97706); }
    .qp-box[data-route="vertex"]::before { background: #0d9488; }
    .qp-box[data-route="byok"]::before { background: #d97706; }
    .qp-box[data-route="codex"]::before { background: #8b5cf6; }
    .qp-box[data-route="muted"] { opacity: .72; }
    .qp-box[data-route="muted"]::before { background: color-mix(in srgb, currentColor 24%, transparent); }
    .qp-tag[data-route="muted"] { background: color-mix(in srgb, currentColor 9%, transparent); color: inherit; opacity: .75; }
    .qp-box[data-route="ultra"][data-emergency="true"] { background: rgba(239, 68, 68, 0.11); border-color: rgba(239, 68, 68, 0.34); }
    .qp-box[data-route="ultra"][data-emergency="true"]::before { background: #ef4444; }
    .qp-box-k { display: flex; align-items: center; justify-content: space-between; gap: 5px; font-size: 11px; color: var(--muted-foreground, #8e8e93); margin-bottom: 3px; }
    .qp-tag { font-size: 9.5px; font-weight: 600; padding: 1px 5px; border-radius: 999px; white-space: nowrap; }
    .qp-tag[data-route="ultra"] { background: color-mix(in srgb, #2563eb 15%, transparent); color: #60a5fa; }
    .qp-tag[data-route="monthly"] { background: linear-gradient(90deg, color-mix(in srgb, #0d9488 18%, transparent), color-mix(in srgb, #d97706 18%, transparent)); color: #2dd4bf; }
    .qp-tag[data-route="vertex"] { background: color-mix(in srgb, #0d9488 16%, transparent); color: #2dd4bf; }
    .qp-tag[data-route="byok"] { background: color-mix(in srgb, #d97706 16%, transparent); color: #f59e0b; }
    .qp-tag[data-route="codex"] { background: color-mix(in srgb, #7c3aed 14%, transparent); color: #7c3aed; }
    .qp-balance { margin: 0 0 8px; padding: 6px 9px; border-radius: 6px; font-size: 11.5px; font-weight: 500; line-height: 1.4; background: color-mix(in srgb, #7c3aed 10%, transparent); border: 1px solid color-mix(in srgb, #7c3aed 26%, transparent); color: #7c3aed; }
    .qp-balance[data-level="codex"] { background: color-mix(in srgb, #16a34a 11%, transparent); border-color: color-mix(in srgb, #16a34a 28%, transparent); color: #16a34a; }
    .qp-balance[data-level="agy"] { background: color-mix(in srgb, #2563eb 10%, transparent); border-color: color-mix(in srgb, #2563eb 26%, transparent); color: #2563eb; }
    .qp-balance[data-level="warn"] { background: color-mix(in srgb, #d97706 12%, transparent); border-color: color-mix(in srgb, #d97706 28%, transparent); color: #b45309; }
    .qp-balance[data-level="emergency"] { background: rgba(239, 68, 68, 0.12); border-color: rgba(239, 68, 68, 0.34); color: #dc2626; }
    .qp-balance[hidden] { display: none; }
    .qp-box-v { font-size: 14px; font-weight: 600; }
    .qp-box-s { font-size: 11px; color: var(--muted-foreground, #8e8e93); margin-top: 3px; }
    .qp-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .qp-btn { border: 0; border-radius: 6px; padding: 5px 10px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; color: #fff; background: #0d9488; }
    .qp-btn[data-target="ultra"] { background: #2563eb; }
    .qp-btn[data-target="vertex"] { background: #0d9488; }
    .qp-btn[data-target="byok"] { background: #d97706; }
    .qp-btn:disabled { opacity: .45; cursor: default; }
    .qp-btn[data-dimmed="true"] { opacity: .55; }
    .qp-btn-sub { border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.34)) 90%, transparent); border-radius: 6px; padding: 4px 9px; font: inherit; font-size: 11.5px; cursor: pointer; background: transparent; color: var(--foreground, #ebebeb); }
    .qp-btn-sub:hover { background: color-mix(in srgb, var(--foreground, #ebebeb) 8%, transparent); }
    .qp-msg { margin-top: 6px; font-size: 11.5px; color: var(--muted-foreground, #8e8e93); white-space: pre-wrap; word-break: break-word; }
    .qp-msg[data-err="true"] { color: #f87171; }
    .qp-note { margin-top: 5px; font-size: 11px; color: var(--muted-foreground, #8e8e93); line-height: 1.4; }
    .qp-note[hidden] { display: none; }
    .qp-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; margin-top: 6px; }
    .qp-field { display: flex; flex-direction: column; gap: 3px; }
    .qp-field label { font-size: 11px; color: var(--muted-foreground, #8e8e93); }
    .qp-field input[type="text"], .qp-field input[type="number"], .qp-field input[type="date"] {
      width: 100%; padding: 5px 7px; border-radius: 5px; font: inherit; font-size: 12px;
      background: color-mix(in srgb, var(--foreground, #ebebeb) 5%, var(--background, #141414));
      color: var(--foreground, #ebebeb);
      border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.34)) 90%, transparent);
    }
    .qp-checks { display: flex; flex-wrap: wrap; gap: 12px; margin: 8px 0; font-size: 12px; }
    .qp-checks label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
`;

export const QUOTA_PILOT_SIDEBAR_STATS_HTML = `
      <section class="qp-card" id="qp-stats-card">
        <div class="qp-head">
          <span class="qp-title">⚡ 赠金领航 <span class="qp-badge" id="qp-mode-badge" data-mode="ultra">L1 订阅方案</span></span>
          <div class="qp-actions">
            <button type="button" class="qp-btn-sub" id="qp-btn-refresh" title="立即拉取订阅/Codex实时额度并同步BigQuery官方账单（美元池依赖官方出账，未出账前刷新余额不变）">刷新</button>
            <button type="button" class="qp-btn-sub" id="qp-btn-diag">环境体检</button>
          </div>
        </div>
        <div class="qp-grid">
          <div class="qp-box" data-route="ultra" id="qp-box-ultra">
            <div class="qp-box-k"><span id="qp-k-sub">订阅额度 (跨模式实时)</span><span class="qp-tag" data-route="ultra" id="qp-t-sub">仅订阅</span></div>
            <div class="qp-box-v" id="qp-v-ultra">--</div>
            <div class="qp-box-s" id="qp-s-ultra">等待快照</div>
          </div>
          <div class="qp-box" data-route="codex" id="qp-box-codex">
            <div class="qp-box-k"><span>Codex 额度 (CDX 实时)</span><span class="qp-tag" data-route="codex" id="qp-t-codex">CDX</span></div>
            <div class="qp-box-v" id="qp-v-codex">--</div>
            <div class="qp-box-s" id="qp-s-codex">等待探测</div>
          </div>
          <div class="qp-box" data-route="vertex" id="qp-box-trial" hidden>
            <div class="qp-box-k"><span>试用赠金池</span><span class="qp-tag" data-route="vertex">仅 Vertex · 优先燃尽</span></div>
            <div class="qp-box-v" id="qp-v-trial">--</div>
            <div class="qp-box-s" id="qp-s-trial">--</div>
          </div>
          <div class="qp-box" data-route="monthly" id="qp-box-monthly" hidden>
            <div class="qp-box-k"><span>开发者月度滚存池</span><span class="qp-tag" data-route="monthly">Vertex / API</span></div>
            <div class="qp-box-v" id="qp-v-monthly">--</div>
            <div class="qp-box-s" id="qp-s-monthly">--</div>
          </div>
          <div class="qp-box" data-route="muted" id="qp-box-gcp-unconf" hidden>
            <div class="qp-box-k"><span>GCP 赠金</span><span class="qp-tag" data-route="muted">未配置 · 可选</span></div>
            <div class="qp-box-s" id="qp-s-gcp-unconf"></div>
          </div>
          <div class="qp-box" data-route="byok">
            <div class="qp-box-k"><span>自有预付余额 (Mode A)</span><span class="qp-tag" data-route="byok">Gemini API</span></div>
            <div class="qp-box-v" id="qp-v-prepay">未启用</div>
            <div class="qp-box-s" id="qp-s-prepay">可在「Gemini API 密钥」面板校准</div>
          </div>
        </div>
        <div class="qp-balance" id="qp-balance-bar" hidden></div>
        <div class="qp-actions">
          <button type="button" class="qp-btn" id="qp-btn-ultra" data-target="ultra">切订阅方案</button>
          <button type="button" class="qp-btn" id="qp-btn-vertex" data-target="vertex">切 Vertex 赠金</button>
          <button type="button" class="qp-btn" id="qp-btn-byok" data-target="byok">切 Gemini API</button>
          <button type="button" class="qp-btn-sub" id="qp-btn-byok-vault">Gemini API 密钥保险箱 →</button>
          <button type="button" class="qp-btn-sub" id="qp-btn-now" hidden>立即切换</button>
          <button type="button" class="qp-btn-sub" id="qp-btn-cancel" hidden>取消倒计时</button>
          <span class="qp-box-s" id="qp-s-bq" style="margin-left:auto">BigQuery: --</span>
        </div>
        <div class="qp-note" id="qp-s-bq-note" hidden></div>
        <div class="qp-msg" id="qp-stats-msg"></div>
      </section>
`;

export const QUOTA_PILOT_SIDEBAR_SETTINGS_HTML = `
    <div class="settings-scope">赠金领航 · GCP Vertex AI 配置（仅存本机，绝不入仓）</div>
    <div class="qp-card" id="qp-settings-card" style="margin-top:0">
      <div class="qp-form">
        <div class="qp-field"><label for="qp-cfg-project">GCP 项目 ID</label><input id="qp-cfg-project" type="text" placeholder="例如 gen-lang-client-xxxx" /></div>
        <div class="qp-field"><label for="qp-cfg-billing">GCP 结算账号 ID（可选备注）</label><input id="qp-cfg-billing" type="text" placeholder="例如 01XXXX-XXXXXX-XXXXXX" /></div>
        <div class="qp-field"><label for="qp-cfg-dataset">BigQuery 账单数据集</label><input id="qp-cfg-dataset" type="text" placeholder="billing_export" /></div>
        <div class="qp-field"><label for="qp-cfg-sa">服务账号 JSON 本机路径</label><input id="qp-cfg-sa" type="text" placeholder="C:\\Users\\...\\.gcp\\sa.json" /></div>
      </div>
      ${vertexHelpHtml('qp')}
      <div class="qp-checks">
        <label><input id="qp-cfg-mlimit-auto" type="checkbox" checked /> 按订阅档位自动适配月度赠金额度</label>
      </div>
      <div class="qp-form">
        <div class="qp-field"><label for="qp-cfg-mlimit">月度赠金单笔额度 ($/月)</label><input id="qp-cfg-mlimit" type="number" step="1" min="0" disabled /></div>
        <div class="qp-field"><label for="qp-cfg-mrem">月度滚存池期初剩余 ($)</label><input id="qp-cfg-mrem" type="number" step="0.01" min="0" /></div>
        <div class="qp-field"><label for="qp-cfg-mdate">基线记录日期</label><input id="qp-cfg-mdate" type="date" /></div>
        <div class="qp-field"><label for="qp-cfg-tlimit">试用赠金总额度 ($，无则填 0)</label><input id="qp-cfg-tlimit" type="number" step="1" min="0" /></div>
        <div class="qp-field"><label for="qp-cfg-trem">试用池期初剩余 ($)</label><input id="qp-cfg-trem" type="number" step="0.01" min="0" /></div>
        <div class="qp-field"><label for="qp-cfg-texp">试用赠金到期日期</label><input id="qp-cfg-texp" type="date" /></div>
        <div class="qp-field"><label for="qp-cfg-turgency">试用池临期提醒阈值 (天)</label><input id="qp-cfg-turgency" type="number" min="1" max="90" /></div>
        <div class="qp-field"><label for="qp-cfg-murgency">月度池临期提醒阈值 (天)</label><input id="qp-cfg-murgency" type="number" min="1" max="90" /></div>
        <div class="qp-field"><label for="qp-cfg-rollover">月度赠金滚动有效期 (月)</label><input id="qp-cfg-rollover" type="number" min="1" max="36" /></div>
        <div class="qp-field"><label for="qp-cfg-grant">月度最早批次发放日 (可选)</label><input id="qp-cfg-grant" type="date" /></div>
        <div class="qp-field"><label for="qp-cfg-expiry">月度最早批次到期日 (可选)</label><input id="qp-cfg-expiry" type="date" /></div>
        <div class="qp-field"><label for="qp-cfg-floor">防扣卡安全垫 ($)</label><input id="qp-cfg-floor" type="number" step="0.5" min="0" /></div>
        <div class="qp-field"><label for="qp-cfg-warn">订阅额度预警阈值 (%)</label><input id="qp-cfg-warn" type="number" step="1" min="1" max="50" /></div>
        <div class="qp-field"><label for="qp-cfg-cd">切换倒计时 (秒，0=立即)</label><input id="qp-cfg-cd" type="number" step="1" min="0" max="15" /></div>
      </div>
      <div class="qp-checks">
        <label><input id="qp-cfg-auto" type="checkbox" /> 订阅额度归零自动切 Vertex</label>
        <label><input id="qp-cfg-fallback" type="checkbox" /> Vertex 不可用时自动回退 Gemini API (L3)</label>
        <label><input id="qp-cfg-block3p" type="checkbox" /> Vertex 模式拦截 Claude/GPT 防扣卡</label>
        <label><input id="qp-cfg-future" type="checkbox" /> 燃尽目标计入后续月度赠金（可选）</label>
        <label><input id="qp-cfg-toast" type="checkbox" /> 启用 Windows 通知提醒</label>
      </div>
      <div class="qp-actions">
        <button type="button" class="qp-btn" id="qp-cfg-save">保存本机配置</button>
        <button type="button" class="qp-btn-sub" id="qp-cfg-test">保存并测试 BigQuery</button>
      </div>
      <div class="qp-msg" id="qp-cfg-msg"></div>
    </div>
`;

export const QUOTA_PILOT_SIDEBAR_SCRIPT = `
    (function initQuotaPilotSidebar() {
      ${VERTEX_GUIDE_SCRIPT}
      const $ = (id) => document.getElementById(id);
      const fmtUsd = (n) => '$' + (Number(n) || 0).toFixed(2);
      let latestState = null;
      let cfgLoaded = false;
      let manualLimit = '';
      const autoLimit = $('qp-cfg-mlimit-auto');
      const limitInput = $('qp-cfg-mlimit');

      for (const button of document.querySelectorAll('.qp-help-copy')) {
        button.addEventListener('click', () => {
          const plan = latestState?.plan;
          return copyVertexGuide(button, plan?.name || plan?.shortName || '');
        });
      }

      function syncMonthlyLimit() {
        limitInput.disabled = autoLimit.checked;
        if (!autoLimit.checked) return;
        const rate = latestState?.credits?.planMonthlyCreditUsd;
        limitInput.value = rate ?? '';
        limitInput.placeholder = rate == null ? '未识别订阅档位' : '';
      }

      autoLimit.addEventListener('change', () => {
        if (autoLimit.checked) manualLimit = limitInput.value;
        else {
          limitInput.value = manualLimit;
          limitInput.placeholder = '';
        }
        syncMonthlyLimit();
      });

      function renderState(st) {
        if (!st) return;
        latestState = st;
        syncMonthlyLimit();
        const mode = st.activeMode === 'vertex' ? 'vertex' : st.activeMode === 'byok' ? 'byok' : 'ultra';
        const planName = String(st.plan?.name || 'Google 订阅方案');
        const planShort = String(st.plan?.shortName || '订阅');
        const badge = $('qp-mode-badge');
        if (badge) {
          badge.dataset.mode = mode;
          badge.textContent = mode === 'vertex' ? 'L2 GCP Vertex 赠金' : mode === 'byok' ? 'L3 Gemini API' : ('L1 ' + planName);
        }
        if ($('qp-k-sub')) $('qp-k-sub').textContent = planShort + ' 额度 (跨模式实时)';
        if ($('qp-t-sub')) $('qp-t-sub').textContent = '仅 ' + planShort;
        const u = st.ultra || {};
        const fmtResetShort = (iso) => {
          if (!iso) return '';
          const diff = new Date(iso).getTime() - Date.now();
          if (!Number.isFinite(diff) || diff <= 0) return '即将重置';
          const mins = Math.ceil(diff / 60000);
          if (mins < 60) return mins + 'm后重置';
          const hrs = Math.floor(mins / 60);
          if (hrs < 24) return hrs + 'h' + (mins % 60 ? (mins % 60) + 'm' : '') + '后重置';
          return Math.floor(hrs / 24) + 'd' + (hrs % 24) + 'h后重置';
        };
        const uBox = $('qp-box-ultra');
        const uEmergency = Boolean(u.available && typeof u.minGeminiPct === 'number' && u.minGeminiPct <= 15);
        if (uBox) uBox.dataset.emergency = String(uEmergency);
        if ($('qp-v-ultra')) $('qp-v-ultra').textContent = u.available ? ('5h ' + (u.gemini5hPct ?? '--') + '% · 周 ' + (u.geminiWkPct ?? '--') + '%') : '暂未读取';
        if ($('qp-s-ultra')) {
          if (u.available) {
            const uMeta = [];
            if (u.gemini5hReset) uMeta.push('5h ' + fmtResetShort(u.gemini5hReset));
            if (u.geminiWkReset) uMeta.push('周 ' + fmtResetShort(u.geminiWkReset));
            uMeta.push(u.source === 'cli' ? 'agy CLI' : '宿主实时');
            if (uEmergency) uMeta.push('低于15%紧急线');
            $('qp-s-ultra').textContent = uMeta.join(' · ');
          } else {
            $('qp-s-ultra').textContent = '点右上角刷新';
          }
        }

        const cdx = st.codex || {};
        if ($('qp-t-codex')) $('qp-t-codex').textContent = cdx.planType ? ('CDX · ' + cdx.planType) : 'CDX';
        if ($('qp-v-codex')) {
          if (cdx.available) {
            const parts = [];
            if (cdx.fiveHour) parts.push((cdx.fiveHour.label || '5h') + ' ' + (cdx.fiveHour.resetPassed ? '待刷新' : (cdx.fiveHour.remainingPct + '%')));
            if (cdx.weekly) parts.push((cdx.weekly.label || '周') + ' ' + (cdx.weekly.resetPassed ? '待刷新' : (cdx.weekly.remainingPct + '%')));
            if (!parts.length && cdx.credits?.unlimited) parts.push('无限额度');
            $('qp-v-codex').textContent = parts.join(' · ') || '--';
          } else {
            $('qp-v-codex').textContent = cdx.status === 'unsupported' ? '未启用' : '暂未读取';
          }
        }
        if ($('qp-s-codex')) {
          if (cdx.available) {
            const meta = [];
            if (cdx.fiveHourReset) meta.push((cdx.fiveHour?.label || '5h') + ' ' + fmtResetShort(cdx.fiveHourReset));
            if (cdx.weeklyReset) meta.push((cdx.weekly?.label || '周') + ' ' + fmtResetShort(cdx.weeklyReset));
            if (typeof cdx.credits?.balance === 'number') {
              meta.push('Credits ' + (cdx.credits.balance >= 1000 ? (cdx.credits.balance / 1000).toFixed(1) + 'k' : cdx.credits.balance));
            }
            if (cdx.resetCreditsAvailable > 0) meta.push('重置券×' + cdx.resetCreditsAvailable);
            meta.push(cdx.source === 'overseer-cache' ? '监工缓存' : '实时探测');
            $('qp-s-codex').textContent = meta.join(' · ');
          } else {
            $('qp-s-codex').textContent = '点右上角刷新探测本机 Codex';
          }
        }
        const balBar = $('qp-balance-bar');
        if (balBar) {
          const adv = st.balanceAdvice;
          balBar.hidden = !adv?.text;
          if (adv?.text) {
            balBar.dataset.level = adv.level || 'balanced';
            balBar.textContent = '⚖ 双边调度建议：' + adv.text;
          }
        }

        const c = st.credits || {};
        $('qp-box-trial').hidden = !st.configured || (c.trialPoolLimitUsd === 0 && c.trialRemainingUsd <= 0);
        $('qp-box-monthly').hidden = !st.configured;
        $('qp-box-gcp-unconf').hidden = Boolean(st.configured);
        if (!st.configured) {
          $('qp-s-gcp-unconf').textContent = typeof c.planMonthlyCreditUsd === 'number' && c.planMonthlyCreditUsd > 0
            ? '当前 ' + planShort + ' 方案含每月 +' + fmtUsd(c.planMonthlyCreditUsd) + ' 开发者赠金，如需启用请前往下方「设置」配置。'
            : '如需通过 GCP 试用/开发者赠金扩展额度，可前往下方「设置」按需配置。';
        }
        if ($('qp-v-trial')) $('qp-v-trial').textContent = fmtUsd(c.trialRemainingUsd) + ' / ' + fmtUsd(c.trialPoolLimitUsd);
        if ($('qp-s-trial')) {
          const extra = st.configSummary?.includeFutureMonthlyInTarget && c.futureMonthlyUsd > 0
            ? '（含后续月度 ' + fmtUsd(c.combinedDailyTargetUsd) + '）' : '';
          $('qp-s-trial').textContent = c.trialDaysLeft != null
            ? '距 ' + c.trialExpiryDate + ' 剩 ' + c.trialDaysLeft + ' 天 · 建议日均 ' + fmtUsd(c.trialDailyTargetUsd) + extra
            : '未设到期日 · 可在设置中填入';
        }
        if ($('qp-v-monthly')) $('qp-v-monthly').textContent = fmtUsd(c.monthlyRemainingUsd);
        if ($('qp-s-monthly')) {
          const mGrant = Number(c.monthlyPoolLimitUsd) > 0 ? '每月 +' + fmtUsd(c.monthlyPoolLimitUsd) + ' · ' : '';
          $('qp-s-monthly').textContent = mGrant + (c.monthlyRolloverMonths || 12) + '个月滚动 · ' + (c.monthlyExpiryDaysLeft != null
            ? '最早批次剩 ' + c.monthlyExpiryDaysLeft + ' 天（' + c.monthlyGrantExpiryDate + '）'
            : '跨通道备用（可设到期日）');
        }
        const p = st.prepay || {};
        if ($('qp-v-prepay')) {
          $('qp-v-prepay').textContent = p.enabled
            ? (((p.realtimeSpillUsd || 0) > 0 ? '≈' : '') + fmtUsd(p.estimatedBalanceUsd))
            : '未启用';
        }
        if ($('qp-s-prepay')) {
          if (p.enabled) {
            const safeTxt = p.autoRechargeEnabled
              ? ('安全可花 ' + fmtUsd(p.safeSpendableUsd) + ' · 门槛 ' + fmtUsd(p.autoRechargeThresholdUsd) + '+缓冲 ' + fmtUsd(p.lagBufferUsd))
              : ('缓冲垫 ' + fmtUsd(p.lagBufferUsd));
            const expTxt = typeof p.daysToExpiry === 'number' ? (' · 充值1年效期剩 ' + p.daysToExpiry + ' 天') : '';
            $('qp-s-prepay').textContent = safeTxt + expTxt + ' · 全盘 ' + fmtUsd(p.totalPortfolioUsd);
          } else {
            $('qp-s-prepay').textContent = '在「Gemini API 密钥」面板录入与校准';
          }
        }
        const parseBqTs = (raw) => {
          if (!raw) return 0;
          const s = String(raw).trim();
          if (!s) return 0;
          let ms = Date.parse(s);
          if (!Number.isFinite(ms)) ms = Date.parse(s.replace(' ', 'T').replace(/\s*UTC$/i, 'Z'));
          return Number.isFinite(ms) && ms > 0 ? ms : 0;
        };
        const fmtBqCutoff = (raw) => {
          const ms = parseBqTs(raw);
          if (!ms) return '';
          const d = new Date(ms);
          const pad = (v) => String(v).padStart(2, '0');
          return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        };
        const bq = st.bq || {};
        const bqLagMs = parseBqTs(bq.latestUsageEnd);
        const bqLagH = typeof bq.dataLagHours === 'number' && Number.isFinite(bq.dataLagHours)
          ? bq.dataLagHours
          : (typeof p.dataLagHours === 'number' && Number.isFinite(p.dataLagHours)
            ? p.dataLagHours
            : (bqLagMs > 0 ? Math.max(0, Math.round(((Date.now() - bqLagMs) / 3_600_000) * 10) / 10) : null));
        const bqCutoff = fmtBqCutoff(bq.latestUsageEnd);
        const bqOkLabel = bqLagH !== null
          ? ('BigQuery 滞后约 ' + bqLagH + 'h' + (bqCutoff ? ('（入账至 ' + bqCutoff + '）') : ''))
          : 'BigQuery 已同步';
        const bqLabel = bq.status === 'ok' ? (bqOkLabel + (c.cashAlert ? ' · 现金红警!' : ''))
          : bq.status === 'awaiting_table' ? 'BigQuery 已连通（待首表）'
          : bq.status === 'unconfigured' ? 'BigQuery 未配置'
          : bq.status === 'error' ? ('BigQuery 错误') : 'BigQuery 连接中…';
        if ($('qp-s-bq')) $('qp-s-bq').textContent = bqLabel;
        const bqNoteEl = $('qp-s-bq-note');
        if (bqNoteEl) {
          const showLagNote = Boolean(st.configured || p.enabled);
          bqNoteEl.hidden = !showLagNote;
          if (showLagNote) {
            const cutoffSeg = bq.status === 'ok' && bqCutoff ? ('最新入账至 ' + bqCutoff + '，') : '';
            bqNoteEl.textContent = '⏱ 美元余额依赖 GCP 官方 BigQuery 账单（' + cutoffSeg + '通常存在数小时至 24h 统计延迟）；点「刷新」仅同步官方已出账数据，官方未更新前余额不会变化。';
          }
        }

        const sw = st.switchState || {};
        const byok = st.byok || {};
        const switching = sw.status === 'switching';
        const cancelBtn = $('qp-btn-cancel');
        const nowBtn = $('qp-btn-now');
        if (cancelBtn) cancelBtn.hidden = sw.status !== 'countdown';
        if (nowBtn) {
          nowBtn.hidden = sw.status !== 'countdown';
          if (sw.status === 'countdown') nowBtn.textContent = '立即切换 (' + sw.remainingSec + 's)';
        }
        const btnUltra = $('qp-btn-ultra');
        const btnVertex = $('qp-btn-vertex');
        const btnByok = $('qp-btn-byok');
        if (btnUltra) {
          btnUltra.disabled = switching || mode === 'ultra';
          btnUltra.textContent = mode === 'ultra' ? ('✓ L1 ' + planShort) : ('切 ' + planShort);
        }
        if (btnVertex) {
          btnVertex.dataset.dimmed = String(!st.configured);
          btnVertex.disabled = switching || mode === 'vertex' || !st.configured || !st.credentialsExist || Boolean(c.cashAlert);
          btnVertex.textContent = mode === 'vertex' ? '✓ L2 Vertex' : '切 Vertex 赠金';
        }
        if (btnByok) {
          const sameActive = mode === 'byok' && Boolean(byok.selectedKeyId) && byok.selectedKeyId === byok.activeKeyId;
          btnByok.disabled = switching || sameActive;
          btnByok.textContent = mode === 'byok'
            ? (sameActive ? ('✓ API (' + (byok.activeKeyLabel || 'BYOK') + ')') : '切换默认 API Key')
            : (byok.keyCount > 0 ? '切 Gemini API' : '切 Gemini API (未录入)');
        }
        const msgEl = $('qp-stats-msg');
        if (msgEl) {
          if (sw.message) {
            msgEl.dataset.err = String(sw.status === 'error');
            msgEl.textContent = sw.message;
          } else if (c.cashAlert) {
            msgEl.dataset.err = 'true';
            msgEl.textContent = '警告：Vertex AI 检测到非赠金现金支出 ' + fmtUsd(c.vertexNetCashCostUsd) + '！';
          } else if (p.autoRechargeCritical) {
            msgEl.dataset.err = 'true';
            msgEl.textContent = '紧急：自有预付余额已触及自动充值门槛 ' + fmtUsd(p.autoRechargeThresholdUsd) + '，可能触发自动扣卡 ' + fmtUsd(p.autoRechargeAmountUsd) + '！';
          } else if (p.autoRechargeRisk) {
            msgEl.dataset.err = 'true';
            msgEl.textContent = '防自动充值预警：含延迟缓冲后安全可花仅 ' + fmtUsd(p.safeSpendableUsd) + '（门槛 ' + fmtUsd(p.autoRechargeThresholdUsd) + '）。';
          } else if (p.touchedWhileCreditsRemain) {
            msgEl.dataset.err = 'false';
            msgEl.textContent = 'Mode A 守财提醒：免费赠金尚余 ' + fmtUsd(c.totalRemainingUsd) + '，但已开始动用自有预付余额。';
          } else if (st.diagnostics) {
            const dg = st.diagnostics;
            msgEl.dataset.err = 'false';
            msgEl.textContent = '体检结果：App=' + (dg.appExeFound ? 'OK' : '缺') + ' · Node=' + (dg.nodeExeFound ? 'OK' : '缺') + ' · agy CLI=' + (dg.agyUsageOk ? 'OK' : '异常') + ' · Codex=' + (dg.codexQuotaOk ? 'OK' : '不可用') + ' · SA=' + (dg.saValid ? 'OK' : '无效') + ' · BigQuery=' + dg.bqStatus + ' · BYOK库=' + (dg.byokVaultCount ?? 0) + '把 · enableAdc=' + dg.configEnableAdc;
          } else {
            msgEl.dataset.err = 'false';
            msgEl.textContent = '';
          }
        }
      }

      function fillForm(cfg) {
        if (!cfg || cfgLoaded) return;
        cfgLoaded = true;
        const setVal = (id, v) => { const el = $(id); if (el) el.value = v ?? ''; };
        const setChk = (id, v) => { const el = $(id); if (el) el.checked = Boolean(v); };
        setVal('qp-cfg-project', cfg.projectId);
        setVal('qp-cfg-billing', cfg.billingAccountId);
        setVal('qp-cfg-dataset', cfg.datasetId);
        setVal('qp-cfg-sa', cfg.credentialsPath);
        manualLimit = cfg.monthlyPoolLimitUsd;
        setChk('qp-cfg-mlimit-auto', cfg.monthlyLimitAuto !== false);
        setVal('qp-cfg-mlimit', manualLimit);
        syncMonthlyLimit();
        setVal('qp-cfg-mrem', cfg.monthlyBaselineRemainingUsd);
        setVal('qp-cfg-mdate', cfg.monthlyBaselineDate);
        setVal('qp-cfg-tlimit', cfg.trialPoolLimitUsd);
        setVal('qp-cfg-trem', cfg.trialBaselineRemainingUsd);
        setVal('qp-cfg-texp', cfg.trialExpiryDate);
        setVal('qp-cfg-turgency', cfg.trialUrgencyDays);
        setVal('qp-cfg-murgency', cfg.monthlyUrgencyDays);
        setVal('qp-cfg-rollover', cfg.monthlyRolloverMonths);
        setVal('qp-cfg-grant', cfg.monthlyGrantDate);
        setVal('qp-cfg-expiry', cfg.monthlyGrantExpiryDate);
        setVal('qp-cfg-floor', cfg.safetyFloorUsd);
        setVal('qp-cfg-warn', cfg.warnThresholdPct);
        setVal('qp-cfg-cd', cfg.countdownSec);
        setChk('qp-cfg-auto', cfg.autoSwitchOnZero);
        setChk('qp-cfg-fallback', cfg.autoFallbackToByok);
        setChk('qp-cfg-block3p', cfg.blockThirdPartyInVertex);
        setChk('qp-cfg-future', cfg.includeFutureMonthlyInTarget);
        setChk('qp-cfg-toast', cfg.toastNotifications);
      }

      function readForm() {
        const val = (id) => $(id)?.value ?? '';
        const chk = (id) => Boolean($(id)?.checked);
        return {
          projectId: val('qp-cfg-project'),
          billingAccountId: val('qp-cfg-billing'),
          datasetId: val('qp-cfg-dataset'),
          credentialsPath: val('qp-cfg-sa'),
          monthlyLimitAuto: autoLimit.checked,
          monthlyPoolLimitUsd: Number(autoLimit.checked ? manualLimit : limitInput.value),
          monthlyBaselineRemainingUsd: Number(val('qp-cfg-mrem')),
          monthlyBaselineDate: val('qp-cfg-mdate'),
          trialPoolLimitUsd: Number(val('qp-cfg-tlimit')),
          trialBaselineRemainingUsd: Number(val('qp-cfg-trem')),
          trialExpiryDate: val('qp-cfg-texp'),
          trialUrgencyDays: Number(val('qp-cfg-turgency')),
          monthlyUrgencyDays: Number(val('qp-cfg-murgency')),
          monthlyRolloverMonths: Number(val('qp-cfg-rollover')),
          monthlyGrantDate: val('qp-cfg-grant'),
          monthlyGrantExpiryDate: val('qp-cfg-expiry'),
          autoFallbackToByok: chk('qp-cfg-fallback'),
          safetyFloorUsd: Number(val('qp-cfg-floor')),
          warnThresholdPct: Number(val('qp-cfg-warn')),
          countdownSec: Number(val('qp-cfg-cd')),
          autoSwitchOnZero: chk('qp-cfg-auto'),
          blockThirdPartyInVertex: chk('qp-cfg-block3p'),
          includeFutureMonthlyInTarget: chk('qp-cfg-future'),
          toastNotifications: chk('qp-cfg-toast'),
        };
      }

      async function pollPilot() {
        try {
          const res = await postApi('/api/quota-pilot/state', {}, AbortSignal.timeout(5000));
          if (!res) return;
          const data = await res.json();
          if (data?.state) renderState(data.state);
          if (data?.config) fillForm(data.config);
        } catch {}
      }

      $('qp-btn-refresh')?.addEventListener('click', async () => {
        if ($('qp-stats-msg')) $('qp-stats-msg').textContent = '正在刷新订阅额度、Codex 额度与 BigQuery 账单…';
        try { await postApi('/api/quota-pilot/action', { type: 'refresh' }, AbortSignal.timeout(20000)); } catch {}
        await pollPilot();
      });
      $('qp-btn-diag')?.addEventListener('click', async () => {
        if ($('qp-stats-msg')) $('qp-stats-msg').textContent = '正在执行环境体检…';
        try { await postApi('/api/quota-pilot/action', { type: 'diagnostics' }, AbortSignal.timeout(20000)); } catch {}
        await pollPilot();
      });
      let byokConfirmAt = 0;
      async function triggerSwitch(mode, keyId = '') {
        try { await postApi('/api/quota-pilot/action', { type: 'switch', mode, keyId }, AbortSignal.timeout(8000)); } catch {}
        await pollPilot();
      }
      $('qp-btn-ultra')?.addEventListener('click', () => { byokConfirmAt = 0; void triggerSwitch('ultra'); });
      $('qp-btn-vertex')?.addEventListener('click', () => { byokConfirmAt = 0; void triggerSwitch('vertex'); });
      $('qp-btn-byok')?.addEventListener('click', () => {
        const byok = latestState?.byok || {};
        if (!byok.keyCount) {
          const msgEl = $('qp-stats-msg');
          if (msgEl) {
            msgEl.dataset.err = 'true';
            msgEl.textContent = '保险箱尚无密钥，请点右侧「Gemini API 密钥保险箱 →」或在右侧 + 菜单打开「Gemini API 密钥」独立面板录入。';
          }
          return;
        }
        const uLeft = latestState?.ultra?.available && typeof latestState?.ultra?.minGeminiPct === 'number' && latestState.ultra.minGeminiPct > 0;
        const cLeft = Boolean(latestState?.configured && latestState?.credentialsExist && !latestState?.credits?.cashAlert && (Number(latestState?.credits?.totalRemainingUsd) || 0) > Number(latestState?.credits?.safetyFloorUsd ?? 5));
        if (latestState?.activeMode !== 'byok' && (uLeft || cLeft) && (Date.now() - byokConfirmAt) > 10_000) {
          byokConfirmAt = Date.now();
          const msgEl = $('qp-stats-msg');
          if (msgEl) {
            msgEl.dataset.err = 'false';
            const pShort = latestState?.plan?.shortName || '订阅';
            const trial = latestState.credits?.trialRemainingUsd > 0 ? '90天试用赠金（仅 Vertex，优先燃尽）。' : '';
            msgEl.textContent = '提醒：' + pShort + ' / Vertex 赠金尚有余量。' + trial + 'Gemini API 可用月度滚存赠金（跨通道备用），再点一次「切 Gemini API」确认切入个人 API 模式。';
          }
          return;
        }
        byokConfirmAt = 0;
        void triggerSwitch('byok', byok.selectedKeyId || '');
      });
      $('qp-btn-byok-vault')?.addEventListener('click', () => {
        const params = new URLSearchParams(window.location.search);
        const tok = params.get('token') || window.sidecar?.token || '';
        const url = '/byok?from=main' + (tok ? ('&token=' + encodeURIComponent(tok)) : '');
        window.location.href = url;
      });
      $('qp-btn-now')?.addEventListener('click', async () => {
        const sw = latestState?.switchState || {};
        try { await postApi('/api/quota-pilot/action', { type: 'switchNow', mode: sw.targetMode, keyId: sw.targetKeyId || '' }, AbortSignal.timeout(8000)); } catch {}
        await pollPilot();
      });
      $('qp-btn-cancel')?.addEventListener('click', async () => {
        byokConfirmAt = 0;
        try { await postApi('/api/quota-pilot/action', { type: 'cancelSwitch' }, AbortSignal.timeout(5000)); } catch {}
        await pollPilot();
      });

      async function saveConfig(andTest) {
        const msg = $('qp-cfg-msg');
        if (msg) { msg.dataset.err = 'false'; msg.textContent = '正在保存…'; }
        try {
          const res = await postApi('/api/quota-pilot/config', readForm(), AbortSignal.timeout(8000));
          const saved = await res.json();
          if (saved?.state) renderState(saved.state);
          if (andTest) {
            if (msg) msg.textContent = '已保存，正在测试 BigQuery 与 agy CLI…';
            const r2 = await postApi('/api/quota-pilot/action', { type: 'diagnostics' }, AbortSignal.timeout(20000));
            const d2 = await r2.json();
            const dg = d2?.diagnostics;
            if (msg && dg) {
              msg.dataset.err = String(dg.bqStatus === 'error' || !dg.saValid);
              msg.textContent = '保存并体检完成：SA=' + (dg.saValid ? '有效' : '无效') + ' · BigQuery=' + dg.bqStatus + (dg.bqTable ? (' (' + dg.bqTable + ')') : '') + (dg.bqError ? (' · ' + dg.bqError) : '') + ' · agy CLI=' + (dg.agyUsageOk ? 'OK' : '未测通');
            }
          } else if (msg) {
            msg.textContent = '本机配置已保存（不会提交到 Git）。';
          }
          await pollPilot();
        } catch (err) {
          if (msg) { msg.dataset.err = 'true'; msg.textContent = '保存失败: ' + (err?.message || err); }
        }
      }
      $('qp-cfg-save')?.addEventListener('click', () => void saveConfig(false));
      $('qp-cfg-test')?.addEventListener('click', () => void saveConfig(true));

      window.__agyQuotaPilotSync = (st, cfg) => {
        if (st) renderState(st);
        if (cfg) fillForm(cfg);
      };
    })();
`;
