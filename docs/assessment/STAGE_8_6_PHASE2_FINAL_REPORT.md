# 阶段 8.6 Phase 2 最终报告

日期：2026-12-02

## 1. 范围与最终结论

本阶段完成视频预处理、关键点质量修复、左右身份跟踪、局部有效片段和 E0—E7 分层实验。软件实现、真实公开视频实验、自动化测试与既有生产浏览器回归均完成，阶段实验交付结论为 **PASS**。

这一 PASS 只表示 Phase 2 工程实验完成，不表示新算法可投入生产，也不表示临床效度通过。实测没有发现可稳定替换现有生产链的组合：

- 预处理 V1—V4 没有同时改善标准组和压力组，继续使用 V0。
- Full 在五段共同样本的覆盖较好，但没有足够真值支持切换生产模型。
- K5 会改变甚至移除原有 M02 输出，未证明更准确。
- I1—I3 把约 46.5%—47.9% 帧判为身份不确定，自动输出归零。
- G1—G3 没有在身份不确定前提下恢复可信输出。
- M03 在无实测距离的 160 条 E 记录中全部保持无值。

生产默认保持 Lite、V0、原有身份疑点检查与人工复核闭环；没有进入 Phase 3。

## 2. 修改与新增

### 生产代码的最小兼容扩展

- `videoDecoder.ts`：`openVideo` 增加可选 `maxWidth`；未传参数时仍为 960 px，现有调用行为不变。
- `videoPoseAnalyzer.ts`：导出既有扫描函数为 `scanDecodedVideo`，`analyzeVideo` 仍走同一实现。
- `poseLandmarker.ts`：Phase 1 已增加可选实验模型 URL；默认仍是 Lite。

### 实验模块

- `experiments/keypointProcessing.ts`：K0—K5、原始/处理数据、flags、参数与修复区间。
- `experiments/identityTracking.ts`：I0—I3、成本、修正结果与不确定区间。
- `experiments/segmentRecovery.ts`：G0—G3、指标点连续段与 M03 距离保护。
- `experiments/phase2.test.ts`：9 项专项测试。

### 脚本与数据

- `scripts/stage86-phase2-browser.py`：真实 Edge/MediaPipe 预处理和全样本 Full V0 实验。
- `scripts/stage86-phase2-evaluate.ts`：修正诊断、K/I/G/E 矩阵、CSV/JSON 和 SVG。
- `scripts/stage84-distance-browser.py`：仅修正 Python 3.9 不支持 `ignore_cleanup_errors` 及 Edge Crashpad 短暂锁文件的测试脚本清理兼容性；测试断言未变。
- `STAGE_8_6_PHASE2_RESULTS.csv/json`：160 条 E 记录、160 条 K 扫描、30 条模型诊断及完整参数。
- `docs/figures/stage86-phase2-*.svg`：四种处理前后轨迹图。

## 3. 实验规模

|实验|实际运行|
|---|---:|
|Full V0—V4 同视频预处理|25 次|
|Lite/Heavy 对选中方案复核|10 次|
|Full V0 全部可解码公开视频|20 段，其中新增补跑 15 段|
|共同模型诊断|Lite/Full/Heavy × 5 段 = 15 组|
|K 参数扫描|160 组|
|E0—E7|20 段 × 8 = 160 组|

阶段 8.5 冻结清单有 25 个唯一内容哈希；其中 20 个可解码样本进入逐帧实验，5 个既有上传拒绝样本保持拒绝，不伪装成推理失败。

## 4. E0—E7 结果

|链|配置摘要|M02 有值|修复区间|不确定身份帧|人工复核负担计数|
|---|---|---:|---:|---:|---:|
|E0|Lite/K0/I0/G0|3/20|0|0|83|
|E1|Full/K0/I0/G0|2/20|0|0|73|
|E2|Full/K1/I0/G0|2/20|0|0|73|
|E3|Full/K2 100 ms/I0/G0|2/20|1574|0|72|
|E4|Full/K5 100 ms + 5 Hz 2阶/I0/G0|1/20|1574|0|44|
|E5|E4 + I1/G1|0/20|1574|3668|3672|
|E6|E4 + I2/G2|0/20|1574|3774|3777|
|E7|E4 + I3/G3|0/20|1574|3717|3719|

