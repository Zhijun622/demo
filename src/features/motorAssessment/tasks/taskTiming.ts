import type { ReactionMode } from './captureTasks'

export function elapsedTime(start: number, end: number, allowZero = false) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || (!allowZero && end === start)) return null
  return end - start
}

export type ReactionCue = 'go' | 'stop'
export type ReactionTrialStatus = 'response' | 'no_response' | 'withheld' | 'unexpected_response' | 'not_presented' | 'invalid_timing'
export interface ButtonTrialResult {
  id: string
  cue: ReactionCue
  mode: 'button'
  presentedAtMs: number | null
  presentationWindowMs: number | null
  responseAtMs: number | null
  durationMs: number | null
  status: ReactionTrialStatus
}

export const responseWindowMs = 2500
export const maxPresentationWindowMs = 50

export class ButtonTrial {
  private presentedAtMs: number | null = null
  private presentationWindowMs: number | null = null
  private outcome: ButtonTrialResult | null = null
  constructor(private id: string, private cue: ReactionCue) {}

  present(time: number, windowMs: number) {
    if (this.outcome || this.presentedAtMs !== null || !Number.isFinite(time) || time < 0 ||
      !Number.isFinite(windowMs) || windowMs < 0) return false
    this.presentedAtMs = time
    this.presentationWindowMs = windowMs
    return true
  }

  respond(time: number) {
    if (this.outcome || this.presentedAtMs === null) return null
    const elapsed = elapsedTime(this.presentedAtMs, time)
    if (elapsed === null) return this.finish('invalid_timing')
    if (elapsed > responseWindowMs) return this.timeout()
    if (this.cue === 'stop') return this.finish('unexpected_response', time)
    return this.finish('response', time, elapsed)
  }

  timeout() {
    if (this.outcome) return null
    return this.finish(this.presentedAtMs === null ? 'not_presented' : this.cue === 'go' ? 'no_response' : 'withheld')
  }

  invalidateTiming() { return this.outcome ? null : this.finish('invalid_timing') }

  private finish(status: ReactionTrialStatus, responseAtMs: number | null = null, durationMs: number | null = null) {
    this.outcome = { id: this.id, cue: this.cue, mode: 'button', presentedAtMs: this.presentedAtMs,
      presentationWindowMs: this.presentationWindowMs, responseAtMs, durationMs, status }
    return this.outcome
  }
}

export function medianButtonResponse(mode: ReactionMode, results: readonly ButtonTrialResult[]) {
  if (mode !== 'button') return null
  const times = results.filter(trial => trial.mode === 'button' && trial.cue === 'go' && trial.status === 'response')
    .map(trial => trial.durationMs).filter((time): time is number => time !== null && Number.isFinite(time) && time > 0)
    .sort((a, b) => a - b)
  if (times.length < 2) return null
  const middle = Math.floor(times.length / 2)
  return times.length % 2 ? times[middle] : (times[middle - 1] + times[middle]) / 2
}
