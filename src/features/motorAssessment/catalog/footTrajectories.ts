import {jointVisible} from '../videoAnalysis/videoQualityChecker'
import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'

export function footTrajectories(a:VideoAnalysis,start:number,end:number){
  const frames=a.frames.filter(f=>f.time>=start&&f.time<=end)
  return [0,1].map(side=>{
    const raw=frames.map(f=>{
      const hip=f.points[23+side],ankle=f.points[27+side]
      return hip&&ankle&&jointVisible(hip)&&jointVisible(ankle)&&!f.issues.some(s=>['multiple','scene_change','absent'].includes(s))
        ?ankle.x-hip.x:null
    })
    return frames.map((f,i)=>{
      const x=raw[i],prev=raw[i-1],next=raw[i+1]
      const smooth=x!=null&&prev!=null&&next!=null&&f.time-frames[i-1].time<=.05&&frames[i+1].time-f.time<=.05
        ?[prev,x,next].sort((a,b)=>a-b)[1]:x
      return {time:f.time,raw:x,smooth}
    })
  })
}
