export type GameId = 'rabbit-fruit' | 'penguin-delivery'
export type LegacyGameId = 'star-reach' | 'boat-balance'
export type DataSource = 'camera' | 'demo'

export interface TrainingSession {
  id: string
  profileId: string
  cycleId: string
  motorCycleId?: string
  gameId: GameId | LegacyGameId
  startTime: string
  endTime: string
  durationSeconds: number
  source: DataSource
  totalTargets: number
  completedTargets: number
  successRate: number
  score: number
  metrics: {
    selectedArm?: 'left' | 'right'
    movementDirection?: 'left' | 'right' | 'both'
    returnedToCenterCount?: number
    pauseCount?: number
    interruptionCount?: number
    averageReachRatio?: number
    averageShiftRatio?: number
    maxShiftRatio?: number
    directionChanges?: number
    targetHoldSeconds?: number
  }
}
