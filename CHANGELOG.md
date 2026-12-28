# 更新日志（Changelog）

本文件记录个人魔改分支 `agy-capsule-alter` 相对于上游 [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) 的版本变更。版本号沿用 `v<上游版本>-alter.<迭代号>` 规则。

---

## v1.10.2-alter.3（2026-12-29）

基于上游 `Lumidarin/agy-capsule` `v1.10.2`。

### 展示语义与浅色主题可读性修复
- **移除月度滚存池主余额后的 `/ $40` 分母**：月度开发者赠金为跨月滚动累积余额（可叠加超过单笔月度额度），浮窗与侧边栏主数值改为仅显示当前实余（如 `$18.63`，与自有预付余额展示口径一致），并将单笔发放额以 `每月 +$40` 放进下方副说明中，避免把单笔发放额误当总额上限。
- **修复浅色主题下浮窗青色标签与开关文字发白偏浅的问题**：移除 `.dk-pilot-pop` 上错误写死的 `color-scheme: dark`，恢复跟随宿主浅色/深色主题继承，确保浅色主题下「仅 Vertex · 优先燃尽」「Vertex / API」与「归零自动切: 开」正确渲染高对比度深青色 `#0f766e`，并补充 CSS 回归单测；递增 `PANEL_VERSION` 至 `199`。

---

## v1.10.2-alter.2（2026-12-29）

基于上游 `Lumidarin/agy-capsule` `v1.10.2`。

### 动态赠金生命周期模型（告别自然月底清零误判）
- **修正 Google Developer Program 月度开发者赠金为滚动有效期模型**：不再按自然月底清零重置，也不再弹出“距月底仅剩 X 天”的催办黄条与系统通知；支持按用户自定义单笔额度（如 `$10` / `$40` / `$100`）、滚动有效期（默认 `12` 个月，可配 `1–36` 月）、最早批次发放日/到期日或多批次 `monthlyGrants` 数组动态计算临期天数。
- **试用赠金池置顶为 #1 优先燃尽目标**：浮窗与侧边栏均将「试用赠金池（仅 Vertex · 优先燃尽）」排在月度滚存池之前，独立按试用期到期日核算 `trialDailyTargetUsd`（默认关闭 `includeFutureMonthlyInTarget`，避免将后续月度赠金混入试用池日均压力），并提供可配置的 `trialUrgencyDays` / `monthlyUrgencyDays` 临期提醒阈值（默认 `14` 天）；无试用池（额度与余量均为 `0`）的用户自动隐藏试用卡并退回月度池展示。
- **修复 BigQuery 跨月核销与折扣串账 Bug**：移除月度池的 `invMonth === currentMonth` 过滤与 `LIMIT 60` 截断，跨自然月持续扣减不丢账；`classifyCreditPool` 优先将 `type = DISCOUNT`（如限时 5 折促销）归入独立 `discount` 类别，不再污染试用赠金池消耗统计。

### 三阶通道优先级与安全自动回退（Ultra → Vertex AI → Gemini API）
- **升级 `Stop` 钩子归零自动切链路**：订阅额度归零且到达安全空闲断点时，严格按 **`订阅池 → GCP Vertex AI → Gemini Developer API (BYOK)`** 顺序接管；仅在 Vertex 不可用或受限、订阅未恢复、`autoFallbackToByok` 开启且自有预付余额护栏安全（未触及自动充值警戒线与低余额预警）时才允许回退 L3 Gemini API。
- **统一全界面通道建议顺序与深浅主题对比度**：将 `≤15%` 紧急提示统一为「优先切至 GCP Vertex AI 赠金（次选 Gemini API 或其他模式）」，补齐深色浮窗标签对比度并修复试用余额归零时的旧 BYOK 确认残留；侧边栏设置新增月度/试用池额度、临期阈值、滚存月数与回退开关，递增 `PANEL_VERSION` 至 `198`。
- **三条风控护栏完整保留**：Vertex 模式 `blockThirdPartyInVertex` 第三方模型硬拦截、`totalRemainingUsd` 外部账本护栏兼容口径，以及 Pool 4 自有预付余额 `$10` 门槛 + `$5` 缓冲保护线零破坏。

---

## v1.10.2-alter.1（2026-12-26）

基于上游 `Lumidarin/agy-capsule` `v1.10.2`。

