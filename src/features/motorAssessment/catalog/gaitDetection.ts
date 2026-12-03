import type { Id } from './demoScoringProfile'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible, type AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'

import { separationRhythm } from './walkingRhythm'
import { depthScaleRatio, periodicContacts, walkingDirection, type CandidateTrace } from './walkingTracks'

import {identityIssue} from './footIdentity'
export const gaitProtocol = 'gait-auto.3'
export function isAutoGait(id: Id): id is 'M02'|'M03'|'M04'|'M05' {
  return id==='M02'||id==='M03'||id==='M04'||id==='M05'
}
export interface FootContact {
  eventId:string; side:'left'|'right'; eventType:'initial_contact'|'excursion_peak'; timestamp:number; sourceFrame:number
  identity?:'known'|'UNKNOWN'; issue?:string; verified?:boolean; minLandmarkQuality?:number
  confidence:'A'|'B'; x:number; y:number
}
export interface GaitEvidence {
  events:FootContact[]; grade:'A'|'B'|'C'; reason:string; coverage:number; fps:number; path?:'contact'|'alternating'|'stride'|'reviewed'; viewConflict?:boolean; filled?:number; compensated?:{side:string;time:number}[]; sideCoverage?:number[]; rhythm?:ReturnType<typeof separationRhythm>
}
const mean = (values:number[]) => values.reduce((sum,x)=>sum+x,0)/values.length
const quantile = (values:number[],q:number) => [...values].sort((a,b)=>a-b)[Math.floor((values.length-1)*q)]
const median = (values:number[]) => quantile(values,.5)
const sides = ['left','right'] as const
function foot(frame:AnalyzedFrame, side:number, width:number, height:number) {
  const [hip,knee,ankle,heel,toe]=[23,25,27,29,31].map(j=>frame.points[j+side])
  if(frame.issues.some(issue=>issue==='multiple'||issue==='scene_change'||issue==='absent') ||
    !hip||!knee||!ankle||!heel||!toe||![hip,knee,ankle,heel,toe].every(jointVisible))return null
  const contact=heel.y>=toe.y?heel:toe
  const length=Math.hypot((hip.x-knee.x)*width,(hip.y-knee.y)*height)+
    Math.hypot((knee.x-ankle.x)*width,(knee.y-ankle.y)*height)
  return { x:(heel.x+toe.x)*width/2,y:contact.y*height, ankle:ankle.y*height, hip:hip.x*width,length,
    marker:contact, quality:Math.min(...[hip,knee,ankle,heel,toe].map(x=>Math.min(x.visibility,x.presence??1))) }
}
function strictContacts(analysis:VideoAnalysis,start:number,end:number,direction:1|-1,trace?:CandidateTrace[]):GaitEvidence {
  const first=analysis.frames.findIndex(frame=>frame.time===start)
  const last=analysis.frames.findIndex(frame=>frame.time===end)
  const frames=first>=0&&last>first?analysis.frames.slice(first,last+1):[]
  const fps=frames.length>1?(frames.length-1)/(end-start):0
  const {width,height}=analysis.metadata
  const tracks=sides.map((_,side)=>frames.map(f=>foot(f,side,width,height)))
  const coverage=frames.length?frames.filter((_,i)=>tracks.every(track=>track[i]!==null)).length/frames.length:0
  const events:FootContact[]=[]
  const rejected=(reason:string):GaitEvidence=>({events,grade:'C',reason,coverage,fps})
  if(!frames.length||!Number.isFinite(fps)||fps<20-1e-6||analysis.quality.rejectedTimestamps||
    frames.some((f,i)=>i>0&&(f.time<=frames[i-1].time||f.time-frames[i-1].time>.085)))
    return rejected('请选取时间连续、实际采样至少 20 帧/秒的完整行走区间。')
  if(coverage<1)return rejected('区间内有足部或躯干遮挡、追踪中断或剪辑。请缩短到双方脚都清楚的一段。')
  for(const [side,raw] of tracks.entries()){
    const samples=raw.map(p=>p!)
    const length=median(samples.map(p=>p.length))
    if(!Number.isFinite(length)||length<20)return rejected('人体投影太小，足地事件无法可靠定位。')
    const pelvisAdvance=direction*(samples.at(-1)!.hip-samples[0].hip)/length
    if(pelvisAdvance<.3)return rejected('未检测到所选方向上的直线前进，请核对方向、机位和行走区间。')
    const pelvisSpeed=pelvisAdvance/(end-start)
    const ground=quantile(samples.map(p=>p.y),.90)
    const features=samples.map((sample,i)=>{
      const neighbors=samples.slice(Math.max(0,i-1),i+2)
      return {x:median(neighbors.map(p=>p.x)),y:median(neighbors.map(p=>p.y)),
        ankle:median(neighbors.map(p=>p.ankle)), relative:direction*(sample.x-sample.hip)/length}
    })
    let armed=false
    let swingTime=start
    let previousCandidate=-Infinity
    let settled=0
    for(let i=1;i<frames.length;i++){
      const prev=features[i-1], current=features[i], t=frames[i].time
      const dt=t-frames[i-1].time
      const speed=direction*(current.x-prev.x)/length/dt
      const falling=(current.y-prev.y)/length/dt
      const ankleSpeed=(current.ankle-prev.ankle)/length/dt
      if(Math.hypot(current.x-prev.x,current.y-prev.y)/length> .23)
        return rejected('足部轨迹出现跳变，请核对遮挡或左右侧跟踪。')
      const raised=(ground-current.y)/length
      if(raised>.052&&speed>Math.max(.20,pelvisSpeed*.8)){
        if(!armed)swingTime=t
        armed=true
        settled=0
      }
      if(!armed||t-swingTime<.065||t-previousCandidate<.25)continue
      const near=raised<.035&&raised>-.065
      const slow=Math.abs(speed)<Math.max(.20,pelvisSpeed*.65)
      const next=features[i+1]
      trace?.push({stage:'摆动后支撑检查',side:sides[side],time:t,frame:first+i+1,
        decision:!near?'未接近足底参考':!slow?'水平速度未减慢':Math.abs(falling)>=.4?'足底仍在升降':
          Math.abs(ankleSpeed)>=.75?'踝仍在升降':!next||Math.abs(next.x-current.x)/length>=.035?'缺少后继稳定帧':'等待连续两帧及前摆位置',
        values:[raised,speed,falling,ankleSpeed]})
      if(near&&slow&&Math.abs(falling)<.4&&Math.abs(ankleSpeed)<.75&&next&&Math.abs(next.x-current.x)/length<.035){
        if(++settled<2)continue
        const index=i-1
        const sample=samples[index]
        const forward=features[index].relative
        if(forward<-.07){armed=false;settled=0;continue}
        const timestamp=frames[index].time
        events.push({eventId:'ic-'+sides[side]+'-'+(first+index+1),side:sides[side],eventType:'initial_contact',
          timestamp,sourceFrame:first+index+1,x:sample.marker.x,y:sample.marker.y,confidence:fps>=29.9&&sample.quality>=.8?'A':'B'})
        previousCandidate=timestamp
        armed=false
        settled=0
      }else settled=0
    }
  }
  events.sort((a,b)=>a.timestamp-b.timestamp)
  if(events.length<2)return rejected('连续可见落脚不足两次。请使用较长的固定侧面行走片段。')
  const intervals=events.slice(1).map((event,i)=>event.timestamp-events[i].timestamp)
  const typical=median(intervals)
  if(events.some((event,i)=>i>0&&event.side===events[i-1].side)||
    intervals.some(dt=>dt<.18||dt>2.5||(intervals.length>=3&&dt>typical*1.85)))
    return rejected('候选存在同侧重复、间隔异常或可能漏检。请重新选择连续交替落脚区间。')
  return {events,coverage,fps,grade:events.every(x=>x.confidence==='A')?'A':'B',reason:''}
}

