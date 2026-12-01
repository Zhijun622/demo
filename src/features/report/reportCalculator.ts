import type { AssessmentCycle, AssessmentRecord, TrunkResult } from '../assessment/assessmentProtocol'
import type { DemoCase } from '../../services/storage/storageService'
import type { TrainingSession } from '../../types/training'
import { selectCycle, type CycleSource } from '../assessment/cycleView'
import { historicalGameTitle } from '../../navigation'

type Assessment = Pick<AssessmentRecord, 'date' | 'phase' | 'reach'> & {
  trunk: Omit<TrunkResult, 'returnedToCenterCount'> & Partial<Pick<TrunkResult, 'returnedToCenterCount'>>
}

export function calculateMetricChange(before: number, after: number) {
  const difference = after - before
  return { difference, percentageChange: before === 0 ? null : difference / before * 100 }
}

interface Metric {
  label: string
  unit: 'count' | 'rate' | 'ratio' | 'seconds'
  value: (assessment: Assessment) => number | undefined
}

const metrics: Metric[] = [
  { label: '上肢目标完成次数', unit: 'count', value: r => r.reach.hitTargets },
  { label: '上肢目标完成率', unit: 'rate', value: r => r.reach.completionRate },
  { label: '平均触及距离比', unit: 'ratio', value: r => r.reach.averageReachRatio },
  { label: '上肢有效用时', unit: 'seconds', value: r => r.reach.durationSeconds },
  { label: '躯干目标完成次数', unit: 'count', value: r => r.trunk.hitTargets },
  { label: '躯干目标完成率', unit: 'rate', value: r => r.trunk.completionRate },
  { label: '成功回中次数', unit: 'count', value: r => r.trunk.returnedToCenterCount },
  { label: '平均躯干位移比', unit: 'ratio', value: r => r.trunk.averageShiftRatio },
  { label: '最大躯干位移比', unit: 'ratio', value: r => r.trunk.maxShiftRatio },
  { label: '躯干有效用时', unit: 'seconds', value: r => r.trunk.durationSeconds },
]

function comparisonRows(pre?: Assessment, post?: Assessment) {
  return metrics.flatMap(({ label, unit, value }) => {
    const before = pre && value(pre)
    const after = post && value(post)
    if (before === undefined && after === undefined) return []
    const change = before === undefined || after === undefined ? null : calculateMetricChange(before, after)
    return [{ label, unit, before, after, change }]
  })
}

export type ComparisonRow = ReturnType<typeof comparisonRows>[number]

function describeHits(label: string, before: number, after: number) {
  const difference = after - before
  const change = difference === 0 ? '持平' : `${difference > 0 ? '增加' : '减少'} ${Math.abs(difference)} 次`
  return `${label}由 ${before} 次变为 ${after} 次，${change}`
}

export function buildReport(source: CycleSource, data: DemoCase, cycle: AssessmentCycle | null, localSessions: TrainingSession[]) {
  const view = selectCycle(source, data, cycle, localSessions)
  const pre: Assessment | undefined = view.pre
  const post: Assessment | undefined = view.post
  const sessions = [...view.sessions]
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime) || a.id.localeCompare(b.id))
  const summary = pre && post ? [
    describeHits('上肢目标完成次数', pre.reach.hitTargets, post.reach.hitTargets),
    describeHits('躯干目标完成次数', pre.trunk.hitTargets, post.trunk.hitTargets)
  ].join('。') + '。' : null

  return {
    pre, post, summary,
    title: source === 'fixture' ? data.cycle?.title : view.cycle ? '本机训练周期' : undefined,
    totalSeconds: sessions.reduce((sum, session) => sum + session.durationSeconds, 0),
    metrics: comparisonRows(pre, post),
    sessions: sessions.map((session, index) => ({ ...session, sequence: index + 1, game: historicalGameTitle(session.gameId) })),
    completionRates: pre && post ? [
      { task: '上肢触及', before: pre.reach.completionRate * 100, after: post.reach.completionRate * 100 },
      { task: '躯干侧移', before: pre.trunk.completionRate * 100, after: post.trunk.completionRate * 100 },
    ] : []
  }
}
