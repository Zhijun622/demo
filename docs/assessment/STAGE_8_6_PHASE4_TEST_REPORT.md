# Phase 4 软件与实验复测报告

## 已执行

|检查|命令/证据|结果|
|---|---|---|
|Phase 3+4 定向测试|`vitest ... phase3.test.ts phase4.test.ts`|PASS，37/37|
|源码目录测试|`vitest run --dir src`|PASS，31 文件、326/326|
|仓库全量测试|`vitest run`|PASS，57 文件、595/595；包含部署镜像的既有重复测试|
|依赖清单|`npm.cmd ls --depth=0`|PASS；MediaPipe Tasks Vision 1.2.3，React 18.3.1，TypeScript 5.8.3，Vitest 3.2.7|
|TypeScript|`tsc.cmd --noEmit`|PASS|
|生产构建|`npm.cmd run build`|PASS；2948 模块，11.62 秒|
|实验重算|`vite-node scripts/stage86-phase4-evaluate.ts`|PASS；140 基线、52 事件评价、12 节律、100 质量、20 指标、32 模型记录|
|标注工具浏览器复测|`python -X utf8 scripts/stage86-phase4-browser.py`|PASS；11 项交互全部通过|
|生产视频复核回归|`python -X utf8 scripts/stage84-distance-browser.py stage85`|PASS；导入、逐帧事件、距离绑定、保存与刷新|
|联网完整闭环|`python -X utf8 scripts/stage83-demo-browser.py online`|PASS；20 项、两款游戏、前后测、报告与持久化|
|离线完整闭环|`python -X utf8 scripts/stage83-demo-browser.py offline`|PASS；同一完整闭环在外网断开条件通过|
|视频哈希|结果 JSON `cacheAudit`|PASS，20/20 匹配|
|PTS 对应|结果 JSON `cacheAudit`|PASS，数量差 0、时间不一致 0|
|重建证据保留|`rebuildPreservationLostIssues`|PASS，丢失 0|
|数据扩容下载|Zenodo 官方样例|BLOCKED，运行环境 DNS 无法解析；未伪造下载|
|独立准确率|独立双评/同步参考|BLOCKED，当前为 0|
|冻结测试集|按受试者/来源隔离|BLOCKED，当前为 0|

## 浏览器复测明细

无视频禁止写事件、真实源 PTS/源帧导航、事件新增、最近操作撤销、带 SHA-256 导出、换视频清空、跨视频导入阻断、同视频继续编辑、删除后撤销、盲法/对照模式和 object URL 清理均通过。该复测只验证工具机制，不生成任何人工参考标签。

## 测试中发现并修正的问题

- 第一次 TypeScript 检查发现新增测试夹具把必填 ISO 时间写为 `null`；生产实现未受影响，夹具修正后类型检查和构建通过。
- 标注工具浏览器脚本首次重复选择同一文件时没有触发 `change`，随后又暴露 CDP 临时 nodeId 失效；改为清空 input 值并使用稳定的 remote object 后，最终 11 项全部通过。这是测试驱动修正，没有隐藏失败记录。
- `stage83-demo-browser.py` 第一次漏传 `online/offline` 参数而退出；按脚本实际参数分别重跑，两种模式均通过。

未执行真人独立标注、压力板同步或儿童/GMFCS 人群试验；这些项目保持 BLOCKED/NOT TESTED。

