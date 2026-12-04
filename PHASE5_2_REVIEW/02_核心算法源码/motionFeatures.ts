import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'

export type MotionFeatureId =
  | 'pelvis_x' | 'pelvis_y' | 'trunk_center_x' | 'trunk_center_y' | 'trunk_angle_deg'
  | 'left_trunk_angle_deg' | 'right_trunk_angle_deg'
  | 'left_knee_angle_deg' | 'right_knee_angle_deg' | 'left_hip_angle_deg' | 'right_hip_angle_deg'
  | 'left_wrist_relative_x' | 'left_wrist_relative_y' | 'right_wrist_relative_x' | 'right_wrist_relative_y'
  | 'left_ankle_relative_x' | 'right_ankle_relative_x' | 'foot_separation'
  | 'left_toe_ground_y' | 'right_toe_ground_y' | 'pose_motion_energy'

export interface MotionFeatureSample {
  feature: MotionFeatureId
  sourcePointIndices: readonly number[]
  formula: string
  unit: 'body_length' | 'deg' | 'normalized_image' | 'body_length_per_s'
  sourceTimestamp: number
  sourceFrame: number
  value: number | null
  available: boolean
  localQuality: number | null
  interpolated: false
  is2dProxy: boolean
  failureReason: string | null
  participantCount?: number
  participantFeatures?: readonly MotionFeatureId[]
}

export interface MotionFeatureCache {
  width: number
  height: number
  samples: Readonly<Record<MotionFeatureId, readonly MotionFeatureSample[]>>
  timestamps: readonly number[]
  extractionNotes: readonly string[]
  referenceScalePixels: number | null
}

type Point = CameraLandmark
const ids = {
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14, leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
  leftHeel: 29, rightHeel: 30, leftToe: 31, rightToe: 32,
} as const

const allFeatures: MotionFeatureId[] = [
  'pelvis_x','pelvis_y','trunk_center_x','trunk_center_y','trunk_angle_deg','left_knee_angle_deg','right_knee_angle_deg',
  'left_trunk_angle_deg','right_trunk_angle_deg',
  'left_hip_angle_deg','right_hip_angle_deg','left_wrist_relative_x','left_wrist_relative_y','right_wrist_relative_x',
  'right_wrist_relative_y','left_ankle_relative_x','right_ankle_relative_x','foot_separation','left_toe_ground_y',
  'right_toe_ground_y','pose_motion_energy',
]

const point = (points: readonly (CameraLandmark | null)[], index: number) => jointVisible(points[index]) ? points[index]! : null
const quality = (points: readonly Point[]) => points.length ? Math.min(...points.map(value => Math.min(value.visibility, value.presence ?? 1))) : null
const px = (value: Point, width: number, height: number) => ({ x: value.x * width, y: value.y * height })
const distance = (a: Point, b: Point, width: number, height: number) => Math.hypot((a.x-b.x)*width,(a.y-b.y)*height)
const midpoint = (a: Point, b: Point, width: number, height: number) => ({ x:(a.x+b.x)*width/2, y:(a.y+b.y)*height/2 })
const angle = (a: Point, b: Point, c: Point, width: number, height: number) => {
  const A=px(a,width,height),B=px(b,width,height),C=px(c,width,height)
  const u={x:A.x-B.x,y:A.y-B.y},v={x:C.x-B.x,y:C.y-B.y},d=Math.hypot(u.x,u.y)*Math.hypot(v.x,v.y)
  return d<1e-6?null:Math.acos(Math.max(-1,Math.min(1,(u.x*v.x+u.y*v.y)/d)))*180/Math.PI
}

function sample(feature: MotionFeatureId, frame: number, time: number, sourcePointIndices: number[], formula: string,
  unit: MotionFeatureSample['unit'], points: Point[], value: number | null, reason: string | null,
  participantFeatures?: readonly MotionFeatureId[]): MotionFeatureSample {
  return { feature, sourcePointIndices, formula, unit, sourceTimestamp: time, sourceFrame: frame,
    value: value !== null && Number.isFinite(value) ? value : null, available: value !== null && Number.isFinite(value),
    localQuality: quality(points), interpolated: false, is2dProxy: true,
    failureReason: value !== null && Number.isFinite(value) ? null : reason ?? '必要关键点不可用。',
    participantCount: participantFeatures?.length, participantFeatures }
}

