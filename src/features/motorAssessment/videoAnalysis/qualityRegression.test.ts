import { describe, expect, it } from 'vitest'
import { emptyEvents, measureVideo, type ReactionEvent } from './videoMeasurements'
import { frameIssues, qualityOf, type AnalyzedFrame, type FrameIssue } from './videoQualityChecker'
import { reviewTrialTiming } from './reactionTiming'
import type { VideoAnalysis } from './videoPoseAnalyzer'

const meta = { duration: 10, width: 640, height: 480, estimatedFrameRate: 30, totalFrames: null,
  firstTime: 0, bytes: 1000, method: 'webcodecs_pts' as const }
const points = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: 1, presence: 1 }))
const times = (fps: number) => Array.from({length: fps * 10 + 1}, (_, i) => i / fps)
function sequence(pts: number[], issue: (time: number) => FrameIssue[] = () => [], rejected = 0): VideoAnalysis {
  const frames: AnalyzedFrame[] = pts.map(time => ({ time, duration: null, light: null, points,
    startedAt: 0, completedAt: 1, issues: issue(time) }))
  return { metadata: meta, frames, delegate: 'CPU', quality: qualityOf(meta, 'stand_quiet', frames, rejected, true) }
}
function go(stimulus: number, response: number): ReactionEvent {
  return { id: String(stimulus), stimulus, response, confirmed: true, outcome: 'response', signal: 'go' }
}
const trials = [go(1, 1.2), go(2, 2.4)]
const reaction = (data: VideoAnalysis, rows = trials) => measureVideo('test', 'seated_go_no_go', data, { ...emptyEvents, trials: rows }, true, false)
const stand = (data: VideoAnalysis, start = 0, end = 10) => measureVideo('test', 'stand_quiet', data, { ...emptyEvents, start, end }, true, false)

describe('M20 PTS resolution and per-trial evidence', () => {
  it('30 FPS returns a median and source brackets', () => {
    const data = sequence(times(30))
    expect(reaction(data).value).toBeCloseTo(300)
    const row = reviewTrialTiming(data, trials)[0]
    expect(row.stimulus).toEqual({ previous: 29 / 30, observed: 1 })
    expect(row.rangeMs![0]).toBeCloseTo(166.667, 2)
    expect(row.rangeMs![1]).toBeCloseTo(233.333, 2)
  })
  it.each([15, 10])('rejects %i observed FPS even with 30 FPS metadata', fps =>
    expect(reaction(sequence(times(fps)))).not.toHaveProperty('value'))
  it('replays the 3.89 FPS audit fixture', () => {
    const data = sequence([...times(10).slice(0,30),4,5,6,7,8,9])
    expect(data.quality.processedRate).toBeCloseTo(3.89)
    expect(reaction(data,[go(1,1.2),go(2,2.3)])).toMatchObject({ status: 'needs_review', confidence: 'C' })
  })
  it.each([.1, .3])('excludes only the response with a %f second event gap', gap => {
    const data = sequence(times(30).filter(t => t <= 3-gap || t >= 3))
    const mixed = [...trials, go(3, 3.6)]
    expect(reviewTrialTiming(data,mixed).map(x=>x.status)).toEqual(['eligible','eligible','needs_review'])
    expect(reaction(data,mixed).value).toBeCloseTo(300)
    expect(reaction(data,mixed.slice(2))).not.toHaveProperty('value')
  })
  it.each([1, .5, NaN])('rejects malformed source PTS %s', bad => {
    const pts = times(30)
    pts.splice(31,0,bad)
    expect(reaction(sequence(pts))).not.toHaveProperty('value')
  })
  it('rejects a scan that discarded malformed timestamps', () =>
    expect(reaction(sequence(times(30), undefined, 1))).not.toHaveProperty('value'))
  it('preserves no response and unconfirmed proximity without qualifying either', () => {
    const rows = [{...trials[0], outcome: 'no_response' as const, response:null}, {...trials[1], confirmed:false}]
    expect(reviewTrialTiming(sequence(times(30)),rows).map(row=>row.status)).toEqual(['no_response','needs_review'])
    expect(reaction(sequence(times(30)),rows)).not.toHaveProperty('value')
  })
})
describe('M13 subject continuity in marked source interval', () => {
  it('full ten seconds', () => expect(stand(sequence(times(30))).value).toBe(10))
  it.each([2,4])('rejects an interior %i second absence; accepts a corrected interval', length => {
    const data = sequence(times(30), t=>t>=2 && t<2+length ? ['absent'] : [])
    expect(stand(data)).toMatchObject({ status:'needs_review', confidence:'C' })
    expect(stand(data)).not.toHaveProperty('value')
    expect(stand(data,7,10).value).toBe(3)
  })
  it.each([1,2])('tolerates %i brief missing frames bracketed within 100 ms', n =>
    expect(stand(sequence(times(30),t=>t>=2 && t<(60+n)/30 ? ['absent'] : [])).value).toBe(10))
  it.each(['head','feet','occlusion'] as const)('rejects interior %s loss even with visible endpoints', issue =>
    expect(stand(sequence(times(30), t=>t>=3 && t<3.5 ? [issue] : []))).not.toHaveProperty('value'))
  it.each(['head','feet','occlusion','absent'] as const)('withholds output on sustained %s', issue =>
    expect(stand(sequence(times(30),t=>t>8 ? [issue] : []))).not.toHaveProperty('value'))
})
describe('M01 bilateral feet and independent timing', () => {
  it.each(['left','right'] as const)('checks every far ankle, heel and toe with %s nearest', nearSide => {
    for (const j of nearSide==='left'?[28,30,32]:[27,29,31]) {
      const issues = frameIssues(points.map((p,i)=>i===j?{...p,visibility:0}:p),1,{task:'walk_10m',nearSide,hand:'right',lightPoint:null,buttonPoint:null})
      expect(issues).toContain('far_foot')
      const data=sequence(times(30),()=>issues)
      expect(measureVideo('a','walk_10m',data,{...emptyEvents,start:0,end:10},true,false).value).toBe(1)
    }
  })
})

