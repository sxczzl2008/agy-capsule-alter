# agy-capsule-alter

**简体中文** | [English](./README.en.md) | [更新日志](./CHANGELOG.md)

> **项目声明**：本仓库是基于开源项目 [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule)（MIT License）二次修改的**个人自用魔改版**，并非上游官方版本。  
> 上游原有的上下文占用、多模型配额、缓存状态、生成速度与用量统计等基础能力完整保留，原版说明请参阅 [上游仓库 README](https://github.com/Lumidarin/agy-capsule#readme)。

## 为什么做这个魔改版

原版 `agy-capsule` 已经把 Antigravity 桌面端输入框底栏的监控胶囊做得非常顺手。本魔改版围绕**多线路额度统筹、Gemini API 密钥免重复粘贴、长会话交互提速与思考正文中文阅读**，以**极低侵入**方式（尽量把新增逻辑收拢在独立 `quota_pilot_*.mjs` / `alter_*.mjs` 模块与 `hooks.json`，不改动 `Antigravity.exe` 或 `app.asar` 本体）扩展了四大块能力，同时保留随时同步上游更新的能力。

---

## 相比原版的核心新增功能

### 1. 「赠金领航」底栏胶囊与三态无黑框一键切换（订阅方案 ↔ Vertex ↔ Gemini API）
- **动态识别实际订阅方案 + 未配置优雅折叠 + 解耦式 AI 引导**：每次启动与低频（6h TTL / 手动刷新）通过本机 `GetUserStatus` 自动确认当前登录账号的真实 Google AI 方案（**Free / Plus / Pro / Ultra 5x / Ultra 20x**），默认随档位动态派生月度开发者赠金额度（`$0 / $10 / $40 / $100`，支持手动覆盖）；未配置 GCP 时自动灰置并收起赠金进度条以节省界面空间，并在右侧「赠金领航 → 设置」的 GCP Vertex AI 条目下方提供默认折叠的极简说明与「一键复制 AI 引导提示词」按钮，把易过时的配置步骤解耦交给当前 AI 实时解答。四端严格按可用模式分色归类：
  - **🔵 蓝色（仅 L1 订阅可用）**：当前方案的 5h / 周额度；
  - **🟢 纯青色（仅 L2 Vertex 可用 · 优先燃尽）**：GCP 试用赠金池（按到期日独立核算建议日均与可配置临期预警，无试用池时自动隐藏）；
  - **🟢🟠 青→琥珀渐变（Vertex / API 通用 · 滚动有效）**：Google Developer Program 月度开发者滚存赠金池（单笔按发放日起默认 12 个月滚动有效，支持跨月累加、自定义额度/周期与最早批次到期日）；
  - **🟠 纯琥珀色（L3 Gemini API）**：自有预付余额池（独立监管）。
- **跨模式订阅额度实时监控**：即使桌面端运行在 GCP Vertex AI（ADC）或个人 Gemini API（BYOK）模式下，后台仍通过剥离 `AGY_ADC_AUTH` 的 `agy usage --json` 持续监测订阅 5h/周额度与重置倒计时，并在回满后提醒回切。
- **Windows 无黑框脱离式重启切换**：通过 `explorer.exe`（`Shell.Application` 隐藏会话）在独立桌面会话拉起纯 Node 重启器，全程零黑框闪窗、自动保留回环 CDP 参数（`--remote-debugging-port=0 --remote-debugging-address=127.0.0.1`）并清理 `config.json` 中残留的 `enableAdc: true`：
  - **切 `L1 Ultra 订阅`**：自动移除系统凭据 `antigravity.byok:gemini_api_key`，立即恢复 Ultra 5h/周额度与 Claude/GPT 模型目录（保险箱内的密钥原样保留）；
  - **切 `L2 GCP Vertex 赠金`**：自动移除系统 BYOK 凭据并以 `AGY_ADC_AUTH=true` + 服务账号 JSON 启动，优先消耗仅支持 Vertex 且临近到期的 GCP 试用赠金，保留月度滚存赠金作为跨通道备用；
  - **切 `L3 个人 Gemini API (BYOK)`**：重启前先从本机 DPAPI 保险箱解密校验（失败不关正在运行的 App），命令行**不传明文 Key**，自动写入 UTF-8 系统凭据 `antigravity.byok:gemini_api_key` 后拉起，彻底告别在官方设置里反复复制粘贴与删除。

### 2. 独立「Gemini API 密钥保险箱」面板（`/byok`，与思考中译彻底分离）
- 在右侧辅栏注册独立面板视图 **`Gemini API 密钥`**（路由 `/byok`），物理隔离于「赠金领航 → 设置」里的思考中译配置，绝不混放。
- **Windows DPAPI (`CurrentUser`) 加密托管**：支持保存多套命名 Google AI Studio API Key（新增、改名、设为默认、指纹去重、删除、一键导入系统已有密钥），页面 DOM 仅显示前后 4 位掩码，绝不回传明文或密文。
- **只读连通测通**：通过 `x-goog-api-key` 请求头调用官方只读 `models` 列表校验可用性（密钥不拼进 URL、不消耗推理额度）。
- **防误切提醒**：当 Ultra 或 Vertex 赠金尚有余量时，切入 L3 个人 Gemini API 前提供轻量二次确认防误烧。
- **第 4 池：自有预付余额独立监管（Mode A 严格守财）**：
  - 与免费试用赠金 / 月度滚存赠金完全分账，绝不混入免费赠金的日均燃尽目标，同时提供「免费赠金 + 自有预付 = 全盘总弹药」通盘视图；
  - **欠额自动充值 + 后台延迟防呆**：同时扣除「自动充值触发门槛」与「后台账单延迟缓冲」（吸收 BigQuery 数小时至 24h 官方出账盲区与预扣费差额），直观显示**防自动充值安全可花余量**，逼近门槛立刻亮橙/红警防误扣银行卡；三端界面同步展示 BigQuery 实测滞后时长、官方最新入账截止时间，并注明「刷新仅同步官方已出账数据」与充值 1 年效期口径；
  - **双轨核销不重记**：BigQuery 账单按服务拆分（Gemini API 预付支出与 Vertex AI 现金红警互不误伤），并在最新账单时间戳之后叠加本地 SQLite 精确 token 实时估算；支持随时一键「校准余额」或「+ 记一笔新充值（自动顺延 1 年有效期）」。

### 3. GCP BigQuery 账单对账与 `hooks.json` 防扣卡护栏
- **零依赖纯 Node BigQuery 对账**：用 Node 内置 `node:crypto`（RS256 JWT）+ `fetch` 直连 BigQuery REST API 查询 `gcp_billing_export_v1_*` 的 `cost` 与 `UNNEST(credits)`，自动隔离促销折扣（`DISCOUNT`）、跨月持续累计月度滚存池与试用池消耗、按到期日独立核算试用池建议日均燃尽速率，并在检测到非赠金净现金支出时触发红警。
- **`PreInvocation` 防呆拦截**：处于 L2 Vertex 赠金模式时仅放行 Google 原生 Gemini 模型（`gemini-*`），**硬拦截 Claude / GPT 等第三方模型**以防不走试用赠金而直接扣卡；Ultra 进入低额度区提供去重预警；BYOK 模式下自动静默不误报。
- **`Stop` 三阶归零自动接管**：可选开启归零自动切换，严格遵循 **`订阅池 → GCP Vertex AI → Gemini Developer API`** 优先级；仅在到达安全空闲断点（`fullyIdle`）且预付护栏安全时执行自动接管。

### 4. 工作台交互、宿主性能增强与 5 级思考正文实时中译
- **宿主性能与长会话增强（全独立开关，即时生效）**：离屏/流式动画休眠、大图异步解码、Tailwind 样式索引重排、长代码块吸顶头与手动折叠、4 模式提问导航（右侧时间轴 / 左侧大纲弹窗 / 双侧 / 关闭）、`Alt+↑/↓` 轮次跳转、Windows 中键平滑滚动、底部空洞修复，以及对话流右键菜单（`/btw`、`/plan`、思考中译开关，`Shift+右键` 直通原生）。
- **非破坏性思考正文实时中译（默认关闭）**：
  - 仅挂载在展开后的思考正文节点，不改写 React DOM、不触碰侧栏标题与工具步骤，自动保护代码块与 `file://#L` 跳链；支持 **纯中文 / 双语对照 / 仅原文** 3 种视图。
  - **省额度翻译时机档位**：默认 **`仅译已结束思考`**（跳过流式生成中的思维链，防止刚译出就自动折叠白烧额度）；侧栏设置可按需手动切换 **`强追流式思考`**。
  - **5 级自动降级翻译链**：`1. AGY 3P 闲置额度 (Claude Sonnet Low，强制剥离 ADC 绝不碰 Vertex 赠金)` → `2. OpenAI API（仅用于思考中译，与主对话 Gemini API 无关）` → `3. Gemini CLI` → `4. 本机 Strata` → `5. Free 机翻`，带熔断冷却与本地缓存。
- **跨插件联动独立本地模型管理器**：仅保留轻量 `alter_strata_bridge.mjs`，通过本机共享配置与独立配对插件 [sxczzl2008/agy-local-model](https://github.com/sxczzl2008/agy-local-model) 联动启停本机 Strata GGUF 模型与释放显存，零嵌套代码。

---

## 隐私、密钥隔离与禁止推送同步限制

本插件在**存储架构、部署脚本、单元测试与 Git 钩子**四层明确限制，确保已存入的个人 API 密钥与私密配置**绝不被同步、打包或推送到任何公开仓库**：

1. **物理目录隔离**：所有个人密钥与私密配置严格保存在插件与 Git 仓库之外的本机用户目录 `%USERPROFILE%\.gemini\config\agy-capsule\`：
   - `gemini-byok-vault.json`（个人 Gemini API 密钥，经 Windows DPAPI `CurrentUser` 加密）
   - `quota-pilot-config.json`（个人 GCP 项目 ID、结算账号、服务账号 JSON 路径与赠金基线）
   - `alter-workbench-config.json`（工作台开关与思考中译配置）
2. **`.gitignore` 与部署脚本硬排除**：`.gitignore` 与 `scripts/sync-alter.ps1` 的 `robocopy` 规则显式屏蔽所有 `gemini-byok-vault.json`、`quota-pilot-config.json`、`alter-workbench-config.json`、`.env`、`*.key`、`*.pem` 与凭据 JSON，禁止随更新或部署同步。
3. **自动隐私守卫单测（`test/privacy-guard.test.mjs`）**：每次运行全量测试与部署脚本都会自动执行 [scripts/check-privacy.mjs](./scripts/check-privacy.mjs)，扫描仓库中是否存在真实 API Key（`AIza...` / `sk-...`）、DPAPI 密文、私钥块或个人凭据文件，并校验所有默认存储路径均落在仓库目录之外。
4. **Git `pre-push` 推送拦截钩子**：运行一次 `.\scripts\install-git-hooks.ps1` 即可在本机 `.git/hooks/pre-push` 启用推送前自动扫描，拦截任何包含个人 API 密钥、DPAPI 保险箱或私密配置的提交推送到 GitHub。

---

## 安装、启用防泄露钩子与跟随上游更新（Windows）

```powershell
# 1. 运行隐私检查 + 全量单测并热部署到 %USERPROFILE%\.gemini\config\plugins\agy-capsule-alter
.\install-alter.bat

# 2. （推荐）安装本地 git pre-push 隐私拦截钩子，永久防止误推个人 API 密钥
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-git-hooks.ps1

# 3. 日后跟随上游 Lumidarin/agy-capsule 更新：自动合并、跑隐私检查与全量测试并重新部署
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\sync-alter.ps1 -SyncUpstream
```

首次部署后：
1. 在 Antigravity 插件/自定义页面启用 `agy-capsule-alter` 及后台 Sidecar；
2. 退出 Antigravity 并通过桌面/开始菜单快捷方式重新打开一次激活回环 CDP 端口；
3. 按需分别在对应面板填入你的本机配置：
   - **右侧 `赠金领航` → 设置**：填入 GCP 项目 ID、BigQuery 数据集、服务账号 JSON 本机路径与赠金基线；
   - **右侧独立面板 `Gemini API 密钥`（`/byok`）**：加密存入你的个人 Google AI Studio Key 并随时一键三态切换。

## 开源许可与致谢

- 本魔改版基于 [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) 构建，衷心感谢原作者及所有上游贡献者。
- 本仓库继续沿用原项目 [MIT License](./LICENSE)。
