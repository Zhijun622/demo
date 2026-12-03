import { formatReading, type Card, type Id } from './demoScoringProfile'
import type { Entry } from './reportRecords'

export const interpretation: Record<Id, { measure: string; boundary: string }> = {
  M01: {measure:'完成实测 10 米的平均速度', boundary:'结合路线、步态连续性、对称性及实际辅具理解。单项速度不能概括步行能力。'},
  M02: {measure:'单位时间内的步数', boundary:'步数增多可来自步幅减小。需要同时查看速度和步长。'},
  M03: {measure:'连续交替落脚点的平均前进距离', boundary:'按首末有效落脚的实测距离计算整段平均值；单步米制长度需另行标定。'},
  M04: {measure:'相邻落脚间隔的相对波动', boundary:'数值变小表示该段节律更一致。步数、步速和漏标都会影响结果。'},
  M05: {measure:'左右平均步时的相对差异', boundary:'差异减小表示本段两侧步时更接近。单凭指数无法判断是哪一侧改变。'},
  M06: {measure:'近镜侧膝弯伸的二维角度范围', boundary:'范围更大仅表示此段弯伸幅度更大。遮挡和出平面转动会改变投影。'},
  M07: {measure:'近镜侧大腿相对躯干的二维活动范围', boundary:'躯干前倾与骨盆动作都会改变角度，幅度没有统一优劣方向。'},
  M08: {measure:'直线行走时躯干前倾的带符号角度', boundary:'正值朝前倾。角度受行进方向、摄像机俯仰和任务阶段影响。'},
  M09: {measure:'行走时躯干中心左右摆动的比例范围', boundary:'应比较相同取景深度。摆动变少可能来自步速或支撑变化。'},
  M10: {measure:'摆动期足尖到地线的相对高度代理值', boundary:'需要确认足尖、地线和摆动区间。代理量无法给出实际离地厘米数。'},
  M11: {measure:'两侧触及范围的相对差异', boundary:'差异缩小可能来自任意一侧的变化。应同时核对各侧幅度与定位条件。'},
  M12: {measure:'静站窗口的躯干左右摆动比例', boundary:'用相同脚位和支撑比较。二维摆动无法代表压力中心或完整平衡能力。'},
  M13: {measure:'站稳到规定事件的持续时间', boundary:'达到协议上限只说明维持到观察结束。姿势失效与支撑改变须分别解释。'},
  M14: {measure:'手腕向前移动量相对躯干长度的比例', boundary:'记录测量侧及座椅支撑，不能直接由比例推算手臂长度或三维距离。'},
  M15: {measure:'双手交替入区间隔的相对波动', boundary:'数值变小表示本段交替间隔更均匀。还需核对触及顺序与有效步数。'},
  M16: {measure:'左右腕达到约定启动条件的时间差', boundary:'时间差缩小表示启动时刻更接近。启动门槛须先完成独立验证。'},
  M17: {measure:'开始口令至坐回椅面的总用时', boundary:'总用时受座椅、路线和辅具影响。需结合各阶段定位发生变化的环节。'},
  M18: {measure:'转身完成用时和确认换步次数', boundary:'更短的用时与更少的步数都应结合转身方向、站稳表现和辅具理解。'},
  M19: {measure:'绕障通过时间和经人工确认的接触次数', boundary:'速度和接触次数可能朝不同方向变化。比较需要相同障碍布局。'},
  M20: {measure:'合格绿灯至可见按键事件的时间中位数', boundary:'结合有效、漏响应及无效试次数理解。视频时钟需要硬件参照才能评价物理反应时间。'},
}

export function explainReading(card: Card, row: Entry) {
  if (row.status !== '已完成' || row.grade === 'C' || !row.reading || !Number.isFinite(row.reading.value))
    return row.explanation ?? '本次证据未形成可用测量。请查看复核状态与质量。'
  const value = formatReading(row.reading.value, card.unit) + ' ' + card.unit
  const prefix = card.id === 'M01' && row.duration !== undefined && row.distance !== undefined
    ? '源视频两次躯干过线相隔 '+walkingTime(row.duration)+' 秒，区间距离 '+row.distance+' m。' : ''
  const gait=row.gait
  const steps=!gait?'':gait.method==='rhythm'?'依据双足分合周期估计，未确认实际落脚时刻。':
    gait.method==='stride'?'依据同侧完整周期估计步频。':
    (gait.method==='reviewed'?'人工复核 ':'自动识别 ')+gait.events.length+' 次落脚，计算 '+gait.steps+' 个完整步'+(gait.distance!==null?'，实测 '+gait.distance+' m':'')+'。'
  const count = row.reading.count === undefined ? '' : '，'+(card.id==='M18'?'换步':'独立接触')+' '+row.reading.count+' 次'
  const end = row.endReason ? '。结束原因为'+row.endReason : ''
  return prefix+steps+'本次'+interpretation[card.id].measure+'为 '+value+count+end+'。'
}

export function explainChange(card: Card, before: Entry | undefined, after: Entry | undefined) {
  if (!before?.reading || !after?.reading || before.grade==='C' || after.grade==='C' ||
    before.status!=='已完成' || after.status!=='已完成') return '两次均有可用测量后显示变化。'
  if (!before.conditions || before.conditions!==after.conditions || before.protocol!==after.protocol)
    return '两次采集条件或协议未能确认一致，保留各次结果。'
  const diff = after.reading.value - before.reading.value
  const direction = diff===0 ? '两次读数相同' : (diff>0?'增加 ':'减少 ')+formatReading(Math.abs(diff),card.unit)+' '+card.unit
  const countChange = before.reading.count!==undefined && after.reading.count!==undefined
    ? '，计数由 '+before.reading.count+' 次变为 '+after.reading.count+' 次' : ''
  const stopping = card.id==='M13' ? '。前测结束原因为'+(before.endReason??'未记录')+'，后测为'+(after.endReason??'未记录') : ''
  return interpretation[card.id].measure+direction+countChange+stopping+'。'+interpretation[card.id].boundary
}

export function walkingTime(seconds: number) {
  return seconds.toPrecision(12)
}

export function consistentWalkingTime(start: number | null, end: number | null, value: number, elapsed?: number, distance?: number) {
  if (start===null || end===null || !Number.isFinite(start) || !Number.isFinite(end) || end<=start || distance!==10 || elapsed!==end-start) return false
  return Number.isFinite(value) && Math.abs(value-distance/elapsed) <= 1e-10 * Math.max(1,Math.abs(value))
}

