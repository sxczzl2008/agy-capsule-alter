// Bottom-bar Quota Pilot pill & floating popover (serialized into deck_injector runtime bundle).

export const QUOTA_PILOT_CSS = `
  .dk-pill-pilot { gap: 4px; font-weight: 500; }
  .dk-grp[data-el="grpPilot"][data-pilot-mode="vertex"] .dk-pill-pilot {
    color: #2dd4bf;
    background: color-mix(in srgb, #14b8a6 13%, transparent);
    border-color: color-mix(in srgb, #14b8a6 34%, transparent);
  }
  .dk-grp[data-el="grpPilot"][data-pilot-tone="warn"] .dk-pill-pilot {
    color: #eab308;
    background: color-mix(in srgb, #eab308 13%, transparent);
    border-color: color-mix(in srgb, #eab308 38%, transparent);
  }
  .dk-grp[data-el="grpPilot"][data-pilot-tone="danger"] .dk-pill-pilot {
    color: #f87171;
    background: color-mix(in srgb, #ef4444 15%, transparent);
    border-color: color-mix(in srgb, #ef4444 45%, transparent);
  }
  .dk-pilot-dot { width: 6px; height: 6px; border-radius: 999px; background: #22c55e; flex: none; }
  .dk-pilot-dot[hidden] { display: none; }
  #deck-metrics-strip.dk-hide-pilot-detail .dk-pilot-detail { display: none; }
  .dk-pilot-pop { width: 296px; max-width: min(320px, var(--dk-pop-max-width, 320px)); font-variant-numeric: tabular-nums; }
  .dk-pilot-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .dk-pilot-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; padding: 2px 7px; border-radius: 999px; background: color-mix(in srgb, #388bfd 16%, transparent); color: #60a5fa; }
  .dk-pilot-badge[data-mode="vertex"] { background: color-mix(in srgb, #14b8a6 18%, transparent); color: #2dd4bf; }
  .dk-pilot-refresh { border: 0; background: transparent; color: inherit; opacity: .72; cursor: pointer; font: inherit; font-size: 11px; padding: 2px 6px; border-radius: 5px; }
  .dk-pilot-refresh:hover { opacity: 1; background: color-mix(in srgb, currentColor 10%, transparent); }
  .dk-pilot-sec { padding: 6px 0; border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
  .dk-pilot-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; line-height: 1.45; }
  .dk-pilot-muted { opacity: .66; font-size: 10.5px; }
  .dk-pilot-bar { height: 5px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, currentColor 12%, transparent); margin: 4px 0; }
  .dk-pilot-bar > i { display: block; height: 100%; border-radius: 999px; background: #14b8a6; transition: width .2s ease; }
  .dk-pilot-bar[data-pool="monthly"] > i { background: #388bfd; }
  .dk-pilot-bar[data-alert="true"] > i { background: #ef4444; }
  .dk-pilot-alert { margin-top: 6px; padding: 5px 7px; border-radius: 6px; font-size: 11px; line-height: 1.35; background: color-mix(in srgb, #ef4444 14%, transparent); color: #fca5a5; border: 1px solid color-mix(in srgb, #ef4444 35%, transparent); }
  .dk-pilot-alert[data-level="warn"] { background: color-mix(in srgb, #eab308 14%, transparent); color: #fde047; border-color: color-mix(in srgb, #eab308 35%, transparent); }
  .dk-pilot-alert[hidden] { display: none; }
  .dk-pilot-status { margin-top: 6px; font-size: 11px; color: #93c5fd; line-height: 1.35; }
  .dk-pilot-status[data-err="true"] { color: #fca5a5; }
  .dk-pilot-status:empty { display: none; }
  .dk-pilot-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 8px; padding-top: 7px; border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
  .dk-pilot-toggle { display: inline-flex; align-items: center; gap: 4px; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); background: transparent; color: inherit; font: inherit; font-size: 10.5px; padding: 3px 7px; border-radius: 6px; cursor: pointer; opacity: .82; }
  .dk-pilot-toggle[data-active="true"] { border-color: color-mix(in srgb, #14b8a6 55%, transparent); background: color-mix(in srgb, #14b8a6 16%, transparent); color: #2dd4bf; opacity: 1; }
  .dk-pilot-btns { display: inline-flex; align-items: center; gap: 5px; }
  .dk-pilot-btn { border: 0; border-radius: 6px; padding: 4px 10px; font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; color: #fff; background: #0d9488; }
  .dk-pilot-btn:hover:enabled { filter: brightness(1.08); }
  .dk-pilot-btn:disabled { opacity: .45; cursor: default; }
  .dk-pilot-btn[data-target="ultra"] { background: #2563eb; }
  .dk-pilot-btn-ghost { border: 1px solid color-mix(in srgb, currentColor 22%, transparent); background: transparent; color: inherit; border-radius: 6px; padding: 3px 8px; font: inherit; font-size: 11px; cursor: pointer; }
  .dk-pilot-btn-ghost[hidden], .dk-pilot-btn[hidden] { display: none; }
`;

