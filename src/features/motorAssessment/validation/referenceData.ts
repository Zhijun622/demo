import type { MotorTaskId } from '../../../types/motorAssessment'

export const referenceCsvColumns = [
  'record_id','participant_code','consent_confirmed','video_filename','video_sha256','task_id','dataset_role',
  'camera_view','near_side','travel_direction','recorded_fps','actual_distance_m','analysis_start_s','analysis_end_s',
  'route_start_position','route_start_s','route_end_position','route_end_s','distance_method','stable_baseline_start_s',
  'stable_baseline_end_s','trials','cue_times_s','left_onset_times_s','right_onset_times_s','ic_events',
  'ic_observation_status','to_events','to_observation_status','turn_start_s','turn_end_s','step_event_times_s',
  'step_count_observation_status','obstacle_start_s','obstacle_end_s','contact_events','contact_count_observation_status',
  'stimulus_types','stimulus_times_s','button_response_times_s','no_response_trials','end_reason','assistive_device',
  'chair_height_cm','ground_line_y','reference_method','annotator_code','annotation_version','notes',
] as const

export type ObservationStatus = 'not_observed' | 'observed' | 'confirmed_zero'
export interface ReferenceEvent { type: 'IC' | 'TO' | 'contact' | 'cue' | 'response'; side: 'left' | 'right' | 'unknown'; timeSeconds: number }
export interface ReferenceTrial { id: string; startSeconds: number | null; endSeconds: number | null; events: ReferenceEvent[]; notes: string }
export interface ReferenceMetricValue { metricId: string; value: number; unit: string; method: string }
export interface ReferenceDataRecord {
  recordId: string
  participantCode: string
  consentConfirmed: boolean
  videoFilename: string
  videoSha256: string
  taskId: MotorTaskId
  datasetRole: 'development_regression' | 'new_validation_candidate'
  cameraView: 'side' | 'front' | 'oblique' | 'unknown'
  nearSide: 'left' | 'right' | 'unknown'
  travelDirection: 'left' | 'right' | 'toward' | 'away' | 'unknown'
  analysisInterval: { startSeconds: number; endSeconds: number } | null
  trials: ReferenceTrial[]
  events: ReferenceEvent[]
  observation: { ic: ObservationStatus; to: ObservationStatus; steps: ObservationStatus; contacts: ObservationStatus }
  metricReferences: ReferenceMetricValue[]
  referenceMethod: string
  annotatorCode: string
  annotationVersion: string
  notes: string
}

export interface ReferenceValidationIssue { row: number; field: string; message: string }
export interface CsvReferenceValidation { header: string[]; rows: Record<string,string>[]; issues: ReferenceValidationIssue[] }

const numericColumns = ['recorded_fps','actual_distance_m','analysis_start_s','analysis_end_s','route_start_s','route_end_s',
  'stable_baseline_start_s','stable_baseline_end_s','turn_start_s','turn_end_s','obstacle_start_s','obstacle_end_s','chair_height_cm','ground_line_y']
const observationColumns = ['ic_observation_status','to_observation_status','step_count_observation_status','contact_count_observation_status']
const taskIds = new Set<MotorTaskId>(['walk_10m','walk_side','walk_front','seated_reach_bilateral','stand_quiet','seated_reach_forward',
  'seated_touch_alternating','seated_touch_bimanual','tug','turn_180','obstacle_course','seated_go_no_go','supported_seated_engagement'])

function splitCsvLine(line: string) {
  const values: string[] = []
  let value = '', quoted = false
  for (let index = 0; index < line.length; index++) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') { value += '"'; index++ } else quoted = !quoted
    } else if (char === ',' && !quoted) { values.push(value); value = '' } else value += char
  }
  values.push(value)
  return values
}

function validEventList(value: string) {
  if (!value) return true
  return value.split(';').every(item => /^(left|right|unknown)@\d+(?:\.\d+)?$/.test(item.trim()))
}

