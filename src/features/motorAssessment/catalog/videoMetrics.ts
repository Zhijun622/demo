import {requiredPoints} from './metricPoints'
import {jointVisible, type AnalyzedFrame} from '../videoAnalysis/videoQualityChecker'
import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'
import type {Id} from './demoScoringProfile'
export type Mark={label:string;time:number}
export type Reading={value:number;count?:number; phases?:number[]}
export interface BimanualOnsetTrial { cueTime:number; leftOnsetTime:number|null; rightOnsetTime:number|null }
const start='开始', end='结束', left='左侧', right='右侧', base='基线开始', ready='基线结束'
export const labels:Partial<Record<Id,string[]>>={
 M02:[left,right],M04:[left,right],M05:[left,right],M06:['近侧着地'],M07:['近侧着地'],M08:[start,end],
 M09:[base,ready,start,end],M11:[base,ready,'左手开始','左手结束','右手开始','右手结束'],M12:[base,ready,start,end],
 M14:[base,ready,start,end],M15:[left,right],M16:['提示','左手启动','右手启动'],M17:['开始口令','站起','开始转身','完成转身','坐回'],
 M18:[start,'换步',end],M19:[start,'独立接触',end]}
const mean=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length
const diff=(v:number[])=>v.slice(1).map((x,i)=>x-v[i])
const percentile=(v:number[],p:number)=>{const sorted=[...v].sort((a,b)=>a-b);const at=p*(v.length-1)
 return sorted[Math.floor(at)]+(at%1)*(sorted[Math.ceil(at)]-sorted[Math.floor(at)])}
