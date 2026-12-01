import dictionary from './dictionary.json'
import { metricCards } from '../videoAnalysis/videoTasks'
export type Id = keyof typeof dictionary
export const demoLabel = '演示数据 · 非真实儿童测评结果 · 非临床诊断依据'
export const groups = ['步态时空与对称性','步态运动学与躯干控制','足部运动与运动质量','平衡能力','上肢功能与协调','功能移动与灵敏性','反应能力']
const groupIndex = [0,0,0,0,0,1,1,1,1,2,4,3,3,4,4,4,5,5,5,6]
const ability = ['基础步行能力与移动效率','步行节律控制','步幅与向前推进','步行节律稳定性','两侧步行协调','膝关节弯伸幅度','髋关节弯伸幅度','躯干前后姿势控制','躯干左右控制','摆动期抬脚与清障','双臂触及的对称性','站立时身体左右摆动','维持约定站姿','向前伸手的活动范围','左右手交替动作节律','双手同时启动的协调','起立、行走和坐回的效率','转身效率与步数','绕障与避免接触','看到提示后按键的速度']
const units = ['m/s','步/分','m','%','%','°','°','°','躯干长度比','腿长比','%','躯干长度比','秒','躯干长度比','%','ms','秒','秒','秒','ms']
const pairs = [[.55,.68],[78,85],[.35,.39],[18,14],[20,14],[38,43],[26,30],[16,13],[.18,.14],[.04,.05],[22,15],[.12,.09],[15,21],[.38,.44],[23,17],[180,135],[19,16],[4.2,3.7],[14,12],[620,510]]
// Fictional story anchors, not thresholds. For amplitude and cadence use a scenario target.
const targets = [.75,88,.42,10,8,45,32,12,.10,.06,10,.07,25,.5,12,100,14,3,10,450]
const starts = [65,62,64,63,60,66,65,64,63,60,65,62,60,63,64,60,63,64,65,60]
export const tasks = {
 A:'直线行走',B:'静态站立',C:'上肢触及',D:'双手协调',E:'起立、行走与转身',F:'绕障碍',G:'红绿灯反应',
}
const actions = [
 '舒适行走，躯干依次通过实测相距十米的两条线。','连续直走，选取可看清双脚的区间。','连续直走，拍清双脚。量出系统标出的首末落脚位置之间的实际距离。','按平时节奏连续走，保持左右脚着地全程可见。','连续行走，拍清左右脚，系统按落地侧统计步时。','侧向镜头连续走，标出近侧脚相邻两次落地。','侧向镜头连续走，确认前进方向和近侧脚完整周期。','经过水平机位前的直线路段，标出开始和结束。','朝向镜头沿中线走，仅选取与标定位置深度接近的路段。','侧向镜头行走，拍清地线、脚离地及再次落地。','坐稳，左右手分别从静止起点伸向对称放置的目标。','按专业人员批准的脚位站稳，先录静止基线，再保持站姿。','在约定脚位和支撑下站稳，记录站稳到结束。','坐稳并侧对镜头，从静止位置向前伸手，再放松。','坐稳，左右手交替碰指定目标，逐次确认碰到的时刻。','双手先静止，看到提示后一起向目标伸出。','坐好，按可见开始提示起立，向标志行走、转身、返回并坐回。','从开始转向到面向目标站稳，逐次确认换步。','沿固定路线绕过可见软障碍，标出起终点和独立接触。','坐稳，看绿灯按一次，红灯等待，让屏幕、手和实体按钮同框。']
export const demoOnly: Partial<Record<Id,string>> = {M10:'缺少地线及摆动期标定',M16:'双手启动位移与持续时间门槛待验证'}
export const catalog = metricCards.map(([code,name,task,view],i)=>{
 const id=code as Id
 const family = i<10?'A':i===10||i===13?'C':i===11||i===12?'B':i<16?'D':i<18?'E':i===18?'F':'G'
 const [pre,post]=pairs[i]
 const target=targets[i]
 const score=(v:number)=>Math.round(Math.max(0,Math.min(100,100-(100-starts[i])*Math.abs(v-target)/Math.abs(pre-target))))
 const count = id==='M18'?[5,4]:id==='M19'?[2,1]:null
 const composite=(v:number,n:number)=>Math.round((score(v)+Math.min(100,Math.max(0,60+20*((count?.[0]??0)-n))))/2)
 return {id,name,task,view,group:groups[groupIndex[i]],family:tasks[family],ability:ability[i],action:actions[i],unit:units[i],
 ...dictionary[id],...(id==='M03'?{
 capture:'侧面直线行走。使用同一连续区间的首末有效落脚地面实测距离。',
 points:'双侧髋、膝、踝、足跟和足尖。用卷尺实测首末有效落脚点之间沿行进方向的地面距离。',
 quality:'技术置信度依据所选区间内的轨迹连续性、左右交替和有效源帧。仅在距离有效且事件合格时输出。',
 formula:'新版：首末有效落脚的实测距离 ÷（连续交替落脚事件数 − 1），单位 m。',
 missing:'距离缺失、左右脚落脚不足或交替异常时不计算。仅给出区间平均步长。'
 }:{}),pre,post,preScore:count?composite(pre,count[0]):score(pre),postScore:count?composite(post,count[1]):score(post),target,count,
 mode:demoOnly[id]?'演示专用':['M02','M03','M04','M05'].includes(id)?'自动足地事件':['M06','M07','M08','M09','M11','M12','M14'].includes(id)?'二维代理 · 人工选段':'人工辅助'}
})
export type Card = typeof catalog[number]


export function formatReading(n:number,unit:string){return n.toFixed(unit.includes('比')?5:2)}