export const QUOTA_PILOT_HTML = `
      <!-- Quota Burn Pilot Route & Credit Capsule -->
      <div class="dk-grp" data-el="grpPilot" data-pilot-mode="ultra" data-pilot-tone="normal" hidden>
        <button type="button" class="dk-pill dk-pill-pilot" aria-expanded="false">
          <svg class="dk-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span class="dk-val" data-pilot="pillLabel">Ultra</span>
          <span class="dk-pilot-detail" data-pilot="pillDetail"></span>
          <span class="dk-pilot-dot" data-pilot="ultraReadyDot" title="Ultra 已回满" hidden></span>
        </button>
        <div class="dk-pop dk-pilot-pop" data-el="pilotPop">
          <div class="dk-panel-content">
            <div class="dk-pilot-head">
              <span class="dk-pilot-badge" data-pilot="modeBadge" data-mode="ultra">L1 Ultra 订阅</span>
              <button type="button" class="dk-pilot-refresh" data-pilot="refreshBtn">刷新</button>
            </div>
            <div class="dk-pilot-sec">
              <div class="dk-pilot-row"><span>Ultra 额度</span><b data-pilot="ultraText">--</b></div>
              <div class="dk-pilot-muted" data-pilot="ultraMeta">等待额度快照…</div>
            </div>
            <div class="dk-pilot-sec">
              <div class="dk-pilot-row"><span>本月优先池 ($40)</span><b data-pilot="monthlyText">--</b></div>
              <div class="dk-pilot-bar" data-pool="monthly" data-pilot="monthlyBar"><i style="width:0%"></i></div>
              <div class="dk-pilot-muted" data-pilot="monthlyMeta"></div>
            </div>
            <div class="dk-pilot-sec">
              <div class="dk-pilot-row"><span>90天赠金池 ($300)</span><b data-pilot="trialText">--</b></div>
              <div class="dk-pilot-bar" data-pool="trial" data-pilot="trialBar"><i style="width:0%"></i></div>
              <div class="dk-pilot-muted" data-pilot="trialMeta"></div>
            </div>
            <div class="dk-pilot-sec">
              <div class="dk-pilot-row"><span class="dk-pilot-muted" data-pilot="bqText">BigQuery 未配置</span><span class="dk-pilot-muted" data-pilot="guardText">防呆拦截: 开</span></div>
            </div>
            <div class="dk-pilot-alert" data-pilot="alertBox" hidden></div>
            <div class="dk-pilot-status" data-pilot="statusText"></div>
            <div class="dk-pilot-foot">
              <button type="button" class="dk-pilot-toggle" data-pilot="autoBtn" data-active="false" aria-pressed="false">归零自动切: 关</button>
              <div class="dk-pilot-btns">
                <button type="button" class="dk-pilot-btn-ghost" data-pilot="cancelBtn" hidden>取消</button>
                <button type="button" class="dk-pilot-btn" data-pilot="switchBtn" data-target="vertex">切 Vertex 赠金</button>
              </div>
            </div>
          </div>
        </div>
      </div>
`;

export function bindQuotaPilotUi(root) {
  const grp = root?.querySelector?.('[data-el="grpPilot"]');
  if (!grp) return;
  const get = (k) => grp.querySelector(`[data-pilot="${k}"]`);
  get('refreshBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    window.__agyCapsulePilotAction?.({ type: 'refresh' });
  });
  get('autoBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const cur = get('autoBtn')?.dataset?.active === 'true';
    window.__agyCapsulePilotAction?.({ type: 'toggleAutoSwitch', enabled: !cur });
  });
  get('cancelBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    window.__agyCapsulePilotAction?.({ type: 'cancelSwitch' });
  });
  get('switchBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const st = root._pilotLatest;
    const sw = st?.switchState?.status;
    const target = st?.activeMode === 'vertex' ? 'ultra' : 'vertex';
    if (sw === 'countdown') {
      window.__agyCapsulePilotAction?.({ type: 'switchNow', mode: st.switchState.targetMode || target });
    } else {
      window.__agyCapsulePilotAction?.({ type: 'switch', mode: target });
    }
  });
}