/** Extracts traceable, view-plane features once per analysis. Missing values remain null; no temporal filling is performed. */
export function extractMotionFeatures(analysis: VideoAnalysis, normalization:'fixed_reference'|'per_frame'='fixed_reference'): MotionFeatureCache {
  const {width,height}=analysis.metadata
  const scaleSamples=analysis.frames.flatMap(frame=>{
    const ls=point(frame.points,ids.leftShoulder),rs=point(frame.points,ids.rightShoulder)
    const lh=point(frame.points,ids.leftHip),rh=point(frame.points,ids.rightHip)
    if(!ls||!rs||!lh||!rh)return []
    const pelvis=midpoint(lh,rh,width,height),shoulders=midpoint(ls,rs,width,height)
    const value=Math.hypot(pelvis.x-shoulders.x,pelvis.y-shoulders.y)
    return Number.isFinite(value)&&value>=8?[value]:[]
  }).sort((a,b)=>a-b)
  const referenceScalePixels=scaleSamples.length?scaleSamples[Math.floor((scaleSamples.length-1)/2)]:null
  const output=Object.fromEntries(allFeatures.map(feature=>[feature,[] as MotionFeatureSample[]])) as unknown as Record<MotionFeatureId,MotionFeatureSample[]>
  let previous: {time:number;values:Partial<Record<MotionFeatureId,number>>}|null=null
  analysis.frames.forEach((frame,frameIndex)=>{
    const p=frame.points
    const ls=point(p,ids.leftShoulder),rs=point(p,ids.rightShoulder),lh=point(p,ids.leftHip),rh=point(p,ids.rightHip)
    const lk=point(p,ids.leftKnee),rk=point(p,ids.rightKnee),la=point(p,ids.leftAnkle),ra=point(p,ids.rightAnkle)
    const lw=point(p,ids.leftWrist),rw=point(p,ids.rightWrist),lt=point(p,ids.leftToe),rt=point(p,ids.rightToe)
    const pelvis=lh&&rh?midpoint(lh,rh,width,height):null
    const shoulders=ls&&rs?midpoint(ls,rs,width,height):null
    const frameScale=pelvis&&shoulders?Math.hypot(pelvis.x-shoulders.x,pelvis.y-shoulders.y):null
    const scale=normalization==='per_frame'?frameScale:referenceScalePixels
    const norm=(value:number)=>scale&&scale>=8?value/scale:null
    const current:Partial<Record<MotionFeatureId,number>>={}
    const put=(feature:MotionFeatureId,indices:number[],formula:string,unit:MotionFeatureSample['unit'],used:Point[],value:number|null,reason:string|null=null,participantFeatures?:readonly MotionFeatureId[])=>{
      output[feature].push(sample(feature,frameIndex,frame.time,indices,formula,unit,used,value,reason,participantFeatures))
      if(value!==null&&Number.isFinite(value))current[feature]=value
    }
    put('pelvis_x',[11,12,23,24],'midpoint(hipLeft,hipRight).x / fixedReferenceTrunkLength','body_length',[ls,rs,lh,rh].filter(Boolean) as Point[],pelvis?norm(pelvis.x):null)
    put('pelvis_y',[11,12,23,24],'midpoint(hipLeft,hipRight).y / fixedReferenceTrunkLength','body_length',[ls,rs,lh,rh].filter(Boolean) as Point[],pelvis?norm(pelvis.y):null)
    put('trunk_center_x',[11,12,23,24],'midpoint(shoulderCenter,pelvisCenter).x / fixedReferenceTrunkLength','body_length',[ls,rs,lh,rh].filter(Boolean) as Point[],pelvis&&shoulders?norm((pelvis.x+shoulders.x)/2):null)
    put('trunk_center_y',[11,12,23,24],'midpoint(shoulderCenter,pelvisCenter).y / fixedReferenceTrunkLength','body_length',[ls,rs,lh,rh].filter(Boolean) as Point[],pelvis&&shoulders?norm((pelvis.y+shoulders.y)/2):null)
    put('trunk_angle_deg',[11,12,23,24],'atan2(shoulderCenter.x-pelvis.x,pelvis.y-shoulderCenter.y)','deg',[ls,rs,lh,rh].filter(Boolean) as Point[],pelvis&&shoulders?Math.atan2(shoulders.x-pelvis.x,pelvis.y-shoulders.y)*180/Math.PI:null)
    put('left_trunk_angle_deg',[11,23],'atan2(leftShoulder.x-leftHip.x,leftHip.y-leftShoulder.y)','deg',[ls,lh].filter(Boolean) as Point[],ls&&lh?Math.atan2((ls.x-lh.x)*width,(lh.y-ls.y)*height)*180/Math.PI:null)
    put('right_trunk_angle_deg',[12,24],'atan2(rightShoulder.x-rightHip.x,rightHip.y-rightShoulder.y)','deg',[rs,rh].filter(Boolean) as Point[],rs&&rh?Math.atan2((rs.x-rh.x)*width,(rh.y-rs.y)*height)*180/Math.PI:null)
    put('left_knee_angle_deg',[23,25,27],'angle(hip,knee,ankle)','deg',[lh,lk,la].filter(Boolean) as Point[],lh&&lk&&la?angle(lh,lk,la,width,height):null)
    put('right_knee_angle_deg',[24,26,28],'angle(hip,knee,ankle)','deg',[rh,rk,ra].filter(Boolean) as Point[],rh&&rk&&ra?angle(rh,rk,ra,width,height):null)
    put('left_hip_angle_deg',[11,23,25],'angle(shoulder,hip,knee)','deg',[ls,lh,lk].filter(Boolean) as Point[],ls&&lh&&lk?angle(ls,lh,lk,width,height):null)
    put('right_hip_angle_deg',[12,24,26],'angle(shoulder,hip,knee)','deg',[rs,rh,rk].filter(Boolean) as Point[],rs&&rh&&rk?angle(rs,rh,rk,width,height):null)
    put('left_wrist_relative_x',[11,15,23,24],'(wrist.x-shoulder.x)/trunkLength','body_length',[lw,ls,lh,rh].filter(Boolean) as Point[],lw&&ls?norm((lw.x-ls.x)*width):null)
    put('left_wrist_relative_y',[11,15,23,24],'(wrist.y-shoulder.y)/trunkLength','body_length',[lw,ls,lh,rh].filter(Boolean) as Point[],lw&&ls?norm((lw.y-ls.y)*height):null)
    put('right_wrist_relative_x',[12,16,23,24],'(wrist.x-shoulder.x)/trunkLength','body_length',[rw,rs,lh,rh].filter(Boolean) as Point[],rw&&rs?norm((rw.x-rs.x)*width):null)
    put('right_wrist_relative_y',[12,16,23,24],'(wrist.y-shoulder.y)/trunkLength','body_length',[rw,rs,lh,rh].filter(Boolean) as Point[],rw&&rs?norm((rw.y-rs.y)*height):null)
    put('left_ankle_relative_x',[23,24,27],'(ankle.x-pelvis.x)/trunkLength','body_length',[lh,rh,la].filter(Boolean) as Point[],la&&pelvis?norm(la.x*width-pelvis.x):null)
    put('right_ankle_relative_x',[23,24,28],'(ankle.x-pelvis.x)/trunkLength','body_length',[lh,rh,ra].filter(Boolean) as Point[],ra&&pelvis?norm(ra.x*width-pelvis.x):null)
    put('foot_separation',[23,24,27,28],'abs(leftAnkle.x-rightAnkle.x)/trunkLength','body_length',[lh,rh,la,ra].filter(Boolean) as Point[],la&&ra?norm(Math.abs(la.x-ra.x)*width):null)
    put('left_toe_ground_y',[23,24,31],'toe.y normalized by trunkLength','body_length',[lh,rh,lt].filter(Boolean) as Point[],lt?norm(lt.y*height):null)
    put('right_toe_ground_y',[23,24,32],'toe.y normalized by trunkLength','body_length',[lh,rh,rt].filter(Boolean) as Point[],rt?norm(rt.y*height):null)
    const dt=previous?frame.time-previous.time:0
    const energyFeatures=['trunk_center_x','trunk_center_y'] as const
    const completeEnergy=dt>0&&dt<=.2&&energyFeatures.every(key=>current[key]!==undefined&&previous?.values[key]!==undefined)
    const deltas=completeEnergy?energyFeatures.map(key=>(current[key]!-previous!.values[key]!)/dt):[]
    put('pose_motion_energy',[11,12,23,24],'root-mean-square fixed-composition trunk-center velocity','body_length_per_s',[ls,rs,lh,rh].filter(Boolean) as Point[],deltas.length?Math.sqrt(deltas.reduce((sum,value)=>sum+value*value,0)/deltas.length):null,'相邻源时间戳或完整运动特征集不足。',completeEnergy?energyFeatures:[])
    previous={time:frame.time,values:current}
  })
  return { width,height,samples:output,timestamps:analysis.frames.map(frame=>frame.time),referenceScalePixels,extractionNotes:[
    '全部特征使用真实源时间戳；不使用推理耗时替代视频时间。',normalization==='fixed_reference'?'绝对图像坐标使用整段固定躯干参考尺度，避免逐帧尺度变化制造平移。':'实验对照：绝对图像坐标使用逐帧躯干尺度。','缺失值保持 null，不跨间断插值。','角度和尺度均为单摄像头二维投影代理。',
  ] }
}

export const availableSeries = (cache: MotionFeatureCache, feature: MotionFeatureId) => cache.samples[feature]
  .filter((sample): sample is MotionFeatureSample & {value:number} => sample.value !== null)

export function featureCoverage(cache: MotionFeatureCache, feature: MotionFeatureId) {
  return cache.timestamps.length ? availableSeries(cache,feature).length/cache.timestamps.length : 0
}
