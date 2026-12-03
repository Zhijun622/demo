# 阶段 8.6 Phase 5 测试报告

测试日期：2026-12-03  
测试环境：Windows、Microsoft Edge headless、Node/Vite 生产构建、本地静态服务器。

## 1. 机器可读实验

- `vite-node scripts/stage86-phase5-evaluate.ts`：PASS。
- 指标矩阵：582 行；A0—A5 覆盖真实 Pose 缓存中的视频 × 指标组合。
- T0—T5：174 行。
- 事件候选追踪：56 行；两段开发标注视频的 TP/FP/FN 可由追踪记录重算，均与评价表一致。
- `stage84-metrics.mjs after`：PASS，25 个不同视频文件的 M01—M20 路由均实际执行，或保留解码拒绝原因。
- 独立同步参考：0，因此准确率、误差合格率和临床效度均为 **BLOCKED / NOT TESTED**。

## 2. 自动化与构建

| 命令 | 结果 |
|---|---|
| `npm.cmd ls --depth=0` | PASS；依赖树无缺失。MediaPipe Tasks Vision 1.2.3。 |
| `.\\node_modules\\.bin\\tsc.cmd --noEmit` | PASS。 |
| `.\\node_modules\\.bin\\vitest.cmd run --exclude ".npm-cache/**"` | PASS；32 个源码测试文件，332 项测试。 |
| `.\\node_modules\\.bin\\vitest.cmd run` | PASS；58 个文件、601 项测试，包含 `.npm-cache/site-deploy-*` 部署副本回归。 |
| `npm.cmd run build` | PASS；2,948 个模块，生产资源成功生成。 |

`package.json` 未配置独立 ESLint 脚本，因此没有虚构 lint 结果。

## 3. 真实视频与 Pose 缓存

- `python scripts/stage86-phase2-browser.py --phase5-weightgait`：首次运行对 9 段 WeightGait 官方样例完成实际 MediaPipe Full/V0 推理并生成缓存；最终复测 PASS，9 段缓存全部命中（0 次不必要的重复推理）。
- 原始 MP4 保留；因 Edge 不支持原编码，浏览器分析使用同源 VP8/WebM 副本。副本不作为独立样本。
- 9 段样例实际为 7 FPS。高关键点覆盖没有绕过周期、连续性与时间分辨率要求。
- `python scripts/video-tolerance-browser.py online`：PASS。明亮左右侧拍分别输出 127.06、127.27 步/分；`side-crop`、远景、正面、站立和绕障负样本在正式生产链路不输出步频。
- `python scripts/video-tolerance-browser.py offline`：PASS，结果与在线模式一致。
- 研究入口对 `side-crop` 输出 128.44 步/分 research_candidate；该候选没有替换生产算法。

## 4. 浏览器端到端回归

| 命令 | 结果 |
|---|---|
| `python scripts/stage86-phase4-browser.py` | PASS；源 PTS/帧导航、标记、撤销、导入导出、哈希校验、盲法/对照模式、object URL 释放均通过。没有伪造人工标签。 |
| `python scripts/stage83-demo-browser.py online` | PASS；M12 本地视频、两款游戏、前后测、统一报告、20 个指标和 7 个维度通过。 |
| `python scripts/stage83-demo-browser.py offline` | PASS；完全离线闭环同样通过。 |
| `python scripts/stage82-quality-browser.py online` | PASS；390/768/1920 布局、M01 双足、M13、M20 低采样拒绝/混合试次、安全中止、刷新和资源生命周期通过。 |
| `python scripts/stage82-quality-browser.py offline` | PASS；上述质量与生命周期流程离线通过。 |
| `python scripts/stage833-gait-browser.py online` | PASS；M01—M05 同视频复用、独立 V04、替换视频、不可变摘要、刷新恢复通过。 |
| `python scripts/stage833-gait-browser.py offline` | PASS；同一流程离线通过。 |

### 复测中发现并处理的问题

首次运行 `stage833-gait-browser.py online` 失败：脚本仍筛选旧协议字符串 `gait-auto.2`，生产记录实际使用 `gait-auto.3`，因此测试变量 `row3` 为空。确认本地记录真实存在且未丢失后，只更新测试脚本的协议筛选条件；未修改生产数据结构或测量断言。在线、离线复测均 PASS。

## 5. 回归结论

- 两款游戏：PASS。
- 前后测、历史记录与统一报告：PASS。
- 在线和完全离线运行：PASS。
- M01—M20 实际执行入口：PASS。
- 研究算法直接替换生产评分：未执行，符合阶段边界。
- 独立步态事件准确率、脑瘫儿童适用性、临床效度：BLOCKED；缺少独立人工事件标注和真实同步参照。
