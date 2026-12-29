// Bottom-bar Quota Pilot pill & floating popover (serialized into deck_injector runtime bundle).
import { buildVertexGuidePrompt } from './quota_pilot_config.mjs';

export function vertexHelpHtml(prefix) {
  const popover = prefix === 'dk-pilot';
  return `
    <details class="${prefix}-help"${popover ? ' data-pilot="vertexHelp"' : ''}>
      <summary>不了解 Vertex AI / GCP 赠金？点此查看简介</summary>
      <div class="${prefix}-help-body">
        <div>Vertex AI 是 Google Cloud 官方大模型接口；部分 Google AI 订阅附带每月开发者赠金，新号通常还可申请试用赠金，配置后可在订阅额度用完时接管。因 Google 页面与规则会持续变化，建议直接复制下方提示词发给当前 AI，获取最新分步指引。</div>
        <button type="button" class="${prefix}-help-copy"${popover ? ' data-pilot="copyVertexGuideBtn"' : ''}>复制 AI 引导提示词</button>
      </div>
    </details>`;
}

export function vertexHelpCss(prefix) {
  return `
  .${prefix}-help summary { font-size: 10px; opacity: .62; cursor: pointer; user-select: none; margin: 2px 0 6px; }
  .${prefix}-help summary:hover { opacity: .95; }
  .${prefix}-help-body { padding: 7px 9px; border-radius: 6px; background: color-mix(in srgb, currentColor 5%, transparent); font-size: 11px; line-height: 1.5; white-space: normal; }
  .${prefix}-help-copy { margin-top: 5px; font: inherit; padding: 3px 7px; border-radius: 5px; cursor: pointer; color: light-dark(#1e40af, #bfdbfe); border: 1px solid light-dark(#64748b, #94a3b8); background: light-dark(#eff6ff, #1e293b); }`;
}

async function copyVertexGuide(button, planName) {
  const prompt = buildVertexGuidePrompt(planName);
  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(prompt);
      copied = true;
    } catch {
      // Embedded views may deny the Clipboard API but allow copying a selection.
    }
  }
  if (!copied) {
    const area = document.createElement('textarea');
    area.value = prompt;
    area.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(area);
    try {
      area.select();
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      area.remove();
      button.focus({ preventScroll: true });
    }
  }
  button.textContent = copied ? '已复制，粘贴到对话框发给 AI 即可' : '复制失败，请重试';
  clearTimeout(button._guideTimer);
  button._guideTimer = setTimeout(() => { button.textContent = '复制 AI 引导提示词'; }, 2500);
}

export const VERTEX_GUIDE_SCRIPT = `${buildVertexGuidePrompt}\n${copyVertexGuide}`;

