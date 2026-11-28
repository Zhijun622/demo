import { demoCycle } from './demoCycle'

function assessment(phase: 'pre' | 'post', date: string, hits: number, reachRatio: number, shifts: number, averageShiftRatio: number, maxShiftRatio: number) {
  return {
    id: 'demo-' + phase, phase, date, source: 'demo' as const, cycleId: demoCycle.id, profileId: demoCycle.profileId,
    reach: { totalTargets: 15, hitTargets: hits, completionRate: hits / 15, averageReachRatio: reachRatio, durationSeconds: 60 },
    trunk: { totalTargets: 12, hitTargets: shifts, completionRate: shifts / 12, averageShiftRatio, maxShiftRatio, durationSeconds: 60 }
  }
}

export const demoAssessments = [
  assessment('pre', demoCycle.startDate, 8, 0.68, 5, 0.13, 0.24),
  assessment('post', demoCycle.endDate, 13, 0.81, 8, 0.17, 0.29)
]
