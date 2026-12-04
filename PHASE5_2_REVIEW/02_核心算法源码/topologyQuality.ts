import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'

export interface TopologyIssue {
  sourceFrame:number
  time:number
  region:'left_arm'|'right_arm'|'left_leg'|'right_leg'|'trunk'
  severity:'local_review'|'local_unusable'
  evidence:string[]
}

const chains={left_arm:[11,13,15],right_arm:[12,14,16],left_leg:[23,25,27,29,31],right_leg:[24,26,28,30,32],trunk:[11,12,23,24]} as const
const length=(a:{x:number;y:number},b:{x:number;y:number},w:number,h:number)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h)
const median=(values:number[])=>{const s=values.slice().sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2}

/** Lightweight local topology checks. It flags evidence; it never moves or fills a landmark. */
export function inspectTopologyQuality(analysis:VideoAnalysis):TopologyIssue[]{
  const {width,height}=analysis.metadata,issues:TopologyIssue[]=[]
  const history=Object.fromEntries(Object.keys(chains).map(key=>[key,[] as number[]])) as unknown as Record<keyof typeof chains,number[]>
  analysis.frames.forEach((frame,sourceFrame)=>{
    for(const [region,indices] of Object.entries(chains) as [keyof typeof chains,readonly number[]][]){
      const points=indices.map(index=>frame.points[index])
      if(!points.every(jointVisible))continue
      const total=points.slice(1).reduce((sum,p,index)=>sum+length(points[index]!,p!,width,height),0)
      const prior=history[region],reference=prior.length>=5?median(prior.slice(-15)):null
      const evidence:string[]=[]
      if(reference&&Math.abs(total-reference)/reference>.45)evidence.push(`链长相对近期中位数突变 ${Math.round(Math.abs(total-reference)/reference*100)}%`)
      const previous=analysis.frames[sourceFrame-1]
      if(previous){
        const dt=frame.time-previous.time
        const jumps=indices.filter(index=>jointVisible(previous.points[index])&&dt>0&&dt<=.2&&
          length(frame.points[index]!,previous.points[index]!,width,height)/Math.max(total,1)/dt>2.8)
        if(jumps.length>=2)evidence.push(`${jumps.length} 个相邻关节同时发生异常速度跳变`)
      }
      if(evidence.length)issues.push({sourceFrame,time:frame.time,region,severity:evidence.length>=2?'local_unusable':'local_review',evidence})
      else prior.push(total)
    }
  })
  return issues
}

export function topologyAblation(analysis:VideoAnalysis){
  const issues=inspectTopologyQuality(analysis)
  return [
    {scheme:'Q0_none',flaggedFrames:0,note:'不使用拓扑检查。'},
    {scheme:'Q1_chain_length',flaggedFrames:new Set(issues.filter(issue=>issue.evidence.some(value=>value.includes('链长'))).map(issue=>issue.sourceFrame)).size,note:'只检查局部链长突变。'},
    {scheme:'Q2_temporal_jump',flaggedFrames:new Set(issues.filter(issue=>issue.evidence.some(value=>value.includes('速度跳变'))).map(issue=>issue.sourceFrame)).size,note:'只检查相邻关节同步跳变。'},
    {scheme:'Q3_combined_local',flaggedFrames:new Set(issues.map(issue=>issue.sourceFrame)).size,note:'多证据局部标记；不全局修复、不改变关键点。'},
  ] as const
}
