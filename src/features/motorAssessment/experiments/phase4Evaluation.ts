import type { ResearchEventSide, ResearchEventType, ResearchGaitEvent } from './gaitEventResearch'

export interface EventReference {
  time: number
  eventType: Exclude<ResearchEventType, 'UNKNOWN'>
  side: ResearchEventSide
}

export interface TimeInterval { start: number; end: number }

export interface EventMatchCounts {
  references: number
  candidates: number
  truePositive: number
  falsePositive: number
  falseNegative: number
}

export interface EventEvaluation {
  eventType: 'IC' | 'TO'
  conditional: EventMatchCounts | null
  endToEnd: EventMatchCounts
  moduleExecuted: boolean
  notExecutedReason: string | null
  interval: TimeInterval[]
}

const inIntervals = (time: number, intervals: readonly TimeInterval[]) =>
  intervals.some(interval => time >= interval.start && time <= interval.end)

function counts(references: readonly EventReference[], candidates: readonly ResearchGaitEvent[], toleranceSeconds: number): EventMatchCounts {
  const pairs = references.flatMap((reference, referenceIndex) => candidates.flatMap((candidate, candidateIndex) => {
    if (reference.side !== 'UNKNOWN' && candidate.side !== 'UNKNOWN' && reference.side !== candidate.side) return []
    const error = Math.abs(reference.time - candidate.time)
    return error <= toleranceSeconds ? [{ referenceIndex, candidateIndex, error }] : []
  })).sort((a, b) => a.error - b.error)
  const usedReferences = new Set<number>(), usedCandidates = new Set<number>()
  for (const pair of pairs) {
    if (usedReferences.has(pair.referenceIndex) || usedCandidates.has(pair.candidateIndex)) continue
    usedReferences.add(pair.referenceIndex); usedCandidates.add(pair.candidateIndex)
  }
  return { references: references.length, candidates: candidates.length, truePositive: usedReferences.size,
    falsePositive: candidates.length - usedCandidates.size, falseNegative: references.length - usedReferences.size }
}

export function evaluateAnnotatedEvents(input: {
  references: readonly EventReference[]
  candidates: readonly ResearchGaitEvent[]
  annotatedIntervals: readonly TimeInterval[]
  moduleExecuted: boolean
  notExecutedReason?: string | null
  toleranceSeconds?: number
}): EventEvaluation[] {
  const tolerance = input.toleranceSeconds ?? .1
  return (['IC', 'TO'] as const).map(eventType => {
    const references = input.references.filter(reference => reference.eventType === eventType && inIntervals(reference.time, input.annotatedIntervals))
    const candidates = input.candidates.filter(candidate => candidate.accepted && candidate.eventType === eventType && inIntervals(candidate.time, input.annotatedIntervals))
    const endToEnd = input.moduleExecuted ? counts(references, candidates, tolerance) : {
      references: references.length, candidates: 0, truePositive: 0, falsePositive: 0, falseNegative: references.length,
    }
    return { eventType, conditional: input.moduleExecuted ? counts(references, candidates, tolerance) : null,
      endToEnd, moduleExecuted: input.moduleExecuted, notExecutedReason: input.moduleExecuted ? null : input.notExecutedReason ?? 'not_executed',
      interval: input.annotatedIntervals.slice() }
  })
}

export function exactMedian(values: readonly number[]) {
  if (!values.length) return null
  const sorted = values.slice().sort((a, b) => a - b)
  const upper = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[upper] : (sorted[upper - 1] + sorted[upper]) / 2
}

export interface OutputAuditRow {
  eligible: boolean
  value: number | null
  status: 'research_candidate' | 'needs_review' | 'unmeasurable'
  manualEventMarkersUsed: boolean
  independentlyValidatedWithinError: boolean | null
  finalValueKnownWrong: boolean | null
}

export function summarizeOutputAudit(rows: readonly OutputAuditRow[]) {
  const eligible = rows.filter(row => row.eligible), negative = rows.filter(row => !row.eligible)
  const rate = (count: number, total: number) => total ? count / total : null
  return {
    numericOutputRate: rate(eligible.filter(row => row.value !== null).length, eligible.length),
    researchCandidateOutputRate: rate(eligible.filter(row => row.value !== null && row.status === 'research_candidate').length, eligible.length),
    needsReviewOutputRate: rate(eligible.filter(row => row.value !== null && row.status === 'needs_review').length, eligible.length),
    noManualEventMarkerOutputRate: rate(eligible.filter(row => row.value !== null && !row.manualEventMarkersUsed).length, eligible.length),
    independentlyValidatedWithinErrorRate: eligible.some(row => row.independentlyValidatedWithinError !== null)
      ? rate(eligible.filter(row => row.independentlyValidatedWithinError).length, eligible.filter(row => row.independentlyValidatedWithinError !== null).length) : null,
    protocolFalseAcceptanceRate: rate(negative.filter(row => row.value !== null).length, negative.length),
    finalNumericFalseOutputRate: rows.some(row => row.finalValueKnownWrong !== null)
      ? rate(rows.filter(row => row.finalValueKnownWrong).length, rows.filter(row => row.finalValueKnownWrong !== null).length) : null,
  }
}
