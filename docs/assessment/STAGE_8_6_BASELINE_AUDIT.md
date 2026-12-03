# 阶段 8.6 Phase 0 现状审计

审计日期：2026-12-02

## 1. 范围与结论

本报告冻结阶段 8.6 实验开始前的生产链路。审计覆盖 MediaPipe 依赖与模型、视频解码、源时间戳、关键点保存、左右下肢身份和 M02—M05 计算。现有阶段 0—8.5 的业务逻辑未被重写，生产默认模型仍为 Lite。

Phase 0 审计结论为 **PASS**。这表示现状已经被代码和运行证据完整记录，不表示现有步态事件算法已经获得准确率或临床效度验证。

## 2. 审计依据

- `PROJECT_SPEC.md`
- `CODEX_BUILD_GUIDE.md`
- `docs/assessment/MOTOR_ASSESSMENT_ARCHITECTURE_V1.md`
- `docs/assessment/MOTOR_METRIC_DICTIONARY_V1.md`
- `docs/assessment/STAGE_8_2_VIDEO_UPLOAD_SPEC.md`
- `docs/assessment/STAGE_8_3_DEMO_IMPLEMENTATION.md`
- `docs/assessment/STAGE_8_3_BASELINE_AUDIT.md`
- `docs/assessment/STAGE85_RESULTS.json`
- `docs/assessment/STAGE85_VALIDATION_REPORT.md`
- `docs/assessment/STAGE85_TEST_REPORT.md`
- 当前源码、依赖锁文件和本地模型文件

工作区在本阶段开始前包含尚未提交的阶段 8.4/8.5 修改和报告。本阶段保留这些内容，没有重置或覆盖。

## 3. MediaPipe 与模型

| 检查项 | 当前事实 | 代码或运行证据 | 结果 |
|---|---|---|---|
| Tasks Vision 版本 | `@mediapipe/tasks-vision@1.2.3` | `package-lock.json:800-804`，`npm.cmd ls @mediapipe/tasks-vision --depth=0` | PASS |
| 生产模型 | `public/models/pose_landmarker_lite.task` | `src/services/pose/poseLandmarker.ts:10` 的默认地址 | PASS |
| Lite 文件 | 5,777,746 B，官方固定资源 `/float16/1/` 的同尺寸文件 | 本地文件检查；Google 固定资源返回 `Last-Modified: 2023-04-27` | PASS |
| Bundle 内容 | `pose_detector.tflite` 与 `pose_landmarks_detector.tflite` | `tar -tf public/models/pose_landmarker_lite.task` | PASS |
| 模型语义版本 | `.task` 内未发现可供应用读取的独立语义版本。可核实的是官方固定路径版本 `1`、文件大小和上游修改时间 | 模型包检查与官方资源响应头 | PARTIAL |
| Delegate | 先请求 GPU，初始化失败再尝试 CPU | `src/services/pose/poseLandmarker.ts:15-29` | PASS |
| 实际 Delegate | 本轮 Edge 基准三模型均为 GPU | Phase 1 原始 JSON 与 CSV | PASS |
| `runningMode` | `VIDEO` | `src/services/pose/poseLandmarker.ts:17` | PASS |
| 检测阈值 | detection 0.5，presence 0.5，tracking 0.5 | `src/services/pose/poseLandmarker.ts:18` | PASS |
| 姿态数量 | 工厂默认 1；离线上传分析显式使用 2，并只取 `people[0]` 进入现有测量链 | `poseLandmarker.ts:3`，`videoPoseAnalyzer.ts:17,75` | PASS |

Google 官方 Pose Landmarker 文档列出 Lite、Full、Heavy 三种 float16 bundle，均为 224×224 检测器加 256×256 landmark 模型，并输出 33 点。[官方 Pose Landmarker 文档](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)

阶段 8.6 Phase 1 使用的 Full 与 Heavy 来自以下 Google 固定版本资源。没有用同名占位文件或模拟输出。

- `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`
- `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task`

两者均已由 Tasks Vision 1.2.3 在实际 Edge VIDEO 推理中成功初始化并处理完整样本，兼容性得到本机运行确认。

## 4. 视频解码与时间轴

主路径使用 `mediabunny@1.49.0` 的 `Input`、`CanvasSink` 和浏览器 WebCodecs 解码。输出宽度上限为 960 像素，按原宽高比缩放，`poolSize` 为 1。元数据记录源宽高、容器帧数、平均包率、首 PTS 和时长。

当 WebCodecs 主路径不可用时，兼容路径使用浏览器 `<video>` 和 `requestVideoFrameCallback`，按 `mediaTime` 取得播放时间轴，并以 0.25 倍速降低漏取展示帧的风险。浏览器不支持可靠帧回调时拒绝继续。

时间轴处理如下。

1. WebCodecs 帧保存 `sample.timestamp` 与 `sample.duration`。
2. 兼容路径保存 `VideoFrameCallbackMetadata.mediaTime`。
3. 完整扫描拒绝非有限、重复或倒退 PTS，并累加 `rejectedTimestamps`。
4. MediaPipe VIDEO 时间戳使用 `(sourceTimestamp - firstTime) × 1000`，因此从零开始且严格递增。
5. `AnalyzedFrame.time` 继续保存原源 PTS，事件和测量使用源 PTS，不使用推理完成时刻。
6. 每帧另存 `startedAt` 与 `completedAt`，仅用于性能诊断。

代码证据位于 `videoDecoder.ts:139-177` 与 `videoPoseAnalyzer.ts:62-78`。

