import type { RhythmEstimate } from './rhythmResearch'

export type RhythmSelectionMethod = 'S0_production' | 'S1_improved' | 'S2_production_then_improved' |
  'S3_multi_candidate' | 'S4_conflict_review'

export interface RhythmSelectionResult {
  method: RhythmSelectionMethod
  selected: RhythmEstimate | null
  candidates: RhythmEstimate[]
  status: 'research_candidate' | 'needs_review' | 'unmeasurable'
  reason: string
}

const usable = (estimate: RhythmEstimate | null | undefined): estimate is RhythmEstimate & { cadenceStepsPerMinute: number } =>
  !!estimate && estimate.cadenceStepsPerMinute !== null && estimate.evidenceLevel !== 'unmeasurable'

export function selectRhythmEstimate(method: RhythmSelectionMethod, production: RhythmEstimate,
  improved: readonly RhythmEstimate[]): RhythmSelectionResult {
  const alternatives = improved.filter(usable)
  const all = [production, ...improved]
  if (method === 'S0_production') return usable(production)
    ? { method, selected: production, candidates: all, status: production.evidenceLevel === 'needs_review' ? 'needs_review' : 'research_candidate', reason: '始终保留生产 R0。' }
    : { method, selected: null, candidates: all, status: 'unmeasurable', reason: production.reason }
  if (method === 'S1_improved') {
    const selected = alternatives.find(value => value.method === 'R5_fusion') ?? alternatives[0] ?? null
    return selected ? { method, selected, candidates: all, status: selected.evidenceLevel === 'needs_review' ? 'needs_review' : 'research_candidate', reason: '使用改进节律候选；尚未独立验证。' }
      : { method, selected: null, candidates: all, status: 'unmeasurable', reason: '改进方法没有形成节律候选。' }
  }
  if (method === 'S2_production_then_improved' && usable(production) && production.evidenceLevel !== 'needs_review') {
    return { method, selected: production, candidates: all, status: 'research_candidate', reason: 'R0 形成无需谐波复核的候选，未启用备用路径。' }
  }
  const pool = [production, ...alternatives].filter(usable)
  if (!pool.length) return { method, selected: null, candidates: all, status: 'unmeasurable', reason: '没有可用节律候选。' }
  const sorted = pool.slice().sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
  const center = sorted[0].cadenceStepsPerMinute
  const conflicts = pool.filter(value => Math.abs(value.cadenceStepsPerMinute - center) / center > .12)
  if (method === 'S4_conflict_review' && conflicts.length) {
    return { method, selected: sorted[0], candidates: all, status: 'needs_review', reason: '节律候选差异超过 12% 开发容差，保留数值供人工复核，不自动视为有效测量。' }
  }
  const selected = method === 'S2_production_then_improved'
    ? alternatives.find(value => value.method === 'R5_fusion') ?? alternatives[0] ?? null
    : sorted[0]
  if (!selected) return { method, selected: null, candidates: all, status: 'unmeasurable', reason: '备用路径没有候选。' }
  return { method, selected, candidates: all, status: conflicts.length ? 'needs_review' : 'research_candidate',
    reason: method === 'S2_production_then_improved' ? 'R0 不可用后使用改进候选。' :
      '按现有研究证据强度选择候选；该规则尚无冻结测试集独立验证。' }
}
