import type { PoseLandmark } from '../../types/pose'
import { isPoseUsable } from './poseQuality'
import { smoothPose } from './poseSmoother'

export function processPose(landmarks: PoseLandmark[], previous: PoseLandmark[], requiredIndices: number[]) {
  const usable = isPoseUsable(landmarks, requiredIndices)
  return { usable, landmarks: usable ? smoothPose(landmarks, previous) : [] }
}
