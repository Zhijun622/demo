export interface Point2D { x: number; y: number }
export interface PoseLandmark extends Point2D { z?: number; visibility: number }
export type ArmSide = 'left' | 'right'
