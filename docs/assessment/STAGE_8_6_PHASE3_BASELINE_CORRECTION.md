# 阶段 8.6 Phase 3 基线修正

## 结论

Phase 2 把“可解码视频”误作步态分母。本轮逐格视觉复核后，20 个可解码唯一视频中仅 A/B 组 5 个属于固定侧面直线行走；其余 15 个是其他视角、非行走任务或严重裁切负样本。P6 在适用样本的 M02 工程输出率为 **80.0%**，负样本错误接受率为 **0.0%**。这不是准确率：没有独立足地真值。

|视频|A–F 组|视觉依据|M02–M05适用|
|---|---|---|---|
|bilateral-arms-front-upper-view.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|cone-weave-fast.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|exit-or-distance.mp4|C_other_view_walk|远离镜头并逐渐出画，不是固定侧面直走|否|
|fitnessscape-squat.webm|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|front.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|LED-physical-button-protocol-negative.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|LJMU-front-walk.mp4|C_other_view_walk|正面/来向行走，不适用侧面足部事件链|否|
|LJMU-oblique-45deg.mp4|C_other_view_walk|约 45° 斜向行走，透视与深度变化|否|
|LJMU-side-bright-walk.mp4|A_standard_side_walk|固定侧面、全身可见、直线连续行走|M02、M03、M04、M05|
|LJMU-side-left-walk.mp4|A_standard_side_walk|固定侧面、反方向直线连续行走|M02、M03、M04、M05|
|LJMU-side-walk.mp4|B_difficult_side_walk|固定侧面直走，但主体较小且画面较暗|M02、M03、M04、M05|
|occlusion-crop.mp4|E_abnormal_or_corrupt|足部严重裁切，且内容并非连续行走|否|
|seated-arms-object-side.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|side-crop.mp4|B_difficult_side_walk|固定侧面短片，脚部重叠明显|M02、M03、M04、M05|
|side-full.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|side-walk.mp4|B_difficult_side_walk|固定侧面远景直走，仅少量帧满足足部质量|M02、M03、M04、M05|
|skhulile-lunge.webm|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|standing.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|taco-fleur-jacks.webm|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|
|UDDGait-TUG-dualtask-excerpt.mp4|D_non_walking_task|视觉复核为上肢、站立、TUG、绕障或其他非直线步态任务|否|

## 修正分母

- 工程输出率分母：A+B = 5。
- 错误接受率分母：C+D+E+F = 15。
- M03 全部保持空值，因为公开片没有与首末有效事件对应的实测米数。
- 现有 10 个 IC 是单人开发标注；独立准确率 **BLOCKED**。

## K0/I/G 固定共同外区间消融

|配置|M02输出/5|平均不确定身份帧|说明|
|---|---|---|---|
|K0+I0+G0|2/5|0.0|相同 Full/K0 原始点及共同外区间|
|K0+I0+G1|0/5|0.0|相同 Full/K0 原始点及共同外区间|
|K0+I0+G2|0/5|0.0|相同 Full/K0 原始点及共同外区间|
|K0+I0+G3|0/5|0.0|相同 Full/K0 原始点及共同外区间|
|K0+I1+G0|1/5|53.8|相同 Full/K0 原始点及共同外区间|
|K0+I2+G0|0/5|60.6|相同 Full/K0 原始点及共同外区间|
|K0+I3+G0|0/5|50.8|相同 Full/K0 原始点及共同外区间|

G1–G3 可以在共同外区间内部选连续子段；“产品自动区间”另见结果 JSON/CSV，不与固定区间混算。不同文档中曾出现不同数值，根因是视频分类、模型、预处理方案、选区和指标依赖未同时固定；本轮每行都保存这些字段。

## Lite / Full / Heavy 端到端