## 5. 33 点保存与处理

MediaPipe 的索引顺序未重排。生产离线分析对第一人的结果逐点保存 `x`、`y`、`visibility` 和可用时的 `presence`。无人体时保存空点列；非有限点保存 `null`，不会以零填充。

当前生产 `CameraLandmark` 类型和 `AnalyzedFrame.points` 不保存 `z`，也不保存 `worldLandmarks`。因此 M02—M05 的现有实现是二维图像坐标与源 PTS 算法，不是三维步态分析。Phase 1 实验原始 JSON 另外保存了三模型的归一化 33 点和 world 33 点，用于模型基准，但没有写入业务 LocalStorage。

这一差异是基线事实，不在 P0–P1 中修改生产数据结构。

## 6. 左右下肢身份逻辑

`src/features/motorAssessment/catalog/footIdentity.ts` 使用以下规则。

- 分别取左、右髋为局部原点。
- 每侧链包含膝、踝、跟、足尖。
- 在骨盆相对像素空间比较相邻帧的同侧连续成本和交叉分配成本。
- 时间间隔必须大于 0 且不超过 85 ms。
- 人体缺失、多人、切镜、关键点不完整或投影过小都会返回不能确认的原因。
- 交叉分配明显更低时返回“`双侧运动链疑似交换`”。
- 同侧位移过大时返回“`同侧运动链跳变`”。
- 代码只标记 `UNKNOWN`，不会自动交换或覆盖原始点。

自动落脚事件在 `gaitDetection.ts:115-125` 调用该检查。存在身份疑点时整段降为 C 级并要求逐帧复核。该逻辑是工程疑点检测器，没有人工真值时不能把其输出当作已确认的身份交换。

## 7. M02—M05 当前实际链路

### M02 步频

正式事件路径使用连续交替的首次接触序列，公式为 `60 × (N−1) / (t_N−t_1)`。自动严格路径要求实际采样率至少 20 FPS、双侧下肢链全覆盖、无超过 85 ms 的时间中断、可核实的侧向直线前进、摆动后足部接近参考地面并减速、事件间隔合理及左右交替。

当精确接触不能成立但双足分合曲线存在可复核周期时，系统保留 B 级“节律估计”。这条路径不能当作精确落脚时间。人工复核路径可直接保存确认后的左右首次接触。

### M03 平均步长

当前实现对确认的 `N−1` 个步间隔使用 `实测首末事件距离 / (N−1)`。没有大于零的实测距离时拒绝出值。它没有用 `worldLandmarks` 或人体尺寸冒充米制标尺。

指标字典要求未来以实测地面标志建立二维地面映射。当前阶段 8.5 的“首末有效落脚间实测距离”是人工辅助闭环，尚未实现完整地面单应映射，因此 M03 仍属于人工辅助工程测量，不是自动米制步长。

### M04 步时变异系数

对连续交替事件产生的步时间隔计算样本标准差，再除以均值并乘 100%。至少需要三个落脚事件，即两个间隔。短段样本可以出工程值，但不足以证明临床稳定性。

### M05 左右步时不对称指数

按“下一次落地所属侧”分组步时间隔，计算 `200 × |mean_left − mean_right| / (mean_left + mean_right)`。两侧都必须有可用间隔。任一侧缺失、相邻同侧重复或身份不可靠时拒绝出值。

## 8. 既有质量边界

- 低 visibility/presence、关键点缺失、多人、无人、切镜和时间中断不会被填成正常数据。
- M03 缺少实测距离时无值。
- M04 连续间隔不足时无值。
- M05 缺任一侧时无值。
- 自动候选、B 级节律估计、人工确认事件与最终数值分开保存。
- 原始视频、完整关键点序列不写入业务历史记录。本轮原始 JSON 只存在 `.npm-cache` 实验目录。
- 阶段 8.5 已明确公开样本缺少独立双标注和物理参照，临床效度仍为 NOT TESTED。

## 9. Phase 0 验收表

| 项目 | 结果 | 说明 |
|---|---|---|
| 依赖和模型确认 | PASS | Tasks Vision 1.2.3，生产默认 Lite |
| 模型文件版本可追溯性 | PARTIAL | 固定官方路径和文件信息可追溯，bundle 无独立可读语义版本 |
| Delegate 与阈值 | PASS | GPU 优先、CPU 回退，VIDEO，三阈值 0.5 |
| 解码与源 PTS | PASS | WebCodecs/CanvasSink 主路径，原生帧回调回退，源 PTS 进入事件链 |
| 33 点顺序与缺失处理 | PASS | 索引保留，空帧和无效点不填零 |
| 生产 z/world 保存 | N/A | 当前二维链未保存，Phase 1 实验另存原始结果 |
| 左右身份逻辑 | PASS | 疑点标记，不自动强改 |
| M02—M05 实际公式 | PASS | 已与代码逐项核对 |
| M03 完整地面映射 | PARTIAL | 当前为人工实测首末事件距离闭环 |
| 独立真值准确率 | BLOCKED | 缺盲法人工事件与侧别真值 |

## 10. 对 Phase 1 的约束

Phase 1 必须使用同一解码器、同一视频、同一分析分辨率、同一全帧序列和同一源 PTS。每个模型创建独立实例，不能复用其他模型结果。模型质量只能按覆盖、置信度、坐标异常、链稳定性和现有身份疑点规则作工程比较，不能在没有真值时声称准确率提高。

