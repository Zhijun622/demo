import { requiredPoints } from '../catalog/metricPoints'
import type { Id } from '../catalog/demoScoringProfile'
import type { CameraLandmark } from '../../../services/pose/rawPoseCapture'
import type { CaptureTaskId } from '../tasks/captureTasks'
import type { BodySide, ConfidenceLevel } from '../../../types/motorAssessment'
import type { VideoMetadata } from './videoDecoder'
import { videoTasks } from './videoTasks'

export type FrameIssue = 'absent' | 'head' | 'feet' | 'far_foot' | 'occlusion' | 'multiple' | 'scene_change' | 'view'
export interface AnalyzedFrame {
  time: number
  duration: number | null
  startedAt: number
  completedAt: number
  points: readonly (CameraLandmark | null)[]
  torso?: VideoPoint | null
  issues: FrameIssue[]
  light: 'go' | 'stop' | null
  imageEvidence?: import('../experiments/rgbEvidence').RgbFrameEvidence
}

export const issueLabels: Record<FrameIssue, string> = {
  absent: '部分画面未识别到人体，请检查是否离开画面。',
  head: '头部未完整入镜或未识别。',
  feet: '双脚或近镜侧脚部不可见，请核对取景。',
  far_foot: '远侧足部检查不完整。人工过线可用于测速，不能据此分析双侧步态事件。',
  occlusion: '所需关节不可见，请核对遮挡和站位。',
  multiple: '检测到多人，请核对是否干扰主体识别。',
  scene_change: '背景短时变化明显，请核对抖动、跟拍或剪辑。',
  view: '关键点投影与建议视角可能不符，请人工核对。',
}
export const jointVisible = (point: CameraLandmark | null | undefined) => !!point &&
  point.visibility >= .5 && (point.presence ?? 1) >= .5 && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1

export interface AnalysisSetup {
  task: CaptureTaskId
  metric?: Id
  nearSide: BodySide | null
  hand: BodySide
  lightPoint: VideoPoint | null
  buttonPoint: VideoPoint | null
}
export interface VideoPoint { x: number; y: number }

export function frameIssues(points: AnalyzedFrame['points'], people: number, setup: AnalysisSetup, aspectRatio = 1): FrameIssue[] {
  if (!people) return ['absent']
  const issues: FrameIssue[] = []
  if (people > 1) issues.push('multiple')
  const visible = (indices: number[]) => indices.every(i => jointVisible(points[i]))
  if (setup.metric) {
    if (setup.nearSide === null) {
      if (!visible([...new Set([...requiredPoints(setup.metric, true), ...requiredPoints(setup.metric, false)])])) issues.push('occlusion')
    } else if (!visible(requiredPoints(setup.metric, setup.nearSide === 'left'))) issues.push('occlusion')
    return issues
  }
  if (setup.task === 'seated_go_no_go') {
    if (!visible(setup.hand === 'left' ? [11, 13, 15] : [12, 14, 16])) issues.push('occlusion')
    return issues
  }
  const side = setup.task === 'walk_10m'
  const nearLeft = setup.nearSide === 'left'
  if (!visible([0])) issues.push('head')
  if (!visible(side && setup.nearSide!==null ? nearLeft ? [27, 29, 31] : [28, 30, 32] : [27, 28, 31, 32])) issues.push('feet')
  if (side && setup.nearSide!==null && !visible(nearLeft ? [28, 30, 32] : [27, 29, 31])) issues.push('far_foot')
  if (!visible(side && setup.nearSide!==null ? nearLeft ? [11, 23, 25] : [12, 24, 26] : [11, 12, 23, 24, 25, 26])) issues.push('occlusion')
  const [left, right, hip] = [points[11], points[12], points[23]]
  if (left && right && hip && visible([11, 12, 23])) {
    const ratio = Math.abs(left.x - right.x) * aspectRatio / Math.max(.001, Math.abs(left.y - hip.y))
    if (side ? ratio > .85 : ratio < .15) issues.push('view')
  }
  return issues
}

export const usableFrame = (frame: AnalyzedFrame) => frame.issues.every(issue => issue === 'view' || issue === 'scene_change' || issue === 'far_foot')

export function torsoPoint(points: AnalyzedFrame['points'], side: BodySide): VideoPoint | null {
  const [a, b] = (side === 'left' ? [11, 23] : [12, 24]).map(index => points[index])
  return a && b && jointVisible(a) && jointVisible(b) ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null
}

export interface VideoQuality {
  status: 'ready' | 'limited' | 'retake' | 'undecodable'
  confidence: ConfidenceLevel
  reasons: string[]
  coverage: number
  gaps: number
  rejectedTimestamps: number
  intervals: { start: number; end: number; issues: FrameIssue[] }[]
  processedRate: number | null
}

export function qualityOf(metadata: VideoMetadata, task: CaptureTaskId, frames: readonly AnalyzedFrame[],
  rejectedTimestamps = 0, full = false): VideoQuality {
  const reasons: string[] = []
  const coverage = frames.length ? frames.filter(usableFrame).length / frames.length : 0
  const span = frames.length > 1 ? frames[frames.length - 1].time - frames[0].time : 0
  const processedRate = span > 0 ? (frames.length - 1) / span : null
  const gaps = full ? frames.slice(1).filter((frame, i) => frame.time - frames[i].time >
    Math.max(.15, 3 / Math.max(metadata.estimatedFrameRate ?? processedRate ?? 1, 1))).length : 0
  const intervals: VideoQuality['intervals'] = []
  for (const frame of frames) {
    if (!frame.issues.length) continue
    const end = frame.time + (frame.duration ?? 0)
    const last = intervals.at(-1)
    if (last && frame.time - last.end < (full ? .15 : .01) && last.issues.join() === frame.issues.join()) last.end = end
    else intervals.push({ start: frame.time, end, issues: frame.issues })
  }
  const issueSet = new Set(frames.flatMap(frame => frame.issues))
  for (const issue of issueSet) reasons.push(issueLabels[issue])
  if (metadata.duration < videoTasks[task].minDuration) reasons.push('视频太短，请保留完整试次。')
  const lowResolution = Math.min(metadata.width, metadata.height) < 360
  if (lowResolution) reasons.push('短边低于 360 像素，画面细节可能不足。')
  const rate = full ? processedRate : metadata.estimatedFrameRate
  const lowRate = rate !== null && rate < (task === 'seated_go_no_go' ? 24 : 10)
  if (lowRate) reasons.push('可用帧率偏低，事件时间的分辨率受限。')
  if (rate === null) reasons.push('暂无法核实帧率，完整分析时将按接收到的帧报告。')
  if (gaps || rejectedTimestamps) reasons.push('发现时间戳间断、重复或倒退，相关帧未用于估计。')
  if (!frames.length) reasons.push('未获得可检查的画面帧。')
  const retake = !frames.length || metadata.duration < videoTasks[task].minDuration || coverage < .35
  const limited = reasons.length > 0 || coverage < .7
  return { status: retake ? 'retake' : limited ? 'limited' : 'ready', confidence: retake ? 'C' : limited || !full ? 'B' : 'A',
    reasons, coverage, gaps, rejectedTimestamps, intervals, processedRate }
}
