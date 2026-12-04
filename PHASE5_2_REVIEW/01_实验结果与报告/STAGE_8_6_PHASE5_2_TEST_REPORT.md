# Phase 8.6 Phase 5.2 测试报告

测试日期：2026-12-04（Asia/Shanghai）

## 自动化与构建

| 检查 | 实际命令 | 结果 |
|---|---|---|
| TypeScript | `.\node_modules\.bin\tsc.cmd --noEmit` | PASS，无输出，退出码 0 |
| Phase 5 专项 | `.\node_modules\.bin\vitest.cmd run src\features\motorAssessment\experiments\phase5.test.ts` | PASS，18/18 |
| 全量 Vitest | `.\node_modules\.bin\vitest.cmd run` | PASS，58 个测试文件、613 项测试全部通过；包含 `.npm-cache/site-deploy-*` 中的部署镜像重复测试 |
| 生产构建 | `npm.cmd run build` | PASS，2963 modules transformed，Vite 构建完成 |
| 动态评估 | `.\node_modules\.bin\vite-node.cmd scripts\stage86-phase52-evaluate.ts` | PASS，生成 582 行 E0–E5 与 388 行成对鲁棒性结果 |
| 生产浏览器 | `python scripts\stage86-phase52-browser.py` | PASS，Edge 无头模式实际分析 `side-crop.mp4` |

## 新增专项覆盖

- 两个人工区间使用不同节律时，计算值随实际区间改变；结果中的源 PTS 与源帧范围和计算输入一致。
- 人体中心不动但逐帧躯干尺度变化时，不再制造水平平移。
- M08 在画面镜像且行进方向同步反转后，前倾符号与数值保持一致。
- M06 缺少同侧完整周期时，只能输出明确命名的局部代理，不能冒充原指标。
- M08 前进方向未知时不默认 `forward=1`。
- M11 未人工确认正面机位、对称目标和相同起点时不输出数值。
- M16 的公开单位统一为毫秒；人工事件链中的秒值在出口转换为毫秒。

## 生产浏览器实测

使用生产构建、干净 Edge 配置和公开成人测试视频 `side-crop.mp4`。观察结果：

- 页面加载及本地 MediaPipe 视频分析成功。
- 一次推理后同时呈现 M02–M08、M10 共 8 个相关指标卡片。
- 距离、地线、区间和“人工已确认”默认均为空/未勾选。
- 未写入正式 LocalStorage 历史。
- 刷新后原视频消失，需要重新选择。
- 页面明确说明原视频不会上传或保存。

本次浏览器结果中 M02 为技术估计；M06/M07 因未形成已验证的同侧完整周期而显示局部代理；M08 因前进方向未确认保持无值。该行为与 Phase 5.2 的口径一致。

## 成对鲁棒性

共 388 行，包含 97 个原始组合以及镜像、10 FPS 降采样、静态前后缀三种同源派生，共 291 个变换样本。它们不是独立受试者。

- M08 三个有值样本在 Pose 域镜像并反转行进方向后数值不变。
- 10 FPS 的 M04/M05 在 `LJMU-side-left-walk.mp4` 上出现原视频无值、降采样后有值的现象；由于没有独立 IC 参考，这两个数值不作为准确性证据，仍属待解决的事件稳定性问题。
- 静态前后缀导致 4/97 组合从无值变为候选/待复核，说明动作区间检测仍受静止基线组成影响；已保留在鲁棒性 CSV 中，不隐藏。
- 像素级分辨率、亮度、对比度和真实裁剪没有在旧 Pose 缓存上伪造；需要原始像素视频另测。

## 未完成验证

- M01 真实 10 m 路线、两线同框和独立秒表：BLOCKED。
- M20 真实刺激、实体按钮与响应手同框：BLOCKED。
- M02–M08 独立人工事件/角度参考误差：BLOCKED。
- 儿童、GMFCS 分层和临床效度：NOT TESTED。

软件测试通过不等于临床验证通过。
