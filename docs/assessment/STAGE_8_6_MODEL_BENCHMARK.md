# 阶段 8.6 Phase 1 Lite / Full / Heavy 同视频基准

实验日期：2026-12-02

## 1. 实验目的与结论

本实验比较 BlazePose GHUM Lite、Full、Heavy 在当前浏览器视频链路中的关键点覆盖、足部与下肢链稳定性、左右身份疑点和计算成本。三模型实际运行完成，原始结果来自真实公开视频与真实 MediaPipe 推理。

Phase 1 执行结论为 **PASS**。15 组模型×视频运行全部完成，三模型每段视频的源 PTS 序列逐项相同，合计每个模型 740 帧。所有成功识别的 image landmarks 与 world landmarks 都是 33 点。

工程观察显示 Full 在本批样本的总体检出覆盖、足部 visibility、足部轨迹突跳率和下肢链长度稳定性上最好。Heavy 的现有“疑似左右交换”规则触发更少，但在 45° 斜拍样本的检出和足部 visibility 明显退化，计算成本也最高。现有证据不足以把生产模型从 Lite 切换为 Full 或 Heavy，生产默认保持 Lite。

## 2. 模型与官方依据

| 模型 | 文件 | 大小 | 来源 | 实际兼容性 |
|---|---|---:|---|---|
| Lite | `pose_landmarker_lite.task` | 5,777,746 B | 项目既有本地官方资源 | Tasks Vision 1.2.3 + GPU，PASS |
| Full | `pose_landmarker_full.task` | 9,398,198 B | Google `/pose_landmarker_full/float16/1/` | Tasks Vision 1.2.3 + GPU，PASS |
| Heavy | `pose_landmarker_heavy.task` | 30,664,242 B | Google `/pose_landmarker_heavy/float16/1/` | Tasks Vision 1.2.3 + GPU，PASS |

