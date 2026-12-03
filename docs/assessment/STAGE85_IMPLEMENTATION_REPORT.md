# 8.5 实施记录

本轮在 8.4 本地工作区基础上修改运动评估的 M02—M05。应用入口沿用现有运动功能评估页面。

|环节|代码|可见变化|
|---|---|---|
|自动检测|footIdentity.ts、gaitDetection.ts、walkingTracks.ts|区分前摆峰与首次接触。候选保留模型给出的侧别、身份核查结果、五点最低质量、源帧与 PTS。|
|逐帧观看|footTrajectories.ts、FootTrajectories.tsx、VideoAnalysisResult.tsx|可展开左右踝相对髋轨迹，断点留空。源帧骨架、上一/下一事件及时间轴用于找到原始画面。|
|人工修订|AutoGaitReview.tsx、reviewedContacts.ts|可从空序列标记，也可载入候选。在当前帧点人物左脚或右脚可新增、改侧并确认；每行可以删除。整体确认无法使未逐帧确认的候选生效。|
|端点与保存|AutoGaitReview.tsx、ExtendedVideo.tsx、reportRecords.ts|端点、侧别、区间、视频或人工行进方向改变时解除旧距离绑定。正值摘要记录端点源帧；事件保留对应 PTS。记录原始候选、逐次带时间的增删差异及最终确认状态。|

本地存储沿用旧键，新增的 review 字段可缺省。新算法使用 gait-auto.3；旧摘要可读取，协议版本不同的前后测应分开解释。视频和逐帧轨迹不随用户摘要保存。用于工程复核的诊断脚本单独写入本机测试目录。

软件交互验证通过。自动事件逐侧准确性仍受限，见验证报告。
