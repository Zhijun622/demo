import type { ArmSide, Point2D, PoseLandmark } from '../../types/pose'
import { distance2D, normalizeByShoulderWidth } from '../../utils/math'
import { shoulderWidth } from '../../services/pose/poseGeometry'
import { mirrorPoint } from '../../utils/coordinate'
import { isPoseUsable, requiredPoseIndices } from '../../services/pose/poseQuality'

export interface StarReachState {
  target: Point2D
  hits: number
  holdStartedAt: number | null
  lastTimestamp: number | null
  cooldownUntil: number
}
export const starReachDefaults = { radius: 0.08, dwellMs: 300, cooldownMs: 650, maxFrameGapMs: 150 }

export function checkTargetHit(wrist: Point2D, target: Point2D, radius: number): boolean {
  return Number.isFinite(radius) && radius > 0 && distance2D(wrist, target) < radius
}

export function createNextTarget(previous?: Point2D, random: () => number = Math.random): Point2D {
  const targets = [{ x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 }, { x: 0.3, y: 0.55 }, { x: 0.7, y: 0.55 }]
  const candidates = targets.filter(target => !previous || distance2D(target, previous) > 0.2)
  const value = random()
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error('随机值必须在 [0, 1) 范围内')
  return { ...candidates[Math.floor(value * candidates.length)] }
}

export function calculateReachRatio(landmarks: PoseLandmark[], side: ArmSide = 'left'): number | null {
  if (!isPoseUsable(landmarks, requiredPoseIndices('star-reach', side))) return null
  const shoulder = landmarks[side === 'left' ? 11 : 12]
  const wrist = landmarks[side === 'left' ? 15 : 16]
  return normalizeByShoulderWidth(distance2D(wrist, shoulder), shoulderWidth(landmarks[11], landmarks[12]))
}

/** Targets use display coordinates. Raw landmarks remain in camera coordinates. */
export function updateStarReachState(state: StarReachState, landmarks: PoseLandmark[], now: number, side: ArmSide = 'left', options = starReachDefaults, random: () => number = Math.random): StarReachState {
  if (!Number.isFinite(now) || now < 0 || (state.lastTimestamp !== null && now <= state.lastTimestamp)) return { ...state, holdStartedAt: null }
  const next = { ...state, lastTimestamp: now, holdStartedAt: null }
  if (options.dwellMs <= 0 || options.cooldownMs < 0 || options.maxFrameGapMs <= 0 || !Object.values(options).every(Number.isFinite)) throw new Error('命中规则参数无效')
  if (now < state.cooldownUntil || !isPoseUsable(landmarks, requiredPoseIndices('star-reach', side))) return next
  const wrist = mirrorPoint(landmarks[side === 'left' ? 15 : 16])
  if (!checkTargetHit(wrist, state.target, options.radius)) return next
  const continuous = state.lastTimestamp !== null && now - state.lastTimestamp <= options.maxFrameGapMs
  const started = continuous ? state.holdStartedAt ?? now : now
  if (now - started < options.dwellMs) return { ...next, holdStartedAt: started }
  return { ...next, hits: state.hits + 1, target: createNextTarget(state.target, random), cooldownUntil: now + options.cooldownMs }
}
