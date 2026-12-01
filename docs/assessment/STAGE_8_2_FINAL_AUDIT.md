# 阶段 8.2 最终独立技术复测与验收

**首轮最终结论　FAIL。** 软件构建、基础工作流和公开成人录像的姿态识别均取得实测证据。两项指标的质量拦截存在可复现的 P1 缺陷。M01 实测 10 米和 M20 真实刺激与按键同框试次仍为 BLOCKED。

第二轮专项软件复测已完成，六项缺陷通过。首轮失败证据保留在下文，最新结论见第 11 节。

## 1. 验收环境与基线

2026-11-29，Windows 10.0.26200，Node.js 22.14.0，npm 10.9.2，Python 3.11.5，Edge 158.0.4370.45。生产构建使用 TypeScript 5.8.3、Vite 6.4.6、MediaPipe Tasks Vision 1.2.3、Mediabunny 1.49.0。独立 Edge 配置通过回环 HTTP 访问生产 `dist`。隔离外网场景通过浏览器 DNS 规则和不可用代理封锁外网，保留回环。

检查基线为 Git HEAD `464d8a2` 加已有工作区修改。已阅读 `PROJECT_SPEC.md`、`CODEX_BUILD_GUIDE.md`、阶段 8.1 架构与指标字典、现行视频技术说明与开发验收报告、旧版实时验收报告。使用新版视频规范复测，旧版报告用于确定回归范围。本轮唯一项目交付变更为本报告。素材、截图和复现脚本留在本机 `.npm-cache`。

## 2. 源码和调用关系

以下简写以 `src/features/motorAssessment/` 为根。

| 项目 | 路径、函数与实际调用关系 |
|---|---|
| 独立路由 | `src/router.tsx:15` 懒加载 `components/MotorAssessmentPage.tsx` |
| 上传与任务隔离 | `components/FilmingGuide.tsx` → `components/VideoUploadPanel.tsx` → `MotorAssessmentPage.choose/clearVideo`，每次换任务清理当前视频与标注 |
| 视频解码 | `videoAnalysis/videoDecoder.ts:139` 的 `openVideo` 从 File/Blob 构建 Input，优先 CanvasSink/WebCodecs。 `nativeDecoder` 使用 `requestVideoFrameCallback` 的 `mediaTime` |
| 姿态推理 | `videoAnalysis/videoPoseAnalyzer.ts:8` 的 `analyzeVideo` 创建独立两人检测模型，`scan` 跳过不递增或不有限的 PTS，对 Canvas 图像推理，保留原始二维 x/y、visibility、presence 和推理起止 |
| 质检 | `videoAnalysis/videoQualityChecker.ts:40` 的 `frameIssues` 检查必要关节，`qualityOf` 汇总覆盖率、告警、帧率和间断。扫描另外比较背景采样 |
| 任务逻辑 | `videoAnalysis/videoTasks.ts` 定义三个任务。 `videoAnalysis/videoMeasurements.ts` 的 `reactionCandidates` 提出候选，`measureVideo` 用人工标记的源 PTS 计算时长、速度或候选确认后的中位数 |
| 人工复核 | `components/VideoAnalysisResult.tsx` 通过播放器实际显示帧的 PTS 同步叠加，支持逐帧导航、区间修改、试次确认及无响应和无效标记 |
| 存储与历史 | `videoAnalysis/videoRecords.ts:42` 的 `saveVideoRecord` 写独立前缀，`readVideoRecords` 按档案重读，界面另行显示旧采集历史及预置案例 |
| 原游戏 | `src/components/camera/CameraPanel.tsx` → `useCamera/usePoseLoop` → MediaPipe 与实时姿态处理，继续为游戏和旧前后测服务 |

视频入口没有摄像头权限调用。读取原始点并保持缺失状态，未调用游戏 EMA 或对失点插值。秒表类指标取源时间差。独立扫描探针确认重复、倒退和非有限 PTS 均被拒绝，取消关闭模型和源，同模块并行分析被拒绝。浏览器复测确认中断后可重试，预览的 blob URL 在退出或更换文件时撤销。

## 3. 本轮实际命令

