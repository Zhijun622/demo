import { describe, expect, it } from 'vitest'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import type { AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import { correctedModelRecord, executePhase5Metric, executePhase51Metric, selectPhase5Rhythm, splitWalkingEvidence } from './phase5Execution'
import type { RhythmEstimate } from './rhythmResearch'
import { extractMotionFeatures } from './motionFeatures'
import { detectMotionPhases } from './motionPhases'
import { requirementsFor } from './metricRequirements'
import { extractRgbFrameEvidence } from './rgbEvidence'
import { summarizeBasicMotion } from './basicMotionSummary'

const point = (x: number, y: number) => ({ x, y, visibility: 1, presence: 1 })
function walking(): VideoAnalysis {
  const frames: AnalyzedFrame[] = Array.from({ length: 120 }, (_, index) => {
    const time = index / 30, phase = 2 * Math.PI * time * 2
    const points = Array(33).fill(null)
    points[0] = point(.45 + index * .001, .1)
    points[11] = point(.45 + index * .001, .25); points[12] = point(.455 + index * .001, .25)
    points[13] = point(.42 + index * .001, .36); points[14] = point(.485 + index * .001, .36)
    points[15] = point(.40 + index * .001, .47); points[16] = point(.505 + index * .001, .47)
    points[23] = point(.45 + index * .001, .5); points[24] = point(.455 + index * .001, .5)
    points[25] = point(.45 + index * .001 + .03 * Math.sin(phase), .68)
    points[26] = point(.455 + index * .001 - .03 * Math.sin(phase), .68)
    points[27] = point(.45 + index * .001 + .06 * Math.sin(phase), .86)
    points[28] = point(.455 + index * .001 - .06 * Math.sin(phase), .86)
    points[29] = point(.45 + index * .001 + .06 * Math.sin(phase), .88)
    points[30] = point(.455 + index * .001 - .06 * Math.sin(phase), .88)
    points[31] = point(.46 + index * .001 + .07 * Math.sin(phase), .9)
    points[32] = point(.465 + index * .001 - .07 * Math.sin(phase), .9)
    return { time, duration: 1 / 30, startedAt: 0, completedAt: 0, points, issues: [], light: null }
  })
  return { metadata: { duration: 4, width: 640, height: 360, bytes: 1, estimatedFrameRate: 30, totalFrames: 120,
    method: 'webcodecs_pts', firstTime: 0 }, frames, delegate: 'CPU', quality: { status: 'ready', confidence: 'A', reasons: [],
      coverage: 1, gaps: 0, rejectedTimestamps: 0, intervals: [], processedRate: 30 } }
}

function standingSide(): VideoAnalysis {
  const data = walking()
  const anchor = data.frames[0].points
  return { ...data, frames: data.frames.map(frame => ({ ...frame, points: anchor })) }
}

const rhythm = (method: RhythmEstimate['method'], value: number): RhythmEstimate => ({ method, cadenceStepsPerMinute: value,
  periodSeconds: 60 / value, evidenceLevel: 'research_candidate', confidence: .8, sourceTimes: [], reason: '',
  harmonicAmbiguity: false, resampling: null, parameters: {} })

describe('Phase 8.6 Phase 5 metric-independent execution', () => {
  it('separates walking, side view, direction, periodicity and precise events', () => {
    const evidence = splitWalkingEvidence(walking())
    expect(evidence.personPresent).toBe(true)
    expect(evidence.sideViewSupported).toBe(true)
    expect(evidence.periodicMotion).toBe(true)
  })

  it('does not accept a side-view standing sequence as walking cadence', () => {
    const evidence = splitWalkingEvidence(standingSide())
    expect(evidence.sideViewSupported).toBe(true)
    expect(evidence.continuousWalking).toBe(false)
    expect(executePhase5Metric({ metric: 'M02', analysis: standingSide(), scheme: 'A4_adaptive_metric',
      protocolApplicable: false }).value).toBeNull()
  })

  it('lets M02 use a periodic signal without requiring precise foot contacts', () => {
    const result = executePhase5Metric({ metric: 'M02', analysis: walking(), scheme: 'A4_adaptive_metric', protocolApplicable: true })
    expect(result.value).not.toBeNull()
    expect(result.failureReasons).toEqual([])
  })

  it('keeps M03 unmeasurable without a measured distance', () => {
    const result = executePhase5Metric({ metric: 'M03', analysis: walking(), scheme: 'A4_adaptive_metric', protocolApplicable: true })
    expect(result.value).toBeNull()
    expect(result.firstFailure?.code).toBe('F08')
  })

  it('does not call a protocol false acceptance a protocol pass', () => {
    expect(correctedModelRecord({ protocolApplicable: true, protocolPassed: true, value: 120 })).toMatchObject({
      numericOutput: true, protocolFalseAcceptance: false, logicallyConsistent: true,
    })
    expect(correctedModelRecord({ protocolApplicable: false, protocolPassed: false, value: 120 })).toMatchObject({
      numericOutput: true, protocolFalseAcceptance: true, logicallyConsistent: false,
    })
  })

  it('keeps conflicting R0-R3 estimates in needs-review state', () => {
    expect(selectPhase5Rhythm([rhythm('R3_dft', 33)]).status).toBe('needs_review')
    expect(selectPhase5Rhythm([rhythm('R0_production', 80), rhythm('R2_autocorrelation', 150)]).status).toBe('needs_review')
    expect(selectPhase5Rhythm([rhythm('R0_production', 120), rhythm('R2_autocorrelation', 126)]).status).toBe('research_candidate')
  })
})

describe('Phase 8.6 Phase 5.1 decoupled execution', () => {
  it('never uses the evaluation applicability label as a calculation gate', () => {
    const result=executePhase51Metric({metric:'M08',analysis:walking(),scheme:'B4_local_features',selectedTask:'walk_side',groundTruthApplicable:false,forward:1,nearLeft:true})
    expect(result.value).not.toBeNull()
    expect(result.protocolPassed).toBe(true)
  })

  it('keeps cadence failure from blocking independent M06, M07 and M08 requirements', () => {
    expect(requirementsFor('M06').eventRequirement).toBe('none')
    expect(requirementsFor('M07').eventRequirement).toBe('none')
    expect(requirementsFor('M08').eventRequirement).toBe('none')
    for(const metric of ['M06','M07','M08'] as const){
      const result=executePhase51Metric({metric,analysis:walking(),scheme:'B4_local_features',selectedTask:'walk_side',forward:1,nearLeft:true})
      expect(result.value,metric).not.toBeNull()
    }
  })

  it('measures M01 only from a confirmed route record bound to a real walking interval', () => {
    const result=executePhase51Metric({metric:'M01',analysis:walking(),scheme:'B5_user_inputs',selectedTask:'walk_10m',
      videoId:'walk.mp4',videoHash:'walk-hash',marks:[{label:'开始',time:0},{label:'结束',time:119/30}],distanceRecord:{
        videoId:'walk.mp4',videoHash:'walk-hash',meters:10,startPosition:'起点线',endPosition:'终点线',startSeconds:0,endSeconds:2,
        method:'卷尺实测',confirmed:true,analysisStartSeconds:0,analysisEndSeconds:119/30,
      }})
    expect(result.value).toBe(5)
    expect(result.method).toBe('measured_route_torso_crossing')
    expect(result.measurementKind).toBe('formal_metric')
  })

  it('rejects M01 for static motion, invalid route timing, or an unconfirmed route', () => {
    const base={metric:'M01' as const,scheme:'B5_user_inputs' as const,selectedTask:'walk_10m' as const,
      videoId:'walk.mp4',videoHash:'walk-hash',marks:[{label:'开始',time:0},{label:'结束',time:2}],distanceRecord:{
        videoId:'walk.mp4',videoHash:'walk-hash',meters:10,startPosition:'起点线',endPosition:'终点线',startSeconds:0,endSeconds:2,
        method:'卷尺实测',confirmed:true,analysisStartSeconds:0,analysisEndSeconds:2,
      }}
    expect(executePhase51Metric({...base,analysis:standingSide()}).value).toBeNull()
    expect(executePhase51Metric({...base,analysis:walking(),distanceRecord:{...base.distanceRecord,endSeconds:0}}).value).toBeNull()
    expect(executePhase51Metric({...base,analysis:walking(),distanceRecord:{...base.distanceRecord,confirmed:false}}).value).toBeNull()
  })

  it('does not output walking cadence for a static standing sequence', () => {
    const result=executePhase51Metric({metric:'M02',analysis:standingSide(),scheme:'B4_local_features',selectedTask:'walk_side'})
    expect(result.value).toBeNull()
  })

  it('keeps M03 strict when measured distance is absent', () => {
    const result=executePhase51Metric({metric:'M03',analysis:walking(),scheme:'B4_local_features',selectedTask:'walk_side'})
    expect(result.value).toBeNull()
    expect(result.firstFailure?.code).toBe('F08')
  })

  it('does not bind M03 distance times to algorithm contact times',()=>{
    const result=executePhase51Metric({metric:'M03',analysis:walking(),scheme:'B5_user_inputs',selectedTask:'walk_side',
      videoId:'walk.mp4',videoHash:'walk-hash',marks:[{label:'开始',time:0},{label:'结束',time:119/30}],distanceRecord:{
        videoId:'walk.mp4',videoHash:'walk-hash',meters:4,startPosition:'标志A',endPosition:'标志B',startSeconds:.2,endSeconds:1.8,
        method:'卷尺实测',confirmed:true,analysisStartSeconds:.5,analysisEndSeconds:2,
      }})
    expect(result.value).toBeNull()
    expect(result.failureReasons.some(failure=>failure.stage==='distance_binding')).toBe(true)
  })

  it('detects intervals from signal evidence instead of fixed video fractions', () => {
    const data=walking()
    const delayed={...data,frames:data.frames.map((frame,index)=>index<30?{...frame,points:data.frames[0].points}:frame)}
    const phases=detectMotionPhases(delayed,extractMotionFeatures(delayed),'walk_side')
    expect(phases[0]?.start).toBeGreaterThan(.5)
    expect(phases[0]?.start).not.toBeCloseTo(data.metadata.duration*.2,1)
  })

  it('does not promote a 7 FPS cadence candidate to an automatic research candidate', () => {
    const data=walking(),frames=data.frames.filter((_,index)=>index%4===0)
    const lowRate={...data,frames,metadata:{...data.metadata,estimatedFrameRate:7.5,totalFrames:frames.length}}
    const result=executePhase51Metric({metric:'M02',analysis:lowRate,scheme:'B4_local_features',selectedTask:'walk_side'})
    expect(result.status).not.toBe('research_candidate')
  })

  it('extracts local RGB quality evidence without sending or synthesizing pose data', () => {
    const bytes=new Uint8ClampedArray(3*3*4)
    for(let index=0;index<bytes.length;index+=4){bytes[index]=60;bytes[index+1]=90;bytes[index+2]=120;bytes[index+3]=255}
    const context={getImageData:()=>({data:bytes})} as unknown as CanvasRenderingContext2D
    const canvas={width:3,height:3} as HTMLCanvasElement
    const result=extractRgbFrameEvidence(context,canvas,[point(.2,.2),point(.8,.8)],640,480)
    expect(result.evidence.brightness).toBeGreaterThan(0)
    expect(result.evidence.bodyBoxWidthPx).toBeCloseTo(384)
    expect(result.evidence.frameDifference).toBeNull()
  })
})

describe('Phase 8.6 Phase 5.2 measurement correctness',()=>{
  it('uses the reported reviewed interval for the actual rhythm calculation',()=>{
    const data=walking()
    const varied={...data,frames:data.frames.map((frame,index)=>{
      const time=frame.time,frequency=time<2?2.4:1.1,phase=2*Math.PI*time*frequency,points=[...frame.points]
      for(const [joint,amplitude,sign] of [[25,.03,1],[26,.03,-1],[27,.06,1],[28,.06,-1],[29,.06,1],[30,.06,-1],[31,.07,1],[32,.07,-1]] as const){
        const original=points[joint]!
        points[joint]={...original,x:(joint%2? .45:.455)+index*.001+amplitude*sign*Math.sin(phase)}
      }
      for(let joint=0;joint<points.length;joint++)if(points[joint])points[joint]={...points[joint]!,x:points[joint]!.x+index*.0015}
      return {...frame,points}
    })}
    const first=executePhase51Metric({metric:'M02',analysis:varied,scheme:'B5_user_inputs',selectedTask:'walk_side',marks:[{label:'开始',time:.1},{label:'结束',time:1.8}],userConfirmedProtocol:true})
    const second=executePhase51Metric({metric:'M02',analysis:varied,scheme:'B5_user_inputs',selectedTask:'walk_side',marks:[{label:'开始',time:2.1},{label:'结束',time:3.8}],userConfirmedProtocol:true})
    expect(first.analysisInterval?.sourceStartTimestamp).toBeGreaterThanOrEqual(.1)
    expect(first.analysisInterval?.sourceEndTimestamp).toBeLessThanOrEqual(1.8)
    expect(second.analysisInterval?.sourceStartTimestamp).toBeGreaterThanOrEqual(2.1)
    expect(first.value).not.toBe(second.value)
  })

  it('does not turn changing per-frame trunk scale into false horizontal translation',()=>{
    const data=walking()
    const stationary={...data,frames:data.frames.map((frame,index)=>{
      const points=[...frame.points],scale=.18+.08*Math.sin(index/10)
      points[11]=point(.49,.5-scale/2);points[12]=point(.51,.5-scale/2)
      points[23]=point(.49,.5+scale/2);points[24]=point(.51,.5+scale/2)
      return {...frame,points}
    })}
    const series=extractMotionFeatures(stationary).samples.trunk_center_x.flatMap(sample=>sample.value===null?[]:[sample.value])
    expect(Math.max(...series)-Math.min(...series)).toBeLessThan(1e-9)
  })

  it('keeps M08 forward-positive under a mirrored image when travel direction is mirrored too',()=>{
    const data=walking()
    const tilted={...data,frames:data.frames.map(frame=>{const points=[...frame.points];for(const joint of [11,12])points[joint]={...points[joint]!,x:points[joint]!.x+.02};return {...frame,points}})}
    const mirrored={...tilted,frames:tilted.frames.map(frame=>({...frame,points:frame.points.map(value=>value?{...value,x:1-value.x}:value)}))}
    const original=executePhase51Metric({metric:'M08',analysis:tilted,scheme:'B4_local_features',selectedTask:'walk_side',nearLeft:true,forward:1})
    const reflected=executePhase51Metric({metric:'M08',analysis:mirrored,scheme:'B4_local_features',selectedTask:'walk_side',nearLeft:true,forward:-1})
    expect(original.measurementKind).toBe('formal_metric')
    expect(reflected.value).toBeCloseTo(original.value!,6)
  })

  it('never promotes C9 engineering accepted contacts to a formal M06 cycle',()=>{
    const result=executePhase51Metric({metric:'M06',analysis:walking(),scheme:'B4_local_features',selectedTask:'walk_side',nearLeft:true})
    expect(result.method).toBe('local_knee_p95_p05_proxy')
    expect(result.measurementKind).toBe('local_kinematic_proxy')
  })

  it('computes M16 from repeated cue-linked bilateral onset trials and rejects a single-side trial',()=>{
    const valid=executePhase51Metric({metric:'M16',analysis:walking(),scheme:'B5_user_inputs',selectedTask:'seated_touch_bimanual',
      bimanualTrials:[{cueTime:.2,leftOnsetTime:.5,rightOnsetTime:.6},{cueTime:1,leftOnsetTime:1.4,rightOnsetTime:1.55}]})
    expect(valid.value).toBeCloseTo(125)
    expect(valid.measurementKind).toBe('formal_metric')
    const invalid=executePhase51Metric({metric:'M16',analysis:walking(),scheme:'B5_user_inputs',selectedTask:'seated_touch_bimanual',
      bimanualTrials:[{cueTime:.2,leftOnsetTime:.5,rightOnsetTime:null}]})
    expect(invalid.value).toBeNull()
  })

  it('keeps unknown near side unknown for a side-specific metric',()=>{
    const result=executePhase51Metric({metric:'M10',analysis:walking(),scheme:'B4_local_features',selectedTask:'walk_side',groundLineY:.9})
    expect(result.value).toBeNull()
    expect(result.firstFailure?.code).toBe('F04')
    expect(result.leftRequiredLandmarkCoverage).not.toBeNull()
    expect(result.rightRequiredLandmarkCoverage).not.toBeNull()
    expect(result.availableMotionFeatures).toContain('left_knee_angle_deg')
  })

  it('retains bilateral local knee and hip motion when near side is unknown',()=>{
    const analysis=walking(),cache=extractMotionFeatures(analysis),summary=summarizeBasicMotion(analysis,cache)
    expect(summary.nearSide.confirmed).toBeNull()
    expect(summary.series.find(series=>series.feature==='left_knee_angle_deg')?.points.length).toBeGreaterThan(30)
    expect(summary.series.find(series=>series.feature==='right_hip_angle_deg')?.localRange).not.toBeNull()
    const knee=executePhase51Metric({metric:'M06',analysis,featureCache:cache,basicMotionSummary:summary,
      scheme:'B4_local_features',selectedTask:'walk_side'})
    expect(knee.value).toBeNull()
    expect(knee.localProxyResults.map(proxy=>proxy.side)).toEqual(expect.arrayContaining(['left','right']))
    expect(knee.diagnosticConditions.map(condition=>condition.code)).toEqual(expect.arrayContaining(['F04','F07']))
  })

  it('marks a protocol rejection as rejected rather than passed',()=>{
    const result=executePhase51Metric({metric:'M02',analysis:walking(),scheme:'B4_local_features',selectedTask:'stand_quiet'})
    expect(result.selectedTaskMatches).toBe(false)
    expect(result.detectedProtocolStatus).toBe('rejected')
    expect(result.protocolPassed).toBe(false)
  })
})
