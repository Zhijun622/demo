import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'
import { jointVisible, type AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'

export type GaitFeatureId = 'F1_heel_x' | 'F2_toe_x' | 'F3_ankle_x' | 'F4_position_velocity' |
  'F5_knee_angle' | 'F6_hip_angle' | 'F7_horizontal_separation' | 'F8_foot_distance_2d' | 'F9_combined'
export type GaitSide = 'left' | 'right'

export interface TimedSignalValue {
  time: number
  sourceFrame: number
  value: number
  observed: boolean
}

export interface SideSignalSample {
  heelRelativeX: number | null
  toeRelativeX: number | null
  ankleRelativeX: number | null
  ankleRelativeY: number | null
  footVelocityX: number | null
  kneeAngleDeg: number | null
  hipAngleDeg: number | null
  quality: number | null
}

export interface GaitSignalSample {
  time: number
  sourceFrame: number
  bodyScalePx: number | null
  pelvisX: number | null
  left: SideSignalSample
  right: SideSignalSample
  horizontalFootSeparation: number | null
  footDistance2d: number | null
  combinedInvariant: number | null
}

const indices = {
  left: { shoulder: 11, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { shoulder: 12, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
} as const

const usable = (point: CameraLandmark | null | undefined) => point && jointVisible(point) ? point : null
const quality = (points: readonly CameraLandmark[]) => Math.min(...points.map(point => Math.min(point.visibility, point.presence ?? 1)))
const pixel = (point: CameraLandmark, width: number, height: number) => ({ x: point.x * width, y: point.y * height })
const distance = (a: CameraLandmark, b: CameraLandmark, width: number, height: number) =>
  Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)

function angle(a: CameraLandmark, b: CameraLandmark, c: CameraLandmark, width: number, height: number) {
  const pa = pixel(a, width, height), pb = pixel(b, width, height), pc = pixel(c, width, height)
  const ab = { x: pa.x - pb.x, y: pa.y - pb.y }, cb = { x: pc.x - pb.x, y: pc.y - pb.y }
  const divisor = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y)
  if (divisor < 1e-6) return null
  return Math.acos(Math.max(-1, Math.min(1, (ab.x * cb.x + ab.y * cb.y) / divisor))) * 180 / Math.PI
}

function emptySide(): SideSignalSample {
  return { heelRelativeX: null, toeRelativeX: null, ankleRelativeX: null, ankleRelativeY: null,
    footVelocityX: null, kneeAngleDeg: null, hipAngleDeg: null, quality: null }
}

/**
 * Extracts view-plane research signals from source PTS. Coordinates are converted to pixels before
 * normalization so a non-square video cannot distort angles or 2-D distances.
 */
export function extractGaitSignals(frames: readonly AnalyzedFrame[], width: number, height: number, sourceFrameOffset = 0): GaitSignalSample[] {
  const samples = frames.map((frame, sourceFrame): GaitSignalSample => {
    const hips = [usable(frame.points[23]), usable(frame.points[24])]
    const pelvisX = hips.every(Boolean) ? (hips[0]!.x + hips[1]!.x) * width / 2 : null
    const sideData = (side: GaitSide): SideSignalSample => {
      const ids = indices[side]
      const shoulder = usable(frame.points[ids.shoulder]), hip = usable(frame.points[ids.hip])
      const knee = usable(frame.points[ids.knee]), ankle = usable(frame.points[ids.ankle])
      const heel = usable(frame.points[ids.heel]), toe = usable(frame.points[ids.toe])
      if (!hip || !knee || !ankle || pelvisX === null) return emptySide()
      const scale = distance(hip, knee, width, height) + distance(knee, ankle, width, height)
      if (!Number.isFinite(scale) || scale < 12) return emptySide()
      const visiblePoints = [hip, knee, ankle, shoulder, heel, toe].filter((value): value is CameraLandmark => value !== null)
      return {
        heelRelativeX: heel ? (heel.x * width - pelvisX) / scale : null,
        toeRelativeX: toe ? (toe.x * width - pelvisX) / scale : null,
        ankleRelativeX: (ankle.x * width - pelvisX) / scale,
        ankleRelativeY: (ankle.y * height - hip.y * height) / scale,
        footVelocityX: null,
        kneeAngleDeg: angle(hip, knee, ankle, width, height),
        hipAngleDeg: shoulder ? angle(shoulder, hip, knee, width, height) : null,
        quality: quality(visiblePoints),
      }
    }
    const left = sideData('left'), right = sideData('right')
    const scales = (['left', 'right'] as const).map(side => {
      const ids = indices[side]
      const hip = usable(frame.points[ids.hip]), knee = usable(frame.points[ids.knee]), ankle = usable(frame.points[ids.ankle])
      return hip && knee && ankle ? distance(hip, knee, width, height) + distance(knee, ankle, width, height) : null
    }).filter((value): value is number => value !== null)
    const bodyScalePx = scales.length ? scales.reduce((sum, value) => sum + value, 0) / scales.length : null
    const horizontalFootSeparation = left.ankleRelativeX !== null && right.ankleRelativeX !== null
      ? Math.abs(left.ankleRelativeX - right.ankleRelativeX) : null
    const footDistance2d = left.ankleRelativeX !== null && right.ankleRelativeX !== null &&
      left.ankleRelativeY !== null && right.ankleRelativeY !== null
      ? Math.hypot(left.ankleRelativeX - right.ankleRelativeX, left.ankleRelativeY - right.ankleRelativeY) : null
    const combinedInvariant = horizontalFootSeparation !== null && footDistance2d !== null
      ? (horizontalFootSeparation + footDistance2d) / 2 : horizontalFootSeparation ?? footDistance2d
    return { time: frame.time, sourceFrame: sourceFrameOffset + sourceFrame, bodyScalePx, pelvisX, left, right,
      horizontalFootSeparation, footDistance2d, combinedInvariant }
  })
  for (const side of ['left', 'right'] as const) {
    for (let index = 1; index < samples.length; index++) {
      const previous = samples[index - 1][side].ankleRelativeX, current = samples[index][side].ankleRelativeX
      const dt = samples[index].time - samples[index - 1].time
      samples[index][side].footVelocityX = previous !== null && current !== null && dt > 0 && dt <= .15
        ? (current - previous) / dt : null
    }
  }
  return samples
}

export function featureSeries(samples: readonly GaitSignalSample[], feature: GaitFeatureId, side: GaitSide = 'left'): TimedSignalValue[] {
  const valueOf = (sample: GaitSignalSample): number | null => {
    if (feature === 'F1_heel_x') return sample[side].heelRelativeX
    if (feature === 'F2_toe_x') return sample[side].toeRelativeX
    if (feature === 'F3_ankle_x') return sample[side].ankleRelativeX
    if (feature === 'F4_position_velocity') {
      const position = sample[side].ankleRelativeX, velocity = sample[side].footVelocityX
      return position === null || velocity === null ? null : position + .08 * velocity
    }
    if (feature === 'F5_knee_angle') return sample[side].kneeAngleDeg
    if (feature === 'F6_hip_angle') return sample[side].hipAngleDeg
    if (feature === 'F7_horizontal_separation') return sample.horizontalFootSeparation
    if (feature === 'F8_foot_distance_2d') return sample.footDistance2d
    return sample.combinedInvariant
  }
  return samples.map(sample => ({ time: sample.time, sourceFrame: sample.sourceFrame,
    value: valueOf(sample) ?? Number.NaN, observed: valueOf(sample) !== null }))
}

export function contiguousSignalRuns(series: readonly TimedSignalValue[], maxGapSeconds = .15) {
  const runs: TimedSignalValue[][] = []
  let run: TimedSignalValue[] = []
  for (const sample of series) {
    if (!sample.observed || !Number.isFinite(sample.value)) continue
    const broken = run.length > 0 && (sample.time <= run.at(-1)!.time || sample.time - run.at(-1)!.time > maxGapSeconds)
    if (broken) { runs.push(run); run = [] }
    run.push(sample)
  }
  if (run.length) runs.push(run)
  return runs
}
