// Sidebar settings section for Alter Workbench & Performance enhancements.
// Mounted in sidebar_ui.mjs with minimal diff; zero extra setInterval timers.

export const ALTER_SIDEBAR_CSS = `
    .alt-card { margin-top: 0; padding: 10px 12px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.28)) 85%, transparent); background: color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent); }
    .alt-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
    .alt-label { font-size: 12px; font-weight: 600; color: var(--foreground, #ebebeb); }
    .alt-hint { font-size: 11px; color: var(--muted-foreground, #8e8e93); margin-bottom: 8px; }
    .alt-seg { display: inline-flex; flex-wrap: wrap; gap: 4px; }
    .alt-seg-btn { border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.34)) 90%, transparent); border-radius: 6px; padding: 3px 9px; font: inherit; font-size: 11.5px; cursor: pointer; background: transparent; color: var(--muted-foreground, #a1a1aa); }
    .alt-seg-btn:hover { color: var(--foreground, #ebebeb); background: color-mix(in srgb, var(--foreground, #ebebeb) 7%, transparent); }
    .alt-seg-btn[aria-pressed="true"] { color: #fff; background: #2563eb; border-color: #2563eb; }
    .alt-checks { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 7px 12px; margin: 6px 0; font-size: 12px; }
    .alt-checks label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
    .alt-inline { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 6px; font-size: 12px; }
    .alt-inline input[type="number"] { width: 64px; padding: 3px 6px; border-radius: 5px; font: inherit; font-size: 12px; background: color-mix(in srgb, var(--foreground, #ebebeb) 5%, var(--background, #141414)); color: var(--foreground, #ebebeb); border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,0.34)) 90%, transparent); }
    .alt-msg { margin-top: 6px; font-size: 11.5px; color: var(--muted-foreground, #8e8e93); min-height: 16px; }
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
        <label><input id="alt-ctx" type="checkbox" /> 对话流右键菜单（/btw、/plan、/compact，Shift+右键原生）</label>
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
`;

export const ALTER_SIDEBAR_SCRIPT = `
    (function initAlterSidebar() {
      const $ = (id) => document.getElementById(id);
      let currentCfg = null;
      let saving = false;

      function renderAlterConfig(cfg) {
        if (!cfg || typeof cfg !== 'object') return;
        currentCfg = cfg;
        const setChk = (id, v) => { const el = $(id); if (el) el.checked = Boolean(v); };
        setChk('alt-perf', cfg.hostPerfEnabled);
        setChk('alt-reindex', cfg.styleReindexEnabled);
        setChk('alt-blur', cfg.pauseAnimOnBlur);
        setChk('alt-ctx', cfg.contextMenuEnabled);
        setChk('alt-fold', cfg.codeBlockFoldEnabled);
        setChk('alt-altnav', cfg.altTurnNavEnabled);
        setChk('alt-mid', cfg.middleAutoscrollEnabled);
        setChk('alt-floor', cfg.scrollFloorHealEnabled);
        setChk('alt-clip', cfg.overlayScrollbarClipEnabled);
        const linesEl = $('alt-fold-lines');
        if (linesEl && document.activeElement !== linesEl) {
          linesEl.value = String(cfg.codeFoldMinLines ?? 48);
        }
        const nav = cfg.navMode || 'timeline';
        document.querySelectorAll('#alt-nav-seg [data-nav]').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.dataset.nav === nav));
        });
      }

      async function saveAlterPatch(patch) {
        if (saving) return;
        saving = true;
        const msg = $('alt-wb-msg');
        if (msg) { msg.dataset.err = 'false'; msg.textContent = '正在应用…'; }
        try {
          const res = await postApi('/api/alter/config', patch, AbortSignal.timeout(5000));
          const data = await res.json();
          if (data?.config) renderAlterConfig(data.config);
          if (msg) msg.textContent = '已即时生效（配置仅存本机）';
        } catch (err) {
          if (msg) { msg.dataset.err = 'true'; msg.textContent = '保存失败: ' + (err?.message || err); }
        } finally {
          saving = false;
        }
      }

      document.querySelectorAll('#alt-nav-seg [data-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const navMode = btn.dataset.nav;
          if (!navMode) return;
          void saveAlterPatch({ navMode });
        });
      });

      const chkMap = [
        ['alt-perf', 'hostPerfEnabled'],
        ['alt-reindex', 'styleReindexEnabled'],
        ['alt-blur', 'pauseAnimOnBlur'],
        ['alt-ctx', 'contextMenuEnabled'],
        ['alt-fold', 'codeBlockFoldEnabled'],
        ['alt-altnav', 'altTurnNavEnabled'],
        ['alt-mid', 'middleAutoscrollEnabled'],
        ['alt-floor', 'scrollFloorHealEnabled'],
        ['alt-clip', 'overlayScrollbarClipEnabled'],
      ];
      for (const [id, key] of chkMap) {
        $(id)?.addEventListener('change', (ev) => {
          void saveAlterPatch({ [key]: Boolean(ev.target.checked) });
        });
      }

      $('alt-fold-lines')?.addEventListener('change', (ev) => {
        const val = Number(ev.target.value);
        if (Number.isFinite(val)) void saveAlterPatch({ codeFoldMinLines: val });
      });

      window.__agyAlterSync = (cfg) => {
        if (cfg && !saving) renderAlterConfig(cfg);
      };
    })();
`;
