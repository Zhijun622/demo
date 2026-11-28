import type { Point2D } from '../../types/pose'
import { clamp, normalizeByShoulderWidth } from '../../utils/math'
import { isPoseUsable, requiredPoseIndices } from '../../services/pose/poseQuality'
import { calibrateShoulderWidth, continuousHold, freshTimestamp, type DisplayFrame } from '../displayFrame'

export interface TorsoBaseline { centerX: number; shoulderWidth: number }
const torsoIndices = requiredPoseIndices('penguin-delivery')

export function torsoCenter(ls: Point2D, rs: Point2D, lh: Point2D, rh: Point2D) {
  const shoulderX = (ls.x + rs.x) / 2
  const hipX = (lh.x + rh.x) / 2
  return { shoulderX, hipX, centerX: (shoulderX + hipX) / 2 }
}

/** Pass a rolling window of neutral display frames. Reject gaps and movement of any landmark. */
export function calibrateTorsoBaseline(frames: readonly DisplayFrame[], stabilityRatio = 0.1): TorsoBaseline | null {
  const shoulderWidth = calibrateShoulderWidth(frames, torsoIndices, stabilityRatio)
  if (shoulderWidth === null) return null
  let totalCenter = 0
  for (const { displayLandmarks: p } of frames) {
    totalCenter += torsoCenter(p[11], p[12], p[23], p[24]).centerX
  }
  return { centerX: totalCenter / frames.length, shoulderWidth }
}

export function calculateTorsoCenterShift(ls: Point2D, rs: Point2D, lh: Point2D, rh: Point2D, baseline: TorsoBaseline | null) {
  if (!baseline || !(baseline.centerX >= 0 && baseline.centerX <= 1)) return null
  return normalizeByShoulderWidth(torsoCenter(ls, rs, lh, rh).centerX - baseline.centerX, baseline.shoulderWidth)
}

export function applyMovementDeadZone(shift: number, deadZone: number) {
  if (!Number.isFinite(shift) || !Number.isFinite(deadZone) || deadZone < 0) throw new RangeError('位移或死区参数无效')
  return Math.abs(shift) <= deadZone ? 0 : Math.sign(shift) * (Math.abs(shift) - deadZone)
}

type Range = { min: number; max: number }
const center = (range: Range) => (range.min + range.max) / 2
export function mapPenguinPosition(shift: number, sensitivity: number, allowedRange: Range) {
  if (!Number.isFinite(sensitivity) || sensitivity <= 0) throw new RangeError('灵敏度须为正数')
  return clamp(center(allowedRange) + sensitivity * shift, allowedRange.min, allowedRange.max)
}

type Direction = 'left' | 'right'
export interface PenguinOptions {
  directions: readonly Direction[]
  allowedRange: Range
  sensitivity: number
  deadZone: number
  targetDistance: number
  targetRadius: number
  centerRadius: number
  dwellMs: number
  returnDwellMs: number
}

function validate(options: PenguinOptions) {
  const { directions, allowedRange: { min, max }, sensitivity, deadZone, targetDistance,
    targetRadius, centerRadius, dwellMs, returnDwellMs } = options
  if (!directions.length || directions.some(d => d !== 'left' && d !== 'right') ||
    ![min, max, sensitivity, deadZone, targetDistance, targetRadius, centerRadius, dwellMs, returnDwellMs].every(Number.isFinite) ||
    sensitivity <= 0 || deadZone < 0 || targetRadius <= 0 || centerRadius <= 0 ||
    targetDistance <= targetRadius + centerRadius || targetDistance + targetRadius > (max - min) / 2 ||
    dwellMs <= 0 || returnDwellMs <= 0) throw new RangeError('企鹅方向、目标区域或保持参数无效')
}

export function checkPenguinTargetReached(position: number, direction: Direction, options: PenguinOptions) {
  const goal = center(options.allowedRange) + (direction === 'left' ? -1 : 1) * options.targetDistance
  return Math.abs(position - goal) <= options.targetRadius
}

export function checkReturnedToCenter(position: number, options: PenguinOptions) {
  return Math.abs(position - center(options.allowedRange)) <= options.centerRadius
}

export interface PenguinState {
  phase: 'CENTER_READY' | 'MOVE_TO_TARGET' | 'TARGET_REACHED' | 'RETURN_TO_CENTER' | 'ROUND_COMPLETE'
  status: 'TRACKING' | 'POSE_UNAVAILABLE' | 'PAUSED'
  direction: Direction
  position: number
  targetsReached: number
  rounds: number
  lastTimestamp: number | null
  holdStartedAt: number | null
}

export function createPenguinDeliveryState(options: PenguinOptions): PenguinState {
  validate(options)
  return { phase: 'CENTER_READY', status: 'POSE_UNAVAILABLE', direction: options.directions[0],
    position: center(options.allowedRange), targetsReached: 0, rounds: 0, lastTimestamp: null, holdStartedAt: null }
}

export function updatePenguinDeliveryState(state: PenguinState, frame: DisplayFrame, baseline: TorsoBaseline | null,
  options: PenguinOptions, paused = false): PenguinState {
  validate(options)
  const { timestamp: now, displayLandmarks: p } = frame
  const fresh = freshTimestamp(now, state.lastTimestamp)
  const next: PenguinState = { ...state, lastTimestamp: fresh ? now : state.lastTimestamp, holdStartedAt: null }
  if (paused) return { ...next, status: 'PAUSED' }
  const shift = fresh && isPoseUsable(p, torsoIndices) ? calculateTorsoCenterShift(p[11], p[12], p[23], p[24], baseline) : null
  if (shift === null) return { ...next, status: 'POSE_UNAVAILABLE' }
  next.status = 'TRACKING'
  next.position = mapPenguinPosition(applyMovementDeadZone(shift, options.deadZone), options.sensitivity, options.allowedRange)
  const atCenter = checkReturnedToCenter(next.position, options)
  switch (state.phase) {
    case 'ROUND_COMPLETE':
      return { ...next, phase: 'CENTER_READY', direction: options.directions[state.rounds % options.directions.length] }
    case 'CENTER_READY':
      return { ...next, phase: atCenter ? 'MOVE_TO_TARGET' : 'CENTER_READY' }
    case 'TARGET_REACHED':
      return { ...next, phase: 'RETURN_TO_CENTER' }
    case 'MOVE_TO_TARGET':
      if (!checkPenguinTargetReached(next.position, state.direction, options)) return next
      next.holdStartedAt = continuousHold(now, state.lastTimestamp, state.holdStartedAt)
      if (now - next.holdStartedAt < options.dwellMs) return next
      return { ...next, phase: 'TARGET_REACHED', targetsReached: state.targetsReached + 1, holdStartedAt: null }
    case 'RETURN_TO_CENTER':
      if (!atCenter) return next
      next.holdStartedAt = continuousHold(now, state.lastTimestamp, state.holdStartedAt)
      if (now - next.holdStartedAt < options.returnDwellMs) return next
      return { ...next, phase: 'ROUND_COMPLETE', rounds: state.rounds + 1, holdStartedAt: null }
  }
}