### 界面与可读性修复
- **修复浅色主题下底栏「赠金领航」浮层警告文字看不清的问题**：预警提示条（`.dk-pilot-alert[data-level="warn"]`）原写死深色主题用的亮黄文字 `#fde047`，在白/浅黄底上对比度极低；现已为 `.dk-pilot-pop` 绑定跟随宿主 `.light`/`.dark` 与自定义面板背景 `data-panel-contrast` 的 `color-scheme`，统一改用 `light-dark(...)` 双主题高对比度配色：
  - 黄色预警条：浅色 `#92400e`（深琥珀棕字 + 浅琥珀底）/ 深色 `#fde047`
  - 红色告警条与调度紧急提示：浅色 `#b91c1c` / 深色 `#fca5a5`
  - 底部状态提示与报错文案：浅色 `#1d4ed8` / `#b91c1c`，深色 `#93c5fd` / `#fca5a5`
  - 「归零自动切: 开」开关按钮：浅色 `#0f766e` / 深色 `#2dd4bf`
- 新增 `QUOTA_PILOT_CSS` 对比度回归单测（`test/quota-pilot.test.mjs`），防止再次引入仅适配深色底的硬编码浅色文字。

### 双边额度分流策略与 15% 紧急红警
- **升级 Antigravity 与 Codex 双边调度建议引擎**（`quota_pilot_codex.mjs`）：
  - 引入反重力三道红线（均覆盖 `5h` 与 `周` 额度）：**≤15% 紧急线**、**≤45% 保底线**、**≥75% 富裕线**；Codex 采用 **0% 底线**。
  - 结合双方周重置倒计时对比可施工日均速率（`%/天`），动态给出优先派 Codex 或侧重反重力直接重工程施工的建议。
- **≤15% 紧急态多端高亮提示**：当 Gemini `5h` 或周额度跌至 `≤15%` 时，底栏原生配额浮层（仅 Gemini 分组，不影响 Claude/GPT）、赠金领航浮层与侧栏订阅卡片同步呈现浅红告警底色及「切换至 API 或其他模式」提示；侧栏订阅卡片同步展示 `5h` 与周重置倒计时。

### 自 `v1.8.0-alter.4` 以来的累计更新
- **同步上游 `v1.10.1` / `v1.10.2`**：合并壁纸弹窗豁免、启动面板窄卡适配等上游修复，并默认关闭底栏更新胶囊（`showUpdateCapsule: false`）以节省底栏空间。
- **Codex 实时额度胶囊（CDX）**：新增无 PII、零黑框闪窗的 `quota_pilot_codex.mjs` 探测模块，优先复用监工缓存并支持 `codex app-server` 单次查询，兼容单周（如 `prolite`）与 `5h + 周` 双窗口账户，在底栏胶囊、浮层与侧栏展示实时额度、Credits 与重置券。
- **Windows 体验与性能优化**：
  - 禁用 `agy CLI` 自动更新检查并在 Ultra 缓存有效时跳过空闲轮询，消除后台黑框闪窗。
  - 消除 `ssh_cdp_bridge` 与 `ls_watchdog` 稳态下的 PowerShell + WMI 冷启动开销。
  - 修复已完成思考标签在永久微光 span 下未被识别为已结束的问题。

---

## v1.8.0-alter.4（2026-12-10）
- 新增第 4 池：自有预付余额独立监管（Mode A 守财护栏），含自动充值门槛与后台出账延迟缓冲防呆。
- 通过 `GetUserStatus` 动态识别真实 Google AI 订阅档位（Free / Plus / Pro / Ultra），四端按可用线路严格分色归类。

## v1.8.0-alter.3（2026-12-10）
- 新增独立「Gemini API 密钥保险箱」辅栏面板（`/byok`），采用 Windows DPAPI 本地加密托管，实现 `订阅 ↔ Vertex ↔ Gemini API` 无黑框三态切换。
- 新增 5 级自动降级非破坏性思考正文实时中译（默认仅译已结束思考），支持 `AGY 3P` 持久化 worker 与 `agy-local-model` 跨插件联动。
- 落地 4 层防泄露机制（仓库外目录隔离、`.gitignore`/`robocopy` 硬排除、隐私守卫单测、`pre-push` 拦截钩子）。

## v1.8.0-alter.2（2026-12-10）
- 新增 MIT Clean-room 宿主性能优化（`hostPerf`）、Tailwind 样式索引重排、对话流右键菜单及可独立开关的工作台增强（长代码块折叠、4 模式提问导航等）。

## v1.8.0-alter.1（2026-12-10）
- 初始化 `agy-capsule-alter` 魔改版：底栏「赠金领航」胶囊、脱离式无黑框 Vertex 切换器、零依赖 Node BigQuery 账单对账与 `hooks.json` 防扣卡护栏。