export const QUOTA_PILOT_CSS = `
  .dk-pill-pilot { gap: 4px; font-weight: 500; }
  .dk-grp[data-el="grpPilot"][data-pilot-mode="ultra"] .dk-pill-pilot {
    color: #2563eb;
    background: color-mix(in srgb, #2563eb 11%, transparent);
    border-color: color-mix(in srgb, #2563eb 30%, transparent);
  }
  .dk-grp[data-el="grpPilot"][data-pilot-mode="ultra"] .dk-pilot-detail {
    color: #0d9488;
    font-weight: 600;
  }
  .dk-grp[data-el="grpPilot"][data-pilot-mode="vertex"] .dk-pill-pilot {
    color: #0d9488;
    background: color-mix(in srgb, #14b8a6 13%, transparent);
    border-color: color-mix(in srgb, #14b8a6 34%, transparent);
  }
  .dk-grp[data-el="grpPilot"][data-pilot-mode="byok"] .dk-pill-pilot {
    color: #d97706;
    background: color-mix(in srgb, #f59e0b 14%, transparent);
    border-color: color-mix(in srgb, #f59e0b 38%, transparent);
  }
  .dk-grp[data-el="grpPilot"][data-pilot-tone="warn"] .dk-pill-pilot {
    color: light-dark(#b45309, #eab308);
    background: color-mix(in srgb, #eab308 13%, transparent);
    border-color: color-mix(in srgb, #eab308 38%, transparent);
  }
  .dk-grp[data-el="grpPilot"][data-pilot-tone="danger"] .dk-pill-pilot {
    color: light-dark(#dc2626, #f87171);
    background: color-mix(in srgb, #ef4444 15%, transparent);
    border-color: color-mix(in srgb, #ef4444 45%, transparent);
  }
  .dk-pilot-dot { width: 6px; height: 6px; border-radius: 999px; background: #22c55e; flex: none; }
  .dk-pilot-dot[hidden] { display: none; }
  .dk-pilot-cdx { font-size: 10.5px; font-weight: 600; padding-left: 5px; margin-left: 1px; border-left: 1px solid color-mix(in srgb, currentColor 24%, transparent); color: #8b5cf6; white-space: nowrap; }
  .dk-pilot-cdx[data-cdx-tone="abundant"] { color: #16a34a; }
  .dk-pilot-cdx[data-cdx-tone="warn"] { color: #d97706; }
  .dk-pilot-cdx[data-cdx-tone="danger"] { color: #ef4444; }
  .dk-pilot-cdx[hidden] { display: none; }
  #deck-metrics-strip.dk-hide-pilot-detail .dk-pilot-detail { display: none; }
  .dk-pilot-pop { width: 304px; max-width: min(328px, var(--dk-pop-max-width, 328px)); max-height: min(76vh, 580px); overflow-y: auto; font-variant-numeric: tabular-nums; }
  :host-context(.light) #deck-metrics-strip:not([data-panel-contrast="dark"]) .dk-pilot-pop,
  #deck-metrics-strip[data-panel-contrast="light"] .dk-pilot-pop { color-scheme: light; }
  :host-context(.dark) #deck-metrics-strip:not([data-panel-contrast="light"]) .dk-pilot-pop,
  #deck-metrics-strip[data-panel-contrast="dark"] .dk-pilot-pop { color-scheme: dark; }
  .dk-pilot-pop .dk-panel-content { color: var(--foreground, light-dark(#18181b, #ebebeb)); }
  .dk-pilot-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .dk-pilot-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; padding: 2px 7px; border-radius: 999px; background: color-mix(in srgb, #2563eb 15%, transparent); color: #2563eb; }
  .dk-pilot-badge[data-mode="vertex"] { background: color-mix(in srgb, #0d9488 16%, transparent); color: #0d9488; }
  .dk-pilot-badge[data-mode="byok"] { background: color-mix(in srgb, #d97706 16%, transparent); color: #d97706; }
  .dk-pilot-refresh { border: 0; background: transparent; color: inherit; opacity: .72; cursor: pointer; font: inherit; font-size: 11px; padding: 2px 6px; border-radius: 5px; }
  .dk-pilot-refresh:hover { opacity: 1; background: color-mix(in srgb, currentColor 10%, transparent); }
  .dk-pilot-sec { padding: 6px 0; border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
  .dk-pilot-pool { position: relative; padding: 6px 7px 6px 10px; margin: 5px 0 0; border-radius: 7px; border: 1px solid color-mix(in srgb, currentColor 11%, transparent); background: color-mix(in srgb, currentColor 2.5%, transparent); }
  .dk-pilot-pool::before { content: ""; position: absolute; left: 0; top: 4px; bottom: 4px; width: 3px; border-radius: 3px; background: #2563eb; }
  .dk-pilot-pool[data-route="monthly"]::before { background: linear-gradient(180deg, #0d9488, #d97706); }
  .dk-pilot-pool[data-route="vertex"]::before { background: #0d9488; }
  .dk-pilot-pool[data-route="byok"]::before { background: #d97706; }
  .dk-pilot-pool[data-route="codex"]::before { background: #8b5cf6; }
  .dk-pilot-pool[data-usable="true"][data-route="ultra"] { border-color: color-mix(in srgb, #2563eb 38%, transparent); background: color-mix(in srgb, #2563eb 6%, transparent); }
  .dk-pilot-pool[data-route="ultra"][data-emergency="true"] { border-color: rgba(239, 68, 68, 0.34); background: rgba(239, 68, 68, 0.11); }
  .dk-pilot-pool[data-route="ultra"][data-emergency="true"]::before { background: #ef4444; }
  .dk-pilot-pool[data-usable="true"][data-route="monthly"] { border-color: color-mix(in srgb, #0d9488 38%, transparent); background: color-mix(in srgb, #0d9488 5.5%, transparent); }
  .dk-pilot-pool[data-usable="true"][data-route="vertex"] { border-color: color-mix(in srgb, #0d9488 40%, transparent); background: color-mix(in srgb, #0d9488 6%, transparent); }
  .dk-pilot-pool[data-usable="true"][data-route="byok"] { border-color: color-mix(in srgb, #d97706 42%, transparent); background: color-mix(in srgb, #f59e0b 6.5%, transparent); }
  .dk-pilot-pool[data-usable="true"][data-route="codex"] { border-color: color-mix(in srgb, #8b5cf6 38%, transparent); background: color-mix(in srgb, #8b5cf6 6%, transparent); }
  .dk-pilot-pool[data-usable="false"] { opacity: .82; }
  .dk-pilot-pool--unconf { opacity: .72; }
  .dk-pilot-pool--unconf::before { background: color-mix(in srgb, currentColor 24%, transparent); }
  .dk-pilot-tag[data-route="muted"] { background: color-mix(in srgb, currentColor 9%, transparent); color: inherit; opacity: .75; }
  .dk-pilot-name { display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
  .dk-pilot-tag { font-size: 9.5px; font-weight: 600; padding: 1px 5px; border-radius: 999px; white-space: nowrap; line-height: 1.35; }
  .dk-pilot-tag[data-route="ultra"] { background: color-mix(in srgb, #2563eb 14%, transparent); color: #2563eb; }
  .dk-pilot-tag[data-route="monthly"] { background: linear-gradient(90deg, color-mix(in srgb, #0d9488 18%, transparent), color-mix(in srgb, #d97706 18%, transparent)); color: light-dark(#0f766e, #5eead4); border: 1px solid color-mix(in srgb, #0d9488 26%, transparent); }
  .dk-pilot-tag[data-route="vertex"] { background: color-mix(in srgb, #0d9488 15%, transparent); color: light-dark(#0f766e, #5eead4); }
  .dk-pilot-tag[data-route="byok"] { background: color-mix(in srgb, #d97706 16%, transparent); color: #d97706; }
  .dk-pilot-tag[data-route="codex"] { background: color-mix(in srgb, #7c3aed 13%, transparent); color: #7c3aed; }
  .dk-pilot-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; line-height: 1.45; }
  .dk-pilot-muted { opacity: .84; font-size: 10.5px; }
  .dk-pilot-note { opacity: .76; font-size: 10px; line-height: 1.38; margin-top: 3px; white-space: normal; }
  .dk-pilot-note[hidden] { display: none; }
  .dk-pilot-bar { height: 5px; border-radius: 999px; overflow: hidden; background: color-mix(in srgb, currentColor 12%, transparent); margin: 4px 0; }
  .dk-pilot-bar > i { display: block; height: 100%; border-radius: 999px; background: #0d9488; transition: width .2s ease; }
  .dk-pilot-bar[data-pool="sub"] > i { background: #2563eb; }
  .dk-pilot-bar[data-pool="codex"] > i { background: #8b5cf6; }
  .dk-pilot-bar[data-pool="monthly"] > i { background: linear-gradient(90deg, #0d9488, #f59e0b); }
  .dk-pilot-bar[data-pool="trial"] > i { background: #0d9488; }
  .dk-pilot-bar[data-pool="prepay"] > i { background: #f59e0b; }
  .dk-pilot-bar[data-alert="true"] > i { background: #ef4444; }
  .dk-pilot-subbars { display: flex; flex-direction: column; gap: 3px; margin: 4px 0; }
  .dk-pilot-subbar-row { display: flex; align-items: center; gap: 6px; font-size: 10px; }
  .dk-pilot-subbar-row[hidden] { display: none; }
  .dk-pilot-subbar-row > span:first-child { width: 22px; opacity: .74; flex: none; }
  .dk-pilot-subbar-row > .dk-pilot-bar { flex: 1; margin: 0; height: 4px; }
  .dk-pilot-subbar-row > span:last-child { min-width: 30px; text-align: right; font-weight: 600; flex: none; }
  .dk-pilot-advice { margin-top: 4px; padding: 3px 6px; border-radius: 5px; font-size: 10.5px; font-weight: 500; line-height: 1.35; background: color-mix(in srgb, #7c3aed 10%, transparent); color: #7c3aed; }
  .dk-pilot-advice[data-level="codex"] { background: color-mix(in srgb, #16a34a 11%, transparent); color: #16a34a; }
  .dk-pilot-advice[data-level="agy"] { background: color-mix(in srgb, #2563eb 10%, transparent); color: #2563eb; }
  .dk-pilot-advice[data-level="warn"] { background: light-dark(rgba(217, 119, 6, 0.12), rgba(234, 179, 8, 0.16)); color: light-dark(#92400e, #fcd34d); }
  .dk-pilot-advice[data-level="emergency"] { background: light-dark(rgba(239, 68, 68, 0.11), rgba(239, 68, 68, 0.18)); color: light-dark(#b91c1c, #fca5a5); border: 1px solid light-dark(rgba(239, 68, 68, 0.28), rgba(248, 113, 113, 0.34)); }
  .dk-pilot-advice[hidden] { display: none; }
  .dk-pilot-alert { margin-top: 6px; padding: 6px 8px; border-radius: 6px; font-size: 11px; font-weight: 500; line-height: 1.4; background: light-dark(rgba(239, 68, 68, 0.10), rgba(239, 68, 68, 0.16)); color: light-dark(#b91c1c, #fca5a5); border: 1px solid light-dark(rgba(239, 68, 68, 0.32), rgba(239, 68, 68, 0.38)); }
  .dk-pilot-alert[data-level="warn"] { background: light-dark(rgba(217, 119, 6, 0.11), rgba(234, 179, 8, 0.15)); color: light-dark(#92400e, #fde047); border-color: light-dark(rgba(217, 119, 6, 0.34), rgba(234, 179, 8, 0.38)); }
  .dk-pilot-alert[hidden] { display: none; }
  .dk-pilot-status { margin-top: 6px; font-size: 11px; color: light-dark(#1d4ed8, #93c5fd); line-height: 1.35; }
  .dk-pilot-status[data-err="true"] { color: light-dark(#b91c1c, #fca5a5); }
  .dk-pilot-status:empty { display: none; }
  .dk-pilot-foot { display: flex; flex-direction: column; gap: 7px; margin-top: 8px; padding-top: 7px; border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
  .dk-pilot-foot-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .dk-pilot-toggle { display: inline-flex; align-items: center; gap: 4px; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); background: transparent; color: inherit; font: inherit; font-size: 10.5px; padding: 3px 7px; border-radius: 6px; cursor: pointer; opacity: .82; }
  .dk-pilot-toggle[data-active="true"] { border-color: light-dark(rgba(13, 148, 136, 0.45), rgba(20, 184, 166, 0.55)); background: light-dark(rgba(13, 148, 136, 0.12), rgba(20, 184, 166, 0.16)); color: light-dark(#0f766e, #2dd4bf); opacity: 1; }
  .dk-pilot-btns { display: inline-flex; align-items: center; gap: 5px; }
  .dk-pilot-routes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
  .dk-pilot-btn { border: 0; border-radius: 6px; padding: 4px 7px; font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; color: #fff; background: #0d9488; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dk-pilot-btn:hover:enabled { filter: brightness(1.08); }
  .dk-pilot-btn:disabled { opacity: .42; cursor: default; }
  .dk-pilot-btn[data-target="ultra"] { background: #2563eb; }
  .dk-pilot-btn[data-target="vertex"] { background: #0d9488; }
  .dk-pilot-btn[data-target="byok"] { background: #d97706; }
  .dk-pilot-btn[data-active="true"] { opacity: .95; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,0.65); cursor: default; }
  .dk-pilot-btn[data-dimmed="true"] { opacity: .55; }
  .dk-pilot-btn-ghost { border: 1px solid color-mix(in srgb, currentColor 22%, transparent); background: transparent; color: inherit; border-radius: 6px; padding: 3px 8px; font: inherit; font-size: 11px; cursor: pointer; }
  .dk-pilot-btn-ghost[hidden], .dk-pilot-btn[hidden] { display: none; }
`;

