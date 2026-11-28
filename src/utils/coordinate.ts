import type { Point2D } from '../types/pose'

/** Convert camera coordinates to display coordinates exactly once. */
export function mirrorPoint(point: Point2D, mirrored = true): Point2D {
  return { x: mirrored ? 1 - point.x : point.x, y: point.y }
}

export function normalizedToCanvas(point: Point2D, width: number, height: number, mirrored = true): Point2D {
  const display = mirrorPoint(point, mirrored)
  return { x: display.x * width, y: display.y * height }
}

/** Preserve the same direction convention as the mirrored camera preview. */
export function mirrorHorizontalShift(shift: number, mirrored = true): number {
  if (shift === 0) return 0
  return mirrored ? -shift : shift
}
