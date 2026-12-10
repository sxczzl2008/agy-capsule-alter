// Sidebar settings section for Alter Workbench, Performance, and Thinking Translation (Slice 1 + Slice 2).
// Mounted in sidebar_ui.mjs with minimal diff; zero extra setInterval timers.

export const ALTER_SIDEBAR_CSS = `
    .alt-card { margin-top: 0; padding: 10px 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.28)) 85%, transparent); background: color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent); }
    .alt-card + .alt-card { margin-top: 8px; }
    .alt-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
    .alt-label { font-size: 12px; font-weight: 600; color: var(--foreground, #ebebeb); }
    .alt-hint { font-size: 11px; color: var(--muted-foreground, #8e8e93); margin-bottom: 8px; line-height: 1.45; }
    .alt-seg { display: inline-flex; flex-wrap: wrap; gap: 4px; }
    .alt-seg-btn { border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.34)) 90%, transparent); border-radius: 6px; padding: 3px 9px; font: inherit; font-size: 11.5px; cursor: pointer; background: transparent; color: var(--muted-foreground, #a1a1aa); }
    .alt-seg-btn:hover { color: var(--foreground, #ebebeb); background: color-mix(in srgb, var(--foreground, #ebebeb) 7%, transparent); }
    .alt-seg-btn[aria-pressed="true"] { color: #fff; background: #2563eb; border-color: #2563eb; }
    .alt-checks { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 7px 12px; margin: 6px 0; font-size: 12px; }
    .alt-checks label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
    .alt-inline { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 6px; font-size: 12px; }
    .alt-inline input[type="number"],
    .alt-field input,
    .alt-field select { padding: 4px 7px; border-radius: 5px; font: inherit; font-size: 12px; background: color-mix(in srgb, var(--foreground, #ebebeb) 5%, var(--background, #141414)); color: var(--foreground, #ebebeb); border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.34)) 90%, transparent); box-sizing: border-box; }
    .alt-inline input[type="number"] { width: 72px; }
    .alt-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 7px 10px; margin-top: 8px; }
    .alt-field { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; color: var(--muted-foreground, #9ca3af); }
    .alt-field input, .alt-field select { width: 100%; }
    .alt-tiers { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0 8px; }
    .alt-tier-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 999px; font-size: 11px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.34)) 90%, transparent); color: var(--muted-foreground, #a1a1aa); background: color-mix(in srgb, var(--foreground, #ebebeb) 4%, transparent); }
    .alt-tier-pill[data-tone="ok"] { color: #34d399; border-color: color-mix(in srgb, #34d399 45%, transparent); }
    .alt-tier-pill[data-tone="warn"] { color: #fbbf24; border-color: color-mix(in srgb, #fbbf24 45%, transparent); }
    .alt-strata-box { margin-top: 8px; padding: 8px 10px; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.3)) 85%, transparent); background: color-mix(in srgb, var(--foreground, #ebebeb) 2.5%, transparent); }
    .alt-btn { border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.38)) 95%, transparent); border-radius: 6px; padding: 4px 10px; font: inherit; font-size: 11.5px; cursor: pointer; background: color-mix(in srgb, var(--foreground, #ebebeb) 6%, transparent); color: var(--foreground, #ebebeb); }
    .alt-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--foreground, #ebebeb) 12%, transparent); }
    .alt-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .alt-btn--primary { background: #2563eb; border-color: #2563eb; color: #fff; }
    .alt-btn--primary:hover:not(:disabled) { background: #1d4ed8; }
    .alt-btn--danger { color: #f87171; border-color: color-mix(in srgb, #f87171 45%, transparent); }
    .alt-msg { margin-top: 6px; font-size: 11.5px; color: var(--muted-foreground, #8e8e93); min-height: 16px; white-space: pre-wrap; word-break: break-word; }
    .alt-msg[data-err="true"] { color: #f87171; }
`;

