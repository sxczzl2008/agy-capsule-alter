# agy-capsule-alter · 赠金领航魔改版

基于 MIT 开源项目 [Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule) 的低侵入魔改分支，保留上游全部输入框底栏上下文 / 配额 / 缓存 / 速度 / 热力图监控，并新增 **Google AI Ultra ↔ GCP Vertex AI（ADC）无黑框一键切换**、**BigQuery 双赠金池对账与燃尽规划**、以及 **Vertex 模式防误点 Claude/GPT 扣卡硬拦截**。

## 新增特性

1. **输入框底栏「赠金领航」胶囊按钮**
   - 紧邻原配额胶囊，实时展示当前生效线路（`Ultra` / `Vertex`）与双赠金池余额；Ultra 剩余进入 0–20% 区间自动变黄/变红预警。
   - 悬停展开 / 点击固定浮层概览：跨模式实时显示 Ultra 5h/周额度与重置倒计时（即使处于 Vertex 模式也通过剥离 `AGY_ADC_AUTH` 的 `agy usage --json` 持续监测回满）、每月 `$40` 优先池与 90 天 `$300` 赠金池剩余及日均燃尽目标、BigQuery 对账状态与现金账单红警。
   - 浮层底部支持 **一键切至 Vertex 赠金 / 一键切回 Ultra**（可取消倒计时，支持立即切换）与 **归零自动切 Vertex** 开关。
2. **Windows 无黑框彻底脱离式切换**
   - 通过 `explorer.exe`（`Shell.Application` 隐藏模式）在独立用户会话拉起纯 Node 重启器，不弹任何 CMD/PowerShell 窗口、不挂终端进程树（绝不连坐关闭 Antigravity），并在重启 `Antigravity.exe` 时自动保留 `--remote-debugging-port=0 --remote-debugging-address=127.0.0.1` 确保胶囊无缝恢复。
   - 自动将 `~/.gemini/config/config.json` 中残留的 `enableAdc: true` 复位为 `false`，完全靠进程环境变量控制线路。
3. **官方 `hooks.json` 防呆与自动化**
   - **`PreInvocation`**：处于 Vertex AI 模式时自动识别并放行 Google 原生 Gemini 模型（`gemini-*`），**直接拦截 Claude / GPT 等第三方模型**防止不走 `$300` 赠金而扣信用卡；Ultra 模式进入低额度区提供去重预警。
   - **`Stop`**：Ultra 归零且处于安全空闲断点（`fullyIdle`）并开启自动接管、且赠金高于安全垫时，自动触发无黑框切入 Vertex AI。
4. **隐私安全与零冲突上游同步**
   - 全部个人 GCP 项目 ID、结算账号、服务账号 JSON 路径与期初余额基线仅保存在本机 `%USERPROFILE%\.gemini\config\agy-capsule\quota-pilot-config.json`（通过侧边栏「设置」页可视化填写与测试），**绝不写入仓库源码**。
   - 98% 新增逻辑封装在独立 `quota_pilot_*.mjs` 文件中，对上游核心文件改动极小。

## 安装与跟随上游更新

```powershell
# 首次安装 / 本地改完重新部署到 ~/.gemini/config/plugins/agy-capsule-alter
.\install-alter.bat

# 一键拉取上游 Lumidarin/agy-capsule 最新适配、跑全量测试并重新部署
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\sync-alter.ps1 -SyncUpstream
```

首次安装后，请在 Antigravity 的 **插件 / Customizations** 页面启用 `agy-capsule-alter`，然后在右侧 `赠金领航` 侧边栏 → **设置** 底部填入你自己的 GCP 项目 ID、BigQuery 数据集、服务账号 JSON 路径及期初余额基线，点击 **保存并测试 BigQuery** 即可。

## 开源许可与致谢

- 上游原项目：[Lumidarin/agy-capsule](https://github.com/Lumidarin/agy-capsule)（MIT License）。
- 本分支同样遵循 [MIT License](./LICENSE)。
