import type { Point2D } from '../types/pose'

export function distance2D(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function midpoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || min > max) throw new Error('数值或范围无效')
  return Math.min(max, Math.max(min, value))
}

export function normalizeByShoulderWidth(value: number, shoulderWidth: number): number | null {
  return Number.isFinite(value) && Number.isFinite(shoulderWidth) && shoulderWidth > 1e-6 ? value / shoulderWidth : null
}

/** Angle at b in degrees. Degenerate vectors have no defined angle. */
export function calculateAngle(a: Point2D, b: Point2D, c: Point2D): number | null {
  const denominator = distance2D(a, b) * distance2D(c, b)
  if (!Number.isFinite(denominator) || denominator <= 1e-12) return null
  const cosine = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / denominator
  return Math.acos(clamp(cosine, -1, 1)) * 180 / Math.PI
}
