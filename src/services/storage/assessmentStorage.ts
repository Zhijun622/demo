import { assessmentRules, protocolVersion, reachTargets, readAssessmentPlan, trunkDirections, type AssessmentCycle,
  type AssessmentPlan, type AssessmentRecord, type ReachResult, type TaskResult, type TrunkResult } from '../../features/assessment/assessmentProtocol'
import type { DataSource, TrainingSession } from '../../types/training'
import { readTrainingSessions } from './trainingStorage'

export const assessmentPrefix = 'rehab_demo_assessment_cycle_v1:'
const keyFor = (profileId: string, source: DataSource) => assessmentPrefix + encodeURIComponent(profileId) + ':' + source
const replacementKey = (key: string) => key + ':protocol-' + protocolVersion
export const requiresNewPre = (cycle: AssessmentCycle) => cycle.plan.version !== protocolVersion && !cycle.post

function validNumber(value: number) { return Number.isFinite(value) && value >= 0 }
function validTask(value: TaskResult, total: number, duration: number) {
  return !!value && value.totalTargets === total && value.durationSeconds === duration &&
    Number.isInteger(value.hitTargets) && value.hitTargets >= 0 && value.hitTargets <= total &&
    value.completionRate === value.hitTargets / total
}
function validCycle(value: unknown, profileId: string, source: DataSource): value is AssessmentCycle {
  if (!value || typeof value !== 'object') return false
  const cycle = value as AssessmentCycle
  if (typeof cycle.id !== 'string' || !cycle.id || cycle.profileId !== profileId ||
    cycle.source !== source || !readAssessmentPlan(cycle.plan)) return false
  const matches = (record: AssessmentRecord, phase: AssessmentRecord['phase']) =>
    !!record && typeof record.id === 'string' && !!record.id && typeof record.date === 'string' &&
    Number.isFinite(Date.parse(record.date)) && record.phase === phase && record.source === source &&
    record.cycleId === cycle.id && record.profileId === profileId &&
    validTask(record.reach, reachTargets.length, reachTargets.length * assessmentRules.reachSlotMs / 1000) &&
    validTask(record.trunk, trunkDirections(cycle.plan).length, trunkDirections(cycle.plan).length * assessmentRules.trunkSlotMs / 1000) &&
    validNumber(record.reach.averageReachRatio) && validNumber(record.trunk.averageShiftRatio) &&
    validNumber(record.trunk.maxShiftRatio) && record.trunk.averageShiftRatio <= record.trunk.maxShiftRatio + 1e-12 &&
    Number.isInteger(record.trunk.returnedToCenterCount) && record.trunk.returnedToCenterCount >= 0 &&
    record.trunk.returnedToCenterCount <= record.trunk.hitTargets &&
    (cycle.plan.version === 1 || (record.trunk.returnedToCenterCount === record.trunk.hitTargets &&
      record.trunk.outcome === (record.trunk.hitTargets === record.trunk.totalTargets ? 'completed' : 'timed-out')))
  return matches(cycle.pre, 'pre') && (cycle.post === undefined || (matches(cycle.post, 'post') &&
    cycle.post.id !== cycle.pre.id && Date.parse(cycle.post.date) >= Date.parse(cycle.pre.date)))
}

export function readAssessmentCycle(profileId: string, source: DataSource) {
  try {
    const key = keyFor(profileId, source)
    const raw = localStorage.getItem(replacementKey(key)) ?? localStorage.getItem(key)
    if (raw === null) return { cycle: null, error: '' }
    const cycle: unknown = JSON.parse(raw)
    if (validCycle(cycle, profileId, source)) return { cycle, error: '' }
  } catch {
    return { cycle: null, error: '无法读取本机评估记录。请检查浏览器存储，或在演示设置中重置。' }
  }
  return { cycle: null, error: '本机评估记录格式异常。可在演示设置中重置。' }
}

export function sessionsDuringAssessment(cycle: AssessmentCycle, sessions: TrainingSession[]) {
  const start = Date.parse(cycle.pre.date)
  const end = cycle.post ? Date.parse(cycle.post.date) : Infinity
  return sessions.filter(s => !s.motorCycleId && s.profileId === cycle.profileId && s.source === cycle.source &&
    Date.parse(s.startTime) >= start && Date.parse(s.endTime) <= end)
}

export function trainingUnlocksPost(sessions: TrainingSession[]) {
  return sessions.some(s => s.durationSeconds > 0)
}

export function saveAssessment(profileId: string, source: DataSource, plan: AssessmentPlan, baselineCycleId: string | null,
  reach: ReachResult, trunk: TrunkResult) {
  const { cycle: stored, error } = readAssessmentCycle(profileId, source)
  if (error) throw new Error(error)
  if (plan.version !== protocolVersion) throw new Error('请使用当前协议重新进行前测。')
  const restart = !!stored && requiresNewPre(stored) && baselineCycleId === null
  const cycle = restart ? null : stored
  if ((cycle?.id ?? null) !== baselineCycleId || cycle?.post) throw new Error('本机评估阶段已变化，请重新打开评估页。')
  if (cycle && (!trainingUnlocksPost(sessionsDuringAssessment(cycle, readTrainingSessions().sessions)) ||
    cycle.plan.version !== plan.version || cycle.plan.side !== plan.side || cycle.plan.direction !== plan.direction ||
    cycle.plan.reachRange !== plan.reachRange || cycle.plan.trunkRange !== plan.trunkRange))
    throw new Error('后测需要使用前测配置，并先保存同来源的有效训练。')
  const id = cycle?.id ?? crypto.randomUUID()
  const record: AssessmentRecord = { id: crypto.randomUUID(), profileId, source, cycleId: id,
    date: new Date().toISOString(), phase: cycle ? 'post' : 'pre', reach, trunk }
  const next = cycle ? { ...cycle, post: record } : { id, profileId, source, plan, pre: record }
  if (!validCycle(next, profileId, source)) throw new Error('评估结果校验失败。')
  const key = keyFor(profileId, source)
  const updatedKey = replacementKey(key)
  localStorage.setItem(restart || localStorage.getItem(updatedKey) !== null ? updatedKey : key, JSON.stringify(next))
  window.dispatchEvent(new Event('assessment-cycles-changed'))
  return next
}

export function clearAssessmentCycles() {
  const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
  for (const key of keys) if (key?.startsWith(assessmentPrefix)) localStorage.removeItem(key)
  window.dispatchEvent(new Event('assessment-cycles-changed'))
}
