# agy-capsule-alter

**简体中文** | [English](./README.en.md)

> **项目声明**：本仓库是基于开源项目 [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule)（MIT License）二次修改的**个人自用魔改版**，并非上游官方版本。  
> 上游原有的上下文占用、多模型配额、缓存状态、生成速度与用量统计等基础能力完整保留，原版说明请参阅 [上游仓库 README](https://github.com/Lumidarin/agy-capsule#readme)。

## 为什么做这个魔改版

原版 `agy-capsule` 已经把 Antigravity 输入框底栏的监控胶囊做得非常顺手，但在“**Google AI Ultra 订阅 + GCP Vertex AI 免费赠金（月度赠金 / 90 天试用赠金）混合切换**”的个人工作流下，还缺少线路切换、跨模式额度跟踪、账单对账与误扣卡防呆能力。

本自用版以**极低侵入**方式（仅对上游 3 个核心文件做少量挂钩，新增逻辑全部收拢在独立 `quota_pilot_*.mjs` 模块与 `hooks.json`）在底栏胶囊和侧边栏内补齐了整套赠金领航工作流，同时保留随时同步上游更新的能力。

## 相比原版的核心新增内容

### 1. 输入框底栏「赠金领航」胶囊与概览浮层
- 在原版配额胶囊右侧新增独立线路胶囊（`⚡ Ultra` / `✦ Vertex`），直观显示当前生效线路、赠金池剩余余额，以及 Ultra 进入 0–20% 低额度区间时的黄/红预警态。
- **悬停展开 / 点击固定**浮层卡片：
  - **跨模式 Ultra 实时监控**：即使桌面端已切入 GCP Vertex AI（ADC）模式，后台仍通过剥离 `AGY_ADC_AUTH` 的 `agy usage --json` 持续监测 Ultra 的 5h/周剩余与重置倒计时，并在回满后提醒回切。
  - **双赠金池燃尽进度**：分开跟踪每月刷新的优先赠金池与 90 天 GCP 试用赠金池，结合到期日自动计算建议日均燃尽速率；检测到非赠金净现金支出时立即亮红警。
  - **浮层内一键操作**：直接点击切换线路（支持可取消倒计时与立即切换）、开关「归零自动切 Vertex」、手动刷新额度与账单。

### 2. Windows 无黑框脱离式一键热切换（Ultra ↔ GCP Vertex AI）
- 不再需要手动开终端敲命令或挂着 PowerShell 窗口（避免关闭终端连带关掉 Antigravity）。
- 后端通过 `explorer.exe`（`Shell.Application` 隐藏会话）在独立桌面会话拉起纯 Node 重启器，静默优雅关闭并按目标环境变量（`AGY_ADC_AUTH=true` + 本机服务账号 JSON 或纯 Ultra 态）重新拉起 `Antigravity.exe`：
  - 全程零黑框闪窗、完全脱离进程树；
  - 重启时自动携带 `--remote-debugging-port=0 --remote-debugging-address=127.0.0.1` 确保底栏胶囊无缝重连；
  - 自动清理 `~/.gemini/config/config.json` 中残留的 `enableAdc: true`，防止切回 Ultra 时被配置锁死在 ADC 模式。

### 3. 纯 Node 直连 GCP BigQuery 账单对账与侧边栏体检
- 零额外第三方依赖：直接用 Node.js 内置 `node:crypto`（RS256 JWT）+ `fetch` 调用 BigQuery REST API（带 `X-Goog-User-Project`）查询 `gcp_billing_export_v1_*` 账单表的 `cost` 与 `UNNEST(credits)`，自动区分月度赠金与试用赠金抵扣额，并核验是否存在非赠金现金费用。
- 侧边栏新增「赠金领航」概览卡、本机配置表单与「一键环境体检」（同时核验 `Antigravity.exe`、`node.exe`、`agy` CLI、SA 凭据与 BigQuery 账单表连通性）。

### 4. 官方 `hooks.json` 防误扣卡拦截与归零接管
- **`PreInvocation` 防呆拦截**：处于 Vertex AI 赠金模式时，仅放行 Google 原生 Gemini 模型（`gemini-*`），**直接阻断 Claude / GPT 等第三方模型调用**（避免第三方模型不走 GCP 试用赠金而直接扣信用卡）；Ultra 模式进入低额度区提供去重预警。
- **`Stop` 归零自动接管**：开启自动切换且 Ultra 额度归零、任务到达安全空闲断点（`fullyIdle`）、且赠金高于安全垫时，自动发送系统通知并触发脱离式切换至 Vertex AI。

## 隐私与安全边界

- 仓库中**不包含任何个人 GCP 项目 ID、结算账号、服务账号路径、私钥或真实余额**。
- 所有个人配置仅保存在本机 `%USERPROFILE%\.gemini\config\agy-capsule\quota-pilot-config.json`，通过侧边栏「设置」页可视化填写。
- 仅修改外部插件目录与快捷方式回环调试参数（限 `127.0.0.1`），不改动 `Antigravity.exe` 或 `app.asar` 本体。

## 安装与跟随上游更新（Windows）

```powershell
# 1. 部署到 %USERPROFILE%\.gemini\config\plugins\agy-capsule-alter 并补齐快捷方式回环 CDP 参数
.\install-alter.bat

# 2. 日后跟随上游 Lumidarin/agy-capsule 更新：自动合并、跑全量测试并重新部署
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\sync-alter.ps1 -SyncUpstream
```

首次部署后：
1. 在 Antigravity 插件/自定义页面启用 `agy-capsule-alter` 及后台 Sidecar；
2. 退出 Antigravity 并通过桌面/开始菜单快捷方式重新打开一次激活回环 CDP 端口；
3. 在右侧 `赠金领航` 侧边栏 → **设置** 底部填入你自己的 GCP 项目 ID、BigQuery 数据集、服务账号 JSON 本机路径与赠金基线，点击 **保存并测试 BigQuery** 即可。

## 开源许可与致谢

- 本魔改版基于 [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) 构建，衷心感谢原作者及所有上游贡献者。
- 本仓库继续沿用原项目 [MIT License](./LICENSE)。