export const ALTER_SIDEBAR_SETTINGS_HTML = `
    <div class="settings-scope">工作台与性能增强（Alter · 全独立开关，即时生效）</div>
    <div class="alt-card" id="alt-wb-card">
      <div class="alt-row">
        <span class="alt-label">提问导航模式（可自由切换）</span>
        <div class="alt-seg" id="alt-nav-seg" role="group" aria-label="提问导航模式">
          <button type="button" class="alt-seg-btn" data-nav="timeline" aria-pressed="true">右侧时间轴</button>
          <button type="button" class="alt-seg-btn" data-nav="outline" aria-pressed="false">左侧大纲弹窗</button>
          <button type="button" class="alt-seg-btn" data-nav="both" aria-pressed="false">双侧共存</button>
          <button type="button" class="alt-seg-btn" data-nav="off" aria-pressed="false">关闭</button>
        </div>
      </div>
      <div class="alt-hint">左侧大纲弹窗支持过滤本会话提问、一键收起历史步骤，并可在弹窗右上角随时一键切回右侧时间轴。</div>
      <div class="alt-checks">
        <label><input id="alt-perf" type="checkbox" /> 宿主性能加速（离屏/流式动画休眠 + 大图异步解码）</label>
        <label><input id="alt-reindex" type="checkbox" /> Tailwind 样式索引重排（缓解悬停/切焦点卡顿）</label>
        <label><input id="alt-blur" type="checkbox" /> 窗口失焦时暂停非运行态动画</label>
        <label><input id="alt-ctx" type="checkbox" /> 对话流右键菜单（/btw、/plan、思考中译开关，Shift+右键原生）</label>
        <label><input id="alt-fold" type="checkbox" /> 长代码块吸顶头与手动折叠</label>
        <label><input id="alt-altnav" type="checkbox" /> Alt+↑/↓ 轮次快捷跳转与定位脉冲</label>
        <label><input id="alt-mid" type="checkbox" /> Windows 中键平滑滚动（拖拽 / 单击巡航）</label>
        <label><input id="alt-floor" type="checkbox" /> 自动修复对话底部空白空洞</label>
        <label><input id="alt-clip" type="checkbox" /> 裁剪越界悬浮滚动条</label>
      </div>
      <div class="alt-inline">
        <label for="alt-fold-lines">代码块折叠阈值（行）：</label>
        <input id="alt-fold-lines" type="number" min="20" max="200" step="2" value="48" />
      </div>
      <div class="alt-msg" id="alt-wb-msg"></div>
    </div>

    <div class="settings-scope">思考正文实时中译（Alter · 默认关闭，5 级降级链）</div>
    <div class="alt-card" id="alt-tr-card">
      <div class="alt-row">
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;cursor:pointer;">
          <input id="alt-tr-enabled" type="checkbox" /> 开启思考正文实时中译（右键菜单亦可一键开关）
        </label>
        <div class="alt-seg" id="alt-tr-mode-seg" role="group" aria-label="思考译文视图">
          <button type="button" class="alt-seg-btn" data-tr-mode="immersive" aria-pressed="true">纯中文</button>
          <button type="button" class="alt-seg-btn" data-tr-mode="bilingual" aria-pressed="false">双语对照</button>
          <button type="button" class="alt-seg-btn" data-tr-mode="original" aria-pressed="false">仅原文</button>
        </div>
      </div>
      <div class="alt-row" style="margin-bottom:6px;">
        <span class="alt-label">翻译时机档位</span>
        <div class="alt-seg" id="alt-tr-timing-seg" role="group" aria-label="翻译时机档位">
          <button type="button" class="alt-seg-btn" data-tr-timing="settled" aria-pressed="true">仅译已结束思考（推荐·省额度）</button>
          <button type="button" class="alt-seg-btn" data-tr-timing="streaming" aria-pressed="false">强追流式思考（含生成中·高消耗）</button>
        </div>
      </div>
      <div class="alt-hint">提醒：模型思考速度很快，思考完毕后常自动折叠。默认<strong>仅译已结束且处于展开态的思考</strong>，避免刚译出就被折叠而浪费 3P 额度；如需强行实时追译生成中的思维链，可在此手动切至「强追流式思考」。常规右键菜单「开启思考中译」固定按省额度默认档位启动。</div>
      <div class="alt-hint">仅作用于展开后的思考正文，绝不翻译侧栏标题与工具步骤；自动保护代码块与 <code>file://#L</code> 跳链。优先级：<strong>1. AGY 3P (Claude) → 2. OpenAI API → 3. Gemini CLI → 4. 本机 Strata → 5. Free 机翻</strong>。</div>
      <div class="alt-tiers" id="alt-tr-tiers">
        <span class="alt-tier-pill" data-tier="agy-3p">1. AGY 3P (Claude)</span>
        <span class="alt-tier-pill" data-tier="openai">2. OpenAI</span>
        <span class="alt-tier-pill" data-tier="gemini-cli">3. Gemini CLI</span>
        <span class="alt-tier-pill" data-tier="strata">4. Strata</span>
        <span class="alt-tier-pill" data-tier="free">5. Free</span>
      </div>
      <div class="alt-inline" style="margin-top:2px;">
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;cursor:pointer;">
          <input id="alt-tr-agy3p-enabled" type="checkbox" checked /> 启用 1. Antigravity 3P 闲置额度（常驻复用吃满缓存，强制走 Ultra 绝不碰 Vertex 赠金）
        </label>
      </div>
      <div class="alt-grid">
        <label class="alt-field">
          <span>1. AGY 3P 模型（最省默认 Sonnet Low）</span>
          <select id="alt-tr-agy3p-model">
            <option value="claude-sonnet-5-5-low">claude-sonnet-5-5-low（推荐）</option>
            <option value="claude-sonnet-5-5-medium">claude-sonnet-5-5-medium</option>
            <option value="claude-opus-5-5-low">claude-opus-5-5-low</option>
          </select>
        </label>
        <label class="alt-field">
          <span>2. OpenAI API BaseURL（留空默认官方）</span>
          <input id="alt-tr-oai-url" type="text" placeholder="https://api.openai.com/v1" autocomplete="off" />
        </label>
        <label class="alt-field">
          <span>2. OpenAI 模型</span>
          <input id="alt-tr-oai-model" type="text" placeholder="gpt-4o-mini" autocomplete="off" />
        </label>
        <label class="alt-field">
          <span>2. OpenAI API Key（仅用于思维链中译，与主对话 Gemini API 无关；仅存本机）</span>
          <input id="alt-tr-oai-key" type="password" placeholder="输入新 Key 保存；留空保留已存 Key" autocomplete="off" />
        </label>
        <label class="alt-field">
          <span>3. Gemini CLI 备选模型（保留待修）</span>
          <input id="alt-tr-gcli-model" type="text" placeholder="gemini-2.5-flash-lite" autocomplete="off" />
        </label>
        <label class="alt-field">
          <span>流式静默防抖门限（ms，150–3000）</span>
          <input id="alt-tr-debounce" type="number" min="150" max="3000" step="50" value="450" />
        </label>
      </div>
      <div class="alt-inline">
        <button type="button" class="alt-btn alt-btn--primary" id="alt-tr-save">保存翻译配置</button>
        <button type="button" class="alt-btn" id="alt-tr-clear-key">清除 OpenAI Key</button>
        <button type="button" class="alt-btn" id="alt-tr-test">测试 5 级降级链</button>
        <button type="button" class="alt-btn" id="alt-tr-clear-cache">清空译文缓存 (<span id="alt-tr-cache-cnt">0</span>)</button>
      </div>

      <div class="alt-strata-box" id="alt-strata-box">
        <div class="alt-row" style="margin-bottom:6px;">
          <span class="alt-label">4. 本机 Strata 一键启停与显存控制</span>
          <span class="alt-tier-pill" id="alt-strata-pill">待检测…</span>
        </div>
        <div class="alt-inline" style="margin-top:0;">
          <select id="alt-strata-model" aria-label="Strata 模型选择" style="flex:1 1 180px;min-width:150px;"></select>
          <button type="button" class="alt-btn alt-btn--primary" id="alt-strata-start">一键启动 Strata</button>
          <button type="button" class="alt-btn alt-btn--danger" id="alt-strata-stop">停止释放显存</button>
          <button type="button" class="alt-btn" id="alt-strata-refresh">刷新</button>
        </div>
        <div class="alt-inline" style="margin-top:6px;">
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;cursor:pointer;">
            <input id="alt-tr-strata-autostart" type="checkbox" /> 翻译落入 Strata 层时自动启动（默认关闭，防抢占显存）
          </label>
        </div>
        <div class="alt-hint" id="alt-strata-hint" style="margin:5px 0 0;">完整 GGUF 上下文/采样滑块与目录扫描由独立配对插件 <a href="https://github.com/sxczzl2008/agy-local-model" target="_blank" rel="noreferrer" style="color:var(--primary,#60a5fa);">agy-local-model</a> 提供，双插件通过本机共享配置联动。</div>
      </div>

      <div class="alt-msg" id="alt-tr-msg"></div>
    </div>
`;

