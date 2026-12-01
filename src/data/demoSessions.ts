import { demoCycle } from './demoCycle'
import type { TrainingSession } from '../types/training'

export const demoSessions = [8, 5, 10, 7, 12, 8].map<TrainingSession>((completedTargets, index) => {
  const reach = index % 2 === 0
  const day = '2026-05-' + String(5 + index).padStart(2, '0')
  const totalTargets = reach ? 15 : 12
  return {
    id: 'session-' + (index + 1), profileId: demoCycle.profileId, cycleId: demoCycle.id,
    gameId: reach ? 'star-reach' : 'boat-balance', startTime: day + 'T10:00:00+08:00',
    endTime: day + 'T10:01:00+08:00', durationSeconds: 60, source: 'demo' as const,
    totalTargets, completedTargets, successRate: completedTargets / totalTargets, score: completedTargets,
    metrics: reach ? { averageReachRatio: 0.7 + index * 0.02 } : { averageShiftRatio: 0.15, maxShiftRatio: 0.27 }
  }
})