| 命令 | 退出码 | 证据 |
|---|---:|---|
| `npm.cmd ls --depth=0` | 0 | 依赖树完整 |
| `node_modules/.bin/tsc.cmd --noEmit` | 0 | 当前 tsconfig 启用 strict |
| `node_modules/.bin/vitest.cmd run` | 0 | 22 个文件、168 项通过，含原有视频专项 8 项 |
| `npm.cmd run build` | 0 | 791 模块。评估页约 280.72 kB，gzip 80.36 kB |
| `python -X utf8 -u .npm-cache/audit82-video.py online` | 0 | 独立浏览器、合成素材、导入到复核和历史 |
| `python -X utf8 -u .npm-cache/audit82-video.py offline` | 0 | 同一套断外网生产复测 |
| `python -X utf8 -u .npm-cache/audit82-video-fallback.py offline` | 0 | 禁用 WebCodecs，浏览器回调路径产生低采样率与间断告警 |
| `python -X utf8 -u .npm-cache/audit82-independent-browser.py offline` | 0 | 三宽度教程、五段公开成人实录、三种解码边界文件；刷新后重新查到站立记录 |
| `python -X utf8 -u .npm-cache/audit82-independent-extra.py offline` | 0 | 补测近景侧面、固定裁切的行走画面和 C 级结果截图 |
| `node node_modules/vite-node/vite-node.mjs .npm-cache/audit82-independent-rules.ts` | 0 | 复现 M20、M13 和 M01 质量漏拦截，验证 GMFCS 分流。退出码表示探针重现预期行为 |
| `node_modules/.bin/vitest.cmd run --config .npm-cache/audit82-scan.config.mts` | 0 | 独立模拟扫描 2 项。用于 PTS 与资源，不作真人证据 |
| `python -X utf8 -u .npm-cache/stage7-fix-camera.py` | 0 | 十种摄像头错误、重复启动、取消、超时、迟到授权和释放 |
| `python -X utf8 -u .npm-cache/audit7-final-loop.py` | 0 | 前测、小兔、企鹅、后测、报告与重开恢复 |
| `python -X utf8 -u .npm-cache/audit82-independent-realtime.py` | 0 | 断外网访问旧路由，两游戏以公开录像输入虚拟摄像头，MediaPipe 识别正常且停止后轨道 ended |

## 4. 解码与时间戳

| 场景 | 结果 | 本轮证据 |
|---|---|---|
| H.264 MP4、VP8 WebM、无音轨 | PASS | 合成 MP4 两轮均 36 帧，近 2.97 秒。VP8 WebM 分别导入 26、30 帧样片。真实成人片段为 H.264、无音轨，同样可分析 |
| 空文件、损坏文件、不支持的内容、超过 200 MB | PASS | 将空文件、无效字节伪装的 MP4/WebM 和 201 MiB 临时文件交给入口，分别反馈空、解码失败和大小超限 |
| 过长、异常尺寸、无视频画面 | PASS | 实际导入 91 秒、4096 × 2160 和 AAC 音频独轨的 MP4，分别提示时长、分辨率和无法解码有效画面 |
| WebCodecs 源 PTS 顺序、处理与数据缺帧 | PASS | 真人样片的浏览器处理帧数可与 FFmpeg 独立解码逐片核对。非零起点侧面片段 PTS 0.033000 至 2.168467 秒，浏览器 65 帧、FFmpeg 65 帧。注入 PTS `0, .04, .04, .02, NaN, .44, .48`，接受四帧、拒绝三帧并报一处间断 |
| 进度、取消与资源 | PASS | 浏览器显示阶段并能在取消后重试。独立探针确认解码器和模型各关闭一次，无取消结果产生 |
| 兼容采样路径 | PASS | 禁用 WebCodecs 后接收 8 帧。首末观测 PTS 0.078933、2.862000 秒，约 2.52 采样帧/源秒，首段间隔约 1.617 秒，明确标低帧率和间断 |
| M20 计时质量拦截 | FAIL | 兼容路径可运行，输出门槛不充分。见 P1-1 |

## 5. 公开成人录像与骨架实证

按照用户补充指令，从公开授权的成人运动示范补充素材。先核对原始画面，截取连续片段、缩小至 640 像素宽并封装为 H.264 用于本地复测。侧面步行另做固定空间裁切压力对比。记录的 PTS 来自实际送入 App 的测试文件，独立使用 FFmpeg 检查。浏览器只导入本地文件，截图与汇总仅作技术验收。无儿童素材。