export function renderQuotaPilotUi(root, state, isChild) {
  const grp = root?.querySelector?.('[data-el="grpPilot"]');
  if (!grp) return false;
  if (isChild || !state || state.enabled === false) {
    grp.hidden = true;
    return false;
  }
  root._pilotLatest = state;
  grp.hidden = false;
  const get = (k) => grp.querySelector(`[data-pilot="${k}"]`);
  const setTxt = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  const fmtUsd = (n) => '$' + (Number(n) || 0).toFixed(2).replace(/\.00$/, '');
  const fmtReset = (iso) => {
    if (!iso) return '';
    const diff = new Date(iso).getTime() - Date.now();
    if (!Number.isFinite(diff) || diff <= 0) return '即将重置';
    const mins = Math.ceil(diff / 60000);
    if (mins < 60) return `${mins}m后重置`;
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    if (hrs < 24) return `${hrs}h${remM ? remM + 'm' : ''}后重置`;
    return `${Math.floor(hrs / 24)}d${hrs % 24}h后重置`;
  };

  const mode = state.activeMode === 'vertex' ? 'vertex' : 'ultra';
  const credits = state.credits || {};
  const ultra = state.ultra || {};
  const sw = state.switchState || {};
  const cfg = state.configSummary || {};
  const bq = state.bq || {};
  const minPct = typeof ultra.minGeminiPct === 'number' ? ultra.minGeminiPct : null;

  let tone = 'normal';
  if (credits.cashAlert) tone = 'danger';
  else if (mode === 'ultra' && minPct !== null && minPct <= 0) tone = 'danger';
  else if (mode === 'ultra' && minPct !== null && minPct <= (cfg.warnThresholdPct || 20)) tone = 'warn';
  else if (credits.belowSafetyFloor || credits.monthlyLagWarning) tone = 'warn';

  grp.dataset.pilotMode = mode;
  grp.dataset.pilotTone = tone;

  const pillLabel = sw.status === 'countdown'
    ? `切换 ${sw.remainingSec}s`
    : sw.status === 'switching'
      ? '重启中…'
      : mode === 'vertex'
        ? 'Vertex'
        : (minPct !== null && minPct <= (cfg.warnThresholdPct || 20) ? `Ultra ${minPct}%` : 'Ultra');
  const pillDetail = state.configured
    ? (mode === 'vertex'
      ? `${fmtUsd(credits.monthlyRemainingUsd)}+${fmtUsd(credits.trialRemainingUsd)}`
      : fmtUsd(credits.totalRemainingUsd))
    : '';
  setTxt(get('pillLabel'), pillLabel);
  setTxt(get('pillDetail'), pillDetail);
  const dot = get('ultraReadyDot');
  if (dot) dot.hidden = !(mode === 'vertex' && minPct !== null && minPct >= 95);

  const badge = get('modeBadge');
  if (badge) {
    badge.dataset.mode = mode;
    setTxt(badge, mode === 'vertex' ? 'L2 GCP Vertex 赠金' : 'L1 Google AI Ultra');
  }

  if (ultra.available) {
    const p5 = ultra.gemini5hPct !== null ? `${ultra.gemini5hPct}%` : '--';
    const pw = ultra.geminiWkPct !== null ? `${ultra.geminiWkPct}%` : '--';
    setTxt(get('ultraText'), `5h ${p5} · 周 ${pw}`);
    const r5 = fmtReset(ultra.gemini5hReset);
    const rw = fmtReset(ultra.geminiWkReset);
    const src = ultra.source === 'cli' ? 'CLI 实时探测' : '宿主实时同步';
    setTxt(get('ultraMeta'), [r5 && `5h ${r5}`, rw && `周 ${rw}`, src].filter(Boolean).join(' · '));
  } else {
    setTxt(get('ultraText'), '暂未读取');
    setTxt(get('ultraMeta'), '点击右上角“刷新”通过 agy CLI 获取');
  }

  const mLimit = Number(credits.monthlyPoolLimitUsd) || 40;
  const mRem = Number(credits.monthlyRemainingUsd) || 0;
  const mPct = Math.max(0, Math.min(100, Math.round((mRem / Math.max(1, mLimit)) * 100)));
  setTxt(get('monthlyText'), `${fmtUsd(mRem)} / ${fmtUsd(mLimit)}`);
  const mBar = get('monthlyBar');
  if (mBar?.firstElementChild) mBar.firstElementChild.style.width = `${mPct}%`;
  setTxt(get('monthlyMeta'), `本月剩 ${credits.monthlyDaysLeft || '--'} 天 · 建议日均 ${fmtUsd(credits.monthlyDailyTargetUsd)}`);

  const tLimit = Number(credits.trialPoolLimitUsd) || 300;
  const tRem = Number(credits.trialRemainingUsd) || 0;
  const tPct = Math.max(0, Math.min(100, Math.round((tRem / Math.max(1, tLimit)) * 100)));
  setTxt(get('trialText'), `${fmtUsd(tRem)} / ${fmtUsd(tLimit)}`);
  const tBar = get('trialBar');
  if (tBar?.firstElementChild) tBar.firstElementChild.style.width = `${tPct}%`;
  if (tBar) tBar.dataset.alert = String(Boolean(credits.belowSafetyFloor || credits.cashAlert));
  const tMetaParts = [];
  if (credits.trialDaysLeft) tMetaParts.push(`距到期剩 ${credits.trialDaysLeft} 天`);
  if (credits.combinedDailyTargetUsd !== null) tMetaParts.push(`合并需日均 ${fmtUsd(credits.combinedDailyTargetUsd)}`);
  if (!tMetaParts.length) tMetaParts.push('可在侧边栏填入到期日计算日均目标');
  setTxt(get('trialMeta'), tMetaParts.join(' · '));

  const bqMap = {
    ok: `BigQuery 已对账 (${bq.table ? '账单表在线' : 'OK'})`,
    awaiting_table: 'BigQuery 已连通 · 等待首份账单入表',
    unconfigured: 'BigQuery 未配置（侧边栏可填写）',
    pending: 'BigQuery 正在连接…',
    error: `BigQuery 异常: ${(bq.message || '请体检').slice(0, 42)}`,
  };
  setTxt(get('bqText'), bqMap[bq.status] || 'BigQuery 就绪');
  setTxt(get('guardText'), cfg.blockThirdPartyInVertex !== false ? 'Vertex 防误选 Claude: 开' : '防呆: 关');

  const alertBox = get('alertBox');
  if (alertBox) {
    let alertMsg = '';
    let level = 'danger';
    if (credits.cashAlert) {
      alertMsg = `现金计费红警：BigQuery 检测到净现金支出 ${fmtUsd(credits.netCashCostUsd)}，请勿继续扣卡！`;
    } else if (!state.configured) {
      level = 'warn';
      alertMsg = '尚未配置 GCP 项目与服务账号 JSON，请打开右侧 agy-capsule 侧边栏填写。';
    } else if (!state.credentialsExist) {
      alertMsg = '未找到配置的服务账号 JSON 文件，请检查路径。';
    } else if (credits.belowSafetyFloor) {
      level = 'warn';
      alertMsg = `赠金总额 (${fmtUsd(credits.totalRemainingUsd)}) 已触及安全垫 (${fmtUsd(credits.safetyFloorUsd)})。`;
    } else if (credits.monthlyLagWarning) {
      level = 'warn';
      alertMsg = `距月底仅 ${credits.monthlyDaysLeft} 天，本月优先池还剩 ${fmtUsd(mRem)}，建议切 Vertex 跑重活。`;
    }
    alertBox.hidden = !alertMsg;
    alertBox.dataset.level = level;
    setTxt(alertBox, alertMsg);
  }

  const statusEl = get('statusText');
  if (statusEl) {
    statusEl.dataset.err = String(sw.status === 'error');
    setTxt(statusEl, sw.message || '');
  }

  const autoBtn = get('autoBtn');
  if (autoBtn) {
    const on = cfg.autoSwitchOnZero === true;
    autoBtn.dataset.active = String(on);
    autoBtn.setAttribute('aria-pressed', String(on));
    setTxt(autoBtn, on ? '归零自动切: 开' : '归零自动切: 关');
  }

  const cancelBtn = get('cancelBtn');
  const switchBtn = get('switchBtn');
  if (cancelBtn) cancelBtn.hidden = sw.status !== 'countdown';
  if (switchBtn) {
    const target = mode === 'vertex' ? 'ultra' : 'vertex';
    switchBtn.dataset.target = target;
    switchBtn.disabled = sw.status === 'switching' || (target === 'vertex' && (!state.configured || !state.credentialsExist || credits.cashAlert));
    if (sw.status === 'countdown') setTxt(switchBtn, `立即切换 (${sw.remainingSec}s)`);
    else if (sw.status === 'switching') setTxt(switchBtn, '正在重启…');
    else setTxt(switchBtn, target === 'vertex' ? '一键切 Vertex 赠金' : '一键切回 Ultra');
  }
  return true;
}
