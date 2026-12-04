import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible, type AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import type { FootContact, GaitEvidence } from './gaitDetection'

const median = (xs:number[]) => [...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)]
const present = (f:AnalyzedFrame) => f.points.length>0 && !f.issues.some(x=>x==='absent'||x==='multiple'||x==='scene_change')
function center(f:AnalyzedFrame, ids:number[]) {
  const pts=ids.map(i=>f.points[i]).filter(p=>p && jointVisible(p))
  if (!pts.length) return null
  return {x:pts.reduce((v,p)=>v+p!.x,0)/pts.length,y:pts.reduce((v,p)=>v+p!.y,0)/pts.length}
}
function torso(f:AnalyzedFrame) {
  const hip=center(f,[23,24]), shoulder=center(f,[11,12])
  return hip && {x:hip.x, size:shoulder ? Math.abs(hip.y-shoulder.y) : 0}
}
export function walkingDirection(frames:AnalyzedFrame[]):'left'|'right'|'toward'|'away'|'unknown' {
  const points=frames.filter(present).map(torso).filter(p=>p!==null)
  if(points.length<4)return 'unknown'
  const n=Math.max(2,Math.floor(points.length*.15)), a=points.slice(0,n), b=points.slice(-n)
  const dx=median(b.map(p=>p.x))-median(a.map(p=>p.x))
  const ratio=median(b.map(p=>p.size))/median(a.map(p=>p.size))
  if(Math.abs(dx)>.065 && (!Number.isFinite(ratio)||Math.abs(Math.log(ratio))<Math.abs(dx)*3))return dx<0?'left':'right'
  if(Number.isFinite(ratio)&&ratio>1.2)return 'toward'
  if(Number.isFinite(ratio)&&ratio<.83)return 'away'
  return 'unknown'
}
function sample(f:AnalyzedFrame,side:number,a:VideoAnalysis,dir:number){
  if(!present(f))return null
  const hip=center(f,[23+side,24-side]), knee=center(f,[25+side])
  const foot=center(f,[27+side,29+side,31+side])
  if(!hip||!foot||!knee)return null
  const {width,height}=a.metadata
  const scale=Math.hypot((hip.x-knee.x)*width,(hip.y-knee.y)*height)+Math.hypot((foot.x-knee.x)*width,(foot.y-knee.y)*height)
  if(scale<20)return null
  return {relative:dir*(foot.x-hip.x)*width/scale,foot,scale}
}
export function recommendWindow(a:VideoAnalysis) {
  const frames=a.frames
  let start=-1,bestStart=0,bestEnd=0,last=-1
  const stop=()=>{if(start>=0 && frames[last].time-frames[start].time>frames[bestEnd].time-frames[bestStart].time){bestStart=start;bestEnd=last} start=-1}
  for(let i=0;i<frames.length;i++){
    const f=frames[i]
    if(!present(f)){stop();continue}
    if(last>=0 && f.time-frames[last].time>.16)stop()
    if(!sample(f,0,a,1)&&!sample(f,1,a,1))continue
    if(start<0)start=i
    last=i
  }
  stop()
  // Trim stationary lead-in/out using the pelvis over a time window; keep slow movement proportional to body size.
  if(bestEnd>bestStart){
    let head=bestStart,tail=bestStart,firstMoving=-1,lastMoving=-1
    for(let i=bestStart;i<=bestEnd;i++){
      while(head<i && frames[i].time-frames[head].time>.25)head++
      while(tail<bestEnd && frames[tail].time-frames[i].time<.25)tail++
      const l=torso(frames[head]),r=torso(frames[tail])
      if(l&&r&&Math.abs(l.x-r.x)>.12*Math.max(.025,l.size,r.size)*a.metadata.height/a.metadata.width){
        if(firstMoving<0)firstMoving=i
        lastMoving=i
      }
    }
    if(firstMoving>=0 && lastMoving>firstMoving){bestStart=firstMoving;bestEnd=lastMoving}
  }
  return {start:frames[bestStart].time,end:frames[bestEnd>bestStart?bestEnd:frames.length-1].time}
}
export type CandidateTrace = {stage:string;decision:string;frame?:number;time?:number;side?:string;values?:number[]}
export function depthScaleRatio(frames:AnalyzedFrame[]) {
  const sizes=frames.filter(present).map(torso).flatMap(p=>p&&p.size>0?[p.size]:[])
  if(sizes.length<8)return null
  const n=Math.max(3,Math.floor(sizes.length*.15))
  return median(sizes.slice(-n))/median(sizes.slice(0,n))
}
export function periodicContacts(a:VideoAnalysis,first:number,last:number,dir:1|-1,base:GaitEvidence,trace?:CandidateTrace[]):GaitEvidence {
  const frames=a.frames.slice(first,last+1),dt=1/base.fps
  const tracks=[0,1].map(side=>frames.map(f=>sample(f,side,a,dir)))
  const events:FootContact[]=[]
  const gapsBySide:number[][]=[]
  const compensated:{side:string;time:number}[]=[]
  // Two missing samples at most, bounded by elapsed source time. Never mark a reconstructed frame.
  const limit=Math.min(.12,3.1*dt)
  for(const [side,raw] of tracks.entries()){
    const values=raw.map(s=>s?.relative??null)
    for(let l=0;l<values.length;l++){
      if(values[l]===null)continue
      let r=l+1
      while(r<values.length && values[r]===null)r++
      if(r>l+1 && r<values.length && frames[r].time-frames[l].time<=limit && Math.abs(values[r]!-values[l]!)<.45){
        for(let j=l+1;j<r;j++){values[j]=values[l]!+(values[r]!-values[l]!)*(frames[j].time-frames[l].time)/(frames[r].time-frames[l].time);compensated.push({side:side===0?'left':'right',time:frames[j].time})}
      }
      l=r-1
    }
    gapsBySide.push(values.flatMap((v,i)=>v===null?[frames[i].time]:[]))
    const radius=Math.max(1,Math.round(.045/dt))
    const smooth=values.map((v,i)=>v===null?null:median(values.slice(Math.max(0,i-radius),i+radius+1).filter(x=>x!==null)))
    const candidates:FootContact[]=[]
    for(let i=1;i<frames.length-1;i++){
      const peak=smooth[i],s=raw[i]
      if(!s||peak===null||smooth[i-1]===null||smooth[i+1]===null||peak<smooth[i-1]!||peak<=smooth[i+1]!)continue
      // Anterior foot excursion must first rise, then reverse against the advancing pelvis.
      let l=i,r=i
      while(l>0 && frames[i].time-frames[l-1].time<=.40 && smooth[l-1]!==null)l--
      while(r+1<frames.length && frames[r+1].time-frames[i].time<=.40 && smooth[r+1]!==null)r++
      const before=smooth.slice(l,i+1) as number[],after=smooth.slice(i,r+1) as number[]
      const rise=peak-Math.min(...before),fall=peak-Math.min(...after)
      const log=(decision:string,...values:number[])=>trace?.push({stage:'足部前摆峰',decision,side:side===0?'left':'right',frame:first+i+1,time:frames[i].time,values})
      if(rise<.10||fall<.10){log('双边突出度不足 0.10 腿长',rise,fall);continue}
      const feet=raw.slice(l,r+1).filter(p=>p!==null)
      const floor=median(feet.map(p=>p.foot.y))
      const elevation=(floor-s.foot.y)*a.metadata.height/s.scale
      if(elevation>.10){log('高于局部足部参考 0.10 腿长',elevation);continue}
      if(candidates.length && frames[i].time-candidates.at(-1)!.timestamp<.36){log('同侧候选间隔小于 0.36 秒');continue}
      log('进入序列复核',rise,fall,elevation)
      candidates.push({eventId:'peak-'+side+'-'+(first+i+1),side:side===0?'left':'right',eventType:'excursion_peak',
        confidence:'B',timestamp:frames[i].time,sourceFrame:first+i+1,x:s.foot.x,y:s.foot.y})
    }
    events.push(...candidates)
  }
  events.sort((a,b)=>a.timestamp-b.timestamp)
  const diagnostics={...base,events,filled:compensated.length,compensated,sideCoverage:tracks.map(t=>t.filter(Boolean).length/frames.length)}
  const series=(side:string)=>events.filter(e=>e.side===side)
  const alternating=events.length>=3 && events.slice(1).every((e,i)=>e.side!==events[i].side)
  const regular=(xs:FootContact[],min:number,max:number)=>{
    const gaps=xs.slice(1).map((e,i)=>e.timestamp-xs[i].timestamp),typical=median(gaps)
    return gaps.every(t=>t>=min && t<=max && t>=typical*.5 && t<=typical*1.7)
  }
  const spansGap=(xs:FootContact[],side:number)=>xs.length>1 && gapsBySide[side].some(t=>t>xs[0].timestamp && t<xs.at(-1)!.timestamp)
  const stableIdentity=tracks.every(track=>track.every((point,i)=>{
    const prev=track[i-1]
    return !point||!prev||Math.abs(point.relative-prev.relative)<.28
  }))
  if(stableIdentity && alternating && !spansGap(events,0) && !spansGap(events,1) && regular(events,.18,2.5))return {...diagnostics,grade:'B',path:'alternating',reason:''}
  for(const [i,side] of ['left','right'].entries()){
    const xs=series(side)
    if(xs.length>=3 && !spansGap(xs,i) && diagnostics.sideCoverage[1-i]<.75 && regular(xs,.4,3)){
      return {...diagnostics,events:xs,grade:'B',path:'stride',reason:'仅用同侧连续周期估算步频，未观察到的对侧落脚不计数。'}
    }
  }
  const repeats=events.filter((e,i)=>i>0&&events[i-1].side===e.side).length
  const reason=events.length<3?'可复核前摆峰不足 3 个':repeats?'有 '+repeats+' 对相邻候选同侧':!stableIdentity?'相邻帧足相对髋的位置突变超过 0.28 腿长':gapsBySide.some((_,s)=>spansGap(events,s))?'候选之间存在未观测足部区间':'候选间隔未通过连续性检查'
  return {...diagnostics,grade:'C',reason:reason+'。左脚 '+series('left').length+' 个、右脚 '+series('right').length+' 个候选；可逐帧复核清晰的落脚。'}
}