| 测试素材 | 源文件帧数 / 处理数 | 33 点 / 合格帧 | 首末 PTS（秒） | 推理均值 / 中位数（ms） | 观察 |
|---|---:|---:|---|---:|---|
| 站立片段，Skhulile Mthiyane | 65 / 65 | 65 / 65 | 0–2.135467 | 50.25 / 24.20 | 头、肩、髋、膝、踝和脚的必要点全段通过 |
| 正面全身，Taco Fleur | 48 / 48 | 48 / 48 | 0–1.568235 | 63.14 / 22.10 | 正面运动跟踪，截图关节点贴合 |
| 近景侧面，Skhulile Mthiyane | 65 / 65 | 65 / 65 | 0.033000–2.168467 | 49.95 / 22.50 | 近侧全身识别，肢体重叠下远侧点仅供观察 |
| 侧面步行原取景，Msrmesa | 65 / 65 | 10 / 9 | 0–2.135469 | 43.82 / 13.00 | 被摄者过小，55 帧未识别，1 帧报多人 |
| 侧面步行固定裁切，Msrmesa | 71 / 71 | 71 / 71 | 0–2.335669 | 49.70 / 22.30 | 提高画面中人体占比后持续跟踪，属于对照素材 |
| 局部遮挡和脚部截取，FitnessScape | 45 / 45 | 45 / 1 | 0–1.466667 | 65.90 / 23.90 | 43 帧报脚、6 帧报关节遮挡。虽然模型给出 33 点，C 级结果没有数值 |
| 近画框裁切后走向远处，Msrmesa | 84 / 84 | 77 / 69 | 0–2.769436 | 57.84 / 26.25 | 7 帧无人、4 帧脚部告警、3 帧头部告警。本段用于视野压力，完整自然走出画面尚待复验 |

表中的 33 点来自生产模型真实输出。每个 33 点帧均有可读 presence、visibility 和有限坐标。合格帧经过任务所需关节点的项目质检。上述公开片段复核了截图中的肩、髋、膝、踝和脚的相对位置。该检验仅覆盖这些姿态、机位和取景条件。

### 骨架截图和归属

