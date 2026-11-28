import type { ArmSide, Point2D, PoseLandmark } from '../../types/pose'
import { distance2D, normalizeByShoulderWidth } from '../../utils/math'
import { isPoseUsable, requiredPoseIndices } from '../../services/pose/poseQuality'
import { calibrateShoulderWidth, continuousHold, freshTimestamp, type DisplayFrame } from '../displayFrame'

export interface ReachArea { left: number; right: number; top: number; bottom: number }
export interface RabbitOptions {
  area: ReachArea
  /** Comfortable wrist offsets relative to the selected shoulder, in baseline shoulder widths. */
  wristRange: ReachArea
  radius: number
  dwellMs: number
  cooldownMs: number
}

function validExtent({ left, right, top, bottom }: ReachArea) {
  return Number.isFinite(right - left) && right > left && Number.isFinite(bottom - top) && bottom > top
}

function validate(options: RabbitOptions) {
  const { left, right, top, bottom } = options.area
  const { radius, dwellMs, cooldownMs } = options
  const range = options.wristRange
  if (!validExtent(range))
    throw new RangeError('手腕可及范围无效')
  if (![left, right, top, bottom, radius, dwellMs, cooldownMs].every(Number.isFinite) ||
    left < 0 || top < 0 || right > 1 || bottom > 1 || radius <= 0 ||
    right - left <= 2 * radius || bottom - top <= 2 * radius || dwellMs <= 0 || cooldownMs < 0)
    throw new RangeError('水果范围、半径或保持参数无效')
}

export function isReachPoseUsable(points: PoseLandmark[], side: ArmSide) {
  return isPoseUsable(points, requiredPoseIndices('rabbit-fruit', side))
}

export function calibrateReachBaseline(frames: readonly DisplayFrame[], side: ArmSide) {
  return calibrateShoulderWidth(frames, requiredPoseIndices('rabbit-fruit', side))
}

const defaultArea: ReachArea = { left: 0.25, right: 0.75, top: 0.25, bottom: 0.75 }

/** Map the configured physical reach envelope into the normalized game canvas. */
export function mapWristToReachArea(wristDisplay: Point2D, shoulderDisplay: Point2D, baselineShoulderWidth: number,
  area = defaultArea, range: ReachArea = { left: -1, right: 1, top: -1, bottom: 1 }): Point2D | null {
  if (!validExtent(range) || !validExtent(area) || area.left < 0 || area.top < 0 || area.right > 1 || area.bottom > 1) return null
  const u = normalizeByShoulderWidth(wristDisplay.x - shoulderDisplay.x, baselineShoulderWidth)
  const v = normalizeByShoulderWidth(wristDisplay.y - shoulderDisplay.y, baselineShoulderWidth)
  if (u === null || v === null) return null
  const cursor = { x: area.left + (u - range.left) / (range.right - range.left) * (area.right - area.left),
    y: area.top + (v - range.top) / (range.bottom - range.top) * (area.bottom - area.top) }
  return Number.isFinite(cursor.x) && Number.isFinite(cursor.y) ? cursor : null
}

export function calculateReachRatio(points: PoseLandmark[], side: ArmSide, shoulderWidth: number) {
  if (!isReachPoseUsable(points, side)) return null
  const offset = side === 'left' ? 0 : 1
  return normalizeByShoulderWidth(distance2D(points[15 + offset], points[11 + offset]), shoulderWidth)
}

export function checkFruitTargetHit(cursor: Point2D, target: Point2D, radius: number) {
  return distance2D(cursor, target) < radius && Number.isFinite(radius)
}

export function createNextFruitTarget(options: RabbitOptions, random = Math.random): Point2D {
  validate(options)
  const { area, radius } = options
  const sample = (min: number, max: number) => {
    const value = random()
    if (!(value >= 0 && value < 1)) throw new RangeError('随机数超出范围')
    return min + radius + value * (max - min - 2 * radius)
  }
  return { x: sample(area.left, area.right), y: sample(area.top, area.bottom) }
}

export interface RabbitState {
  phase: 'DEMONSTRATION' | 'REACH' | 'REWARD'
  target: Point2D
  cursor: Point2D | null
  usable: boolean
  hits: number
  lastTime: number | null
  holdStart: number | null
  cooldownUntil: number
  needsExit: boolean
}

export function createRabbitState(options: RabbitOptions, random = Math.random): RabbitState {
  return { phase: 'DEMONSTRATION', target: createNextFruitTarget(options, random), cursor: null,
    usable: false, hits: 0, lastTime: null, holdStart: null, cooldownUntil: 0, needsExit: false }
}

export function updateRabbitFruitState(state: RabbitState, frame: DisplayFrame, side: ArmSide,
  baselineWidth: number, options: RabbitOptions, demonstrationFinished: boolean, random = Math.random): RabbitState {
  validate(options)
  const { timestamp: now, displayLandmarks: points } = frame
  if (!freshTimestamp(now, state.lastTime)) return { ...state, usable: false, holdStart: null }
  const next = { ...state, lastTime: now, holdStart: null as number | null }
  const offset = side === 'left' ? 0 : 1
  const cursor = isReachPoseUsable(points, side)
    ? mapWristToReachArea(points[15 + offset], points[11 + offset], baselineWidth, options.area, options.wristRange) : null
  if (!cursor) return { ...next, usable: false }
  Object.assign(next, { usable: true, cursor })
  if (state.phase === 'DEMONSTRATION') return { ...next, phase: demonstrationFinished ? 'REACH' : state.phase }
  if (state.phase === 'REWARD') {
    if (now < state.cooldownUntil) return next
    const target = createNextFruitTarget(options, random)
    return { ...next, phase: 'REACH', target, needsExit: checkFruitTargetHit(cursor, target, options.radius) }
  }
  if (!checkFruitTargetHit(cursor, state.target, options.radius)) return { ...next, needsExit: false }
  if (state.needsExit) return next
  next.holdStart = continuousHold(now, state.lastTime, state.holdStart)
  if (now - next.holdStart < options.dwellMs) return next
  return { ...next, phase: 'REWARD', hits: state.hits + 1, cooldownUntil: now + options.cooldownMs, holdStart: null }
}
