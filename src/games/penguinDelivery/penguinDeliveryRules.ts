import type { Point2D } from '../../types/pose'
import { clamp, normalizeByShoulderWidth } from '../../utils/math'
import { isPoseUsable, requiredPoseIndices } from '../../services/pose/poseQuality'
import { calibrateShoulderWidth, continuousHold, freshTimestamp, maxFrameGapMs, type DisplayFrame } from '../displayFrame'
import { followPenguin, penguinTuning, stillPenguin, type PenguinMotion, type PenguinMotionOptions } from './penguinMotion'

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
  motion: PenguinMotionOptions
  targetDistance: number
  targetRadius: number
  centerRadius: number
  dwellMs: number
  returnDwellMs: number
}

function validate(options: PenguinOptions) {
  const { directions, allowedRange: { min, max }, sensitivity, targetDistance,
    targetRadius, centerRadius, dwellMs, returnDwellMs } = options
  const { deadZone, smoothingMs, maxSpeed, maxAcceleration, maxDeceleration } = options.motion
  if (!directions.length || directions.some(d => d !== 'left' && d !== 'right') ||
    ![min, max, sensitivity, deadZone, smoothingMs, maxSpeed, maxAcceleration, maxDeceleration, targetDistance, targetRadius, centerRadius, dwellMs, returnDwellMs].every(Number.isFinite) ||
    sensitivity <= 0 || deadZone < 0 || targetRadius <= 0 || centerRadius <= 0 ||
    targetDistance <= targetRadius + centerRadius || targetDistance + targetRadius > (max - min) / 2 ||
    dwellMs <= 0 || returnDwellMs <= 0 || smoothingMs <= 0 || maxSpeed <= 0 || maxAcceleration <= 0 || maxDeceleration <= 0)
    throw new RangeError('企鹅方向、目标区域、运动或保持参数无效')
}

export function checkPenguinTargetReached(position: number, direction: Direction, options: PenguinOptions) {
  const goal = center(options.allowedRange) + (direction === 'left' ? -1 : 1) * options.targetDistance
  return Math.abs(position - goal) <= options.targetRadius
}

export function checkReturnedToCenter(position: number, options: PenguinOptions) {
  return Math.abs(position - center(options.allowedRange)) <= options.centerRadius
}

export function penguinDestination(phase: PenguinState['phase'], direction: Direction, options: PenguinOptions) {
  const star = phase === 'MOVE_TO_TARGET'
  return { x: center(options.allowedRange) + (star ? (direction === 'left' ? -1 : 1) * options.targetDistance : 0),
    radius: star ? options.targetRadius : options.centerRadius, star }
}

export function penguinGuidanceDirection(position: number, destination: { x: number; radius: number }) {
  const delta = destination.x - position
  return Math.abs(delta) <= destination.radius ? 'hold' : delta < 0 ? 'left' : 'right'
}

export interface PenguinState {
  phase: 'CENTER_READY' | 'MOVE_TO_TARGET' | 'TARGET_REACHED' | 'RETURN_TO_CENTER' | 'ROUND_COMPLETE'
  status: 'TRACKING' | 'POSE_UNAVAILABLE' | 'PAUSED'
  direction: Direction
  position: number
  motion: PenguinMotion
  targetsReached: number
  rounds: number
  lastTimestamp: number | null
  holdStartedAt: number | null
}

export function createPenguinDeliveryState(options: PenguinOptions): PenguinState {
  validate(options)
  const position = center(options.allowedRange)
  return { phase: 'CENTER_READY', status: 'POSE_UNAVAILABLE', direction: options.directions[0],
    position, motion: stillPenguin(position), targetsReached: 0, rounds: 0, lastTimestamp: null, holdStartedAt: null }
}

export function suspendPenguinInput(state: PenguinState): PenguinState {
  return { ...state, motion: stillPenguin(state.position), lastTimestamp: null, holdStartedAt: null }
}

export function updatePenguinDeliveryState(state: PenguinState, frame: DisplayFrame, baseline: TorsoBaseline | null,
  options: PenguinOptions, paused = false): PenguinState {
  validate(options)
  const { timestamp: now, displayLandmarks: p } = frame
  const fresh = freshTimestamp(now, state.lastTimestamp)
  const next: PenguinState = { ...state, lastTimestamp: fresh ? now : state.lastTimestamp, holdStartedAt: null }
  if (paused) return { ...suspendPenguinInput(state), status: 'PAUSED' }
  const shift = fresh && isPoseUsable(p, torsoIndices) ? calculateTorsoCenterShift(p[11], p[12], p[23], p[24], baseline) : null
  const elapsedMs = state.lastTimestamp === null ? 0 : now - state.lastTimestamp
  if (shift === null || elapsedMs > maxFrameGapMs) return { ...suspendPenguinInput(state), status: 'POSE_UNAVAILABLE' }
  next.status = 'TRACKING'
  const deadZoneShift = applyMovementDeadZone(shift, options.motion.deadZone)
  const targetPosition = mapPenguinPosition(deadZoneShift, options.sensitivity, options.allowedRange)
  const destination = penguinDestination(state.phase, state.direction, options)
  const inputError = Math.abs(targetPosition - destination.x)
  const near = Math.abs(state.position - destination.x) <= destination.radius * penguinTuning.approachScale
  // Only assist an input already inside the valid zone. Scoring still uses the unassisted input.
  const assist = near ? 0.4 * Math.max(0, 1 - inputError / destination.radius) : 0
  const assistedPosition = targetPosition + assist * (destination.x - targetPosition)
  const movement = followPenguin(state.position, { ...state.motion, rawShift: shift, deadZoneShift, targetPosition: assistedPosition },
    elapsedMs, options.motion, options.allowedRange, destination)
  next.position = movement.position
  next.motion = { ...movement.motion, targetPosition }
  const atCenter = checkReturnedToCenter(next.position, options) && checkReturnedToCenter(targetPosition, options)
  switch (state.phase) {
    case 'ROUND_COMPLETE':
      return { ...next, phase: 'CENTER_READY', direction: options.directions[state.rounds % options.directions.length] }
    case 'CENTER_READY':
      return { ...next, phase: atCenter ? 'MOVE_TO_TARGET' : 'CENTER_READY' }
    case 'TARGET_REACHED':
      return { ...next, phase: 'RETURN_TO_CENTER' }
    case 'MOVE_TO_TARGET':
      if (!checkPenguinTargetReached(next.position, state.direction, options) ||
        !checkPenguinTargetReached(targetPosition, state.direction, options)) return next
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