官方文档明确列出 Lite、Full、Heavy 三种 float16 Pose Landmarker bundle，统一输出 33 个图像与世界坐标关键点。[Google Pose Landmarker 模型表](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker#models)

Full 与 Heavy 保存在 `.npm-cache/stage86-models/`，只供实验脚本读取，没有修改生产默认模型，也没有加入业务历史存储。

## 3. 样本与数据来源

所有样本均为已在阶段 8.2–8.5 登记的公开成人视频，不是真实儿童数据，也不是脑瘫临床验证集。

| 样本 | 用途 | 源尺寸 | 分析尺寸 | 帧数 | 源 FPS |
|---|---|---:|---:|---:|---:|
| `LJMU-side-bright-walk.mp4` | 明亮固定侧拍 | 1280×440 | 960×330 | 144 | 30.00 |
| `LJMU-side-left-walk.mp4` | 反方向固定侧拍 | 1280×420 | 960×315 | 137 | 30.00 |
| `LJMU-side-walk.mp4` | 原始固定侧拍，含识别困难帧 | 1280×720 | 960×540 | 194 | 30.00 |
| `side-crop.mp4` | 近裁切与双脚重叠压力样本 | 641×468 | 641×468 | 71 | 29.97 |
| `LJMU-oblique-45deg.mp4` | 45° 错误视角对照 | 1280×720 | 960×540 | 194 | 30.00 |

前三段和斜拍段来自 Topham & Khan 的 LJMU 开放数据，CC BY 4.0；`side-crop.mp4` 来自已登记的 Wikimedia Commons 样本，CC BY-SA 3.0。完整来源与处理说明见 `.npm-cache/stage82-real-videos/PUBLIC_VIDEO_MANIFEST.json`、`PUBLIC_VIDEO_GUIDE.md` 和 `VIDEO_COLLECTION_INDEX.md`。

## 4. 实验设计

脚本为 `scripts/stage86-model-benchmark.py`。每个模型在独立 Edge 进程中运行；每个视频创建一个新的 PoseLandmarker 实例，避免跨视频跟踪状态。三个模型使用同一 `openVideo` 解码器、同一 CanvasSink 缩放、完整帧序列和同一 `(sourcePTS-firstTime)×1000` VIDEO 时间戳。

每帧保存以下原始信息。

- 源 PTS、帧 duration 和传给模型的毫秒时间戳。
- 推理起止差值。
- 所有检测到的人体及其 33 个 normalized landmarks。
- 所有检测到的人体及其 33 个 world landmarks。
- x、y、z、visibility、presence。
- 当前生产身份疑点检测器的左右结果。

结果写入 `.npm-cache/stage86-model-benchmark/raw/{lite|full|heavy}/`。汇总 JSON 位于 `.npm-cache/stage86-model-benchmark/summary.json`，逐视频 CSV 为 `docs/assessment/STAGE_8_6_MODEL_BENCHMARK.csv`。

资源数据由 `psutil` 对该次浏览器进程树每 50 ms 采样。`processCpuSeconds` 是浏览器进程树累计 CPU 时间增量，`gpuProcessCpuSeconds` 是 Edge GPU 进程的 CPU 时间增量，后者不是显卡利用率。RSS 是浏览器进程树峰值，包含该次页面、解码器、WASM 和 GPU 进程，不是模型权重的独占内存。

## 5. 测试环境

- Windows 11 专业版 64 位，版本 10.0.26200
- AMD Ryzen 7 5800H
- NVIDIA GeForce RTX 3070 Laptop GPU，驱动 31.0.15.4630
- 15.9 GB 系统内存
- Microsoft Edge 158.0.4370.45，无头模式
- Node.js 22.14.0
- Python 3.9.12
- `@mediapipe/tasks-vision@1.2.3`
- 三模型实际 delegate 均为 GPU

## 6. 关键点质量结果

以下汇总按每模型 740 个源帧计算。足部为踝 27/28、跟 29/30、足尖 31/32。缺失率按未输出人体时的 33 点全缺失计算。足部突跳使用现有骨盆相对、腿长归一化连续性门槛。下肢链 CV 是左右股骨段与小腿段长度 CV 的视频均值，数值越小表示二维投影链长度更稳定。

| 模型 | 检出帧 | 全点均值 visibility | 足部均值 visibility | 缺失率 | 坐标异常率 | 足部突跳率 | 下肢链长度 CV |
|---|---:|---:|---:|---:|---:|---:|---:|
| Lite | 654/740 | 0.837 | 0.866 | 11.62% | 0% | 27.22% | 12.62% |
| Full | 691/740 | 0.845 | 0.919 | 6.62% | 0% | 19.08% | 10.50% |
| Heavy | 682/740 | 0.798 | 0.796 | 7.84% | 0.016% | 20.86% | 13.11% |

Presence 均值分别为 Lite 0.9982、Full 0.9985、Heavy 0.9975。Presence 在这批样本上接近饱和，不能单独用于模型优劣判断。

### 分样本足部结果

| 视频 | 模型 | 检出帧 | 足部 visibility | 足部突跳率 | 下肢链 CV |
|---|---|---:|---:|---:|---:|
| 明亮侧拍 | Lite / Full / Heavy | 144 / 144 / 144 | 0.908 / 0.935 / 0.911 | 31.47% / 18.88% / 12.59% | 7.87% / 5.56% / 5.26% |
| 向左侧拍 | Lite / Full / Heavy | 134 / 137 / 137 | 0.896 / 0.910 / 0.889 | 24.81% / 13.60% / 9.56% | 8.99% / 9.68% / 9.50% |
| 原始侧拍 | Lite / Full / Heavy | 173 / 173 / 173 | 0.858 / 0.900 / 0.799 | 29.36% / 33.43% / 29.94% | 11.65% / 10.10% / 10.01% |
| 近裁切 | Lite / Full / Heavy | 71 / 71 / 71 | 0.917 / 0.940 / 0.963 | 10.71% / 7.14% / 1.43% | 5.97% / 6.01% / 5.55% |
| 45° 斜拍 | Lite / Full / Heavy | 132 / 166 / 157 | 0.804 / 0.926 / 0.579 | 29.67% / 13.11% / 32.99% | 28.64% / 21.13% / 35.20% |

Full 的优势不是每段都成立。原始侧拍上 Full 的足部突跳率高于 Lite；Heavy 在近裁切样本最佳，但在斜拍样本最差。模型质量与拍摄视角、跟踪状态和遮挡交互，不能用模型大小作单一选择依据。

## 7. 左右身份稳定性

| 模型 | 疑似交换帧 | 连续疑点段 | 疑点持续时间合计 |
|---|---:|---:|---:|
| Lite | 124 | 36 | 3.067 s |
| Full | 136 | 36 | 3.400 s |
| Heavy | 53 | 19 | 1.333 s |

这些数字是当前 `identityIssue` 规则对双侧链交叉成本的触发次数，并非人工确认的“真实身份交换”。同一段视频没有盲法逐帧侧别真值，因此只能解释为模型输出对现有身份检查规则的稳定程度。

Heavy 在所有五段中的疑似交换帧均不高于 Lite 和 Full，近裁切样本为 0 帧。但 Full 的总体检出和足部可见度更好，说明 visibility 与身份稳定是不同维度，不能只凭其中一个决定模型。

## 8. 性能结果

总推理时间与处理 FPS 包含每个独立实例首次 `detectForVideo` 的延迟。首次调用存在明显的惰性图初始化或 GPU 编译成本，单次范围为 Lite 1.60–10.04 s、Full 1.71–13.22 s、Heavy 1.90–15.48 s。因此稳定帧延迟应同时查看 P50/P95。

| 模型 | 平均初始化 | 总推理时间 | 全部帧均值 | P50 | P95 | 含首次调用处理 FPS |
|---|---:|---:|---:|---:|---:|---:|
| Lite | 397.9 ms | 34.06 s | 46.03 ms | 21.60 ms | 35.40 ms | 21.73 |
| Full | 653.6 ms | 39.65 s | 53.58 ms | 24.00 ms | 36.00 ms | 18.66 |
| Heavy | 862.4 ms | 51.79 s | 69.99 ms | 33.60 ms | 58.74 ms | 14.29 |

| 模型 | 五段 CPU 时间合计 | GPU 进程 CPU 时间合计 | 浏览器进程树峰值 RSS | GPU 进程峰值 RSS |
|---|---:|---:|---:|---:|
| Lite | 60.31 s | 38.55 s | 1,134.9 MB | 221.0 MB |
| Full | 76.94 s | 48.28 s | 1,201.2 MB | 249.5 MB |
| Heavy | 101.53 s | 67.66 s | 1,666.4 MB | 294.5 MB |

浏览器 RSS 包含 Edge 多进程、WASM、解码器和页面资源，只用于同机相对比较。它不能解释为模型文件加载后的独占内存。

## 9. 失败案例与误差分析

1. **错误视角没有被大模型自动解决。** Heavy 在 45° 斜拍只检出 157/194 帧，足部 visibility 为 0.579，下肢链 CV 为 35.20%。Full 在同片明显更稳定，但这仍是错误视角，不能放宽现有视角拒绝规则。
2. **共同检出缺口仍存在。** 原始侧拍三个模型都只检出 173/194 帧，说明部分失败来自取景、遮挡或跟踪状态，换大模型不能恢复全部帧。
3. **现有身份规则会产生大量疑点。** 明亮、清晰视频仍有规则触发，缺少人工真值时无法区分真实交换与规则过敏。
4. **首次推理延迟很大。** `createFromOptions` 完成后，第一次 `detectForVideo` 仍有明显惰性初始化。平均单帧延迟会被首次调用强烈拉高，比赛或生产体验需要另行研究预热，但本阶段没有改生产行为。
5. **公开样本不是临床验证集。** 视频为成人公开素材，未覆盖 GMFCS、儿童体型、辅助器具和多种脑瘫步态模式。
6. **无物理和事件真值。** 本阶段不能计算关键点误差、身份准确率、事件 F1 或事件时间误差。

## 10. 可重复运行

运行前确保以下模型文件存在。

```text
public/models/pose_landmarker_lite.task
.npm-cache/stage86-models/pose_landmarker_full.task
.npm-cache/stage86-models/pose_landmarker_heavy.task
```

执行命令。

```powershell
python -X utf8 scripts/stage86-model-benchmark.py
```

脚本会启动本地 Vite 与独立无头 Edge，实际逐帧推理，写出原始 JSON、汇总 JSON 和 CSV。脚本末尾比较三模型的每段源 PTS 数组，不一致时直接失败。本轮结果为 `sameSourcePtsAcrossModels=true`，三模型均无被拒绝时间戳。

## 11. Phase 1 验收表

| 检查项 | 结果 | 证据 |
|---|---|---|
| 官方 Lite / Full / Heavy 文件 | PASS | 三个实际 `.task` bundle，固定官方资源 |
| Tasks Vision 1.2.3 兼容性 | PASS | 三模型均在 Edge 成功初始化和推理 |
| 独立模型实例 | PASS | 每模型独立浏览器，每视频新建/关闭实例 |
| 同视频、同分辨率、同全帧序列 | PASS | 每模型每段帧数完全一致 |
| 源 PTS 一致 | PASS | 脚本逐数组断言，`sameSourcePtsAcrossModels=true` |
| VIDEO 时间戳递增 | PASS | 0 个 rejected timestamps |
| 原始 33 点保留 | PASS | 每个检出姿态的 image/world 输出均为 33 点 |
| visibility / presence / 缺失 / 坐标异常 | PASS | CSV 与原始 JSON |
| 足部和下肢链稳定性 | PASS | CSV 逐视频指标 |
| 初始化、总时长、均值、P50、P95、FPS | PASS | 真实浏览器计时 |
| CPU/GPU 资源 | PARTIAL | 有进程级 CPU/RSS，未获得独占 GPU 利用率或显存 |
| 左右身份疑点帧与持续时间 | PASS | 使用冻结的生产疑点规则统计 |
| 真实身份交换准确率 | BLOCKED | 缺逐帧人工侧别真值 |
| 临床或事件准确率 | BLOCKED | 缺独立标注和物理参照 |

## 12. 阶段决策

Full 是 Phase 2 关键点处理实验的优先候选，因为它在本批样本的覆盖、足部 visibility、足部突跳率和下肢链长度稳定性上整体领先，同时稳定帧 P95 与 Lite 接近。该结论仅用于下一阶段对照设计。

Heavy 不适合在当前证据下全程替换 Lite。它的身份疑点更少、部分近裁切样本更稳，但斜拍退化明显，P95、CPU 时间和 RSS 最高。

**生产模型维持 Lite。** 是否切换 Full、是否采用 Full + Heavy 二次推理，必须等待 Phase 2–6 的标注事件、时序处理、误差与成本实验。本次停止在 Phase 1，不进入关键点插值、滤波、事件优化或模型集成。

## 13. 自动化与回归结果

| 检查 | 命令 | 实际结果 |
|---|---|---|
| TypeScript | `.\node_modules\.bin\tsc.cmd --noEmit` | PASS，退出码 0 |
| 全量 Vitest | `.\node_modules\.bin\vitest.cmd run --exclude '**/.npm-cache/**'` | PASS，28 个测试文件、280 项测试通过 |
| 生产构建 | `npm.cmd run build` | PASS，2,948 个模块转换完成，Vite 生产打包成功 |
| 三模型真实视频 | `python -X utf8 scripts/stage86-model-benchmark.py` | PASS，15 组运行、每模型 740 帧、源 PTS 一致 |
| 阶段 8.5 生产浏览器回归 | 既有 `stage84-distance-browser.py stage85`，用 Python 3.9 兼容包装运行 | PASS，真实公开视频导入、逐帧事件编辑、距离重算、保存与刷新恢复通过 |

新增的模型工厂测试确认显式实验模型 URL 能被加载。默认调用仍请求 `/models/pose_landmarker_lite.task`，原 GPU→CPU 回退、缺失模型和初始化失败测试继续通过。

既有 `stage84-distance-browser.py` 使用的 `TemporaryDirectory(ignore_cleanup_errors=True)` 不兼容当前 Python 3.9。本轮通过不改文件的兼容包装执行既有回归。该问题只影响旧测试脚本直接启动，不影响应用生产构建或浏览器功能，未在 P0–P1 范围内重写旧脚本。

