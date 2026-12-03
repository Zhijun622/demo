# 8.5 软件测试与验收

|检查|结果|实际观察|
|---|---|---|
|全量 Vitest|PASS|node_modules/.bin/vitest.cmd run --exclude '**/.npm-cache/**'，28 个测试文件、279 项通过。排除的是旧部署副本。原有 272 项保留，本轮新增 7 项。|
|TypeScript、Vite|PASS|npm.cmd run build 执行 tsc --noEmit 与 Vite 生产打包。|
|实片计算回放|PASS|node_modules/.bin/vite-node.cmd scripts/stage85-validation.mjs 对 20 份真实源 PTS 和关键点执行新代码；另 5 份保留原解码拒绝。|
|人工编辑与重算|PASS|python -X utf8 scripts/stage84-distance-browser.py stage85 在本地生产页面导入 LJMU 明亮侧拍，按实际帧标记，删除末点后距离清空；同帧改侧并确认，前后事件导航跳转正确。5 次接触、4 个间隔、2.5 米软件验算输入得到 0.625 米。刷新后完整摘要、自动原件、端点 7/64 与编辑差异一致。|
|跨视频与无值保存|PASS|python -X utf8 scripts/stage84-distance-browser.py stage85-after 验证非法数值、区间改变、更换视频、无有效序列时仅保存距离及刷新恢复。|
|独立双评算法真值|BLOCKED|现有标注为开发资料，缺新受试者及第二名独立标注者。|
|测量学|NOT TESTED|无同步压力计时、实测端点距离及设备间重复性实验。|

新增测试涵盖双侧链交换、平滑交叉、低可见度、连续缺点、躯干相对跃变、非均匀源 PTS、时钟中断、片尾、未确认候选和人工复核门槛。低光照的单元测试用低可见度观测模拟模型输出；暗光实片另有实际关键点回放。原有测试覆盖连续交替、低帧率、静态、视角以及 M02—M05 运算，浏览器覆盖编辑、换片和刷新。

软件交互验收 PASS；工程算法 PARTIAL；测量学 NOT TESTED。浏览器证据位于 .npm-cache/stage84-diagnostics/stage85-distance-ui.json 和 stage85-after-distance-ui.json。
