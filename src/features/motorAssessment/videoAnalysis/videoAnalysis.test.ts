import { describe, expect, it } from 'vitest'
import { validateVideoFile, validateVideoMetadata, videoLimits, type VideoMetadata } from './videoDecoder'
import { emptyEvents, measureVideo, reactionCandidates, type ReactionEvent } from './videoMeasurements'
import type { VideoAnalysis } from './videoPoseAnalyzer'
import { frameIssues, qualityOf, type AnalysisSetup, type AnalyzedFrame } from './videoQualityChecker'
import { readVideoRecords, saveVideoRecord, videoProtocol, type VideoRecord } from './videoRecords'
import { demoProfiles } from '../tasks/captureTasks'

const metadata: VideoMetadata = {
  duration: 10, estimatedFrameRate: 30, totalFrames: 300, firstTime: 0,
  width: 640, height: 480, bytes: 1024, method: 'webcodecs_pts',
}
const setup: AnalysisSetup = { task: 'stand_quiet', nearSide: 'left', hand: 'right', lightPoint: null, buttonPoint: null }
const points = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: 1, presence: 1 }))
const makeFrame = (time: number, issues: AnalyzedFrame['issues'] = [], light: AnalyzedFrame['light'] = null): AnalyzedFrame =>
  ({ time, duration: .04, startedAt: 1, completedAt: 2, points, issues, light })
const regular = Array.from({ length: 245 }, (_, i) => makeFrame(i / 25))
const analysis = (frames = regular): VideoAnalysis =>
  ({ metadata, frames, quality: qualityOf(metadata, 'stand_quiet', frames, 0, true), delegate: 'CPU' })

describe('video input and quality checks', () => {
  it('bounds empty, oversized, overlong and invalid decode dimensions', () => {
    expect(() => validateVideoFile({ size: 0 })).toThrow('文件为空')
    expect(() => validateVideoFile({ size: videoLimits.bytes + 1 })).toThrow('200 MB')
    expect(() => validateVideoMetadata({ ...metadata, duration: Infinity })).toThrow('无法解码')
    expect(() => validateVideoMetadata({ ...metadata, height: 0 })).toThrow('无法解码')
    expect(() => validateVideoMetadata({ ...metadata, width: 8000, height: 4000 })).toThrow('分辨率过高')
    expect(() => validateVideoMetadata({ ...metadata, duration: 91 })).toThrow('90 秒')
    expect(() => validateVideoMetadata(metadata)).not.toThrow()
  })
  it('checks whole person, visibility, presence, head and feet independently', () => {
    expect(frameIssues(points, 1, setup)).not.toContain('occlusion')
    const cropped = points.map((point, i) => i === 0 ? null : i === 27 ? { ...point, y: 1.1 } : point)
    expect(frameIssues(cropped, 1, setup)).toEqual(expect.arrayContaining(['head', 'feet']))
    const masked = points.map((point, i) => i === 12 ? { ...point, presence: .4 } : point)
    expect(frameIssues(masked, 2, setup)).toEqual(expect.arrayContaining(['occlusion', 'multiple']))
    expect(frameIssues([], 0, setup)).toEqual(['absent'])
  })
  it('reports missed subject, gaps and rejected timestamps without inflating coverage', () => {
    const report = qualityOf(metadata, 'stand_quiet', [makeFrame(1), makeFrame(2, ['absent'])], 1, true)
    expect(report).toMatchObject({ status: 'limited', coverage: .5, gaps: 1, rejectedTimestamps: 1 })
    expect(qualityOf({ ...metadata, duration: .2 }, 'walk_10m', regular).status).toBe('retake')
    expect(qualityOf(metadata, 'stand_quiet', [makeFrame(0, ['absent'])]).confidence).toBe('C')
  })
})

