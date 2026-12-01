import type { TrainingSession, DataSource } from '../../../types/training'
import type { Id } from './demoScoringProfile'
import type { Entry } from './reportRecords'

export const cyclePrefix = 'rehab_motor_cycle_v1:'
export const cycleProtocol = 'motor-video-cycle.1'

export interface MotorCycle {
  id: string
  profileId: string
  tasks: Id[]
  trainingSource: DataSource
  protocol: typeof cycleProtocol
  createdAt: string
  preClosedAt?: string
  postClosedAt?: string
  archivedAt?: string
}

export function readMotorCycles(profileId: string): MotorCycle[] {
  return Object.keys(localStorage).filter(key => key.startsWith(cyclePrefix)).flatMap(key => {
    try {
      const cycle = JSON.parse(localStorage.getItem(key) ?? 'null') as MotorCycle | null
      return cycle?.profileId === profileId && cycle.protocol === cycleProtocol && key === cyclePrefix + cycle.id &&
        Array.isArray(cycle.tasks) && cycle.tasks.length > 0 && typeof cycle.createdAt === 'string' &&
        (cycle.trainingSource === 'camera' || cycle.trainingSource === 'demo') ? [cycle] : []
    } catch { return [] }
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function saveMotorCycle(cycle: MotorCycle) {
  localStorage.setItem(cyclePrefix + cycle.id, JSON.stringify(cycle))
}

export function cycleTraining(cycle: MotorCycle, records: TrainingSession[]) {
  return records.filter(row => row.motorCycleId === cycle.id && row.profileId === cycle.profileId &&
    row.source === cycle.trainingSource && row.durationSeconds > 0 && !!cycle.preClosedAt &&
    row.startTime >= cycle.preClosedAt && (!cycle.postClosedAt || row.endTime <= cycle.postClosedAt))
}

export function phaseReady(cycle: MotorCycle, rows: Entry[], phase: Entry['phase']) {
  const latest = cycle.tasks.map(id => rows.find(row => row.metric === id && row.phase === phase && row.protocol === cycle.protocol))
  return latest.length > 0 && latest.every(Boolean) && (phase === '后测' || latest.some(row => row?.reading && row.grade !== 'C'))
}

export function canRecord(cycle: MotorCycle | undefined, metric: Id, phase: Entry['phase'], sessions: TrainingSession[]) {
  if (!cycle?.tasks.includes(metric) || cycle.postClosedAt || cycle.archivedAt) return false
  return phase === '前测' ? !cycle.preClosedAt : !!cycle.preClosedAt && cycleTraining(cycle, sessions).length > 0
}

