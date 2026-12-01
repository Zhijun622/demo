import type { BodySide, MetricResult, MotorAssessmentProfile, MotorTaskSetup } from '../../../types/motorAssessment'
import type { CaptureTaskId } from '../tasks/captureTasks'
import type { VideoMetadata } from './videoDecoder'
import type { VideoEvents } from './videoMeasurements'
import type { VideoQuality, VideoPoint } from './videoQualityChecker'
import type { VideoView } from './videoTasks'

export const videoRecordPrefix = 'rehab_motor_video_v1:'
export const videoProtocol = '8.2-video.1'
export interface ReviewAction {
  at: string
  action: string
  events: VideoEvents
}
export interface VideoRecord {
  assessmentSessionId: string
  endReason?: '姿势失效'|'支撑改变'|'达到协议时长上限'|'安全中止'
  assessmentProtocol?: string
  conditions?: string
  stance?: string
  cycle?: string
  phase?: '前测' | '后测'
  taskId: CaptureTaskId
  childProfileId: string
  gmfcs: MotorAssessmentProfile['gmfcs']
  taskSetup: MotorTaskSetup
  source: 'local_video'
  videoId: string
  videoDuration: number
  videoWidth: number
  videoHeight: number
  estimatedFrameRate: number | null
  timestampMethod: VideoMetadata['method']
  captureView: VideoView
  nearSide: BodySide | null
  regions: { stimulus: VideoPoint | null; button: VideoPoint | null; hand: BodySide | null }
  analysisStatus: 'completed' | 'safety-aborted'
  safetyReason?: string
  trialTiming?: import('./reactionTiming').TrialTiming[]
  qualityStatus: VideoQuality['status']
  quality: VideoQuality
  protocolVersion: typeof videoProtocol
  metricResults: MetricResult[]
  eventAnnotations: VideoEvents
  candidates: VideoEvents['trials']
  reviewActions: ReviewAction[]
  createdAt: string
}

export function saveVideoRecord(record: VideoRecord, storage = localStorage) {
  const key = videoRecordPrefix + record.assessmentSessionId
  const value = JSON.stringify(record)
  const current = storage.getItem(key)
  if (current !== null && current !== value) throw new Error('本次评估已经保存。')
  if (current === null) storage.setItem(key, value)
}

export function readVideoRecords(profileId: string, storage = localStorage): VideoRecord[] {
  const records: VideoRecord[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(videoRecordPrefix)) continue
    try {
      const record = JSON.parse(storage.getItem(key) ?? '') as VideoRecord
      if (record.source === 'local_video' && record.protocolVersion === videoProtocol && record.childProfileId === profileId &&
        key === videoRecordPrefix + record.assessmentSessionId && Array.isArray(record.metricResults)) records.push(record)
    } catch { continue }
  }
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