“负担计数”是候选事件加不确定帧的工程指标，不是人工分钟数。M02 输出均为现有 B 级节律技术估计或 C 级事件链上的节律读数，不等于精确首次接触序列。

## 5. 失败归因

160 条 E 记录中，127 条首先失败于任务/视角或移动方向不符合侧面直走协议，21 条失败于接触事件证据，12 条在启用 I1—I3 后首先失败于身份不确定。错误任务视频没有被预处理、滤波或局部分段误升级。

主要发现：

1. 检出率提高不等于指标可计算；必须继续看所需点与连续时长。
2. 低通滤波可以改变节律候选，缺事件真值时不能凭平滑度选参数。
3. 身份全局优化需要独立身份锚点；仅靠二维相邻链成本会过度不确定。
4. 局部分段只能保留真实连续段，不能修复错误视角、身份缺失或米制标定。

## 6. 测试结果

|检查|命令|结果|
|---|---|---|
|TypeScript|`.\node_modules\.bin\tsc.cmd --noEmit`|PASS，退出码 0|
|全量 Vitest|`.\node_modules\.bin\vitest.cmd run --exclude "**/.npm-cache/**"`|PASS，29 文件、289 项|
|生产构建|`npm.cmd run build`|PASS，2948 模块转换完成|
|预处理实验|`python -X utf8 scripts\stage86-phase2-browser.py`|PASS，35 次真实运行|
|全样本 Full V0|同脚本 `--all-full`|PASS，20 个可解码视频，补跑 15 个|
|K/I/G/E 汇总|`.\node_modules\.bin\vite-node.cmd scripts\stage86-phase2-evaluate.ts`|PASS，160 K + 160 E|
|资源清理|同脚本 `--cleanup-smoke`|PASS，source/model/object URL 均释放|
|阶段 8.5 浏览器闭环|`python -X utf8 scripts\stage84-distance-browser.py stage85`|PASS，视频导入、逐帧事件、距离重算、保存及刷新恢复|
|差异格式|`git diff --check`|PASS，仅现有 Windows 行尾提示|

第一次执行旧阶段 8.5 脚本时，所有业务断言完成后因 Python 3.9 不支持原清理参数且 Edge Crashpad 文件短暂锁定而退出 1。只修复清理兼容性后原断言不变，复跑退出 0；失败信息未隐藏。

## 7. 验收状态

|项目|状态|
|---|---|
|Phase 1 诊断修正|PASS|
|V0—V4 真实视频预处理对照|PASS|
|K0—K5 实现与参数扫描|PASS|
|I0—I3 实现与失败证据|PASS|
|G0—G3 连续段与距离保护|PASS|
|E0—E7 全量分层实验|PASS|
|阶段 0—8.5 软件回归|PASS|
|切换生产模型或启用预处理|FAIL：证据不足且存在退化|
|启用插值/滤波|FAIL：会改变输出，准确率未验证|
|启用自动身份修正|FAIL：不确定比例过高|
|独立事件与身份准确率|BLOCKED|
|真实儿童/脑瘫人群泛化|NOT TESTED|
|临床效度|NOT TESTED|

## 8. 后续进入 Phase 3 前的必要条件

按受试者隔离开发集与盲测集；两名独立标注者逐帧标记首次接触、侧别、缺失与争议区间，并由第三人裁定。同步足底压力或接触开关建立事件真值，用地面标定和实测端点建立米制参照。没有这些条件时，只能继续报告覆盖、拒绝率和人工复核负担，不能声称关键点、事件或临床准确率提高。

