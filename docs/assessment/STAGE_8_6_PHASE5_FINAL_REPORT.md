# 阶段 8.6 Phase 5 最终报告

生成时间：2026-12-03T13:37:30.335Z

## 结论

Phase 5 已按指标独立质量、动作协议、区间、事件和校准条件执行 M01—M20。A4 方案在 68 个适用视频-指标组合中输出 19 个工程候选；这只是数值覆盖，不是准确率。独立参考误差合格率仍为 NOT TESTED（0 个独立同步真值）。

## Phase 4 记录修正

- 原 modelRows.protocolAccepted 实际等价于“负样本出现数值”，字段语义错误。Phase 5 拆为 protocolApplicable、protocolPassed、numericOutput 和 protocolFalseAcceptance。
- B6 维持 3/5，未被认定为最佳；T0—T5 分开报告。
- 开发参考步频统一为首末 IC 之间的 (事件数-1)/时间差；不与平均/中位间隔混称。

## T0—T5 步频收敛

| 方法 | 适用视频数值覆盖 | 待复核 | 非适用视频数值输出 | 协议错误接受率 | 独立误差合格率 |
|---|---:|---:|---:|---:|---|
| T0_B0 | 2/8 | 2 | 0/21 | 0.0% | NOT TESTED |
| T1_B5 | 3/8 | 0 | 0/21 | 0.0% | NOT TESTED |
| T2_B6 | 3/8 | 1 | 0/21 | 0.0% | NOT TESTED |
| T3_metric_protocol_B5 | 4/8 | 0 | 0/21 | 0.0% | NOT TESTED |
| T4_adaptive_R0_R3 | 4/8 | 0 | 0/21 | 0.0% | NOT TESTED |
| T5_limited_confirmation | 4/8 | 0 | 0/21 | 0.0% | NOT TESTED |

B6 仅为 3/5，未认定为最佳。T3/T4 在既有适用样本上达到 4/5，当前全部非适用视频无数值输出。

## side-crop

- T0_B0: value=null, protocol=false, status=unmeasurable
- T1_B5: value=131.57560975609758, protocol=false, status=research_candidate
- T2_B6: value=null, protocol=false, status=unmeasurable
- T3_metric_protocol_B5: value=128.44285714285718, protocol=true, status=research_candidate
- T4_adaptive_R0_R3: value=128.44285714285718, protocol=true, status=research_candidate
- T5_limited_confirmation: value=128.44285714285718, protocol=true, status=research_candidate

方向未知不再等同于“没有人在走”或“没有周期”；M02 可使用方向无关节律，M03—M05 仍保留距离、连续精确事件和侧别要求。

## M01—M20 实际执行

| 指标 | 适用视频 | 数值输出 | 待复核数值 | 独立验证 | 覆盖率 |
|---|---:|---:|---:|---:|---:|
| M02 | 8 | 4 | 0 | 0 | 50.0% |
| M03 | 7 | 0 | 0 | 0 | 0.0% |
| M04 | 7 | 0 | 0 | 0 | 0.0% |
| M05 | 7 | 0 | 0 | 0 | 0.0% |
| M06 | 7 | 4 | 4 | 0 | 57.1% |
| M07 | 7 | 4 | 4 | 0 | 57.1% |
| M08 | 7 | 4 | 4 | 0 | 57.1% |
| M10 | 7 | 0 | 0 | 0 | 0.0% |
| M11 | 0 | 0 | 0 | 0 | N/A |
| M15 | 0 | 0 | 0 | 0 | N/A |
| M16 | 0 | 0 | 0 | 0 | N/A |
| M19 | 1 | 0 | 0 | 0 | 0.0% |
| M20 | 0 | 0 | 0 | 0 | N/A |
| M09 | 1 | 1 | 1 | 0 | 100.0% |
| M01 | 4 | 0 | 0 | 0 | 0.0% |
| M14 | 1 | 0 | 0 | 0 | 0.0% |
| M12 | 1 | 1 | 1 | 0 | 100.0% |
| M13 | 1 | 1 | 1 | 0 | 100.0% |
| M17 | 1 | 0 | 0 | 0 | 0.0% |
| M18 | 1 | 0 | 0 | 0 | 0.0% |

全部 20 项均进入真实 Pose 缓存执行矩阵。0 个适用视频表示当前素材本身不符合协议，不是把指标记为通过。

## 事件追踪一致性

每个 C6 原始候选保留稳定 ID、C6/C8/C9 阶段状态、拒绝原因、原始/融合时间、侧别、源帧和开发参考匹配。

- 01_侧面直线行走_M01-M08-M10/LJMU-side-bright-walk.mp4: PASS；重算 {"references":5,"candidates":6,"truePositive":3,"falsePositive":3,"falseNegative":2}，报告 {"references":5,"candidates":6,"truePositive":3,"falsePositive":3,"falseNegative":2}。
- 01_侧面直线行走_M01-M08-M10/side-crop.mp4: PASS；重算 {"references":5,"candidates":0,"truePositive":0,"falsePositive":0,"falseNegative":5}，报告 {"references":5,"candidates":0,"truePositive":0,"falsePositive":0,"falseNegative":5}。

