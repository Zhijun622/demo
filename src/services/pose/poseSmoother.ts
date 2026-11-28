import type { PoseLandmark } from '../../types/pose'
import { isLandmarkUsable } from './poseQuality'

/** Keep current confidence. Invalid points never inherit a previous valid position. */
export function smoothPose(current: PoseLandmark[], previous: PoseLandmark[], alpha = 0.35): PoseLandmark[] {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) throw new Error('平滑系数必须大于 0 且不超过 1')
  return current.map((point, index) => {
    const before = previous[index]
    if (!isLandmarkUsable(point) || !isLandmarkUsable(before)) return { ...point }
    return { ...point, x: alpha * point.x + (1 - alpha) * before.x, y: alpha * point.y + (1 - alpha) * before.y }
  })
}
