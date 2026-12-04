import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { jointVisible } from '../videoAnalysis/videoQualityChecker'
import { availableSeries, featureCoverage, type MotionFeatureCache, type MotionFeatureId } from './motionFeatures'

export type AnatomicalSide = 'left' | 'right' | 'bilateral'
export type IdentityStatus = 'confirmed' | 'anatomical_label_only' | 'near_side_unknown'

export interface MotionSeriesSummary {
  feature: MotionFeatureId
  label: string
  side: AnatomicalSide
  identityStatus: IdentityStatus
  unit: 'deg' | 'body_length'
  coverage: number
  localRange: number | null
  points: { time: number; frame: number; value: number }[]
}

export interface LocalMotionProxy {
  id: string
  label: string
  side: AnatomicalSide
  identityStatus: IdentityStatus
  value: number
  unit: 'deg' | 'body_length'
  method: string
  limitation: string
}

export interface MotionInterval {
  start: number
  end: number
  duration: number
}

export interface NearSideCandidate {
  candidate: 'left' | 'right' | 'unknown'
  confirmed: 'left' | 'right' | null
  evidence: string[]
  limitations: string[]
}

export interface BasicMotionSummary {
  frameCount: number
  visibleFrameRatio: number
  leftLandmarkCoverage: number
  rightLandmarkCoverage: number
  visibleIntervals: MotionInterval[]
  stableIntervals: MotionInterval[]
  series: MotionSeriesSummary[]
  localProxies: LocalMotionProxy[]
  nearSide: NearSideCandidate
  notes: string[]
}

const selectedFeatures: { id: MotionFeatureId; label: string; side: AnatomicalSide; unit: 'deg' | 'body_length' }[] = [
  { id: 'left_knee_angle_deg', label: '左膝二维角度', side: 'left', unit: 'deg' },
  { id: 'right_knee_angle_deg', label: '右膝二维角度', side: 'right', unit: 'deg' },
  { id: 'left_hip_angle_deg', label: '左髋二维角度', side: 'left', unit: 'deg' },
  { id: 'right_hip_angle_deg', label: '右髋二维角度', side: 'right', unit: 'deg' },
  { id: 'trunk_angle_deg', label: '躯干轴相对图像竖直方向', side: 'bilateral', unit: 'deg' },
  { id: 'left_wrist_relative_x', label: '左腕相对躯干水平轨迹', side: 'left', unit: 'body_length' },
  { id: 'left_wrist_relative_y', label: '左腕相对躯干垂直轨迹', side: 'left', unit: 'body_length' },
  { id: 'right_wrist_relative_x', label: '右腕相对躯干水平轨迹', side: 'right', unit: 'body_length' },
  { id: 'right_wrist_relative_y', label: '右腕相对躯干垂直轨迹', side: 'right', unit: 'body_length' },
]

const quantile = (values: readonly number[], probability: number) => {
  if (!values.length) return Number.NaN
  const sorted = values.slice().sort((a, b) => a - b)
  const position = (sorted.length - 1) * probability
  const lower = Math.floor(position), upper = Math.ceil(position)
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}

function intervals(times: readonly number[], expectedStep: number, minimumDuration = 0) {
  if (!times.length) return []
  const maxGap = Math.max(expectedStep * 2.2, .12)
  const output: MotionInterval[] = []
  let start = times[0], previous = times[0]
  for (const time of times.slice(1)) {
    if (time - previous > maxGap) {
      if (previous - start >= minimumDuration) output.push({ start, end: previous, duration: previous - start })
      start = time
    }
    previous = time
  }
  if (previous - start >= minimumDuration) output.push({ start, end: previous, duration: previous - start })
  return output
}

function pointCoverage(analysis: VideoAnalysis, indices: readonly number[]) {
  if (!analysis.frames.length) return 0
  return analysis.frames.filter(frame => indices.every(index => jointVisible(frame.points[index]))).length / analysis.frames.length
}

