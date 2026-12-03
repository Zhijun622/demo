# M01–M10 指标依赖矩阵

|指标|关键点|精确事件|侧别|距离|方向|校准|最少事件|技术替代|不可替代条件|
|---|---|---|---|---|---|---|---|---|---|
|M01|躯干参考点|not_required|not_required|required|optional|required|2|人工标记躯干过线时刻|实测距离与同一参考点过线|
|M02|双侧踝/跟/趾或身份不变双足信号|optional|optional|not_required|not_required|not_required|4|明确标注的节律估计|连续真实行走及足够时间分辨率|
|M03|连续步事件|required|optional|required|required|required|2|—|首末事件间实测米数，不能由像素臆造|
|M04|连续真实步事件|required|optional|not_required|optional|not_required|3|无侧别但连续真实接触事件|不能用平均节律替代逐步间隔|
|M05|连续真实步事件|required|required|not_required|optional|not_required|4|—|全段一致的左右分组；中途侧别交换会破坏结果|
|M06|近侧髋/膝/踝|not_required|required|not_required|not_required|optional|0|人工选择有效周期|近侧关节持续可见|
|M07|近侧肩/髋/膝|not_required|required|not_required|not_required|optional|0|人工选择有效周期|近侧关节持续可见|
|M08|双肩/双髋|not_required|not_required|not_required|not_required|optional|0|—|躯干投影与机位定义一致|
|M09|双肩/双髋|not_required|not_required|not_required|not_required|optional|0|—|正面机位与躯干持续可见|
|M10|近侧踝/跟/趾及尺度参考|not_required|required|not_required|not_required|required|0|明确标注为二维代理值|足部可见与有效尺度参考|

M02 同时报告“精确事件步频”和“节律估计”，不混名。M03 无距离即空值。M04 允许无侧别但真实、连续的接触事件，不允许以平均节律替代逐步间隔。M05 全局左右交换不改变绝对不对称值，但中途交换会改变分组并要求复核。M06–M10 不再被不相关的精确足地事件失败连带阻断。