/** Validates the CSV without inventing missing reference values. Empty template cells remain explicitly unobserved. */
export function validateReferenceCsv(text: string): CsvReferenceValidation {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim().length)
  const header = lines.length ? splitCsvLine(lines[0]) : []
  const issues: ReferenceValidationIssue[] = []
  if (header.length !== referenceCsvColumns.length) issues.push({ row: 1, field: 'header', message: `表头应为 ${referenceCsvColumns.length} 列，实际 ${header.length} 列。` })
  referenceCsvColumns.forEach((column, index) => { if (header[index] !== column) issues.push({ row: 1, field: column, message: `第 ${index + 1} 列应为 ${column}。` }) })
  const rows = lines.slice(1).map((line, rowIndex) => {
    const values = splitCsvLine(line), row = rowIndex + 2
    if (values.length !== header.length) issues.push({ row, field: 'row', message: `字段数 ${values.length} 与表头 ${header.length} 不一致。` })
    const record = Object.fromEntries(header.map((column, index) => [column, values[index] ?? '']))
    if (!/^[A-Z]\d{2,}$/.test(record.participant_code ?? '')) issues.push({ row, field: 'participant_code', message: '必须使用匿名编号，例如 A01。' })
    if (!['true','false'].includes(record.consent_confirmed ?? '')) issues.push({ row, field: 'consent_confirmed', message: '必须为 true 或 false。' })
    if (record.video_sha256 && !/^[a-f\d]{64}$/i.test(record.video_sha256)) issues.push({ row, field: 'video_sha256', message: '必须为空或 64 位 SHA-256。' })
    if (!taskIds.has(record.task_id as MotorTaskId)) issues.push({ row, field: 'task_id', message: '任务标识不受支持。' })
    for (const column of numericColumns) if (record[column] && (!Number.isFinite(Number(record[column])) || Number(record[column]) < 0))
      issues.push({ row, field: column, message: '必须为空或非负有限数值。' })
    if (record.analysis_start_s && record.analysis_end_s && Number(record.analysis_end_s) <= Number(record.analysis_start_s))
      issues.push({ row, field: 'analysis_end_s', message: '分析结束时间必须晚于开始时间。' })
    if (record.stable_baseline_start_s && record.stable_baseline_end_s && Number(record.stable_baseline_end_s) <= Number(record.stable_baseline_start_s))
      issues.push({ row, field: 'stable_baseline_end_s', message: '稳定基线结束时间必须晚于开始时间。' })
    for (const column of observationColumns) if (record[column] && !['not_observed','observed','confirmed_zero'].includes(record[column]))
      issues.push({ row, field: column, message: '必须为 not_observed、observed 或 confirmed_zero。' })
    for (const column of ['ic_events','to_events','contact_events']) if (!validEventList(record[column] ?? ''))
      issues.push({ row, field: column, message: '事件格式应为 side@seconds，并用分号分隔，例如 left@1.230;right@1.780。' })
    if (record.trials && !record.trials.split(';').every(value => /^[A-Za-z0-9_-]+@\d+(?:\.\d+)?-\d+(?:\.\d+)?$/.test(value.trim())))
      issues.push({ row, field: 'trials', message: '试次格式应为 trialId@start-end，并用分号分隔。' })
    return record
  })
  return { header, rows, issues }
}

export function validateReferenceJson(value: unknown): { records: ReferenceDataRecord[]; issues: ReferenceValidationIssue[] } {
  const records = Array.isArray(value) ? value : typeof value === 'object' && value !== null && Array.isArray((value as {records?:unknown}).records)
    ? (value as {records:unknown[]}).records : []
  const issues: ReferenceValidationIssue[] = []
  const accepted: ReferenceDataRecord[] = []
  records.forEach((candidate, index) => {
    const row = index + 1
    if (typeof candidate !== 'object' || candidate === null) { issues.push({ row, field: 'record', message: '记录必须为对象。' }); return }
    const record = candidate as Partial<ReferenceDataRecord>
    if (!/^[A-Z]\d{2,}$/.test(record.participantCode ?? '')) issues.push({ row, field: 'participantCode', message: '必须使用匿名编号。' })
    if (typeof record.consentConfirmed !== 'boolean') issues.push({ row, field: 'consentConfirmed', message: '必须为布尔值。' })
    if (record.videoSha256 && !/^[a-f\d]{64}$/i.test(record.videoSha256)) issues.push({ row, field: 'videoSha256', message: '必须为空或 64 位 SHA-256。' })
    if (record.analysisInterval && (!Number.isFinite(record.analysisInterval.startSeconds) || !Number.isFinite(record.analysisInterval.endSeconds) || record.analysisInterval.endSeconds <= record.analysisInterval.startSeconds))
      issues.push({ row, field: 'analysisInterval', message: '时间区间无效。' })
    for (const event of record.events ?? []) if (!Number.isFinite(event.timeSeconds) || event.timeSeconds < 0)
      issues.push({ row, field: 'events', message: '事件时间必须为非负有限数值。' })
    if (!issues.some(issue => issue.row === row)) accepted.push(record as ReferenceDataRecord)
  })
  if (!records.length) issues.push({ row: 0, field: 'records', message: '没有可导入的参考记录。' })
  return { records: accepted, issues }
}