function limbLengthEvidence(analysis: VideoAnalysis, side: 'left' | 'right') {
  const ids = side === 'left' ? [11, 13, 15, 23, 25, 27] : [12, 14, 16, 24, 26, 28]
  const values = analysis.frames.flatMap(frame => {
    const points = ids.map(index => frame.points[index])
    if (!points.every(jointVisible)) return []
    const length = (a: number, b: number) => Math.hypot(
      (points[a]!.x - points[b]!.x) * analysis.metadata.width,
      (points[a]!.y - points[b]!.y) * analysis.metadata.height,
    )
    return [length(0, 1) + length(1, 2) + length(3, 4) + length(4, 5)]
  })
  return values.length ? quantile(values, .5) : null
}

function nearSideEvidence(analysis: VideoAnalysis, confirmedSide: 'left' | 'right' | null): NearSideCandidate {
  const leftVisibility = pointCoverage(analysis, [11, 13, 15, 23, 25, 27])
  const rightVisibility = pointCoverage(analysis, [12, 14, 16, 24, 26, 28])
  const leftLength = limbLengthEvidence(analysis, 'left'), rightLength = limbLengthEvidence(analysis, 'right')
  const visibilityRatio = Math.max(leftVisibility, rightVisibility) > 0
    ? Math.abs(leftVisibility - rightVisibility) / Math.max(leftVisibility, rightVisibility) : 0
  const lengthRatio = leftLength && rightLength ? Math.abs(leftLength - rightLength) / Math.max(leftLength, rightLength) : 0
  const visibilityCandidate = visibilityRatio >= .12 ? (leftVisibility > rightVisibility ? 'left' : 'right') : null
  const lengthCandidate = lengthRatio >= .08 && leftLength && rightLength ? (leftLength > rightLength ? 'left' : 'right') : null
  const candidate = visibilityCandidate && visibilityCandidate === lengthCandidate ? visibilityCandidate : 'unknown'
  const evidence = [
    `左侧连续可见覆盖 ${(leftVisibility * 100).toFixed(1)}%，右侧 ${(rightVisibility * 100).toFixed(1)}%。`,
    leftLength !== null && rightLength !== null
      ? `二维肢段表观长度中位数：左 ${leftLength.toFixed(1)} px，右 ${rightLength.toFixed(1)} px。`
      : '至少一侧肢段不能形成连续表观长度证据。',
    candidate === 'unknown' ? '独立候选证据未形成一致方向，近镜侧保持未知。' : `可见性与表观长度均提示${candidate === 'left' ? '左' : '右'}侧候选；仍需画面确认。`,
  ]
  return {
    candidate,
    confirmed: confirmedSide,
    evidence,
    limitations: [
      '原始 MediaPipe 缓存未保存可复核的世界坐标深度，不能使用深度单独确认近镜侧。',
      '可见性和二维表观长度可能同时受遮挡、服装和动作影响，只作为候选提示，不授权正式指标。',
    ],
  }
}

function wristAmplitude(cache: MotionFeatureCache, side: 'left' | 'right') {
  const xs = availableSeries(cache, `${side}_wrist_relative_x`)
  const ys = new Map(availableSeries(cache, `${side}_wrist_relative_y`).map(sample => [sample.sourceFrame, sample.value]))
  const points = xs.flatMap(sample => ys.has(sample.sourceFrame) ? [{ x: sample.value, y: ys.get(sample.sourceFrame)! }] : [])
  if (points.length < 3) return null
  const xRange = quantile(points.map(point => point.x), .95) - quantile(points.map(point => point.x), .05)
  const yRange = quantile(points.map(point => point.y), .95) - quantile(points.map(point => point.y), .05)
  return Math.hypot(xRange, yRange)
}

/**
 * Extracts view-plane information independently of formal metric eligibility.
 * It never resolves anatomical near-side identity and never upgrades a local range to a full-cycle metric.
 */