|模型|固定/自动|样本|M02输出|模型端到端ms|首失败|
|---|---|---|---|---|---|
|lite|fixed_full_reference|LJMU-side-bright-walk.mp4|120|16317.09999999404|M03:连续有效事件不足或事件时间顺序异常。|
|lite|auto_product|LJMU-side-bright-walk.mp4|128.57142857142853|16317.09999999404|M03:连续有效事件不足或事件时间顺序异常。|
|lite|fixed_full_reference|LJMU-side-left-walk.mp4|132.21259842519694|6268.20000000298|M03:连续有效事件不足或事件时间顺序异常。|
|lite|auto_product|LJMU-side-left-walk.mp4|132.21259842519694|6268.20000000298|M03:连续有效事件不足或事件时间顺序异常。|
|lite|fixed_full_reference|LJMU-side-walk.mp4|—|7245.899999991059|no_rhythm|
|lite|auto_product|LJMU-side-walk.mp4|—|7245.899999991059|no_rhythm|
|lite|fixed_full_reference|side-crop.mp4|138.32307692307688|3524.1000000089407|direction_unknown_for_precise_event|
|lite|auto_product|side-crop.mp4|138.32307692307688|3524.1000000089407|direction_unknown_for_precise_event|
|lite|fixed_full_reference|side-walk.mp4|—|16533.59999999404|protocol_not_confirmed|
|lite|auto_product|side-walk.mp4|—|16533.59999999404|protocol_not_confirmed|
|full|fixed_full_reference|LJMU-side-bright-walk.mp4|120.00000000000001|13034.20000000298|M03:连续有效事件不足或事件时间顺序异常。|
|full|auto_product|LJMU-side-bright-walk.mp4|120.00000000000001|13034.20000000298|M03:连续有效事件不足或事件时间顺序异常。|
|full|fixed_full_reference|LJMU-side-left-walk.mp4|138.4615384615384|6569.699999988079|M03:连续有效事件不足或事件时间顺序异常。|
|full|auto_product|LJMU-side-left-walk.mp4|138.4615384615384|6569.699999988079|M03:连续有效事件不足或事件时间顺序异常。|
|full|fixed_full_reference|LJMU-side-walk.mp4|120|6719.600000008941|M03:连续有效事件不足或事件时间顺序异常。|
|full|auto_product|LJMU-side-walk.mp4|120|6719.600000008941|M03:连续有效事件不足或事件时间顺序异常。|
|full|fixed_full_reference|side-crop.mp4|135.8571428571428|4406.699999988079|direction_unknown_for_precise_event|
|full|auto_product|side-crop.mp4|135.8571428571428|4406.699999988079|direction_unknown_for_precise_event|
|full|fixed_full_reference|side-walk.mp4|—|3160.4000000059605|protocol_not_confirmed|
|full|auto_product|side-walk.mp4|—|3160.4000000059605|protocol_not_confirmed|
|heavy|fixed_full_reference|LJMU-side-bright-walk.mp4|128.57142857142853|8470.699999988079|M03:连续有效事件不足或事件时间顺序异常。|
|heavy|auto_product|LJMU-side-bright-walk.mp4|128.57142857142853|8470.699999988079|M03:连续有效事件不足或事件时间顺序异常。|
|heavy|fixed_full_reference|LJMU-side-left-walk.mp4|113.22207958921695|8259.09999999404|no_rhythm|
|heavy|auto_product|LJMU-side-left-walk.mp4|113.22207958921695|8259.09999999404|no_rhythm|
|heavy|fixed_full_reference|LJMU-side-walk.mp4|—|9195.5|no_rhythm|
|heavy|auto_product|LJMU-side-walk.mp4|—|9195.5|no_rhythm|
|heavy|fixed_full_reference|side-crop.mp4|135.8571428571428|4807.199999988079|direction_unknown_for_precise_event|
|heavy|auto_product|side-crop.mp4|135.8571428571428|4807.199999988079|direction_unknown_for_precise_event|
|heavy|fixed_full_reference|side-walk.mp4|—|6986.20000000298|protocol_not_confirmed|
|heavy|auto_product|side-walk.mp4|—|6986.20000000298|protocol_not_confirmed|

side-walk.mp4 的 Lite/Heavy 两次缺口已在真实浏览器补跑，均为 65 帧、质量 C；未删除困难样本。
