import type { PoseLandmark } from '../types/pose'
import { mirrorPoint } from '../utils/coordinate'
import { distance2D } from '../utils/math'
import { isPoseUsable } from '../services/pose/poseQuality'

/** Normalized within the visible video content. Preview and overlay both use contain. */
export interface DisplayFrame {
  timestamp: number
  displayLandmarks: PoseLandmark[]
}

/** Convert the camera loop's quality-checked, EMA-smoothed output once at the boundary. */
export function cameraToDisplayFrame(points: PoseLandmark[], timestamp: number): DisplayFrame {
  return { timestamp, displayLandmarks: points.map(point => ({ ...point, ...mirrorPoint(point) })) }
}

export function freshTimestamp(now: number, previous: number | null): boolean {
  return Number.isFinite(now) && now >= 0 && (previous === null || now > previous)
}

export const maxFrameGapMs = 150

/** Both games need a stable shoulder scale; only the penguin needs the hips in view. */
export function calibrateShoulderWidth(frames: readonly DisplayFrame[], required: number[], stabilityRatio = 0.1): number | null {
  if (!frames.length || frames[frames.length - 1].timestamp - frames[0].timestamp < 2000 ||
    !Number.isFinite(stabilityRatio) || stabilityRatio <= 0) return null
  const anchor = frames[0].displayLandmarks
  if (!isPoseUsable(anchor, [11, 12])) return null
  const tolerance = distance2D(anchor[11], anchor[12]) * stabilityRatio
  let total = 0
  let previous: number | null = null
  for (const { timestamp, displayLandmarks: p } of frames) {
    if (!freshTimestamp(timestamp, previous) || (previous !== null && timestamp - previous > maxFrameGapMs) ||
      !isPoseUsable(p, [11, 12]) || !isPoseUsable(p, required)) return null
    const width = distance2D(p[11], p[12])
    if (width <= 1e-6 || required.some(index => distance2D(p[index], anchor[index]) > tolerance)) return null
    total += width
    previous = timestamp
  }
  return total / frames.length
}

export function continuousHold(now: number, previous: number | null, started: number | null): number {
  return previous !== null && now - previous <= maxFrameGapMs ? started ?? now : now
}
