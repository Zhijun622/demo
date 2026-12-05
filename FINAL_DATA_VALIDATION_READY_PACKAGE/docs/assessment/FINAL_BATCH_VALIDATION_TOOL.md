# 真实视频批量验证工具

工具：`scripts/stage86-final-batch-validate.py`

它使用生产构建、本地 MediaPipe Pose Landmarker Lite 和 `/assessment/phase51-preview` 的同一条计算链。每段视频只运行一次姿态推理，随后导出完整关键点缓存、公共运动特征、分层指标结果和参考误差。视频不会上传。

## 准备

1. 按 `PHASE5_2_REFERENCE_DATA_TEMPLATE.json` 填写参考记录。`participantCode` 只能使用匿名编号。
2. 取得同意后才能把 `consentConfirmed` 改为 `true`。
3. 用文件实际 SHA-256 填写 `videoSha256`；文件名、哈希任一不符都会阻止分析。
4. 多试次放入 `trials`，IC、TO、提示和实体响应放入 `events`。未观察保持空数组并使用 `not_observed`；确认零次才使用 `confirmed_zero`。
5. 独立参考值放入 `metricReferences`。没有独立参考时工具会保留分析结果，但误差状态为 `BLOCKED_NO_REFERENCE`。

## 运行

先完成生产构建，再执行：

```powershell
npm.cmd run build
python -X utf8 scripts/stage86-final-batch-validate.py `
  --reference docs/assessment/PHASE5_2_REFERENCE_DATA_TEMPLATE.json `
  --video-root D:/adult-validation-videos `
  --output .npm-cache/final-real-validation
```

输出目录中的每个 `recordId-hash.json` 保存实际姿态帧、二维运动特征、事件候选、原定义指标、技术估计、局部代理、缺失条件和参考比较。`batch-results.json` 是批次摘要。

研究人员的 IC/TO 标注用于验证自动算法，不是普通家庭用户每次测量的默认步骤。M03—M05 没有独立事件参考时不会被强制生成正式数值。
