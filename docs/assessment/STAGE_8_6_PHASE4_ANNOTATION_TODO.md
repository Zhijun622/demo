# Phase 4 人工标注待办

## 当前可标注视频

|优先级|视频|用途|当前状态|
|---|---|---|---|
|P0|LJMU-side-bright-walk.mp4|IC/TO、C6 过检诊断|已有 5 个开发 IC；需独立盲法复标与 TO|
|P0|side-crop.mp4|方向失败的端到端漏检|已有 5 个开发 IC；需独立盲法复标与 TO|
|P1|LJMU-side-left-walk.mp4|反方向与身份稳定性|无参考事件|
|P1|LJMU-side-walk.mp4|暗光、主体较小|无参考事件|
|P1|side-walk.mp4|远景、短可用区间|无参考事件|
|P1|LJMU-oblique-45deg.mp4|协议负样本|只标协议区间，不作为侧面事件真值|

## 数据扩容待办

已核实可继续申请/下载的官方来源包括 Health&Gait、Human Gait Videos、DissabledGait、LIVE-GaitNeuroKids 和 GaHu。当前环境访问 Zenodo 时 DNS 解析失败，未下载任何新文件，也未把链接或重复裁切计为独立样本。

现有实际唯一文件 25 个、适用侧面步行 5 个、来源组 6 个、冻结测试视频 0 个；尚未达到 30 段/10 受试者工程目标。新增数据必须按受试者或原始来源分组后再划分开发/冻结测试集。

