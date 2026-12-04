# Phase 5.2 最终补充修复测试运行日志

日期：2026-12-04

## 动态实验

命令：

```powershell
.\node_modules\.bin\vite-node.cmd scripts\stage86-phase52-evaluate.ts
```

最终结果：PASS。生成 291 行 F0/F1/F2 结果、108 条事件审计记录、Lite/Full 各 42 条有限对照记录。F2 为 68 个适用组合中 0 个正式值、5 个技术估计；29 个非适用组合错误数值 0，协议错误接受 0。

## 相关测试

命令：

```powershell
.\node_modules\.bin\vitest.cmd run src/features/motorAssessment/experiments/phase5.test.ts src/features/motorAssessment/catalog/catalog.test.ts src/features/motorAssessment/videoAnalysis/qualityRegression.test.ts src/features/motorAssessment/videoAnalysis/videoAnalysis.test.ts src/services/pose/poseLandmarker.test.ts
```

结果：PASS，9 个测试文件、173 项测试通过。测试发现 `.npm-cache/site-deploy-*` 中存在旧部署镜像副本，因此同名旧测试也被 Vitest 收集；其结果同样通过。

## 全量 Vitest

首次命令：

```powershell
.\node_modules\.bin\vitest.cmd run
```

首次结果：FAIL，58 个正常测试文件和 619 项测试均通过，但 `PHASE5_2_REVIEW/03_实验脚本与测试/phase5.test.ts` 被当成项目测试收集；该文件是独立审查包中的复制件，脱离原目录后无法解析 `./phase5Execution`。没有修改或删除审查包。

修复：在现有 `vite.config.ts` 的 Vitest 排除项中加入 `PHASE5_2_REVIEW/**`，避免交付资料副本被当作源码测试。

复测命令相同。最终结果：PASS，58 个测试文件、619 项测试全部通过。

## TypeScript

命令：

```powershell
.\node_modules\.bin\tsc.cmd --noEmit
```

结果：PASS，无类型错误。

## 生产构建

命令：

```powershell
npm.cmd run build
```

结果：PASS。Vite 6.4.6 转换 2963 个模块并生成生产资源；最终构建总耗时约 11.64 秒。

## 生产浏览器复测

命令：

```powershell
python scripts\stage86-phase52-browser.py
```

第一次结果：FAIL。沙箱内 Vite 显示已监听 `127.0.0.1:4322`，但端口探测无法连接，脚本真实报错为 `RuntimeError: server unavailable`。

随后在允许本机 localhost 和无头 Edge 的环境中复测。检查过程中发现 Windows `.cmd` 包装进程退出后曾残留一个本项目 Vite 子进程；脚本改为直接启动 Node/Vite、启用 `--strictPort`，并确认残留 PID 的命令行为本项目预览后终止。最终在端口 4322 的最新生产构建上复测 PASS，结束后确认端口已释放。检查项包括：生产页加载、分析前测量输入、公开成人视频实际分析、本地 Lite 模型记录、一次推理多指标卡片、无虚假用户确认、无效区间阻断、地线视觉标记、正式 LocalStorage 不变、刷新需重选视频和本地生命周期说明。完整结果见 `PHASE5_2_FINAL_BROWSER_RESULTS.json`。

## 已知未验证项

没有独立人工 IC/TO、真实 10 米、真实刺激/实体按钮硬件时间和临床人群参考，因此独立误差合格率保持 BLOCKED；未用自动化测试结果替代这些真值。
