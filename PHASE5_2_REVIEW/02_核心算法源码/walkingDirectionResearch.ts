import type { Id } from '../catalog/demoScoringProfile'
import { walkingDirection } from '../catalog/walkingTracks'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible, type AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'

export type DirectionMethod = 'D0_production' | 'D1_robust_pelvis' | 'D2_local_multiframe' | 'D3_orientation_movement' | 'D4_metric_specific'
export type ResearchDirection = 'left' | 'right' | 'toward' | 'away' | 'unknown'

export interface DirectionEvidence {
  method: DirectionMethod
  direction: ResearchDirection
  confidence: number | null
  straightWalkSupported: boolean
  sideViewSupported: boolean
  displacementBodyScales: number | null
  linearity: number | null
  scaleRatio: number | null
  sideProjectionMedian: number | null
  sideProjectionUpperQuartile: number | null
  reason: string
}

const quantile = (values: readonly number[], probability: number) => {
  if (!values.length) return Number.NaN
  const sorted = values.slice().sort((a, b) => a - b)
  const position = (sorted.length - 1) * probability
  const lower = Math.floor(position), upper = Math.ceil(position)
  return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}
const median = (values: readonly number[]) => quantile(values, .5)

function pelvis(frame: AnalyzedFrame) {
  const hips = [frame.points[23], frame.points[24]].filter(point => point && jointVisible(point))
  const shoulders = [frame.points[11], frame.points[12]].filter(point => point && jointVisible(point))
  if (!hips.length) return null
  const x = hips.reduce((sum, point) => sum + point!.x, 0) / hips.length
  const hipY = hips.reduce((sum, point) => sum + point!.y, 0) / hips.length
  const shoulderY = shoulders.length ? shoulders.reduce((sum, point) => sum + point!.y, 0) / shoulders.length : null
  const scale = shoulderY === null ? null : Math.abs(hipY - shoulderY)
  const shoulderWidth = shoulders.length === 2 ? Math.abs(shoulders[0]!.x - shoulders[1]!.x) : null
  return { time: frame.time, x, scale, shoulderWidth }
}

function robustEvidence(frames: readonly AnalyzedFrame[]) {
  const points = frames.map(pelvis).filter((point): point is NonNullable<ReturnType<typeof pelvis>> => point !== null)
  if (points.length < 6) return null
  const slopes: number[] = []
  for (let left = 0; left < points.length; left += Math.max(1, Math.floor(points.length / 20))) {
    for (let right = left + 1; right < points.length; right += Math.max(1, Math.floor(points.length / 20))) {
      const dt = points[right].time - points[left].time
      if (dt > .2) slopes.push((points[right].x - points[left].x) / dt)
    }
  }
  const slope = slopes.length ? median(slopes) : 0
  const scaleValues = points.map(point => point.scale).filter((value): value is number => value !== null && value > .001)
  const scale = scaleValues.length ? median(scaleValues) : null
  const duration = points.at(-1)!.time - points[0].time
  const displacement = slope * duration
  const bodyDisplacement = scale ? Math.abs(displacement) / scale : null
  const predicted = points.map(point => points[0].x + slope * (point.time - points[0].time))
  const residual = median(points.map((point, index) => Math.abs(point.x - predicted[index])))
  const linearity = Math.max(0, 1 - residual / Math.max(Math.abs(displacement), .01))
  const startScale = median(scaleValues.slice(0, Math.max(1, Math.floor(scaleValues.length * .2))))
  const endScale = median(scaleValues.slice(-Math.max(1, Math.floor(scaleValues.length * .2))))
  const scaleRatio = startScale > 0 ? endScale / startScale : null
  return { points, slope, bodyDisplacement, linearity, scaleRatio }
}

function sideView(frames: readonly AnalyzedFrame[], aspectRatio: number) {
  const ratios = frames.map(frame => {
    const left = frame.points[11], right = frame.points[12], hip = frame.points[23]
    return left && right && hip && [left, right, hip].every(jointVisible)
      ? Math.abs(left.x - right.x) * aspectRatio / Math.max(.001, Math.abs((left.y + right.y) / 2 - hip.y)) : null
  }).filter((value): value is number => value !== null)
  // Development threshold only: separates near-sagittal projection from front/oblique projection
  // in the current public adult set. It is not a clinical camera-angle threshold.
  if (ratios.length < 5) return { supported: false, median: null, upperQuartile: null }
  const center = median(ratios), upperQuartile = quantile(ratios, .75)
  return { supported: center < .38 && upperQuartile < .52, median: center, upperQuartile }
}