export function detectContacts(a:VideoAnalysis,start:number,end:number,direction:1|-1,trace?:CandidateTrace[]):GaitEvidence {
  const evidence=detectSequence(a,start,end,direction,trace)
  const events=evidence.events.map(event=>{
    const issue=identityIssue(a,event.sourceFrame-1,event.side)
    const frame=a.frames[event.sourceFrame-1],offset=event.side==='left'?0:1
    const minLandmarkQuality=Math.min(...[23,25,27,29,31].map(i=>{
      const point=frame.points[i+offset]
      return point?Math.min(point.visibility,point.presence??1):0
    }))
    return {...event,minLandmarkQuality,identity:issue?'UNKNOWN' as const:'known' as const,issue}
  })
  const uncertain=events.find(e=>e.identity==='UNKNOWN')
  return uncertain?{...evidence,events,grade:'C',reason:'第 '+uncertain.sourceFrame+' 帧：'+uncertain.issue+'。请逐帧核实侧别与接触。'}:{...evidence,events}
}
function detectSequence(a:VideoAnalysis,start:number,end:number,direction:1|-1,trace?:CandidateTrace[]):GaitEvidence {
  const result=strictContacts(a,start,end,direction,trace)
  trace?.push({stage:'着地与减速',decision:result.reason||'连续着地',values:[result.coverage,result.fps,result.events.length]})
  const scale=depthScaleRatio(a.frames)
  // A pronounced change in body scale can coexist with horizontal travel in an oblique recording.
  // This is a projection warning, not a classification of a person's movement.
  if(scale!==null && (scale>1.35||scale<1/1.35))return {...result,events:[],grade:'C',viewConflict:true,
    reason:'视频首尾的可见躯干尺度比为 '+scale.toFixed(2)+'，无法核实固定侧面机位。请选用平行于镜头的侧面直走片段。'}
  if(result.grade!=='C')return {...result,path:'contact'}
  const first=a.frames.findIndex(f=>f.time===start),last=a.frames.findIndex(f=>f.time===end)
  if(first<0||last<=first||result.fps<20-1e-6||a.quality.rejectedTimestamps)return result
  const frames=a.frames.slice(first,last+1)
  if(frames.some((f,i)=>!f.points.length||f.issues.some(x=>x==='scene_change'||x==='multiple'||x==='absent')||
    (i>0&&(f.time<=frames[i-1].time||f.time-frames[i-1].time>.085))))return {...result,reason:'选区跨过无人、剪辑、多人或时间中断。请使用连续行走片段。'}
  const movement=walkingDirection(frames)
  if(movement!==(direction===1?'right':'left'))return {...result,reason:'选区没有可核实的侧面直线前进；请检查机位、移动方向与区间长度。'}
  const periodic=periodicContacts(a,first,last,direction,result,trace)
  const rhythm=separationRhythm(frames,a.metadata.width,a.metadata.height,result.fps,trace,first)
  return {...periodic,rhythm}
}

