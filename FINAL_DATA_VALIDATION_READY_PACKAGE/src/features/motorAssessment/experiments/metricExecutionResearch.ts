import type { Id } from '../catalog/demoScoringProfile'
import { reviewMetric, type Mark } from '../catalog/videoMetrics'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { computeExperimentalGaitMetric, type ExperimentalMetricReading } from './metricDependencies'
import type { ResearchGaitEvent } from './gaitEventResearch'
import type { RhythmEstimate } from './rhythmResearch'

export interface MetricDependencyAuditRow {
  metric: Id
  primaryInput: string
  independentOfPreciseFootEvents: boolean
  independentOfFarSideFoot: boolean
  calibration: string
  directFailureReasons: string[]
}

export const phase4MetricDependencies: readonly MetricDependencyAuditRow[] = [
  { metric: 'M01', primaryInput: '实测距离与同一躯干参考的过线时间', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '实测路线', directFailureReasons: ['距离未实测', '起止事件不清', '时间差无效'] },
  { metric: 'M02', primaryInput: '连续 IC 或身份不变节律', independentOfPreciseFootEvents: false, independentOfFarSideFoot: false, calibration: '无', directFailureReasons: ['连续事件或节律不足', '源时间分辨率不足'] },
  { metric: 'M03', primaryInput: '连续 IC 与对应区间实测米数', independentOfPreciseFootEvents: false, independentOfFarSideFoot: false, calibration: '区间实测距离', directFailureReasons: ['距离缺失', '事件失败', '距离与事件区间不匹配'] },
  { metric: 'M04', primaryInput: '连续真实 IC 间隔', independentOfPreciseFootEvents: false, independentOfFarSideFoot: false, calibration: '无', directFailureReasons: ['事件不足', '事件缺口', '时间间隔无效'] },
  { metric: 'M05', primaryInput: '具有一致相对侧别的连续真实 IC', independentOfPreciseFootEvents: false, independentOfFarSideFoot: false, calibration: '无', directFailureReasons: ['任一侧缺样本', 'UNKNOWN 侧别', '局部身份疑点'] },
  { metric: 'M06', primaryInput: '近侧髋膝踝完整周期', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '像素等比例角度', directFailureReasons: ['近侧三点缺失', '完整周期未标记'] },
  { metric: 'M07', primaryInput: '近侧肩髋膝完整周期', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '前进方向', directFailureReasons: ['近侧三点缺失', '完整周期未标记'] },
  { metric: 'M08', primaryInput: '近侧肩髋与有效行走区间', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '竖直与前进方向', directFailureReasons: ['近侧躯干轴缺失', '方向不明'] },
  { metric: 'M09', primaryInput: '正面双肩双髋区间', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '正面中线与躯干尺度', directFailureReasons: ['正面机位不符', '躯干点缺失'] },
  { metric: 'M10', primaryInput: '近侧足尖、地线与腿长尺度', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '地线与腿长代理', directFailureReasons: ['地线缺失', '近侧足部缺失', '摆动区间不明'] },
  { metric: 'M11', primaryInput: '双侧腕肩触及范围', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '躯干尺度', directFailureReasons: ['缺一侧', '两侧支撑条件不一致'] },
  { metric: 'M12', primaryInput: '正面躯干中心静站时序', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '躯干尺度', directFailureReasons: ['脚位或支撑变化', '躯干点缺失'] },
  { metric: 'M13', primaryInput: '人工确认静站起止', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '同一时钟', directFailureReasons: ['结束原因不明', '连续失点', '安全中止'] },
  { metric: 'M14', primaryInput: '近侧腕肩前伸与躯干尺度', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '前方轴与躯干尺度', directFailureReasons: ['起点或最大前伸缺失', '座椅移动'] },
  { metric: 'M15', primaryInput: '左右腕连续交替入区事件', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '同一时钟', directFailureReasons: ['错序', '事件不足', '腕部遮挡'] },
  { metric: 'M16', primaryInput: '提示后双腕启动时间', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '提示与帧时钟', directFailureReasons: ['单手未启动', '预动', '采样分辨率不足'] },
  { metric: 'M17', primaryInput: 'TUG 口令至坐回人工事件', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '路线与同一时钟', directFailureReasons: ['流程不完整', '起止不清'] },
  { metric: 'M18', primaryInput: '转身起止与人工换步事件', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '同一时钟', directFailureReasons: ['起止不清', '换步不可核对'] },
  { metric: 'M19', primaryInput: '绕障起止与人工接触事件', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '固定障碍布局', directFailureReasons: ['路径不完整', '碰撞不可核对'] },
  { metric: 'M20', primaryInput: '同一时钟的刺激与实际响应', independentOfPreciseFootEvents: true, independentOfFarSideFoot: true, calibration: '刺激/响应时钟', directFailureReasons: ['提示时刻不明', '响应未确认', '局部 PTS 分辨率不足'] },
] as const

