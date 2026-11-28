import type { Point2D } from '../../types/pose'
import { distance2D, midpoint, normalizeByShoulderWidth } from '../../utils/math'

export function shoulderWidth(left: Point2D, right: Point2D): number {
  return distance2D(left, right)
}

export function trunkShiftRatio(leftShoulder: Point2D, rightShoulder: Point2D, leftHip: Point2D, rightHip: Point2D): number | null {
  return normalizeByShoulderWidth(midpoint(leftShoulder, rightShoulder).x - midpoint(leftHip, rightHip).x, shoulderWidth(leftShoulder, rightShoulder))
}
