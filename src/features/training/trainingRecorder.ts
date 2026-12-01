import type { DataSource, TrainingSession } from '../../types/training'

export function createTrainingSession(input: Omit<TrainingSession, 'id' | 'successRate' | 'score'>): TrainingSession {
  return { ...input, id: crypto.randomUUID(), successRate: input.totalTargets ? input.completedTargets / input.totalTargets : 0, score: input.completedTargets }
}

export class TrainingAttempt {
  private receivedVideoFrame = false
  ended = false
  private readonly startTime = new Date().toISOString()

  constructor(readonly source: DataSource) {}

  receiveVideoFrame = () => {
    if (!this.ended) this.receivedVideoFrame = true
  }

  finish(input: Pick<TrainingSession, 'profileId' | 'motorCycleId' | 'gameId' | 'durationSeconds' | 'totalTargets' | 'completedTargets' | 'metrics'>) {
    if (this.ended) return
    this.ended = true
    if (this.source === 'camera' && !this.receivedVideoFrame) return null
    return createTrainingSession({
      ...input, source: this.source, cycleId: 'local-' + this.source,
      startTime: this.startTime, endTime: new Date().toISOString(),
    })
  }
}
