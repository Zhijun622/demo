import type { AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'
import type { CandidateTrace } from './walkingTracks'

// Bilateral separation repeats once per step even if the detector swaps side labels.
// The maximum is a phase landmark, not an assertion of the instant of foot strike.
export function separationRhythm(frames:AnalyzedFrame[],width:number,height:number,fps:number,trace?:CandidateTrace[],offset=0) {
  const observed=frames.map(f=>{
    const joints=f.points
    const feet=[0,1].map(side=>[27,29,31].map(i=>joints[i+side]).filter(p=>p && jointVisible(p)))
    if(feet.some(x=>!x.length))return null
    const ankle=feet.map(xs=>xs.reduce((s,p)=>s+p!.x,0)/xs.length)
    const hips=[23,24].map(i=>joints[i]).filter(p=>p&&jointVisible(p))
    if(!hips.length)return null
    const floor=Math.max(...feet.flat().map(p=>p!.y))
    const scale=(floor-hips[0]!.y)*height
    return scale>=20?Math.abs(ankle[1]-ankle[0])*width/scale:null
  })
  const values=observed.slice()
  const filledFrames:number[]=[]
  for(let i=1;i<values.length;i++){
    if(values[i]!==null||values[i-1]===null)continue
    let j=i
    while(j<values.length&&values[j]===null)j++
    if(j===values.length||frames[j].time-frames[i-1].time>Math.min(.12,3.1/fps))continue
    for(let k=i;k<j;k++){values[k]=values[i-1]!+(values[j]!-values[i-1]!)*(frames[k].time-frames[i-1].time)/(frames[j].time-frames[i-1].time);filledFrames.push(k)}
  }
  const radius=Math.max(1,Math.round(.06*fps))
  const smoothed=values.map((v,i)=>{
    const xs=values.slice(Math.max(0,i-radius),i+radius+1).filter(x=>x!==null).sort((a,b)=>a-b)
    return v===null?null:xs[Math.floor(xs.length/2)]
  })
  const distribution=smoothed.filter(x=>x!==null).sort((a,b)=>a-b)
  const excursion=distribution[Math.floor(distribution.length*.9)]-distribution[Math.floor(distribution.length*.1)]
  if(!Number.isFinite(excursion)||excursion<.065){trace?.push({stage:'分合峰',decision:'分合幅度不足 0.065 腿长',values:[excursion]});return undefined}
  const prominence=Math.max(.05,Math.min(.14,excursion*.50))
  const groups:number[][]=[]
  let run:number[]=[]
  for(let i=1;i<smoothed.length-1;i++){
    const v=smoothed[i]
    if(v===null){if(run.length)groups.push(run);run=[];continue}
    if(smoothed[i-1]===null || smoothed[i+1]===null || v<smoothed[i-1]! || v<=smoothed[i+1]!)continue
    let l=i,r=i
    while(l>0&&frames[i].time-frames[l-1].time<.47&&smoothed[l-1]!==null)l--
    while(r+1<values.length&&frames[r+1].time-frames[i].time<.47&&smoothed[r+1]!==null)r++
    const rise=v-Math.min(...smoothed.slice(l,i+1) as number[]),fall=v-Math.min(...smoothed.slice(i,r+1) as number[])
    const log=(decision:string)=>trace?.push({stage:'分合峰',decision,frame:offset+i+1,time:frames[i].time,values:[rise,fall,prominence]})
    if(rise<prominence || fall<prominence){log('实测突出度不足');continue}
    // If the crest lands inside a short gap, only a comparable observed neighbour can anchor it.
    const anchor=[i,i-1,i+1].find(k=>observed[k]!==null && Math.abs(observed[k]!-v)<=prominence*.5)
    if(anchor===undefined){log('峰附近无对应实测帧');continue}
    const prev=run.at(-1)
    if(prev!==undefined && (frames[i].time-frames[prev].time<.24 || v-Math.min(...smoothed.slice(prev,i+1) as number[])<prominence)){
      log('邻近双峰合并')
      if(v>smoothed[prev]!)run[run.length-1]=anchor
    }else {log('进入节律复核');run.push(anchor)}
  }
  groups.push(run)
  for(const indices of groups.sort((a,b)=>b.length-a.length)){
    if(indices.length<4){trace?.push({stage:'节律序列',decision:'连续观测峰不足四次',values:[indices.length]});continue}
    const times=indices.map(i=>frames[i].time), intervals=times.slice(1).map((t,i)=>t-times[i])
    const sorted=intervals.slice().sort((a,b)=>a-b),typical=sorted[Math.floor(sorted.length/2)]
    if(intervals.some(t=>t<.24 || t>1.6 || t<typical*.65 || t>typical*1.5)){trace?.push({stage:'节律序列',decision:'间隔不满足节律估算条件',values:intervals});continue}
    return {times,filledTimes:filledFrames.map(i=>frames[i].time)}
  }
  return undefined
}
