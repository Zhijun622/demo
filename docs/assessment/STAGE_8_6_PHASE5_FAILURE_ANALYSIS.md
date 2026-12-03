# 阶段 8.6 Phase 5 失败分析

## A4 适用组合

- 总数：68
- 数值输出：19
- 无数值：49

## F01—F14 计数

- F03: 3
- F04: 4
- F05: 8
- F07: 20
- F08: 12
- F11: 1
- F13: 1

首个失败与全部失败均保留在 JSON/CSV 的 firstFailureStage 与 failureReasons 中；not_applicable、unmeasurable、needs_review 和缺失值均未写成 0。

## 高覆盖仍无数值

- 99_异常视频测试样本/weightgait-public-samples/1_Normal_Gait-browser.webm / M06: 87.5%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/1_Normal_Gait-browser.webm / M07: 87.5%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/1_Normal_Gait-browser.webm / M08: 91.7%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M02: 100.0%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M03: 86.7%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M04: 100.0%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M05: 100.0%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M06: 100.0%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M07: 100.0%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M08: 100.0%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/4_Limping_Gait-browser.webm / M10: 86.7%，首个失败=rhythm。
- 99_异常视频测试样本/weightgait-public-samples/7_Shuffle_Gait-browser.webm / M02: 86.7%，首个失败=protocol。
- 99_异常视频测试样本/weightgait-public-samples/7_Shuffle_Gait-browser.webm / M04: 86.7%，首个失败=protocol。
- 99_异常视频测试样本/weightgait-public-samples/7_Shuffle_Gait-browser.webm / M05: 86.7%，首个失败=protocol。
- 99_异常视频测试样本/weightgait-public-samples/7_Shuffle_Gait-browser.webm / M06: 80.0%，首个失败=protocol。
- 99_异常视频测试样本/weightgait-public-samples/7_Shuffle_Gait-browser.webm / M07: 80.0%，首个失败=protocol。
- 99_异常视频测试样本/weightgait-public-samples/7_Shuffle_Gait-browser.webm / M08: 86.7%，首个失败=protocol。
- 07_绕障碍物行走_M19/cone-weave-fast.mp4 / M19: 82.2%，首个失败=interval。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-bright-walk.mp4 / M01: 88.9%，首个失败=calibration。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-bright-walk.mp4 / M03: 88.9%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-bright-walk.mp4 / M04: 95.1%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-bright-walk.mp4 / M05: 95.1%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-bright-walk.mp4 / M10: 88.9%，首个失败=calibration。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-left-walk.mp4 / M01: 82.5%，首个失败=calibration。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-left-walk.mp4 / M03: 82.5%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-left-walk.mp4 / M04: 95.6%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-left-walk.mp4 / M05: 95.6%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/LJMU-side-left-walk.mp4 / M10: 82.5%，首个失败=calibration。
- 01_侧面直线行走_M01-M08-M10/side-crop.mp4 / M01: 95.8%，首个失败=calibration。
- 01_侧面直线行走_M01-M08-M10/side-crop.mp4 / M03: 95.8%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/side-crop.mp4 / M04: 98.6%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/side-crop.mp4 / M05: 98.6%，首个失败=metric。
- 01_侧面直线行走_M01-M08-M10/side-crop.mp4 / M10: 95.8%，首个失败=calibration。

高关键点覆盖只回答“点是否可见”，不能替代动作协议、真实距离、地线、刺激、精确事件或人工确认。
