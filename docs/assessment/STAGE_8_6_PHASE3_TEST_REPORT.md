# 阶段 8.6 Phase 3 测试报告

## 自动化检查

|检查|实际命令|结果|
|---|---|---|
|TypeScript|`.\node_modules\.bin\tsc.cmd --noEmit`|PASS，无类型错误|
|Phase 3 定向测试|`.\node_modules\.bin\vitest.cmd run src/features/motorAssessment/experiments/phase3.test.ts`|PASS，1 文件 / 19 测试|
|主源码测试|`.\node_modules\.bin\vitest.cmd run --dir src`|PASS，30 文件 / 308 测试|
|全量 Vitest|`.\node_modules\.bin\vitest.cmd run`|PASS，56 文件 / 577 测试|
|生产构建|`npm.cmd run build`|PASS，2948 模块，11.72 秒|
|差异格式|`git diff --check`|PASS；仅报告既有 LF/CRLF 提示|

全量 Vitest 同时扫描了当前源码与 `.npm-cache/site-deploy-46564e6` 中的部署镜像，因此 577 包含重复回归。另以 `--dir src` 独立实测当前主树为 308 项，其中本阶段新增 19 项；部署镜像贡献 269 项重复回归。两组均全部通过。

## 浏览器与真实模型链路

|检查|实际命令/方式|结果|
|---|---|---|
|补齐模型对照|`python scripts/stage86-phase2-browser.py --phase3-missing-models`|PASS；无头 Edge 实际运行 MediaPipe Lite/Heavy，各处理 side-walk 65 帧，均质量 C|
|生产 UI 步态复核|`python scripts/stage84-distance-browser.py stage85`|PASS；标记、实测距离、变更记录、保存和刷新恢复通过|
|阶段 8.5 算法回归|`.\node_modules\.bin\vite-node.cmd scripts/stage85-validation.mjs`|PASS；保留开发标注对照和无法测量结果|
|Phase 3 实验重算|`.\node_modules\.bin\vite-node.cmd scripts/stage86-phase3-evaluate.ts`|PASS；20 视频、35 消融、33 事件、30 节律、140 管线、30 模型/区间记录|

## 结果完整性

- A/B 适用样本：5 个；P6 的 M02 工程候选输出 4 个，观察到输出率 80.0%。
- C–F 负样本：15 个；P6 输出 0 个，观察到错误接受率 0.0%。
- M03 在没有实测距离时全部为空值，没有以像素距离冒充米。
- `side-walk.mp4` 仍因远景证据不足保留不可测，没有删除困难样本或填零。
- 10 个旧 IC 标记仍是单人开发标注；独立准确率、TO 准确率和临床效度均为 BLOCKED。

## 回归边界

新模块只被 Phase 3 测试与离线实验脚本引用，生产组件没有导入。阶段 0–7 的游戏、训练记录、音频、评估和报告测试均在全量 Vitest 中通过；生产构建和阶段 8.5 浏览器复核通过。
