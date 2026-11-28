import type { Point2D, PoseLandmark } from '../../types/pose'
import { isPoseUsable, requiredPoseIndices } from '../../services/pose/poseQuality'
import { clamp } from '../../utils/math'
import { trunkShiftRatio } from '../../services/pose/poseGeometry'
import { mirrorHorizontalShift } from '../../utils/coordinate'

/** Legacy boat control measures shoulder tilt relative to hips. */
export function calculateTrunkShift(leftShoulder: Point2D, rightShoulder: Point2D, leftHip: Point2D, rightHip: Point2D): number | null {
  return trunkShiftRatio(leftShoulder, rightShoulder, leftHip, rightHip)
}

export function calculateTrunkShiftFromPose(landmarks: PoseLandmark[]): number | null {
  if (!isPoseUsable(landmarks, requiredPoseIndices('boat-balance'))) return null
  return calculateTrunkShift(landmarks[11], landmarks[12], landmarks[23], landmarks[24])
}

/** Calibration consumes timestamped usable samples and requires two continuous seconds. */
export function calibrateNeutralPosition(samples: { timestamp: number; shift: number | null }[]): number | null {
  if (samples.length < 2) return null
  const first = samples[0]
  const last = samples[samples.length - 1]
  const valid = samples.every((sample, index) => sample.shift !== null && Number.isFinite(sample.shift) && Number.isFinite(sample.timestamp) &&
    (index === 0 || (sample.timestamp > samples[index - 1].timestamp && sample.timestamp - samples[index - 1].timestamp <= 150)))
  if (!valid || last.timestamp - first.timestamp < 2000) return null
  return samples.reduce((sum, sample) => sum + sample.shift!, 0) / samples.length
}

export function calculateBoatPosition(shift: number | null, neutral: number | null, sensitivity = 2, mirrored = true): number | null {
  if (shift === null || neutral === null || !Number.isFinite(shift) || !Number.isFinite(neutral) || !Number.isFinite(sensitivity) || sensitivity <= 0) return null
  return clamp(sensitivity * mirrorHorizontalShift(shift - neutral, mirrored), -1, 1)
}

export function checkBoatTargetHit(position: number | null, target: number, tolerance = 0.1): boolean {
  return position !== null && Number.isFinite(position) && Number.isFinite(target) && Number.isFinite(tolerance) && tolerance > 0 &&
    Math.abs(position) <= 1 && Math.abs(target) <= 1 && Math.abs(position - target) < tolerance
}
