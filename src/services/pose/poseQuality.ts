import type { ArmSide, PoseLandmark } from '../../types/pose'

export function isLandmarkUsable(point: PoseLandmark | undefined, minVisibility = 0.5): point is PoseLandmark {
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 &&
    Number.isFinite(point.visibility) && point.visibility >= minVisibility && point.visibility <= 1
}

export function isPoseUsable(landmarks: PoseLandmark[], requiredIndices: number[], minVisibility = 0.5): boolean {
  return requiredIndices.length > 0 && Number.isFinite(minVisibility) && minVisibility >= 0 && minVisibility <= 1 &&
    requiredIndices.every(index => Number.isInteger(index) && index >= 0 && isLandmarkUsable(landmarks[index], minVisibility))
}

export function requiredPoseIndices(gameId: string, side: ArmSide = 'left'): number[] {
  return gameId === 'star-reach' || gameId === 'rabbit-fruit'
    ? [11, 12, side === 'left' ? 13 : 14, side === 'left' ? 15 : 16]
    : [11, 12, 23, 24]
}