C9 在亮侧面开发片段仍有 3 个未匹配 IC 候选，因此没有替换生产算法，也没有把开发标注结果称作准确率。

## 数据集

- 既有 25 段均已参与开发，继续标为 development_reused。
- 新增并实际分析 9 个 WeightGait 官方样例；原 MP4 保留，VP8/WebM 仅为同源浏览器副本。
- 样例原始采样率为 7 FPS，没有因关键点覆盖较高而绕过周期和时间分辨率要求。
- 来源：https://homepages.inf.ed.ac.uk/rbf/WeightGait/ ，仅限学术用途且需引用。
- 重新核实但未下载、未计入样本：Health&Gait（https://zenodo.org/records/14039922，官方论文说明不提供原始 RGB 录像）、Human Gait Analysis（https://data.mendeley.com/datasets/xt8vk4n3mv/1，26 名青年、四视角、CC BY 4.0）、DissabledGait（https://data.mendeley.com/datasets/v6hy35ydch/2，130 段、CC BY 4.0）、GaHu-Video（https://data.mendeley.com/datasets/gprg4s73v4/1，44 名受试者、396 段剪辑、CC BY 4.0）。
- LIVE-GaitNeuroKids（https://zenodo.org/records/21278362）当前记录含 1.7 GB 儿童视频及 CP/ITW/TD 数据；涉及未成年人且当前记录的许可信息需进一步确认，本阶段未下载。
- 未下载的数据集链接没有被当成已获得视频，也没有进入覆盖率分母。

## 实际能力边界

- M01/M03 继续要求实测距离；M10 要求地线；M04/M05 要求连续精确事件；M16/M20 要求真实刺激与响应。
- 自动区间生成的 M06—M09、M12、M14 数值标为 needs_review；没有独立参考时不宣称准确。
- M13 自动可见时长只是候选，缺少支撑条件与结束原因时不能成为正式值。
- 原始视频未上传；本轮复用本地 Pose 缓存。

## 最终问题回答

1. **原来为什么高有效帧仍无结果？** 全身覆盖率只证明关键点可见；正式测量还缺动作协议、指标专属连续区间、真实距离/地线/刺激、精确事件或人工确认。
2. **哪些失败来自 MediaPipe？** F02/F03 代表未识别人或必要点不足；远景、遮挡和 7 FPS 样例的可用连续区间短。它们与下游拒绝分开记录。
3. **哪些失败来自下游算法？** F06/F07/F11/F13，包括动作区间、周期/精确事件、尚未实现的运动模式及条件满足后仍未出值。
4. **哪些失败来自质量判断过严？** 生产 A0 的全局 retake 阻断记为 F10；A1—A4 改为指标必要点和独立区间后不再把无关关键点失败传播到所有指标。
5. **哪些失败来自缺少真实测量信息？** M01/M03 的实测距离、M10 的地线、M16/M20 的刺激与响应、M19 的障碍物/碰撞证据。
6. **哪些失败来自网站界面或状态？** 本轮未发现生产数据丢失；浏览器回归发现的唯一问题是旧测试仍筛选 gait-auto.2，更新到当前 gait-auto.3 后在线与离线均通过。研究方案保持独立入口，未写入生产评分。
7. **哪些指标增加了数值输出？** 相对 A0：M02（2→4）、M06（0→4）、M07（0→4）、M08（0→4）、M09（0→1）、M12（0→1）。这些新增结果仍按 research_candidate/needs_review 保存，不是准确率提升。
8. **哪些指标仍有根本限制？** M03—M05 依赖距离与可靠连续足地事件，M10 依赖地线，M16/M20 依赖真实刺激，M17—M19 依赖完整任务阶段或环境事件。
9. **哪些方法值得进入下一轮独立验证？** 指标专属质量门控、最长可用区间、M02 方向无关的 R0—R3 受控备用路径，以及 T3/T4 的协议拆分。
10. **哪些方法应停止继续扩展？** 不再扩大 C10/C12 复杂硬过滤或把 R4/R5 设为默认；C9 仍有 3 个未匹配候选，独立标注前不替换生产事件算法。
11. **是否足以证明泛化改善？** 否。冻结的 9 段 WeightGait 样例没有同步事件真值，独立参考误差仍为 NOT TESTED。
12. **最少还需要什么数据？** 按受试者隔离的侧面连续步行冻结集、真实源 PTS 上的双标注 IC/TO、实测距离/地线、M16/M20 刺激同框时间，以及非典型步态样本。

## 验证限制

- 冻结工程留出样例：9（无独立事件真值）。
- 独立人工标注：0；现有 IC 仅为开发标注。
- 临床效度、脑瘫儿童适用性：未验证。
