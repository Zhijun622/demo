import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'
import {jointVisible} from '../videoAnalysis/videoQualityChecker'
import type {FootContact,GaitEvidence} from './gaitDetection'

export function contactAtFrame(a:VideoAnalysis,time:number,side:FootContact['side']):FootContact|null {
  const index=a.frames.findIndex(f=>f.time===time)
  const frame=a.frames[index]
  if(!frame||frame.issues.some(x=>['absent','multiple','scene_change'].includes(x)))return null
  const offset=side==='left'?0:1
  const point=[29,31,27].map(j=>frame.points[j+offset]).find(jointVisible)
  return point?{eventId:'review-'+(index+1),side,eventType:'initial_contact',timestamp:time,
    sourceFrame:index+1,confidence:'B',x:point.x,y:point.y}:null
}

export function reviewedContacts(a:VideoAnalysis,base:GaitEvidence,start:number,end:number,events:FootContact[],confirmed:boolean):GaitEvidence {
  const result:GaitEvidence={...base,rhythm:undefined,events,path:'reviewed',grade:'C',reason:'请逐帧标记连续交替落脚，核对首末位置及全部中间步。'}
  if(!confirmed||events.length<2||base.viewConflict||a.quality.rejectedTimestamps||base.fps<20-1e-6)return result
  if(events.some((e,i)=>e.verified===false||e.identity==='UNKNOWN'||e.eventType!=='initial_contact'||e.timestamp<start||e.timestamp>end||a.frames[e.sourceFrame-1]?.time!==e.timestamp||
    !contactAtFrame(a,e.timestamp,e.side)||(i>0&&(e.timestamp<=events[i-1].timestamp||e.side===events[i-1].side))))return result
  const frames=a.frames.slice(events[0].sourceFrame-1,events.at(-1)!.sourceFrame)
  if(frames.some((f,i)=>f.issues.some(x=>['absent','multiple','scene_change'].includes(x))||
    (i>0&&(f.time<=frames[i-1].time||f.time-frames[i-1].time>.085))))return result
  return {...result,grade:'B',reason:'依据人工逐帧核对的连续交替落脚。'}
}