const cv=(v:number[])=>100*Math.sqrt(v.reduce((s,x)=>s+(x-mean(v))**2,0)/(v.length-1))/mean(v)
const si=(a:number,b:number)=>200*Math.abs(a-b)/(a+b)
export function measureM16Trials(trials:readonly BimanualOnsetTrial[]){
 const valid:number[]=[],reasons:string[]=[]
 for(const [index,trial] of trials.entries()){
  if(!Number.isFinite(trial.cueTime)){reasons.push(`试次 ${index+1} 缺少提示时刻`);continue}
  if(trial.leftOnsetTime===null||trial.rightOnsetTime===null){reasons.push(`试次 ${index+1} 仅一侧启动`);continue}
  if(!Number.isFinite(trial.leftOnsetTime)||!Number.isFinite(trial.rightOnsetTime)){reasons.push(`试次 ${index+1} 的启动时刻无效`);continue}
  if(trial.leftOnsetTime<trial.cueTime||trial.rightOnsetTime<trial.cueTime){reasons.push(`试次 ${index+1} 存在提示前动作`);continue}
  valid.push(Math.abs(trial.leftOnsetTime-trial.rightOnsetTime)*1000)
 }
 if(valid.length<2)return {value:null,validTrials:valid.length,reasons:[...reasons,'至少需要两次提示后双侧均实际启动的试次。']}
 const sorted=valid.sort((a,b)=>a-b),middle=Math.floor(sorted.length/2)
 return {value:sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2,validTrials:valid.length,reasons}
}
// Grade only the selected metric window. Keep the original analysis and all source PTS intact.
export function reviewMetric(id:Id,a:VideoAnalysis,marks:Mark[],side:boolean,forward:number){
 const reject=(reason:string)=>({reading:null,reason})
 if(!marks.length)return reject('请先标记本任务的动作事件。')
 if(a.quality.rejectedTimestamps)return reject('源时间戳异常，无法可靠定位事件。')
 const selected=a.frames.filter(f=>f.time>=marks[0].time && f.time<=marks.at(-1)!.time)
 const joints=requiredPoints(id,side)
 if(selected.some(f=>f.issues.some(x=>['absent','multiple','scene_change'].includes(x))))return reject('所选区间含无人、多人或切镜，请选择连续动作。')
 const valid=selected.filter(f=>joints.every(j=>jointVisible(f.points[j])))
 if(valid.length<2||valid.length<selected.length*.8 || marks.some(m=>!valid.some(f=>f.time===m.time)))return reject('当前指标所需关键点或标记帧不清晰，请核对事件和取景。')
 const dt=percentile(diff(selected.map(f=>f.time)),.5)
 if(valid.some((f,i)=>i>0&&f.time-valid[i-1].time>Math.min(.25,3.1*dt)))return reject('当前指标关键点连续缺失，无法确认完整动作。')
 const reading=calculate(id,{...a,frames:valid,quality:{...a.quality,confidence:'B'}},marks,side,forward)
 return {reading,reason:reading?'':'请按提示补齐或核对标记次序、次数及参考区间。'}
}
export function calculate(id:Id,a:VideoAnalysis,marks:Mark[],nearLeft:boolean,forward:number):Reading|null {
 const keys=labels[id]
 if(!keys||a.quality.confidence==='C'||a.quality.rejectedTimestamps||!marks.length)return null
 const times=marks.map(m=>m.time), gaps=diff(times)
 if(gaps.some(x=>x<=0)||marks.some(m=>!keys.includes(m.label)||!a.frames.some(f=>f.time===m.time)))return null
 const window=(s:number,e:number)=>a.frames.filter(f=>f.time>=s&&f.time<=e)
 const frames=window(times[0],times[times.length-1])
 const joints=requiredPoints(id,nearLeft)
 if(frames.length<2||frames.some((f,i)=>f.issues.some(k=>['absent','multiple','scene_change'].includes(k))||
 joints.some(j=>!jointVisible(f.points[j]))||(i>0&&f.time-frames[i-1].time>.25)))return null
 const point=(f:AnalyzedFrame,j:number)=>({x:f.points[j]!.x*a.metadata.width,y:f.points[j]!.y*a.metadata.height})
 const shoulder=nearLeft?11:12, hip=shoulder+12
 const first=marks[0].label,last=marks.at(-1)!.label
 const exact=marks.length===keys.length&&keys.every((k,i)=>k===marks[i].label)
 const bySide=(label:string)=>gaps.filter((_,i)=>marks[i+1].label===label)
 const rhythm={
  M02:()=>60/mean(gaps),
  M04:()=>cv(gaps),
  M05:()=>si(mean(bySide(left)),mean(bySide(right))),
  M15:()=>cv(gaps),
 }
 function angle(frame:AnalyzedFrame,kind:'knee'|'hip'|'lean'){
  const H=point(frame,hip),S=point(frame,kind==='knee'?hip+4:shoulder)
  if(kind==='lean')return Math.hypot(S.x-H.x,S.y-H.y)>0?Math.atan2(forward*(S.x-H.x),H.y-S.y)*180/Math.PI:NaN
  const K=point(frame,hip+2)
  const ax=kind==='knee'?H.x-K.x:H.x-S.x,ay=kind==='knee'?H.y-K.y:H.y-S.y
  const bx=kind==='knee'?S.x-K.x:K.x-H.x,by=kind==='knee'?S.y-K.y:K.y-H.y
  if(Math.hypot(ax,ay)*Math.hypot(bx,by)<1e-8)return NaN
  const dot=ax*bx+ay*by
  return kind==='knee'?180-Math.atan2(Math.abs(ax*by-ay*bx),dot)*180/Math.PI:
    Math.atan2(forward*(ay*bx-ax*by),dot)*180/Math.PI
 }
 function cycles(kind:'knee'|'hip'){
  return mean(gaps.map((_,i)=>{
   const v=window(times[i],times[i+1]).map(f=>angle(f,kind))
   if(v.length<3||diff(v).some(n=>Math.abs(n)>180))return NaN
   return Math.max(...v)-Math.min(...v)
  }))
 }
 function center(f:AnalyzedFrame,j:number){
  const p=point(f,j),q=point(f,j+1)
  return {x:(p.x+q.x)/2,y:(p.y+q.y)/2}
 }
 function baselineLength(){
  return percentile(window(times[0],times[1]).map(f=>{
   const s=id==='M14'?point(f,shoulder):center(f,11),h=id==='M14'?point(f,hip):center(f,23)
   return Math.hypot(s.x-h.x,s.y-h.y)
  }),.5)
 }
 function sway(){
  const B=baselineLength()
  const centers=window(times[2],times[3]).map(f=>(center(f,11).x+center(f,23).x)/2/B)
  // Subtracting a fixed baseline or fixed centerline cancels in the percentile range.
  return percentile(centers,.95)-percentile(centers,.05)
 }
 function reach(from:number,to:number,side:number){
  const segment=window(from,to),B=baselineLength()
  const relative=(f:AnalyzedFrame)=>{const w=point(f,side+4),s=point(f,side);return {x:w.x-s.x,y:w.y-s.y}}
  const origin=relative(segment[0])
  return Math.max(...segment.map(f=>{
   const p=relative(f)
   return (id==='M14'?forward*(p.x-origin.x):Math.hypot(p.x-origin.x,p.y-origin.y))/B
  }))
 }
 const metric:Partial<Record<Id,()=>Reading>>={
  M02:()=>({value:rhythm.M02()}),M04:()=>({value:rhythm.M04()}),M05:()=>({value:rhythm.M05()}),
  M06:()=>({value:cycles('knee')}),M07:()=>({value:cycles('hip')}),
  M08:()=>({value:percentile(frames.map(f=>angle(f,'lean')),.5)}),
  M09:()=>({value:sway()}), M12:()=>({value:sway()}),
  M11:()=>({value:si(reach(times[2],times[3],11),reach(times[4],times[5],12))}),
  M14:()=>({value:reach(times[2],times[3],shoulder)}), M15:()=>({value:rhythm.M15()}),
  M16:()=>({value:Math.abs(times[1]-times[2])*1000}),
  M17:()=>({value:times.at(-1)!-times[0],phases:gaps}),
  M18:()=>({value:times.at(-1)!-times[0],count:marks.length-2}),
  M19:()=>({value:times.at(-1)!-times[0],count:marks.length-2}),
 }
 if(id in rhythm){
  if(!gaps.length||marks.some((m,i)=>i>0&&m.label===marks[i-1].label))return null
 }else if(id==='M18'||id==='M19'){
  if(first!==start||last!==end||marks.slice(1,-1).some(m=>m.label!==keys[1]))return null
 }else if(id==='M06'||id==='M07'){
  if(!gaps.length)return null
 }else if(!exact)return null
 const result=metric[id]?.()
 return result&&Number.isFinite(result.value)?result:null
}
