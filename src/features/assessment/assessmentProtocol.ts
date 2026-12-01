import type { ArmSide } from '../../types/pose'
import type { DataSource } from '../../types/training'

export const protocolVersion = 2
export const reachTargets = [{ x: .33, y: .35 }, { x: .63, y: .53 }, { x: .52, y: .33 }, { x: .38, y: .63 }] as const
export const assessmentRules = { reachSlotMs: 6000, trunkSlotMs: 10000, dwellMs: 350, reachRadius: .095, trunkRadius: .055, centerRadius: .065 }
export const directions = ['left', 'right', 'both'] as const
export const reachRanges = [.3, .55, .8] as const
export const trunkRanges = [.12, .2, .28] as const
export type AssessmentPhase = 'pre' | 'post'
export type AssessmentTaskId = 'reach' | 'trunk'
export type AssessmentPlan = {
  version: 1 | typeof protocolVersion
  side: ArmSide
  direction: typeof directions[number]
  reachRange: typeof reachRanges[number]
  trunkRange: typeof trunkRanges[number]
}
export const defaultAssessmentPlan: AssessmentPlan = { version: protocolVersion, side: 'left', direction: 'right', reachRange: .3, trunkRange: .12 }

export interface TaskResult {
  totalTargets: number
  hitTargets: number
  completionRate: number
  durationSeconds: number
}
export interface ReachResult extends TaskResult { averageReachRatio: number }
export interface TrunkResult extends TaskResult {
  averageShiftRatio: number
  maxShiftRatio: number
  returnedToCenterCount: number
  outcome?: 'completed' | 'timed-out'
}
export interface AssessmentRecord {
  id: string
  date: string
  phase: AssessmentPhase
  source: DataSource
  profileId: string
  cycleId: string
  reach: ReachResult
  trunk: TrunkResult
}
export interface AssessmentCycle {
  id: string
  profileId: string
  source: DataSource
  plan: AssessmentPlan
  pre: AssessmentRecord
  post?: AssessmentRecord
}

export function trunkDirections(plan: AssessmentPlan) {
  return plan.direction === 'both' ? ['left', 'right', 'left', 'right'] as const
    : [plan.direction, plan.direction, plan.direction, plan.direction] as const
}

export function readAssessmentPlan(value: unknown): value is AssessmentPlan {
  if (!value || typeof value !== 'object') return false
  const p = value as AssessmentPlan
  return (p.version === 1 || p.version === protocolVersion) && (p.side === 'left' || p.side === 'right') &&
    directions.includes(p.direction) && reachRanges.includes(p.reachRange) && trunkRanges.includes(p.trunkRange)
}
