export type AnnotationEventType = 'IC' | 'TO'
export type AnnotationSide = 'left' | 'right' | 'UNKNOWN'
export type AnnotationCertainty = 'certain' | 'probable' | 'uncertain'

export interface GaitEventAnnotation {
  eventId: string
  sourceTimestampSeconds: number
  sourceFrame?: number | null
  eventType: AnnotationEventType
  side: AnnotationSide
  certainty: AnnotationCertainty
  note?: string
}

export interface UncertainAnnotationInterval {
  startSeconds: number
  endSeconds: number
  reason: string
  kind?: 'not_visible' | 'disputed' | 'uncertain'
}

export interface AnnotatedInterval {
  startSeconds: number
  endSeconds: number
}

export interface GaitAnnotationDocument {
  schemaVersion: 1 | 2
  videoId: string
  subjectId: string | null
  sourcePathOrUrl: string
  sourceHash: string | null
  annotatorId: string
  annotatorRole: string
  independence: 'independent' | 'development_only' | 'unknown'
  createdAt: string
  updatedAt: string
  events: GaitEventAnnotation[]
  uncertainIntervals: UncertainAnnotationInterval[]
  annotatedIntervals?: AnnotatedInterval[]
  videoMetadata?: { durationSeconds: number | null; ptsSource: 'analysis_pts' | 'media_time_only' }
  notes: string[]
}

export function validateGaitAnnotation(document: GaitAnnotationDocument) {
  const errors: string[] = []
  if (!document.videoId.trim()) errors.push('缺少 videoId。')
  if (!document.annotatorId.trim()) errors.push('缺少 annotatorId。')
  document.events.forEach((event, index) => {
    if (!Number.isFinite(event.sourceTimestampSeconds) || event.sourceTimestampSeconds < 0) errors.push(`事件 ${index + 1} 时间无效。`)
    if (event.sourceFrame != null && (!Number.isInteger(event.sourceFrame) || event.sourceFrame < 0)) errors.push(`事件 ${index + 1} 源帧无效。`)
  })
  document.annotatedIntervals?.forEach((interval, index) => {
    if (!Number.isFinite(interval.startSeconds) || !Number.isFinite(interval.endSeconds) || interval.endSeconds <= interval.startSeconds) {
      errors.push(`标注区间 ${index + 1} 无效。`)
    }
  })
  document.uncertainIntervals.forEach((interval, index) => {
    if (!Number.isFinite(interval.startSeconds) || !Number.isFinite(interval.endSeconds) || interval.endSeconds <= interval.startSeconds) {
      errors.push(`不确定区间 ${index + 1} 无效。`)
    }
  })
  return errors
}

export function sortedAnnotation(document: GaitAnnotationDocument): GaitAnnotationDocument {
  return { ...document, updatedAt: new Date().toISOString(),
    events: document.events.slice().sort((a, b) => a.sourceTimestampSeconds - b.sourceTimestampSeconds),
    uncertainIntervals: document.uncertainIntervals.slice().sort((a, b) => a.startSeconds - b.startSeconds) }
}