export function summarizeBasicMotion(analysis: VideoAnalysis, cache: MotionFeatureCache,
  confirmedSide: 'left' | 'right' | null = null): BasicMotionSummary {
  const times = analysis.frames.map(frame => frame.time)
  const gaps = times.slice(1).map((time, index) => time - times[index]).filter(value => value > 0 && value < 1)
  const expectedStep = gaps.length ? quantile(gaps, .5) : 1 / 30
  const visibleTimes = analysis.frames.filter(frame => [11, 12, 23, 24].some(index => jointVisible(frame.points[index]))).map(frame => frame.time)
  const energy = availableSeries(cache, 'pose_motion_energy')
  const stableLimit = energy.length ? quantile(energy.map(sample => sample.value), .25) : Number.NaN
  const stableTimes = energy.filter(sample => sample.value <= stableLimit).map(sample => sample.sourceTimestamp)
  const identityStatus: IdentityStatus = confirmedSide ? 'confirmed' : 'near_side_unknown'
  const series = selectedFeatures.map(definition => {
    const points = availableSeries(cache, definition.id).map(sample => ({ time: sample.sourceTimestamp, frame: sample.sourceFrame, value: sample.value }))
    const values = points.map(point => point.value)
    return {
      feature: definition.id, label: definition.label, side: definition.side,
      identityStatus: definition.side === 'bilateral' ? 'anatomical_label_only' as const : identityStatus,
      unit: definition.unit, coverage: featureCoverage(cache, definition.id),
      localRange: values.length >= 3 ? quantile(values, .95) - quantile(values, .05) : null, points,
    }
  })
  const localProxies: LocalMotionProxy[] = []
  for (const item of series.filter(item => ['left_knee_angle_deg', 'right_knee_angle_deg', 'left_hip_angle_deg', 'right_hip_angle_deg', 'trunk_angle_deg'].includes(item.feature))) {
    if (item.localRange === null || item.coverage < .35) continue
    localProxies.push({ id: `${item.feature}_local_range`, label: `${item.label}局部可见区间范围`, side: item.side,
      identityStatus: item.identityStatus, value: item.localRange, unit: 'deg', method: 'visible_interval_p95_minus_p05',
      limitation: item.feature === 'trunk_angle_deg'
        ? '相对图像竖直方向的二维变化，不是已确认前进方向下的正式 M08。'
        : '单摄像头二维投影且未绑定完整步态周期，不是正式关节活动范围。' })
  }
  for (const side of ['left', 'right'] as const) {
    const value = wristAmplitude(cache, side)
    if (value === null) continue
    localProxies.push({ id: `${side}_wrist_local_amplitude`, label: `${side === 'left' ? '左' : '右'}腕相对躯干局部运动幅度`, side,
      identityStatus, value, unit: 'body_length', method: 'robust_2d_wrist_extent',
      limitation: '二维图像平面局部运动幅度，不代表真实空间触及距离。' })
  }
  return {
    frameCount: analysis.frames.length,
    visibleFrameRatio: analysis.frames.length ? visibleTimes.length / analysis.frames.length : 0,
    leftLandmarkCoverage: pointCoverage(analysis, [11, 23, 25, 27]),
    rightLandmarkCoverage: pointCoverage(analysis, [12, 24, 26, 28]),
    visibleIntervals: intervals(visibleTimes, expectedStep),
    stableIntervals: intervals(stableTimes, expectedStep, .35),
    series, localProxies, nearSide: nearSideEvidence(analysis, confirmedSide),
    notes: [
      '基础运动信息在正式指标拒算时仍独立保留。',
      '左右名称来自 MediaPipe 解剖标签；近镜侧未确认时不会据此选择正式测量侧。',
      '所有角度和位移均为单摄像头二维投影，不是三维临床金标准。',
      ...cache.extractionNotes,
    ],
  }
}
