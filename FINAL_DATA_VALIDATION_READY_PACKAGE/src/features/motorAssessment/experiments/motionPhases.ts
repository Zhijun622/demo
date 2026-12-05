import type { MotorTaskId } from '../../../types/motorAssessment'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { availableSeries, type MotionFeatureCache, type MotionFeatureId } from './motionFeatures'

export const motionWindowSeconds = [.15,.3,.6,1] as const

export interface WindowStatistic {
  feature: MotionFeatureId
  centerTime: number
  windowSeconds: number
  observedCount: number
  expectedCount: number
  coverage: number
  median: number | null
  range: number | null
  rms: number | null
}

export interface MotionPhase {
  kind: 'walking' | 'static_standing' | 'upper_limb_action' | 'functional_mobility' | 'turning' | 'reaction_motion'
  start: number
  end: number
  evidence: string[]
  confidence: 'research_candidate' | 'needs_review'
}

const median=(values:number[])=>{const sorted=values.slice().sort((a,b)=>a-b),m=Math.floor(sorted.length/2);return sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2}
const quantile=(values:number[],p:number)=>{const sorted=values.slice().sort((a,b)=>a-b);if(!sorted.length)return NaN;const x=(sorted.length-1)*p,l=Math.floor(x),u=Math.ceil(x);return sorted[l]+(sorted[u]-sorted[l])*(x-l)}

export function computeMotionWindows(cache:MotionFeatureCache,feature:MotionFeatureId,windowSeconds:number):WindowStatistic[]{
  const series=availableSeries(cache,feature),times=cache.timestamps
  if(!series.length||!times.length)return []
  const frameIntervals=times.slice(1).map((time,index)=>time-times[index]).filter(value=>value>0&&value<.5)
  const rate=frameIntervals.length?1/median(frameIntervals):1
  return times.map(centerTime=>{
    const half=windowSeconds/2,values=series.filter(sample=>Math.abs(sample.sourceTimestamp-centerTime)<=half).map(sample=>sample.value)
    const expectedCount=Math.max(1,Math.round(windowSeconds*rate)),coverage=Math.min(1,values.length/expectedCount)
    return {feature,centerTime,windowSeconds,observedCount:values.length,expectedCount,coverage,
      median:values.length?median(values):null,range:values.length>=2?quantile(values,.9)-quantile(values,.1):null,
      rms:values.length?Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length):null}
  })
}

function runs(samples:{time:number;active:boolean}[],maxGap=.1){
  const result:{start:number;end:number;count:number}[]=[];let current:null|{start:number;end:number;count:number}=null
  for(const sample of samples){
    if(!sample.active)continue
    if(!current||sample.time-current.end>maxGap){if(current)result.push(current);current={start:sample.time,end:sample.time,count:1}}
    else{current.end=sample.time;current.count++}
  }
  if(current)result.push(current)
  return result
}

function bestRun(samples:{time:number;active:boolean}[],minimumDuration:number){
  return runs(samples).filter(run=>run.end-run.start>=minimumDuration).sort((a,b)=>(b.end-b.start)-(a.end-a.start))[0]??null
}

function taskFamily(task:MotorTaskId){
  if(['walk_10m','walk_side','walk_front'].includes(task))return 'walking'
  if(task==='stand_quiet')return 'standing'
  if(['seated_reach_bilateral','seated_reach_forward','seated_touch_alternating','seated_touch_bimanual'].includes(task))return 'upper'
  if(task==='turn_180')return 'turning'
  if(task==='seated_go_no_go')return 'reaction'
  return 'functional'
}

/** Detects candidate task phases from observed motion. Boundaries are never generated from fixed video fractions. */
export function detectMotionPhases(analysis:VideoAnalysis,cache:MotionFeatureCache,task:MotorTaskId):MotionPhase[]{
  if(analysis.frames.length<2)return []
  const family=taskFamily(task)
  const energy=computeMotionWindows(cache,'pose_motion_energy',.3).filter(window=>window.coverage>=.45&&window.median!==null)
  const observed=energy.map(window=>window.median!).filter(Number.isFinite)
  if(!observed.length)return []
  const low=Math.max(.015,quantile(observed,.25))
  // A clip may contain motion for its entire duration and therefore have no quiet baseline. Use a low
  // within-clip activity boundary; task-specific translation/limb evidence below prevents static false positives.
  const high=Math.max(.08,quantile(observed,.1)+.1*(quantile(observed,.9)-quantile(observed,.1)))
  const phase=(kind:MotionPhase['kind'],run:ReturnType<typeof bestRun>,evidence:string[],confidence:MotionPhase['confidence']='research_candidate')=>run?[{kind,start:run.start,end:run.end,evidence,confidence}]:[]
  if(family==='standing'){
    const run=bestRun(energy.map(window=>({time:window.centerTime,active:window.median!<=Math.max(low*1.5,.12)})),.6)
    return phase('static_standing',run,[`0.30 秒窗口运动能量低于自适应静止界限 ${Math.max(low*1.5,.12).toFixed(3)}`],run&&run.end-run.start>=1.5?'research_candidate':'needs_review')
  }
  if(family==='walking'){
    const pelvis=availableSeries(cache,'pelvis_x')
    const displacement=pelvis.length>1?Math.abs(pelvis.at(-1)!.value-pelvis[0].value):0
    const ankles=computeMotionWindows(cache,'foot_separation',.6).filter(window=>window.coverage>=.45&&window.range!==null)
    const ankleVariation=ankles.length?quantile(ankles.map(window=>window.range!),.7):0
    const run=bestRun(energy.map(window=>({time:window.centerTime,active:window.median!>=high})),.7)
    if(!run||displacement<.12||ankleVariation<.04)return []
    return phase('walking',run,[`躯干水平位移 ${displacement.toFixed(3)} 个躯干长度`,`足部分离变化 ${ankleVariation.toFixed(3)}`,`0.30 秒窗口运动能量超过 ${high.toFixed(3)}`])
  }
  if(family==='upper'){
    const wristFeatures:MotionFeatureId[]=['left_wrist_relative_x','left_wrist_relative_y','right_wrist_relative_x','right_wrist_relative_y']
    const activity=analysis.frames.map(frame=>{
      const variations=wristFeatures.flatMap(feature=>{
        const window=computeMotionWindows(cache,feature,.3).find(value=>value.centerTime===frame.time)
        return window?.range!==null&&window?.range!==undefined?[window.range]:[]
      })
      return {time:frame.time,active:variations.length>0&&Math.max(...variations)>=.08}
    })
    return phase('upper_limb_action',bestRun(activity,.35),['腕相对肩的真实时序变化超过局部噪声界限'])
  }
  const kind=family==='turning'?'turning':family==='reaction'?'reaction_motion':'functional_mobility'
  return phase(kind,bestRun(energy.map(window=>({time:window.centerTime,active:window.median!>=high})),.35),['真实源时间窗口内出现连续全身运动'])
}