- 正面全身与运动。[验收截图](../../.npm-cache/stage82-final-evidence/front.png) · [Taco Fleur《Jumping jacks and burpees》，CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Jumping_jacks_and_burpees.webm)
- 站立和近景侧面。[站立](../../.npm-cache/stage82-final-evidence/standing.png) · [侧面](../../.npm-cache/stage82-final-evidence/side-full.png) · [Skhulile Mthiyane《Forward lunge training》，CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Forward_lunge_training.webm)
- 侧面步行和距离变化。[步行骨架](../../.npm-cache/stage82-final-evidence/side-crop.png) · [距离变化](../../.npm-cache/stage82-final-evidence/exit-or-distance.png) · [Msrmesa《Fit walking》，CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Fit_walking.webmhd.webm)
- 截脚与遮挡。[骨架画面](../../.npm-cache/stage82-final-evidence/occlusion-crop.png) · [C 级及质量提示](../../.npm-cache/stage82-final-evidence/quality-insufficient.png) · [FitnessScape《Squat - exercise demonstration video》，CC BY 3.0](https://commons.wikimedia.org/wiki/File:Squat_-_exercise_demonstration_video.webm)

上述衍生截图保留对应来源许可和署名，改动为片段截取、缩放、注明的固定裁切及项目骨架叠加。帧汇总见 `.npm-cache/stage82-final-evidence/adult-stats.json` 与 `adult-extra-stats.json`。

## 6. 三项专项

| 项目 | 状态 | 证据及缺口 |
|---|---|---|
| M01 软件流程 | PASS | 浏览器以已确认的同帧源 PTS 完成标注和恢复。独立测试检验 10 米公式、终点早于起点拒绝、路线未确认拒绝和 C 级无值 |
| M01 真实 10 米 | BLOCKED | 公开步行视频成功叠加骨架，但距离、两条实测计时线及同时入镜的固定机位条件无法核实。未给出速度、人工双标注差或误差率。找到有 10 米协议的研究资料，但作者未公开可辨识原视频。[研究数据可用性声明](https://journals.plos.org/digitalhealth/article?id=10.1371%2Fjournal.pdig.0001004) |
| M13 正常成人片段 | PASS | 分析 65 帧均合格。人工起止 0.066733、2.035367 秒，差值 1.968633 秒，界面 1.97 秒。保留无辅具与无体位支撑条件，保存并刷新恢复。为公开视频中选定的站立区间 |
| M13 失点质量拦截 | FAIL | C 级实录样片无值，连续失点在高整段覆盖率情形仍可被计入，见 P1-2 |
| M20 软件交互 | PASS | 合成同框灯区触发五个候选，确认的无响应与候选分别保存。试次 ID、未确认手腕候选、中位数和重复刺激校验经自动化核对 |
| M20 真实按键和事件时间 | BLOCKED | 找到的红绿灯反应演示中缺少可公开复用并同时核实刺激屏幕、上肢、手和实际按键的录像。真人的刺激起点、手腕候选、实际按下与时间差未记录 |
| M20 物理发光起点 | NOT TESTED | 无光学参照 |

## 7. 质量判定、拍摄教程与适配

自动检测覆盖姿态缺失、裁切或遮挡征兆、多人候选、异常时间和低帧率。正侧视角由肩髋投影比辅助提示，大幅背景变化用边角采样提示。系统无法可靠核实卷尺长度、远侧足部完整性、细微抖动、全部剪辑或按键物理接触。需要操作人员确认这些证据。真实轻微抖动和确定完整出画场景仍需合适素材，未计入 PASS。

三个拍摄教程均有正确与错误图。390、768、1920 像素的浏览器实测无页面横向溢出。390 与 768 像素的说明文字有严重窄列折行，人工可读性 FAIL，见 P2-2。[390](../../.npm-cache/stage82-final-evidence/guide-390.png) · [768](../../.npm-cache/stage82-final-evidence/guide-768.png) · [1920](../../.npm-cache/stage82-final-evidence/guide-1920.png)

| GMFCS 虚构档案 | M01 | M13 | M20 |
|---|---|---|---|
| I–II | 可用 | 可用 | 可用 |
| III | 可用，记录助行器 | 可用 | 可用 |
| IV | 禁止 | 次优先，需要站立支撑和专业人员在场 | 可用，适配座椅 |
| V | 禁止 | 禁止 | 可用，适配座椅 |
| 待专业确认 | 禁止开始 | 禁止开始 | 禁止开始 |

独立运行既有 `getMotorTaskEligibility` 和虚构档案得到此表。六项安全提示显示在拍摄教程。新版视频页的人工复核缺少安全中止标记，见 P2-3。未完成和质量不足结果经测试未填为 0 分。不同支持条件仅按记录查看，当前没有跨条件合并比较。真实个体的任务适用与支撑条件待专业人员确认。

## 8. 隐私、历史与阶段 0–7

- 联网和隔离外网的合成流程各得到 25 条回环 GET、40 条本地 blob GET，外部与 POST 均为 0。两轮均只有主动注入的一次模型 404。公开成人补测记录 20 条回环 GET、13 条 blob GET，未观察到上传或外部 AI 调用。网络事件及状态码在 `.npm-cache/audit82-video-online.json`、`audit82-video-offline.json` 与 `stage82-final-evidence/network-public-adult.json`。
- 产品本地记录不含视频、截图、文件名、blob URL 或完整姿态序列。刷新后历史仅显示摘要，重新分析需重新导入。运行时核对唯一会话、档案维度、旧记录分区及单独保存人工修正。原始截图由验收工具显式生成并留于测试目录。
- 旧版首页、评估、训练、报告、设置、404 与无效游戏地址均已打开复测。前后测和训练解锁、两个游戏各 1/1 命中、报告时间线和持久化用模拟流程验证。使用真人公开视频经虚拟摄像头在断外网生产版触发小兔、企鹅的实时模型，两处均达到「正常识别」，关相机后轨道 ended。该证据覆盖相机 API 到模型的链路，实体设备、现场玩家命中与硬件兼容没有在本轮重新执行。

## 9. 问题清单

| 级别 | 问题、复现与影响 | 预期与证据 |
|---|---|---|
| P0 | 本轮未发现启动或核心页面阻断 | 生产构建和新旧主要入口均可运行 |
| P1-1 | M20 低采样仍输出有效值。向现有测量函数提供 10 FPS 或整体约 3.89 FPS、事件邻近样本相隔 100 ms 的序列，确认两次绿灯响应后仍得到 B 级约 250 ms | 显示「可用帧率偏低」且有间断的输入应进入待复核，直到达到有验证依据的计时质量门槛。当前代码仅拒绝邻近步长大于 .15 秒或遭拒 PTS，技术规范未给已有门槛的验证依据。 `videoQualityChecker.ts:102`、`videoMeasurements.ts:60`，独立探针 |
| P1-2 | M13 连续失点计入有效时长。30 FPS 的 10 秒序列中，第 2–4 秒完全无人，首尾可见且覆盖 80.07%，仍输出 B 级 10 秒 | 长时间连续无人或失点应使整段待复核或要求重新划定。当前连续性只比较相邻 PTS，无法识别视频连续而人体缺失的间隔。 `videoMeasurements.ts:78`，独立探针 |
| P2-1 | M01 只检测近镜侧脚。把远侧踝、跟、趾可见性置 0，近侧完整时不发脚部告警 | 教程要求双脚可见。质量报告应说明远侧脚无法核对或要求人工确认，不能视为双脚已检查。 `videoQualityChecker.ts:52`，独立探针 |
| P2-2 | 教程说明窄屏被挤成逐字换行。390 与 768 像素打开站立教程可复现 | 布置及入镜条件应在手机、平板可正常阅读。全局 `dl` 的 `auto 1fr` 仍作用于 `.video-meta`。 `src/styles/pages.css:13` 与 `motorAssessment.css:49`，三宽度截图 |
| P2-3 | 视频版无人工「安全中止」记录。取消只终止计算，复核仅能标为质量不足，保存总是使用 `analysisStatus: 'completed'` | 应能标注安全中止并保存无数值结果，与无响应、采集取消和质量不足明确区分。 `MotorAssessmentPage.tsx:259`、`videoRecords.ts:31`，界面与源码核对 |
| P3-1 | 导入会说仅保存摘要，历史页未明确说明刷新后原始视频需重新选择 | 在导入或历史入口说明视频只在当前页面预览。 `MotorAssessmentPage.tsx:223`、`:271`，实际刷新后无播放器 |

## 10. 分层结论与未解决事项

| 层级 | 结论 |
|---|---|
| 基础软件与阶段 0–7 软件回归 | PASS |
| 视频评估算法与质量安全拦截 | FAIL，M13 与 M20 有 P1 问题 |
| 成人实录的 33 点和骨架叠加 | PASS，限本轮已复核素材；远景步行成功率明显下降 |
| 三项真实协议 | BLOCKED，缺 M01 实测双线和 M20 实际刺激／按键同框。M13 正常片段已通过，异常质量未通过 |
| 儿童理解度 | NOT TESTED，本轮无目标年龄儿童参与 |
| 临床测量效度与临床适用性 | NOT TESTED，本轮无专业参照或目标人群验证 |

总判定为 **FAIL**。修复与复测按用户确认后的单独任务执行。阶段 8.3 仍待授权。


## 11. 第二轮专项修复复测（2026-11-29）

| 检查项 | 修复前 | 最终生产版复测 |
|---|---|---|
| M20 低采样 | 约 3.89 FPS 得到约 250 ms、B 级 | PASS。同一 PTS 分布的生产浏览器实际采样 3.888889 FPS，两次均待复核，无中位数。另测三个混合试次，仅两次合格，汇总 300 ms。 |
| M13 连续失点 | 2 秒无人仍输出整段 10 秒 | PASS。相同内部缺失窗口阻止整段输出。人工缩短范围后保存 5.2667 秒及所有三次标记。 |
| M01 双足 | 远侧足丢失无提示 | PASS。双侧分别检查，遮挡录像提示远足证据不足；独立过线测速测试通过。 |
| 教程 | 390、768 像素下逐字折行 | PASS。三宽度、三教程复测说明列宽，修复后截图另存。 |
| 安全中止 | 只支持取消或质量不足 | PASS。扫描和复核阶段均能终止，保存已有事件、选填原因，刷新恢复为安全中止，无测量值。 |
| 生命周期 | 历史入口未说明如何重做 | PASS。上传和历史均显示原视频处理、摘要保留和重选要求。 |

**软件专项与阶段 0–7 软件回归 PASS。** 全量 193 项通过，另有扫描探针 2 项通过，类型检查和生产构建通过。复核使用上轮的源帧复现序列和公开成人录像生成的受控素材。M01 实测 10 米和 M20 真人按键协议仍为 **BLOCKED**，光学及临床验证仍为 **NOT TESTED**。代码文件、工程门槛推导、命令、失败重试和截图见[阶段 8.2 第二轮专项修复报告](STAGE_8_2_FIX_REPORT.md)。