export const QUOTA_PILOT_HTML = `
      <!-- Quota Burn Pilot Route & Credit Capsule -->
      <div class="dk-grp" data-el="grpPilot" data-pilot-mode="ultra" data-pilot-tone="normal" hidden>
        <button type="button" class="dk-pill dk-pill-pilot" aria-expanded="false">
          <svg class="dk-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span class="dk-val" data-pilot="pillLabel">订阅</span>
          <span class="dk-pilot-detail" data-pilot="pillDetail"></span>
          <span class="dk-pilot-cdx" data-pilot="pillCdx" hidden></span>
          <span class="dk-pilot-dot" data-pilot="ultraReadyDot" title="订阅额度已回满" hidden></span>
        </button>
        <div class="dk-pop dk-pilot-pop" data-el="pilotPop">
          <div class="dk-panel-content">
            <div class="dk-pilot-head">
              <span class="dk-pilot-badge" data-pilot="modeBadge" data-mode="ultra">L1 Google 订阅方案</span>
              <button type="button" class="dk-pilot-refresh" data-pilot="refreshBtn" title="立即拉取订阅/Codex实时额度并同步BigQuery官方账单（美元池依赖官方出账，未出账前刷新余额不变）">刷新</button>
            </div>
            <div class="dk-pilot-pool" data-pilot="subSec" data-route="ultra" data-usable="true">
              <div class="dk-pilot-row"><span class="dk-pilot-name"><span data-pilot="subTitle">订阅额度</span><span class="dk-pilot-tag" data-route="ultra" data-pilot="subTag">仅订阅</span></span><b data-pilot="ultraText">--</b></div>
              <div class="dk-pilot-bar" data-pool="sub" data-pilot="subBar"><i style="width:0%"></i></div>
              <div class="dk-pilot-muted" data-pilot="ultraMeta">等待额度快照…</div>
            </div>
            <div class="dk-pilot-pool" data-pilot="codexSec" data-route="codex" data-usable="true" hidden>
              <div class="dk-pilot-row"><span class="dk-pilot-name"><span>Codex 额度</span><span class="dk-pilot-tag" data-route="codex" data-pilot="codexTag">CDX</span></span><b data-pilot="codexText">--</b></div>
              <div class="dk-pilot-subbars">
                <div class="dk-pilot-subbar-row" data-pilot="codex5hRow" hidden><span data-pilot="codex5hLbl">5h</span><div class="dk-pilot-bar" data-pool="codex" data-pilot="codex5hBar"><i style="width:0%"></i></div><span data-pilot="codex5hVal">--</span></div>
                <div class="dk-pilot-subbar-row" data-pilot="codexWkRow" hidden><span data-pilot="codexWkLbl">周</span><div class="dk-pilot-bar" data-pool="codex" data-pilot="codexWkBar"><i style="width:0%"></i></div><span data-pilot="codexWkVal">--</span></div>
              </div>
              <div class="dk-pilot-muted" data-pilot="codexMeta">等待 Codex 额度快照…</div>
              <div class="dk-pilot-advice" data-pilot="balanceAdvice" hidden></div>
            </div>
            <div class="dk-pilot-pool" data-pilot="trialSec" data-route="vertex" data-usable="false" hidden>
              <div class="dk-pilot-row"><span class="dk-pilot-name"><span>试用赠金池</span><span class="dk-pilot-tag" data-route="vertex">仅 Vertex · 优先燃尽</span></span><b data-pilot="trialText">--</b></div>
              <div class="dk-pilot-bar" data-pool="trial" data-pilot="trialBar"><i style="width:0%"></i></div>
              <div class="dk-pilot-muted" data-pilot="trialMeta"></div>
            </div>
            <div class="dk-pilot-pool" data-pilot="monthlySec" data-route="monthly" data-usable="false" hidden>
              <div class="dk-pilot-row"><span class="dk-pilot-name"><span>开发者月度滚存池</span><span class="dk-pilot-tag" data-route="monthly">Vertex / API</span></span><b data-pilot="monthlyText">--</b></div>
              <div class="dk-pilot-bar" data-pool="monthly" data-pilot="monthlyBar"><i style="width:0%"></i></div>
              <div class="dk-pilot-muted" data-pilot="monthlyMeta"></div>
            </div>
            <div class="dk-pilot-pool dk-pilot-pool--unconf" data-pilot="gcpUnconfiguredSec" hidden>
              <div class="dk-pilot-row"><span class="dk-pilot-name"><span>GCP 赠金</span><span class="dk-pilot-tag" data-route="muted">未配置 · 可选</span></span></div>
              <div class="dk-pilot-muted" data-pilot="gcpUnconfMeta"></div>
            </div>
            <div class="dk-pilot-pool" data-pilot="prepaySec" data-route="byok" data-usable="false" hidden>
              <div class="dk-pilot-row"><span class="dk-pilot-name"><span>自有预付余额</span><span class="dk-pilot-tag" data-route="byok">Gemini API</span></span><b data-pilot="prepayText">--</b></div>
              <div class="dk-pilot-bar" data-pool="prepay" data-pilot="prepayBar"><i style="width:0%"></i></div>
              <div class="dk-pilot-muted" data-pilot="prepayMeta"></div>
            </div>
            <div class="dk-pilot-sec" style="margin-top:6px">
              <div class="dk-pilot-row"><span class="dk-pilot-muted" data-pilot="bqText">BigQuery 未配置</span><span class="dk-pilot-muted" data-pilot="guardText">防呆拦截: 开</span></div>
              <div class="dk-pilot-note" data-pilot="bqLagNote" hidden></div>
              <div class="dk-pilot-row" style="margin-top:3px"><span class="dk-pilot-muted" data-pilot="byokText">Gemini API 保险箱：未录入</span></div>
            </div>
            <div class="dk-pilot-alert" data-pilot="alertBox" hidden></div>
            <div class="dk-pilot-status" data-pilot="statusText"></div>
            <div class="dk-pilot-foot">
              <div class="dk-pilot-foot-top">
                <button type="button" class="dk-pilot-toggle" data-pilot="autoBtn" data-active="false" aria-pressed="false">归零自动切: 关</button>
                <div class="dk-pilot-btns">
                  <button type="button" class="dk-pilot-btn-ghost" data-pilot="cancelBtn" hidden>取消</button>
                  <button type="button" class="dk-pilot-btn" data-pilot="nowBtn" hidden>立即切换</button>
                </div>
              </div>
              <div class="dk-pilot-routes">
                <button type="button" class="dk-pilot-btn" data-pilot="btnUltra" data-target="ultra">订阅</button>
                <button type="button" class="dk-pilot-btn" data-pilot="btnVertex" data-target="vertex">Vertex</button>
                <button type="button" class="dk-pilot-btn" data-pilot="btnByok" data-target="byok">Gemini API</button>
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
    root._pilotByokConfirmAt = 0;
    window.__agyCapsulePilotAction?.({ type: 'cancelSwitch' });
  });
  get('nowBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const st = root._pilotLatest;
    const sw = st?.switchState;
    if (sw?.status === 'countdown') {
      window.__agyCapsulePilotAction?.({ type: 'switchNow', mode: sw.targetMode, keyId: sw.targetKeyId || '' });
    }
  });
  get('btnUltra')?.addEventListener('click', (e) => {
    e.stopPropagation();
    root._pilotByokConfirmAt = 0;
    window.__agyCapsulePilotAction?.({ type: 'switch', mode: 'ultra' });
  });
  get('btnVertex')?.addEventListener('click', (e) => {
    e.stopPropagation();
    root._pilotByokConfirmAt = 0;
    window.__agyCapsulePilotAction?.({ type: 'switch', mode: 'vertex' });
  });
  get('btnByok')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const st = root._pilotLatest;
    const byok = st?.byok || {};
    const statusEl = get('statusText');
    if (!byok.keyCount) {
      if (statusEl) {
        statusEl.dataset.err = 'true';
        statusEl.textContent = '请先打开右侧「Gemini API 密钥」独立面板录入 API Key';
      }
      return;
    }
    const ultraLeft = st?.ultra?.available && typeof st?.ultra?.minGeminiPct === 'number' && st.ultra.minGeminiPct > 0;
    const creditLeft = Boolean(st?.configured && st?.credentialsExist && !st?.credits?.cashAlert && (Number(st?.credits?.totalRemainingUsd) || 0) > Number(st?.credits?.safetyFloorUsd ?? 5));
    const needsConfirm = st?.activeMode !== 'byok' && (ultraLeft || creditLeft);
    const armed = root._pilotByokConfirmAt && (Date.now() - root._pilotByokConfirmAt) < 10_000;
    if (needsConfirm && !armed) {
      root._pilotByokConfirmAt = Date.now();
      if (statusEl) {
        statusEl.dataset.err = 'false';
        const pShort = st?.plan?.shortName || '订阅';
        const trial = st.credits?.trialRemainingUsd > 0 ? '90天试用赠金（仅 Vertex，优先燃尽）。' : '';
        statusEl.textContent = `${pShort} / Vertex 赠金仍有余量。${trial}Gemini API 可用月度滚存赠金（跨通道备用），再点一次「Gemini API」确认切入个人 API。`;
      }
      return;
    }
    root._pilotByokConfirmAt = 0;
    window.__agyCapsulePilotAction?.({ type: 'switch', mode: 'byok', keyId: byok.selectedKeyId || '' });
  });
}

export function renderQuotaPilotUi(root, state, isChild) {
  const grp = root?.querySelector?.('[data-el="grpPilot"]');
  if (!grp) return false;
  if (isChild || !state || state.enabled === false) {
    grp.hidden = true;
    return false;
  }
  const previous = root._pilotLatest;
  if (previous?.byok?.selectedKeyId !== state.byok?.selectedKeyId
      || (previous?.credits?.trialRemainingUsd > 0) !== (state.credits?.trialRemainingUsd > 0)) {
    root._pilotByokConfirmAt = 0;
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
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const resolveBqLagH = (bqObj, prepayObj) => {
    if (typeof bqObj?.dataLagHours === 'number' && Number.isFinite(bqObj.dataLagHours)) return bqObj.dataLagHours;
    if (typeof prepayObj?.dataLagHours === 'number' && Number.isFinite(prepayObj.dataLagHours)) return prepayObj.dataLagHours;
    const ms = parseBqTs(bqObj?.latestUsageEnd);
    return ms > 0 ? Math.max(0, Math.round(((Date.now() - ms) / 3_600_000) * 10) / 10) : null;
  };

  const mode = state.activeMode === 'vertex' ? 'vertex' : state.activeMode === 'byok' ? 'byok' : 'ultra';
  const planName = String(state.plan?.name || 'Google 订阅方案');
  const planShort = String(state.plan?.shortName || '订阅');
  const credits = state.credits || {};
  const prepay = state.prepay || {};
  const ultra = state.ultra || {};
  const codex = state.codex || {};
  const advice = state.balanceAdvice || null;
  const byok = state.byok || {};
  const sw = state.switchState || {};
  const cfg = state.configSummary || {};
  const bq = state.bq || {};
  const minPct = typeof ultra.minGeminiPct === 'number' ? ultra.minGeminiPct : null;

  let tone = 'normal';
  if (credits.cashAlert || prepay.autoRechargeCritical) tone = 'danger';
  else if (mode === 'ultra' && minPct !== null && minPct <= 15) tone = 'danger';
  else if (prepay.autoRechargeRisk || prepay.touchedWhileCreditsRemain || prepay.lowBalanceWarning) tone = 'warn';
  else if (mode === 'ultra' && minPct !== null && minPct <= (cfg.warnThresholdPct || 20)) tone = 'warn';
  else if (state.configured && (credits.belowSafetyFloor || credits.trialUrgencyWarning || credits.monthlyExpiryWarning)) tone = 'warn';

  grp.dataset.pilotMode = mode;
  grp.dataset.pilotTone = tone;

  const pillLabel = sw.status === 'countdown'
    ? `切换 ${sw.remainingSec}s`
    : sw.status === 'switching'
      ? '重启中…'
      : mode === 'vertex'
        ? 'Vertex'
        : mode === 'byok'
          ? 'API'
          : (minPct !== null && minPct <= (cfg.warnThresholdPct || 20) ? `${planShort} ${minPct}%` : planShort);
  const hasTrial = credits.trialPoolLimitUsd !== 0 || credits.trialRemainingUsd > 0;
  const pillDetail = mode === 'byok'
    ? (prepay.enabled ? fmtUsd(prepay.estimatedBalanceUsd) : String(byok.activeKeyLabel || byok.activeKeyMask || 'BYOK').slice(0, 12))
    : state.configured
      ? (mode === 'vertex' && hasTrial
        ? `${fmtUsd(credits.trialRemainingUsd)}+${fmtUsd(credits.monthlyRemainingUsd)}`
        : fmtUsd(credits.totalRemainingUsd))
      : '';
  setTxt(get('pillLabel'), pillLabel);
  setTxt(get('pillDetail'), pillDetail);
  const pillCdx = get('pillCdx');
  if (pillCdx) {
    if (codex.available && codex.pillText) {
      pillCdx.hidden = false;
      setTxt(pillCdx, codex.pillText);
      const cdxMin = typeof codex.minPct === 'number' ? codex.minPct : null;
      const cdxTone = codex.resetPassed
        ? 'warn'
        : cdxMin !== null && cdxMin <= 0
          ? 'danger'
          : cdxMin !== null && cdxMin <= 10
            ? 'warn'
            : (advice?.level === 'codex' || (cdxMin !== null && cdxMin >= 75))
              ? 'abundant'
              : 'normal';
      pillCdx.dataset.cdxTone = cdxTone;
      const tipParts = [codex.pillText];
      if (codex.fiveHourReset) tipParts.push(`5h ${fmtReset(codex.fiveHourReset)}`);
      if (codex.weeklyReset) tipParts.push(`周 ${fmtReset(codex.weeklyReset)}`);
      if (advice?.text) tipParts.push(advice.text);
      pillCdx.title = tipParts.join(' · ');
    } else {
      pillCdx.hidden = true;
    }
  }
  const dot = get('ultraReadyDot');
  if (dot) {
    dot.title = `${planShort} 额度已回满`;
    dot.hidden = !((mode === 'vertex' || mode === 'byok') && minPct !== null && minPct >= 95);
  }

  const badge = get('modeBadge');
  if (badge) {
    badge.dataset.mode = mode;
    setTxt(badge, mode === 'vertex' ? 'L2 GCP Vertex 赠金' : mode === 'byok' ? 'L3 Gemini API' : `L1 ${planName}`);
  }

  setTxt(get('subTitle'), `${planShort} 额度`);
  setTxt(get('subTag'), `仅 ${planShort}`);
  const subSec = get('subSec');
  const monthlySec = get('monthlySec');
  const trialSec = get('trialSec');
  const prepaySecEl = get('prepaySec');
  if (subSec) {
    subSec.dataset.usable = String(mode === 'ultra');
    subSec.dataset.emergency = String(Boolean(ultra.available && minPct !== null && minPct <= 15));
  }
  const gcpUnconfiguredSec = get('gcpUnconfiguredSec');
  if (gcpUnconfiguredSec) gcpUnconfiguredSec.hidden = Boolean(state.configured);
  if (!state.configured) {
    setTxt(get('gcpUnconfMeta'), typeof credits.planMonthlyCreditUsd === 'number' && credits.planMonthlyCreditUsd > 0
      ? `当前 ${planShort} 方案含每月 +${fmtUsd(credits.planMonthlyCreditUsd)} 开发者赠金，如需启用请前往右侧「赠金领航 → 设置」配置。`
      : '如需通过 GCP 试用/开发者赠金扩展额度，可前往右侧「赠金领航 → 设置」按需配置。');
  }
  if (monthlySec) {
    monthlySec.hidden = !state.configured;
    monthlySec.dataset.usable = String(mode === 'vertex' || mode === 'byok');
  }
  if (trialSec) {
    trialSec.hidden = !state.configured || !hasTrial;
    trialSec.dataset.usable = String(mode === 'vertex');
  }
  if (prepaySecEl) prepaySecEl.dataset.usable = String(mode === 'byok');

  if (ultra.available) {
    const p5 = ultra.gemini5hPct !== null ? `${ultra.gemini5hPct}%` : '--';
    const pw = ultra.geminiWkPct !== null ? `${ultra.geminiWkPct}%` : '--';
    setTxt(get('ultraText'), `5h ${p5} · 周 ${pw}`);
    const subPct = Math.max(0, Math.min(100, minPct !== null ? minPct : (ultra.gemini5hPct ?? 0)));
    const subBar = get('subBar');
    if (subBar?.firstElementChild) subBar.firstElementChild.style.width = `${subPct}%`;
    if (subBar) subBar.dataset.alert = String(minPct !== null && minPct <= 15);
    const r5 = fmtReset(ultra.gemini5hReset);
    const rw = fmtReset(ultra.geminiWkReset);
    const src = ultra.source === 'cli' ? 'CLI 实时探测' : '宿主实时同步';
    setTxt(get('ultraMeta'), [r5 && `5h ${r5}`, rw && `周 ${rw}`, src].filter(Boolean).join(' · '));
  } else {
    setTxt(get('ultraText'), '暂未读取');
    const subBar = get('subBar');
    if (subBar?.firstElementChild) subBar.firstElementChild.style.width = '0%';
    setTxt(get('ultraMeta'), '点击右上角“刷新”通过 agy CLI 获取');
  }

  const codexSec = get('codexSec');
  if (codexSec) {
    codexSec.hidden = !codex.available;
    if (codex.available) {
      codexSec.dataset.usable = String(!codex.resetPassed && (codex.minPct === null || codex.minPct > 0));
      setTxt(get('codexTag'), codex.planType ? `CDX · ${codex.planType}` : 'CDX');
      const parts = [];
      if (codex.fiveHour) parts.push(`${codex.fiveHour.label || '5h'} ${codex.fiveHour.resetPassed ? '待刷新' : `${codex.fiveHour.remainingPct}%`}`);
      if (codex.weekly) parts.push(`${codex.weekly.label || '周'} ${codex.weekly.resetPassed ? '待刷新' : `${codex.weekly.remainingPct}%`}`);
      if (!parts.length && codex.credits?.unlimited) parts.push('无限额度');
      setTxt(get('codexText'), parts.join(' · ') || '--');

      const r5Row = get('codex5hRow');
      if (r5Row) {
        r5Row.hidden = !codex.fiveHour;
        if (codex.fiveHour) {
          setTxt(get('codex5hLbl'), codex.fiveHour.label || '5h');
          setTxt(get('codex5hVal'), codex.fiveHour.resetPassed ? '待刷' : `${codex.fiveHour.remainingPct}%`);
          const b5 = get('codex5hBar');
          if (b5?.firstElementChild) b5.firstElementChild.style.width = `${codex.fiveHour.resetPassed ? 0 : codex.fiveHour.remainingPct}%`;
          if (b5) b5.dataset.alert = String(codex.fiveHour.remainingPct <= 0);
        }
      }
      const rWkRow = get('codexWkRow');
      if (rWkRow) {
        rWkRow.hidden = !codex.weekly;
        if (codex.weekly) {
          setTxt(get('codexWkLbl'), codex.weekly.label || '周');
          setTxt(get('codexWkVal'), codex.weekly.resetPassed ? '待刷' : `${codex.weekly.remainingPct}%`);
          const bWk = get('codexWkBar');
          if (bWk?.firstElementChild) bWk.firstElementChild.style.width = `${codex.weekly.resetPassed ? 0 : codex.weekly.remainingPct}%`;
          if (bWk) bWk.dataset.alert = String(codex.weekly.remainingPct <= 0);
        }
      }
      const cdxMeta = [];
      if (codex.fiveHourReset) cdxMeta.push(`${codex.fiveHour?.label || '5h'} ${fmtReset(codex.fiveHourReset)}`);
      if (codex.weeklyReset) cdxMeta.push(`${codex.weekly?.label || '周'} ${fmtReset(codex.weeklyReset)}`);
      if (typeof codex.credits?.balance === 'number') {
        const bal = codex.credits.balance >= 1000 ? `${(codex.credits.balance / 1000).toFixed(1)}k` : String(codex.credits.balance);
        cdxMeta.push(`Credits ${bal}`);
      }
      if (codex.resetCreditsAvailable > 0) cdxMeta.push(`重置券×${codex.resetCreditsAvailable}`);
      cdxMeta.push(codex.source === 'overseer-cache' ? '监工缓存' : '实时探测');
      setTxt(get('codexMeta'), cdxMeta.join(' · '));

      const advEl = get('balanceAdvice');
      if (advEl) {
        advEl.hidden = !advice?.text;
        if (advice?.text) {
          advEl.dataset.level = advice.level || 'balanced';
          setTxt(advEl, `⚖ ${advice.text}`);
        }
      }
    }
  }

  const mLimit = Number(credits.monthlyPoolLimitUsd) || 0;
  const mRem = Number(credits.monthlyRemainingUsd) || 0;
  const mPct = mRem <= 0 ? 0 : Math.max(4, Math.min(100, Math.round((mRem / (mLimit > 0 ? mLimit : mRem)) * 100)));
  setTxt(get('monthlyText'), fmtUsd(mRem));
  const mBar = get('monthlyBar');
  if (mBar?.firstElementChild) mBar.firstElementChild.style.width = `${mPct}%`;
  const rollover = credits.monthlyRolloverMonths || cfg.monthlyRolloverMonths || 12;
  const mGrant = mLimit > 0 ? `每月 +${fmtUsd(mLimit)} · ` : '';
  const monthlyMeta = credits.monthlyExpiryDaysLeft != null
    ? `最早批次剩 ${credits.monthlyExpiryDaysLeft} 天（${credits.monthlyGrantExpiryDate}）` : '跨通道备用（可设到期日）';
  setTxt(get('monthlyMeta'), `${mGrant}${rollover}个月滚动 · ${monthlyMeta}`);

  const tLimit = Number(credits.trialPoolLimitUsd) || 0;
  const tRem = Number(credits.trialRemainingUsd) || 0;
  const tPct = Math.max(0, Math.min(100, Math.round((tRem / (tLimit || tRem || 1)) * 100)));
  setTxt(get('trialText'), `${fmtUsd(tRem)} / ${fmtUsd(tLimit)}`);
  const tBar = get('trialBar');
  if (tBar?.firstElementChild) tBar.firstElementChild.style.width = `${tPct}%`;
  if (tBar) tBar.dataset.alert = String(Boolean(credits.belowSafetyFloor || credits.cashAlert));
  let trialMeta = credits.trialDaysLeft != null
    ? `距 ${credits.trialExpiryDate} 剩 ${credits.trialDaysLeft} 天 · 建议日均 ${fmtUsd(credits.trialDailyTargetUsd)}`
    : '未设到期日 · 可在设置中填入';
  if (cfg.includeFutureMonthlyInTarget && credits.futureMonthlyUsd > 0) {
    trialMeta += `（含后续月度 ${fmtUsd(credits.combinedDailyTargetUsd)}）`;
  }
  setTxt(get('trialMeta'), trialMeta);

  const prepaySec = get('prepaySec');
  if (prepaySec) {
    prepaySec.hidden = !prepay.enabled;
    if (prepay.enabled) {
      const pEst = Number(prepay.estimatedBalanceUsd) || 0;
      const pDenom = Math.max(1, Number(prepay.lastTopupAmountUsd) || Number(prepay.baselineBalanceUsd) || 50);
      const pPct = Math.max(0, Math.min(100, Math.round((pEst / pDenom) * 100)));
      const approx = (Number(prepay.realtimeSpillUsd) || 0) > 0 ? '≈' : '';
      setTxt(get('prepayText'), `${approx}${fmtUsd(pEst)}`);
      const pBar = get('prepayBar');
      if (pBar?.firstElementChild) pBar.firstElementChild.style.width = `${pPct}%`;
      if (pBar) pBar.dataset.alert = String(Boolean(prepay.autoRechargeRisk || prepay.autoRechargeCritical || prepay.lowBalanceWarning));
      const pMeta = [];
      if (prepay.autoRechargeEnabled) {
        pMeta.push(`安全可花 ${fmtUsd(prepay.safeSpendableUsd)}（门槛 ${fmtUsd(prepay.autoRechargeThresholdUsd)}+缓冲 ${fmtUsd(prepay.lagBufferUsd)}）`);
      } else {
        pMeta.push(`缓冲垫 ${fmtUsd(prepay.lagBufferUsd)}`);
      }
      if (typeof prepay.daysToExpiry === 'number') pMeta.push(`充值1年效期 · 剩 ${prepay.daysToExpiry} 天`);
      if ((Number(prepay.realtimeRawUsd) || 0) > 0) pMeta.push(`实时估 ${fmtUsd(prepay.realtimeRawUsd)}`);
      const prepayMetaEl = get('prepayMeta');
      setTxt(prepayMetaEl, pMeta.join(' · '));
      if (prepayMetaEl) {
        prepayMetaEl.title = prepay.expiryDate
          ? `Google 预付余额按官方规则自充值起 1 年有效（当前记录到期日 ${prepay.expiryDate}，可在「Gemini API 密钥」面板修改或清空）`
          : '';
      }
    }
  }

  const bqLagH = resolveBqLagH(bq, prepay);
  const bqCutoff = fmtBqCutoff(bq.latestUsageEnd);
  const bqOkText = bqLagH !== null
    ? `BigQuery 滞后约 ${bqLagH}h`
    : `BigQuery 已同步 (${bq.table ? '账单表在线' : 'OK'})`;
  const bqMap = {
    ok: bqOkText,
    awaiting_table: 'BigQuery 已连通 · 等待首份账单入表',
    unconfigured: 'BigQuery 未配置（侧边栏可填写）',
    pending: 'BigQuery 正在连接…',
    error: `BigQuery 异常: ${(bq.message || '请体检').slice(0, 42)}`,
  };
  const bqLine = state.configured ? (bqMap[bq.status] || 'BigQuery 就绪') : 'GCP 未配置（如需扩展额度可在右侧设置启用）';
  const bqTextEl = get('bqText');
  setTxt(bqTextEl, bqLine);
  if (bqTextEl) {
    bqTextEl.title = bqCutoff
      ? `BigQuery 账单最新入账截止 ${bqCutoff}；刷新仅同步官方已出账数据`
      : '';
  }
  const bqLagNoteEl = get('bqLagNote');
  if (bqLagNoteEl) {
    const showLagNote = Boolean(state.configured || prepay.enabled);
    bqLagNoteEl.hidden = !showLagNote;
    if (showLagNote) {
      const cutoffPrefix = bq.status === 'ok' && bqCutoff ? `官方账单入账至 ${bqCutoff} · ` : '';
      setTxt(bqLagNoteEl, `⏱ ${cutoffPrefix}美元余额存在数小时~24h统计延迟，刷新仅同步官方已出账数据`);
    }
  }
  const guardEl = get('guardText');
  if (guardEl) {
    guardEl.hidden = !state.configured;
    guardEl.textContent = cfg.blockThirdPartyInVertex !== false ? 'Vertex 防误选 Claude: 开' : '防呆: 关';
  }
  const byokLine = byok.keyCount > 0
    ? `Gemini API 保险箱：${byok.selectedKeyLabel || '默认'} (${byok.selectedKeyMask || '••••'})${byok.keyCount > 1 ? ` · 共${byok.keyCount}把` : ''}`
    : 'Gemini API 保险箱：未录入（右侧「Gemini API 密钥」面板维护）';
  setTxt(get('byokText'), byokLine);

  const alertBox = get('alertBox');
  if (alertBox) {
    let alertMsg = '';
    let level = 'danger';
    if (credits.cashAlert) {
      alertMsg = `Vertex 现金计费红警：检测到非赠金净支出 ${fmtUsd(credits.vertexNetCashCostUsd)}，请勿继续扣卡！`;
    } else if (prepay.autoRechargeCritical) {
      alertMsg = `紧急：自有预付余额估算 ${fmtUsd(prepay.estimatedBalanceUsd)} 已触及自动充值门槛 ${fmtUsd(prepay.autoRechargeThresholdUsd)}，可能随时触发扣卡 ${fmtUsd(prepay.autoRechargeAmountUsd)}！`;
    } else if (prepay.autoRechargeRisk) {
      level = 'warn';
      alertMsg = `防自动充值预警：计入 ${fmtUsd(prepay.lagBufferUsd)} 延迟缓冲后安全可花 ${fmtUsd(prepay.safeSpendableUsd)}，逼近自动充值门槛 ${fmtUsd(prepay.autoRechargeThresholdUsd)}（将扣卡 ${fmtUsd(prepay.autoRechargeAmountUsd)}）。`;
    } else if (prepay.lowBalanceWarning) {
      level = 'warn';
      alertMsg = `自有预付余额 ${fmtUsd(prepay.estimatedBalanceUsd)} 已触及缓冲垫 ${fmtUsd(prepay.lagBufferUsd)}，请优先使用订阅或 Vertex AI。`;
    } else if (prepay.touchedWhileCreditsRemain) {
      level = 'warn';
      alertMsg = `Mode A 守财提醒：免费赠金尚余 ${fmtUsd(credits.totalRemainingUsd)}，但检测到已动用自有预付余额，建议优先用完赠金。`;
    } else if (prepay.dataStaleWarning) {
      level = 'warn';
      alertMsg = `后台账单数据延迟中${prepay.dataLagHours ? `（约 ${prepay.dataLagHours}h）` : ''}，已按本机实时估算与 ${fmtUsd(prepay.lagBufferUsd)} 缓冲保守核算。`;
    } else if (state.configured && !state.credentialsExist) {
      alertMsg = '未找到配置的服务账号 JSON 文件，请检查路径。';
    } else if (state.configured && credits.belowSafetyFloor) {
      level = 'warn';
      alertMsg = `赠金总额 (${fmtUsd(credits.totalRemainingUsd)}) 已触及安全垫 (${fmtUsd(credits.safetyFloorUsd)})。`;
    } else if (state.configured && (credits.trialUrgencyWarning || credits.monthlyExpiryWarning)) {
      level = 'warn';
      const warnings = [];
      if (credits.trialUrgencyWarning) warnings.push(`试用赠金距 ${credits.trialExpiryDate} 到期仅剩 ${credits.trialDaysLeft} 天，还剩 ${fmtUsd(tRem)}（建议日均 ${fmtUsd(credits.trialDailyTargetUsd)}），请优先通过 GCP Vertex AI 消耗。`);
      if (credits.monthlyExpiryWarning) warnings.push(`最早一笔月度滚存赠金距 ${credits.monthlyGrantExpiryDate} 到期仅剩 ${credits.monthlyExpiryDaysLeft} 天（当前余量 ${fmtUsd(mRem)}）。`);
      alertMsg = warnings.join(' ');
    } else if (mode === 'ultra' && ultra.available && minPct !== null && minPct <= 15) {
      level = 'danger';
      alertMsg = `反重力额度已低于 15% 紧急线（5h ${ultra.gemini5hPct ?? '--'}% / 周 ${ultra.geminiWkPct ?? '--'}%），执行重工程前建议优先切至 GCP Vertex AI 赠金（次选 Gemini API 或其他模式）。`;
    }
    alertBox.hidden = !alertMsg;
    alertBox.dataset.level = level;
    setTxt(alertBox, alertMsg);
  }

  const statusEl = get('statusText');
  if (statusEl) {
    const confirmArmed = root._pilotByokConfirmAt && (Date.now() - root._pilotByokConfirmAt) < 10_000;
    if (sw.message) {
      statusEl.dataset.err = String(sw.status === 'error');
      setTxt(statusEl, sw.message);
    } else if (!confirmArmed) {
      statusEl.dataset.err = 'false';
      setTxt(statusEl, '');
    }
  }

  const autoBtn = get('autoBtn');
  if (autoBtn) {
    const on = cfg.autoSwitchOnZero === true;
    autoBtn.dataset.active = String(on);
    autoBtn.setAttribute('aria-pressed', String(on));
    setTxt(autoBtn, on ? '归零自动切: 开' : '归零自动切: 关');
  }

  const cancelBtn = get('cancelBtn');
  const nowBtn = get('nowBtn');
  if (cancelBtn) cancelBtn.hidden = sw.status !== 'countdown';
  if (nowBtn) {
    nowBtn.hidden = sw.status !== 'countdown';
    if (sw.status === 'countdown') setTxt(nowBtn, `立即切 (${sw.remainingSec}s)`);
  }

  const switching = sw.status === 'switching';
  const btnUltra = get('btnUltra');
  const btnVertex = get('btnVertex');
  const btnByok = get('btnByok');
  if (btnUltra) {
    btnUltra.dataset.active = String(mode === 'ultra');
    btnUltra.disabled = switching || mode === 'ultra';
    setTxt(btnUltra, mode === 'ultra' ? `✓ ${planShort}` : planShort);
  }
  if (btnVertex) {
    btnVertex.dataset.active = String(mode === 'vertex');
    btnVertex.dataset.dimmed = String(!state.configured);
    btnVertex.disabled = switching || mode === 'vertex' || !state.configured || !state.credentialsExist || Boolean(credits.cashAlert);
    setTxt(btnVertex, mode === 'vertex' ? '✓ Vertex' : 'Vertex');
  }
  if (btnByok) {
    const sameActive = mode === 'byok' && Boolean(byok.selectedKeyId) && byok.selectedKeyId === byok.activeKeyId;
    btnByok.dataset.active = String(mode === 'byok');
    btnByok.disabled = switching || sameActive;
    setTxt(btnByok, mode === 'byok' ? (sameActive ? '✓ API' : '换 API Key') : 'Gemini API');
  }
  return true;
}