describe('source-timed human review', () => {
  it('uses confirmed source frame interval for M01 and requires measured route', () => {
    const events = { ...emptyEvents, start: 1, end: 6 }
    expect(measureVideo('a', 'walk_10m', analysis(), events, true, false)).toMatchObject({ metricId: 'M01', value: 2 })
    expect(measureVideo('a', 'walk_10m', analysis(), events, false, false)).not.toHaveProperty('value')
    expect(measureVideo('a', 'walk_10m', analysis(), { ...events, start: 7 }, true, false)).not.toHaveProperty('value')
  })
  it('computes M13 after interval correction and withholds C outcomes', () => {
    const events = { ...emptyEvents, start: 1, end: 5 }
    expect(measureVideo('a', 'stand_quiet', analysis(), events, true, false)).toMatchObject({ metricId: 'M13', value: 4 })
    expect(measureVideo('a', 'stand_quiet', analysis(), { ...events, end: 6 }, true, false)).toMatchObject({ value: 5 })
    const missing = regular.map(frame => frame.time >= 2 && frame.time <= 4 ? { ...frame, issues: ['absent'] as const } : frame)
    expect(measureVideo('a', 'stand_quiet', analysis(missing.map(frame => ({ ...frame, issues: [...frame.issues] }))), events, true, false)).not.toHaveProperty('value')
    expect(measureVideo('a', 'stand_quiet', analysis(), events, true, true)).toMatchObject({ confidence: 'C', status: 'invalid' })
  })
  it('retains M20 candidate IDs and ignores initial static signal', () => {
    const frames = ['stop', 'stop', 'go', 'go', 'stop', 'stop'].map((color, i) =>
      makeFrame(i / 25, [], color as AnalyzedFrame['light']))
    const result = reactionCandidates(analysis(frames), { ...setup, task: 'seated_go_no_go', lightPoint: { x: .4, y: .6 }, buttonPoint: { x: .5, y: .5 } })
    expect(result.map(item => [item.id, item.signal, item.stimulus, item.confirmed])).toEqual([
      ['刺激-1', 'go', .08, false], ['刺激-2', 'stop', .16, false],
    ])
  })
  it('calculates the median of confirmed M20 events, excludes no response, rejects duplicate events', () => {
    const go: ReactionEvent = { id: '1', signal: 'go', stimulus: 1, response: 1.2, outcome: 'response', confirmed: true }
    const confirmed = [go, { ...go, id: '2', stimulus: 2, response: 2.4 }, { ...go, id: '3', response: null, outcome: 'no_response' as const }]
    const result = measureVideo('m', 'seated_go_no_go', analysis(), { ...emptyEvents, trials: confirmed }, true, false)
    expect(result).toMatchObject({ metricId: 'M20', confidence: 'B', status: 'valid' })
    expect(result.status === 'valid' && result.value).toBeCloseTo(300)
    for (const bad of [[go, { ...go, id: 'copy' }], [go, { ...go, stimulus: 2, response: 1.2 }], [go, { ...go, stimulus: 2, response: 2.4, confirmed: false }]]) {
      expect(measureVideo('m', 'seated_go_no_go', analysis(), { ...emptyEvents, trials: bad }, true, false)).not.toHaveProperty('value')
    }
  })
})

it('stores only the video summary, idempotently, under a separate profile namespace', () => {
  const data = new Map<string, string>()
  const storage = {
    get length() { return data.size }, key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value),
    clear: () => data.clear(), removeItem: (key: string) => data.delete(key),
  }
  const profile = demoProfiles[0]
  const quality = analysis().quality
  const review = profile.taskReviews.stand_quiet!
  if (review.decision !== 'approved') throw new Error('测试档案需要已审核任务')
  const record: VideoRecord = {
    assessmentSessionId: 'trial-a', taskId: 'stand_quiet', childProfileId: profile.profileId, gmfcs: profile.gmfcs,
    taskSetup: review.setup, source: 'local_video', videoId: 'video-a', videoDuration: 10, videoWidth: 640, videoHeight: 480,
    estimatedFrameRate: 30, timestampMethod: metadata.method, captureView: 'front', nearSide: null,
    regions: { stimulus: null, button: null, hand: null }, analysisStatus: 'completed', qualityStatus: quality.status, quality,
    protocolVersion: videoProtocol, metricResults: [], eventAnnotations: emptyEvents, candidates: [], reviewActions: [],
    createdAt: '2026-11-29T13:00:00.000Z',
  }
  saveVideoRecord(record, storage)
  saveVideoRecord(record, storage)
  expect(data.size).toBe(1)
  expect(readVideoRecords('other', storage)).toEqual([])
  expect(readVideoRecords(profile.profileId, storage)).toEqual([record])
  expect([...data.values()][0]).not.toMatch(/"points"|"frames"|"file"|blob:/)
})