export function measureM01(distanceMeters: number | null, startSeconds: number | null, endSeconds: number | null) {
  if (distanceMeters === null || !Number.isFinite(distanceMeters) || distanceMeters <= 0) return { value: null, reason: '缺少大于零的实测距离。' }
  if (startSeconds === null || endSeconds === null || !Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds) {
    return { value: null, reason: '同一躯干参考的起止过线时间无效。' }
  }
  return { value: distanceMeters / (endSeconds - startSeconds), reason: '' }
}

export function measurePhase4GaitMetric(metric: 'M02' | 'M03' | 'M04' | 'M05', input: {
  events: readonly ResearchGaitEvent[]
  rhythm?: RhythmEstimate | null
  distance?: { meters: number; startSeconds: number; endSeconds: number } | null
}): ExperimentalMetricReading {
  const events = input.events.filter(event => event.accepted && event.eventType === 'IC').sort((a, b) => a.time - b.time)
  if (metric === 'M03' && input.distance) {
    const first = events[0]?.time, last = events.at(-1)?.time
    if (first === undefined || last === undefined || Math.abs(first - input.distance.startSeconds) > .1 || Math.abs(last - input.distance.endSeconds) > .1) {
      return { metric, value: null, unit: 'm', status: 'unmeasurable', method: 'none', confidence: null, conditions: [],
        failureReason: '实测距离的起止区间与首末有效事件不匹配。', eventCount: events.length }
    }
  }
  if ((metric === 'M04' || metric === 'M05') && events.some(event => event.continuity !== 'continuous' || event.interpolated)) {
    return { metric, value: null, unit: '%', status: 'unmeasurable', method: 'none', confidence: null, conditions: [],
      failureReason: '事件序列含缺口或插值，不能生成逐步时间序列。', eventCount: events.length }
  }
  if (metric === 'M05' && events.some(event => event.evidence.some(value => /identity|身份|swap/i.test(value)))) {
    return { metric, value: null, unit: '%', status: 'needs_review', method: 'none', confidence: null, conditions: [],
      failureReason: '事件包含局部身份疑点，不能自动计算左右不对称。', eventCount: events.length }
  }
  return computeExperimentalGaitMetric(metric, { events, rhythm: input.rhythm,
    distanceMeters: metric === 'M03' ? input.distance?.meters ?? null : null })
}

export function measurePhase4KinematicMetric(metric: 'M06' | 'M07' | 'M08' | 'M09' | 'M10', analysis: VideoAnalysis,
  marks: Mark[], nearLeft: boolean, forward: 1 | -1) {
  if (metric === 'M10') return { reading: null, reason: 'M10 请使用带地线标定的 measureM10Proxy；不得用足地事件或像素直接冒充高度。' }
  return reviewMetric(metric, analysis, marks, nearLeft, forward)
}

export function measureM10Proxy(analysis: VideoAnalysis, input: {
  startSeconds: number
  endSeconds: number
  nearLeft: boolean
  groundLineY: number
}) {
  if (!Number.isFinite(input.groundLineY) || input.groundLineY < 0 || input.groundLineY > 1 || input.endSeconds <= input.startSeconds) {
    return { value: null, reason: '地线或摆动区间无效。' }
  }
  const offset = input.nearLeft ? 0 : 1
  const frames = analysis.frames.filter(frame => frame.time >= input.startSeconds && frame.time <= input.endSeconds)
  const samples = frames.flatMap(frame => {
    const [hip, knee, ankle, toe] = [23, 25, 27, 31].map(index => frame.points[index + offset])
    if (!hip || !knee || !ankle || !toe || [hip, knee, ankle, toe].some(point => point.visibility < .5 || (point.presence ?? 1) < .5)) return []
    const width = analysis.metadata.width, height = analysis.metadata.height
    const length = Math.hypot((hip.x - knee.x) * width, (hip.y - knee.y) * height) +
      Math.hypot((knee.x - ankle.x) * width, (knee.y - ankle.y) * height)
    return length > 0 ? [(input.groundLineY - toe.y) * height / length] : []
  })
  if (samples.length < 3) return { value: null, reason: '近侧足尖或腿长尺度的连续样本不足。' }
  const sorted = samples.slice().sort((a, b) => a - b), position = .95 * (sorted.length - 1)
  const lower = Math.floor(position), upper = Math.ceil(position)
  const value = sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
  return Number.isFinite(value) ? { value, reason: '二维腿长比代理；不是厘米高度或最小离地间隙。' }
    : { value: null, reason: '二维代理值不可用。' }
}