export const ALTER_SIDEBAR_SCRIPT = `
    (function initAlterSidebar() {
      const $ = (id) => document.getElementById(id);
      let currentCfg = null;
      let saving = false;
      let strataBusy = false;
      let strataLoadedOnce = false;

      function setMsg(id, text, isErr) {
        const el = $(id);
        if (!el) return;
        el.dataset.err = isErr ? 'true' : 'false';
        el.textContent = text || '';
      }

      function renderAlterConfig(cfg) {
        if (!cfg || typeof cfg !== 'object') return;
        currentCfg = cfg;
        const setChk = (id, v) => { const el = $(id); if (el) el.checked = Boolean(v); };
        const setInput = (id, v) => {
          const el = $(id);
          if (el && document.activeElement !== el) el.value = String(v ?? '');
        };
        setChk('alt-perf', cfg.hostPerfEnabled);
        setChk('alt-reindex', cfg.styleReindexEnabled);
        setChk('alt-blur', cfg.pauseAnimOnBlur);
        setChk('alt-ctx', cfg.contextMenuEnabled);
        setChk('alt-fold', cfg.codeBlockFoldEnabled);
        setChk('alt-altnav', cfg.altTurnNavEnabled);
        setChk('alt-mid', cfg.middleAutoscrollEnabled);
        setChk('alt-floor', cfg.scrollFloorHealEnabled);
        setChk('alt-clip', cfg.overlayScrollbarClipEnabled);
        setInput('alt-fold-lines', cfg.codeFoldMinLines ?? 48);

        const nav = cfg.navMode || 'timeline';
        document.querySelectorAll('#alt-nav-seg [data-nav]').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.dataset.nav === nav));
        });

        setChk('alt-tr-enabled', cfg.thinkingTranslateEnabled);
        setChk('alt-tr-agy3p-enabled', cfg.thinkingAgy3pEnabled !== false);
        setChk('alt-tr-strata-autostart', cfg.thinkingStrataAutoStart);
        const trMode = cfg.thinkingDisplayMode || 'immersive';
        document.querySelectorAll('#alt-tr-mode-seg [data-tr-mode]').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.dataset.trMode === trMode));
        });
        const trTiming = cfg.thinkingTranslateTiming === 'streaming' ? 'streaming' : 'settled';
        document.querySelectorAll('#alt-tr-timing-seg [data-tr-timing]').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.dataset.trTiming === trTiming));
        });
        setInput('alt-tr-agy3p-model', cfg.thinkingAgy3pModel || 'claude-sonnet-5-5-low');
        setInput('alt-tr-oai-url', cfg.thinkingOpenAiBaseUrl || '');
        setInput('alt-tr-oai-model', cfg.thinkingOpenAiModel || 'gpt-4o-mini');
        setInput('alt-tr-gcli-model', cfg.thinkingGeminiCliModel || 'gemini-2.5-flash-lite');
        setInput('alt-tr-debounce', cfg.thinkingDebounceMs ?? 450);

        const keyEl = $('alt-tr-oai-key');
        if (keyEl && document.activeElement !== keyEl) {
          keyEl.placeholder = cfg.hasOpenAiApiKey
            ? ('已保存 Key（' + (cfg.openAiApiKeyMask || '••••') + '）；输入新值可替换')
            : '未填 Key（自动顺延至 Gemini CLI / Strata / Free）';
        }
        const sel = $('alt-strata-model');
        if (sel && cfg.thinkingStrataModelKey && document.activeElement !== sel) {
          for (const opt of sel.options) {
            if (opt.value === cfg.thinkingStrataModelKey) { sel.value = cfg.thinkingStrataModelKey; break; }
          }
        }
      }

      function renderTranslateStatus(st) {
        if (!st || typeof st !== 'object') return;
        const cnt = $('alt-tr-cache-cnt');
        if (cnt) cnt.textContent = String(st.cacheSize ?? 0);
        const tiers = Array.isArray(st.tiers) ? st.tiers : [];
        const wrap = $('alt-tr-tiers');
        if (wrap && tiers.length) {
          tiers.forEach((t, idx) => {
            const pill = wrap.querySelector('[data-tier="' + t.tier + '"]');
            if (!pill) return;
            const active = st.lastEngine === t.tier;
            pill.textContent = (idx + 1) + '. ' + t.label + (active ? ' ✓' : (t.cooldownSec > 0 ? (' (' + t.cooldownSec + 's)') : ''));
            pill.title = t.readyHint || '';
            pill.dataset.tone = active ? 'ok' : (t.cooldownSec > 0 ? 'warn' : '');
          });
        }
      }

      function renderStrata(strata) {
        if (!strata || typeof strata !== 'object') return;
        const pill = $('alt-strata-pill');
        if (pill) {
          pill.textContent = strata.compatible ? (strata.runningLabel || '未运行') : '未检测到 Strata 环境';
          pill.dataset.tone = strata.runningKeys?.length ? 'ok' : (strata.compatible ? '' : 'warn');
        }
        const sel = $('alt-strata-model');
        if (sel) {
          const prevVal = currentCfg?.thinkingStrataModelKey || sel.value || strata.preferredModelKey || '';
          sel.textContent = '';
          const models = Array.isArray(strata.models) ? strata.models : [];
          if (!models.length) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = strata.compatible ? '未发现模型配置 (.json)' : '请先在配对插件配置 Strata 根目录';
            sel.appendChild(opt);
          } else {
            for (const m of models) {
              const opt = document.createElement('option');
              opt.value = m.key;
              opt.textContent = m.label + (m.online ? (m.loaded ? ' · 已就绪' : ' · 加载中') : '');
              sel.appendChild(opt);
            }
            if (prevVal && models.some(m => m.key === prevVal)) sel.value = prevVal;
          }
        }
        const startBtn = $('alt-strata-start');
        const stopBtn = $('alt-strata-stop');
        if (startBtn) startBtn.disabled = strataBusy || !strata.compatible || !(strata.models?.length);
        if (stopBtn) stopBtn.disabled = strataBusy || !(strata.runningKeys?.length);
        const hint = $('alt-strata-hint');
        if (hint) {
          hint.innerHTML = strata.pairedPluginInstalled
            ? '独立配对插件「本地模型 (Strata)」已安装，通过共享配置跨插件联动；可在其侧栏调节 GGUF 上下文与采样滑块。'
            : '可选安装独立配对插件 <a href="https://github.com/sxczzl2008/agy-local-model" target="_blank" rel="noreferrer" style="color:var(--primary,#60a5fa);">agy-local-model</a> 管理 GGUF 参数与模型目录（本卡一键启停独立可用）。';
        }
      }

      async function saveAlterPatch(patch, targetMsgId = 'alt-wb-msg') {
        if (saving) return;
        saving = true;
        setMsg(targetMsgId, '正在应用…', false);
        try {
          const res = await postApi('/api/alter/config', patch, AbortSignal.timeout(5000));
          const data = await res.json();
          if (data?.config) renderAlterConfig(data.config);
          if (data?.translateStatus) renderTranslateStatus(data.translateStatus);
          setMsg(targetMsgId, '已即时生效（配置仅存本机）', false);
        } catch (err) {
          setMsg(targetMsgId, '保存失败: ' + (err?.message || err), true);
        } finally {
          saving = false;
        }
      }

      async function refreshStrata(force = false) {
        if (strataBusy) return;
        strataBusy = true;
        try {
          const res = await postApi('/api/alter/strata-status', { force }, AbortSignal.timeout(6000));
          const data = await res.json();
          if (data?.strata) renderStrata(data.strata);
        } catch (err) {
          setMsg('alt-tr-msg', '探测 Strata 状态失败: ' + (err?.message || err), true);
        } finally {
          strataBusy = false;
        }
      }

      async function runStrataAction(action) {
        if (strataBusy) return;
        strataBusy = true;
        const modelKey = $('alt-strata-model')?.value || '';
        setMsg('alt-tr-msg', action === 'start' ? '正在后台启动 Strata 并等待权重就绪（最多 90s）…' : '正在停止 Strata 并释放显存…', false);
        const startBtn = $('alt-strata-start');
        const stopBtn = $('alt-strata-stop');
        if (startBtn) startBtn.disabled = true;
        if (stopBtn) stopBtn.disabled = true;
        try {
          const res = await postApi('/api/alter/strata-action', { action, modelKey }, AbortSignal.timeout(95_000));
          const data = await res.json();
          if (data?.strata) renderStrata(data.strata);
          if (data?.translateStatus) renderTranslateStatus(data.translateStatus);
          setMsg('alt-tr-msg', data?.ok ? (data.notice || 'Strata 操作已完成') : ('操作失败: ' + (data?.error || '未知错误')), !data?.ok);
        } catch (err) {
          setMsg('alt-tr-msg', 'Strata 操作异常: ' + (err?.message || err), true);
        } finally {
          strataBusy = false;
          void refreshStrata(false);
        }
      }

      document.querySelectorAll('#alt-nav-seg [data-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const navMode = btn.dataset.nav;
          if (navMode) void saveAlterPatch({ navMode }, 'alt-wb-msg');
        });
      });

      const chkMap = [
        ['alt-perf', 'hostPerfEnabled', 'alt-wb-msg'],
        ['alt-reindex', 'styleReindexEnabled', 'alt-wb-msg'],
        ['alt-blur', 'pauseAnimOnBlur', 'alt-wb-msg'],
        ['alt-ctx', 'contextMenuEnabled', 'alt-wb-msg'],
        ['alt-fold', 'codeBlockFoldEnabled', 'alt-wb-msg'],
        ['alt-altnav', 'altTurnNavEnabled', 'alt-wb-msg'],
        ['alt-mid', 'middleAutoscrollEnabled', 'alt-wb-msg'],
        ['alt-floor', 'scrollFloorHealEnabled', 'alt-wb-msg'],
        ['alt-clip', 'overlayScrollbarClipEnabled', 'alt-wb-msg'],
        ['alt-tr-enabled', 'thinkingTranslateEnabled', 'alt-tr-msg'],
        ['alt-tr-agy3p-enabled', 'thinkingAgy3pEnabled', 'alt-tr-msg'],
        ['alt-tr-strata-autostart', 'thinkingStrataAutoStart', 'alt-tr-msg'],
      ];
      for (const [id, key, msgId] of chkMap) {
        $(id)?.addEventListener('change', (ev) => {
          void saveAlterPatch({ [key]: Boolean(ev.target.checked) }, msgId);
        });
      }

      $('alt-fold-lines')?.addEventListener('change', (ev) => {
        const val = Number(ev.target.value);
        if (Number.isFinite(val)) void saveAlterPatch({ codeFoldMinLines: val }, 'alt-wb-msg');
      });

      document.querySelectorAll('#alt-tr-mode-seg [data-tr-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const thinkingDisplayMode = btn.dataset.trMode;
          if (thinkingDisplayMode) void saveAlterPatch({ thinkingDisplayMode }, 'alt-tr-msg');
        });
      });

      document.querySelectorAll('#alt-tr-timing-seg [data-tr-timing]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const thinkingTranslateTiming = btn.dataset.trTiming;
          if (thinkingTranslateTiming) void saveAlterPatch({ thinkingTranslateTiming }, 'alt-tr-msg');
        });
      });

      $('alt-tr-agy3p-model')?.addEventListener('change', (ev) => {
        void saveAlterPatch({ thinkingAgy3pModel: String(ev.target.value || 'claude-sonnet-5-5-low') }, 'alt-tr-msg');
      });

      $('alt-strata-model')?.addEventListener('change', (ev) => {
        void saveAlterPatch({ thinkingStrataModelKey: String(ev.target.value || '') }, 'alt-tr-msg');
      });

      $('alt-tr-save')?.addEventListener('click', () => {
        const patch = {
          thinkingAgy3pEnabled: Boolean($('alt-tr-agy3p-enabled')?.checked),
          thinkingAgy3pModel: $('alt-tr-agy3p-model')?.value || 'claude-sonnet-5-5-low',
          thinkingOpenAiBaseUrl: $('alt-tr-oai-url')?.value || '',
          thinkingOpenAiModel: $('alt-tr-oai-model')?.value || 'gpt-4o-mini',
          thinkingGeminiCliModel: $('alt-tr-gcli-model')?.value || 'gemini-2.5-flash-lite',
          thinkingDebounceMs: Number($('alt-tr-debounce')?.value) || 450,
          thinkingStrataModelKey: $('alt-strata-model')?.value || '',
        };
        const newKey = ($('alt-tr-oai-key')?.value || '').trim();
        if (newKey) {
          patch.thinkingOpenAiApiKey = newKey;
          if ($('alt-tr-oai-key')) $('alt-tr-oai-key').value = '';
        }
        void saveAlterPatch(patch, 'alt-tr-msg');
      });

      $('alt-tr-clear-key')?.addEventListener('click', () => {
        if ($('alt-tr-oai-key')) $('alt-tr-oai-key').value = '';
        void saveAlterPatch({ clearOpenAiApiKey: true }, 'alt-tr-msg');
      });

      $('alt-tr-test')?.addEventListener('click', async () => {
        setMsg('alt-tr-msg', '正在按优先级测试 1.AGY 3P → 2.OpenAI → 3.Gemini CLI → 4.Strata → 5.Free …', false);
        try {
          const res = await postApi('/api/alter/translate-test', {}, AbortSignal.timeout(30_000));
          const data = await res.json();
          if (data?.status) renderTranslateStatus(data.status);
          if (data?.ok) {
            const pathStr = (data.trace || []).map(t => t.tier + ':' + t.status + (t.reason ? '(' + t.reason + ')' : '')).join(' → ');
            setMsg('alt-tr-msg', '✓ 命中 [' + data.engineLabel + '] (' + data.elapsedMs + 'ms)：' + data.translated + '\\n链路：' + pathStr, false);
          } else {
            setMsg('alt-tr-msg', '测试失败: ' + (data?.error || '未知错误'), true);
          }
        } catch (err) {
          setMsg('alt-tr-msg', '测试异常: ' + (err?.message || err), true);
        }
      });

      $('alt-tr-clear-cache')?.addEventListener('click', async () => {
        try {
          const res = await postApi('/api/alter/translate-cache-clear', {}, AbortSignal.timeout(5000));
          const data = await res.json();
          const cnt = $('alt-tr-cache-cnt');
          if (cnt) cnt.textContent = String(data?.cacheSize ?? 0);
          setMsg('alt-tr-msg', '已清空本地译文缓存', false);
        } catch (err) {
          setMsg('alt-tr-msg', '清空缓存失败: ' + (err?.message || err), true);
        }
      });

      $('alt-strata-start')?.addEventListener('click', () => void runStrataAction('start'));
      $('alt-strata-stop')?.addEventListener('click', () => void runStrataAction('stop'));
      $('alt-strata-refresh')?.addEventListener('click', () => void refreshStrata(true));

      window.__agyAlterSync = (cfg, translateStatus, strata) => {
        if (cfg && !saving) renderAlterConfig(cfg);
        if (translateStatus) renderTranslateStatus(translateStatus);
        if (strata && !strataBusy) renderStrata(strata);
        if (!strataLoadedOnce && !strataBusy) {
          strataLoadedOnce = true;
          void refreshStrata(false);
        }
      };
    })();
`;