export function readGait(id:'M02'|'M03'|'M04'|'M05', evidence:GaitEvidence, distance:number|null) {
  const {events,grade}=evidence
  const fail=(reason:string)=>({reading:null,reason,steps:Math.max(0,events.length-1)})
  if(id==='M02' && evidence.rhythm && (grade==='C'||evidence.path==='alternating')){
    const times=evidence.rhythm.times
    return {reading:{value:60*(times.length-1)/(times.at(-1)!-times[0])},steps:times.length-1,
      reason:'B 级技术估计，依据双足分合周期；未确定精确着地时刻。'}
  }
  if(grade==='C'||events.length<2)return fail(evidence.reason||'连续交替落脚证据不足。')
  if(evidence.path==='alternating')return fail('前摆峰只能提示复核位置，请逐帧确认首次着地。')
  const intervals=events.slice(1).map((event,i)=>event.timestamp-events[i].timestamp)
  if(evidence.path==='stride'){
    if(id!=='M02'||intervals.length<2||!intervals.every(t=>Number.isFinite(t)&&t>0))return fail('此指标需要双侧交替的真实落脚。同侧周期仅可估计步频。')
    return {reading:{value:120/mean(intervals)},reason:evidence.reason,steps:0}
  }
  if(events.some((event,i)=>i>0&&event.side===events[i-1].side)||intervals.some(dt=>!Number.isFinite(dt)||dt<=0))
    return fail('落脚时间或左右交替关系不可靠。')
  const steps=intervals.length
  const average=mean(intervals)
  let value:number
  if(id==='M02')value=60/average
  else if(id==='M03'){
    if(distance===null||!Number.isFinite(distance)||distance<=0)return fail('请填写首末有效落脚位置之间大于零的实测米数。')
    value=distance/steps
  }else if(id==='M04'){
    if(steps<2)return fail('步时变异至少需要三个连续落脚事件。')
    value=100*Math.sqrt(intervals.reduce((sum,x)=>sum+(x-average)**2,0)/(steps-1))/average
  }else{
    const means=sides.map(side=>mean(intervals.filter((_,index)=>events[index+1].side===side)))
    if(!means.every(Number.isFinite))return fail('左右脚都需要可计算的步时间隔。')
    value=200*Math.abs(means[0]-means[1])/(means[0]+means[1])
  }
  return Number.isFinite(value)?{reading:{value},reason:'',steps}:fail('测量结果不可用。')
}

