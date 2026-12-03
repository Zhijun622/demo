import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'

export type IdentityScheme = 'I0_local' | 'I1_multiframe' | 'I2_bidirectional' | 'I3_global_dp'
export type IdentityState = 'original' | 'swapped' | 'uncertain'
export interface IdentityFrame { time: number; points: readonly (CameraLandmark | null)[]; hardBreak?: boolean }
export interface IdentityDecision { time: number; original: IdentityState; corrected: IdentityState; directCost: number | null; swapCost: number | null; margin: number | null }
export interface IdentityTrackingResult {
  scheme: IdentityScheme
  frames: IdentityDecision[]
  correctedPoints: readonly (readonly (CameraLandmark | null)[])[]
  intervals: { start: number; end: number; state: IdentityState; cost: number | null; uncertain: boolean }[]
  totalCost: number | null
}

const chainIndices = [23, 25, 27, 29, 31]
const opposite = (index: number) => index % 2 ? index + 1 : index - 1
const valid = (point: CameraLandmark | null | undefined) => !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && point.visibility >= .5 && (point.presence ?? 1) >= .5

function pointDistance(a: CameraLandmark, b: CameraLandmark) { return Math.hypot(a.x - b.x, a.y - b.y) }
function assignmentCost(previous: IdentityFrame, current: IdentityFrame, swapped: boolean) {
  let total = 0, count = 0
  for (const index of [...chainIndices, ...chainIndices.map(value => value + 1)]) {
    const a = previous.points[index]
    const target = swapped ? opposite(index) : index
    const b = current.points[target]
    if (!valid(a) || !valid(b)) continue
    total += pointDistance(a!, b!)
    count++
  }
  return count >= 6 ? total / count : null
}

function swapChains(points: readonly (CameraLandmark | null)[]) {
  const output = points.slice()
  for (const base of chainIndices) [output[base], output[base + 1]] = [output[base + 1], output[base]]
  return output
}

function decisionsToResult(scheme: IdentityScheme, input: readonly IdentityFrame[], states: IdentityState[], direct: (number | null)[], swapped: (number | null)[], totalCost: number | null): IdentityTrackingResult {
  const frames = input.map((frame, index) => ({ time: frame.time, original: 'original' as const, corrected: states[index], directCost: direct[index], swapCost: swapped[index], margin: direct[index] === null || swapped[index] === null ? null : Math.abs(direct[index]! - swapped[index]!) }))
  const correctedPoints = input.map((frame, index) => states[index] === 'swapped' ? swapChains(frame.points) : frame.points)
  const intervals: IdentityTrackingResult['intervals'] = []
  frames.forEach((frame, index) => {
    const last = intervals.at(-1)
    if (last?.state === frame.corrected) last.end = frame.time
    else intervals.push({ start: frame.time, end: frame.time, state: frame.corrected, cost: frame.margin, uncertain: frame.corrected === 'uncertain' })
    if (input[index].hardBreak && intervals.at(-1)) intervals.at(-1)!.uncertain = true
  })
  return { scheme, frames, correctedPoints, intervals, totalCost }
}

export function trackIdentity(input: readonly IdentityFrame[], scheme: IdentityScheme): IdentityTrackingResult {
  const direct = input.map((frame, index) => index ? assignmentCost(input[index - 1], frame, false) : 0)
  const swapped = input.map((frame, index) => index ? assignmentCost(input[index - 1], frame, true) : 0)
  if (scheme === 'I0_local') {
    const states = input.map((frame, index) => index === 0 || frame.hardBreak || direct[index] === null || swapped[index] === null ? 'uncertain' : swapped[index]! + .015 < direct[index]! ? 'swapped' : 'original')
    return decisionsToResult(scheme, input, states, direct, swapped, null)
  }
  const windowed = input.map((frame, index) => {
    if (!index || frame.hardBreak) return 'uncertain' as const
    const left = Math.max(1, index - 2), right = Math.min(input.length - 1, index + 2)
    const d = direct.slice(left, right + 1).filter((value): value is number => value !== null)
    const s = swapped.slice(left, right + 1).filter((value): value is number => value !== null)
    if (d.length < 3 || s.length < 3) return 'uncertain' as const
    const dc = d.reduce((sum, value) => sum + value, 0) / d.length
    const sc = s.reduce((sum, value) => sum + value, 0) / s.length
    return Math.abs(dc - sc) < .012 ? 'uncertain' as const : sc < dc ? 'swapped' as const : 'original' as const
  })
  if (scheme === 'I1_multiframe') return decisionsToResult(scheme, input, windowed, direct, swapped, null)
  if (scheme === 'I2_bidirectional') {
    const reverse = trackIdentity([...input].reverse(), 'I1_multiframe').frames.map(frame => frame.corrected).reverse()
    const states = windowed.map((state, index) => state === reverse[index] ? state : 'uncertain')
    return decisionsToResult(scheme, input, states, direct, swapped, null)
  }
  const switchPenalty = .08
  const dp = input.map(() => [Infinity, Infinity])
  const back = input.map(() => [-1, -1])
  dp[0] = [0, switchPenalty]
  for (let index = 1; index < input.length; index++) {
    if (input[index].hardBreak || direct[index] === null || swapped[index] === null) { dp[index] = [Math.min(...dp[index - 1]), Math.min(...dp[index - 1])]; continue }
    for (let state = 0; state < 2; state++) {
      const emission = state === 0 ? direct[index]! : swapped[index]!
      for (let previous = 0; previous < 2; previous++) {
        const candidate = dp[index - 1][previous] + emission + (state === previous ? 0 : switchPenalty)
        if (candidate < dp[index][state]) { dp[index][state] = candidate; back[index][state] = previous }
      }
    }
  }
  let state = dp.at(-1)![0] <= dp.at(-1)![1] ? 0 : 1
  const states: IdentityState[] = Array(input.length).fill('uncertain')
  for (let index = input.length - 1; index >= 0; index--) {
    const margin = direct[index] === null || swapped[index] === null ? 0 : Math.abs(direct[index]! - swapped[index]!)
    states[index] = input[index].hardBreak || margin < .012 ? 'uncertain' : state ? 'swapped' : 'original'
    state = back[index][state] < 0 ? state : back[index][state]
  }
  return decisionsToResult(scheme, input, states, direct, swapped, Math.min(...dp.at(-1)!))
}