export function supportsFixedSideStraight(input: {
  bodyDisplacement: number | null
  linearity: number
  scaleRatio: number | null
  sideViewSupported: boolean
}) {
  // Development-only protocol gate fitted to the current public adult videos. The scale-stability
  // bound rejects the known 45-degree perspective sample; it is not a clinical camera-angle rule.
  return input.sideViewSupported && input.bodyDisplacement !== null && input.bodyDisplacement >= .8 &&
    input.linearity >= .72 && (input.scaleRatio === null || (input.scaleRatio >= .9 && input.scaleRatio <= 1.15))
}

export function assessWalkingDirection(analysis: VideoAnalysis, start: number, end: number, method: DirectionMethod,
  metric: Extract<Id, 'M01' | 'M02' | 'M03' | 'M04' | 'M05'> = 'M02'): DirectionEvidence {
  const frames = analysis.frames.filter(frame => frame.time >= start && frame.time <= end)
  const robust = robustEvidence(frames)
  const production = walkingDirection(frames)
  const sideEvidence = sideView(frames, analysis.metadata.width / analysis.metadata.height)
  const side = sideEvidence.supported
  if (method === 'D0_production') return { method, direction: production, confidence: null,
    straightWalkSupported: production === 'left' || production === 'right', sideViewSupported: side,
    displacementBodyScales: robust?.bodyDisplacement ?? null, linearity: robust?.linearity ?? null,
    scaleRatio: robust?.scaleRatio ?? null, sideProjectionMedian: sideEvidence.median,
    sideProjectionUpperQuartile: sideEvidence.upperQuartile, reason: '当前生产首尾躯干位移与尺度比规则。' }
  if (!robust) return { method, direction: 'unknown', confidence: null, straightWalkSupported: false, sideViewSupported: side,
    displacementBodyScales: null, linearity: null, scaleRatio: null, sideProjectionMedian: sideEvidence.median,
    sideProjectionUpperQuartile: sideEvidence.upperQuartile, reason: '可用骨盆轨迹不足。' }
  const { slope, bodyDisplacement, linearity, scaleRatio, points } = robust
  const horizontal = supportsFixedSideStraight({ bodyDisplacement, linearity, scaleRatio, sideViewSupported: side })
  let direction: ResearchDirection = horizontal ? slope < 0 ? 'left' : 'right' : production === 'toward' || production === 'away' ? production : 'unknown'
  let confidence = horizontal ? Math.min(1, .5 * Math.min(1, bodyDisplacement! / 2) + .5 * linearity) : .25
  let reason = 'Theil–Sen 型多帧骨盆位移、轨迹线性与尺度稳定性。'
  if (method === 'D2_local_multiframe') {
    const local = points.slice(2).map((point, index) => {
      const dt = point.time - points[index].time
      return dt > 0 ? (point.x - points[index].x) / dt : 0
    }).filter(value => Math.abs(value) > .005)
    const agreement = local.length ? local.filter(value => Math.sign(value) === Math.sign(slope)).length / local.length : 0
    if (agreement < .7) direction = 'unknown'
    confidence *= agreement
    reason = `局部多帧方向一致率 ${(agreement * 100).toFixed(1)}%。`
  }
  if (method === 'D3_orientation_movement' || method === 'D4_metric_specific') {
    if (!side && metric !== 'M02') direction = 'unknown'
    confidence *= side ? 1 : .65
    reason = `${reason} ${side ? '投影支持侧面机位。' : '侧面机位证据不足。'}`
  }
  const directionRequired = metric !== 'M02'
  const straightWalkSupported = horizontal && side && (!directionRequired || direction === 'left' || direction === 'right')
  if (method === 'D4_metric_specific' && metric === 'M02' && horizontal && side && direction === 'unknown') {
    reason += ' M02 身份不变节律允许方向未知，但仍要求侧面直线行走证据。'
  }
  return { method, direction, confidence, straightWalkSupported, sideViewSupported: side,
    displacementBodyScales: bodyDisplacement, linearity, scaleRatio, sideProjectionMedian: sideEvidence.median,
    sideProjectionUpperQuartile: sideEvidence.upperQuartile, reason }
}

export function metricNeedsDirection(metric: Extract<Id, 'M01' | 'M02' | 'M03' | 'M04' | 'M05'>) {
  return metric !== 'M02'
}
