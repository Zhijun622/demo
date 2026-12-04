import type { MotorMetricId, MotorTaskId } from '../../../types/motorAssessment'

export type FeatureName =
  | 'person' | 'pelvis_translation' | 'leg_periodicity' | 'precise_contacts' | 'bilateral_contacts'
  | 'knee_angle' | 'hip_angle' | 'trunk_axis' | 'trunk_sway' | 'foot_clearance'
  | 'left_reach' | 'right_reach' | 'standing_stillness' | 'forward_reach'
  | 'alternating_wrist_motion' | 'bilateral_wrist_onset' | 'functional_mobility'
  | 'turning_motion' | 'obstacle_contact' | 'visible_cue' | 'confirmed_response'

export interface MetricRequirements {
  metric: MotorMetricId
  necessaryLandmarks: readonly number[]
  optionalLandmarks: readonly number[]
  requiredFeatures: readonly FeatureName[]
  optionalFeatures: readonly FeatureName[]
  taskProtocol: readonly MotorTaskId[]
  viewRequirement: 'side' | 'front' | 'front_oblique' | 'any'
  directionRequirement: 'horizontal' | 'forward_axis' | 'none'
  eventRequirement: 'none' | 'rhythm' | 'precise_contact' | 'bilateral_contact' | 'task_events' | 'stimulus_and_response'
  identityRequirement: 'single_person' | 'bilateral_stable' | 'near_side_stable'
  calibrationRequirement: 'none' | 'measured_distance' | 'ground_line' | 'fixed_layout'
  externalInputs: readonly ('distance_m' | 'ground_line_y' | 'reviewed_marks' | 'end_reason')[]
  intervalRequirement: 'motion_bout' | 'full_cycle' | 'static_bout' | 'task_bout' | 'reviewed_trial'
  temporalResolutionRequirement: 'ordinary' | 'event' | 'reaction'
  qualityRequirement: string
  fallbackMethods: readonly string[]
  rejectionConditions: readonly string[]
}

const feet = [27, 28, 29, 30, 31, 32]
const trunk = [11, 12, 23, 24]
const legs = [23, 24, 25, 26, 27, 28]
const arms = [11, 12, 13, 14, 15, 16]

const define = (metric: MotorMetricId, value: Omit<MetricRequirements, 'metric'>): MetricRequirements => ({ metric, ...value })
const common = {
  optionalLandmarks: [] as number[], directionRequirement: 'none' as const,
  identityRequirement: 'single_person' as const, calibrationRequirement: 'none' as const,
  externalInputs: [] as MetricRequirements['externalInputs'], temporalResolutionRequirement: 'ordinary' as const,
}

export const metricRequirements: Readonly<Record<MotorMetricId, MetricRequirements>> = {
  M01: define('M01', { ...common, necessaryLandmarks: trunk, optionalLandmarks: feet, requiredFeatures: ['person', 'pelvis_translation'], optionalFeatures: ['leg_periodicity'], taskProtocol: ['walk_10m'], viewRequirement: 'side', directionRequirement: 'horizontal', eventRequirement: 'task_events', calibrationRequirement: 'measured_distance', externalInputs: ['distance_m', 'reviewed_marks'], intervalRequirement: 'reviewed_trial', qualityRequirement: '同一躯干参考通过两条实测线；不依赖步频或足地事件。', fallbackMethods: ['人工复核过线帧'], rejectionConditions: ['距离缺失', '过线事件无效', '躯干连续性不足'] }),
  M02: define('M02', { ...common, necessaryLandmarks: feet, optionalLandmarks: legs, requiredFeatures: ['person', 'leg_periodicity'], optionalFeatures: ['precise_contacts'], taskProtocol: ['walk_side'], viewRequirement: 'side', eventRequirement: 'rhythm', identityRequirement: 'bilateral_stable', intervalRequirement: 'motion_bout', temporalResolutionRequirement: 'event', qualityRequirement: '连续步行区间内至少两种节律证据一致，节律锚点不得冒充足地。', fallbackMethods: ['足部分离峰', '自相关', '频谱'], rejectionConditions: ['非步行', '周期不足', '谐波冲突未复核'] }),
  M03: define('M03', { ...common, necessaryLandmarks: feet, optionalLandmarks: legs, requiredFeatures: ['precise_contacts'], optionalFeatures: ['leg_periodicity'], taskProtocol: ['walk_side'], viewRequirement: 'side', eventRequirement: 'precise_contact', identityRequirement: 'bilateral_stable', calibrationRequirement: 'measured_distance', externalInputs: ['distance_m'], intervalRequirement: 'full_cycle', temporalResolutionRequirement: 'event', qualityRequirement: '距离区间必须与首末有效落脚匹配。', fallbackMethods: [], rejectionConditions: ['距离缺失', '精确落脚不足', '距离与事件区间不符'] }),
  M04: define('M04', { ...common, necessaryLandmarks: feet, optionalLandmarks: legs, requiredFeatures: ['precise_contacts'], optionalFeatures: [], taskProtocol: ['walk_side'], viewRequirement: 'side', eventRequirement: 'precise_contact', identityRequirement: 'bilateral_stable', intervalRequirement: 'full_cycle', temporalResolutionRequirement: 'event', qualityRequirement: '连续真实落脚间隔，不跨缺点或插值。', fallbackMethods: [], rejectionConditions: ['事件不足', '时间序列中断'] }),
  M05: define('M05', { ...common, necessaryLandmarks: feet, optionalLandmarks: legs, requiredFeatures: ['bilateral_contacts'], optionalFeatures: [], taskProtocol: ['walk_side'], viewRequirement: 'side', eventRequirement: 'bilateral_contact', identityRequirement: 'bilateral_stable', intervalRequirement: 'full_cycle', temporalResolutionRequirement: 'event', qualityRequirement: '左右身份稳定且两侧均有连续真实落脚。', fallbackMethods: [], rejectionConditions: ['侧别未知', '身份疑点', '任一侧事件不足'] }),
  M06: define('M06', { ...common, necessaryLandmarks: [23, 25, 27], optionalLandmarks: [24, 26, 28], requiredFeatures: ['knee_angle'], optionalFeatures: ['leg_periodicity', 'precise_contacts'], taskProtocol: ['walk_side'], viewRequirement: 'side', eventRequirement: 'none', identityRequirement: 'near_side_stable', intervalRequirement: 'motion_bout', qualityRequirement: '近侧髋膝踝在真实行走区间连续可见；无完整周期时只给待复核区间范围。', fallbackMethods: ['真实运动区间角度范围'], rejectionConditions: ['近侧三点不足', '无行走运动区间'] }),
  M07: define('M07', { ...common, necessaryLandmarks: [11, 23, 25], optionalLandmarks: [12, 24, 26], requiredFeatures: ['hip_angle'], optionalFeatures: ['leg_periodicity', 'precise_contacts'], taskProtocol: ['walk_side'], viewRequirement: 'side', directionRequirement: 'horizontal', eventRequirement: 'none', identityRequirement: 'near_side_stable', intervalRequirement: 'motion_bout', qualityRequirement: '近侧肩髋膝在真实行走区间连续可见；二维投影角不是三维关节角。', fallbackMethods: ['真实运动区间角度范围'], rejectionConditions: ['近侧三点不足', '无行走运动区间'] }),
  M08: define('M08', { ...common, necessaryLandmarks: [11, 23], optionalLandmarks: [12, 24], requiredFeatures: ['trunk_axis'], optionalFeatures: ['pelvis_translation'], taskProtocol: ['walk_side'], viewRequirement: 'side', directionRequirement: 'horizontal', eventRequirement: 'none', identityRequirement: 'near_side_stable', intervalRequirement: 'motion_bout', qualityRequirement: '在真实行走区间计算二维躯干轴相对竖直方向。', fallbackMethods: [], rejectionConditions: ['躯干轴不足', '方向无法确认'] }),
  M09: define('M09', { ...common, necessaryLandmarks: trunk, optionalLandmarks: legs, requiredFeatures: ['trunk_sway'], optionalFeatures: ['pelvis_translation'], taskProtocol: ['walk_front'], viewRequirement: 'front', eventRequirement: 'none', intervalRequirement: 'motion_bout', qualityRequirement: '正面直走区间内躯干中心相对躯干尺度的侧向范围。', fallbackMethods: [], rejectionConditions: ['正面协议不符', '躯干点不足'] }),
  M10: define('M10', { ...common, necessaryLandmarks: [23, 25, 27, 31], optionalLandmarks: [24, 26, 28, 32], requiredFeatures: ['foot_clearance'], optionalFeatures: ['leg_periodicity'], taskProtocol: ['walk_side'], viewRequirement: 'side', eventRequirement: 'none', identityRequirement: 'near_side_stable', calibrationRequirement: 'ground_line', externalInputs: ['ground_line_y'], intervalRequirement: 'motion_bout', qualityRequirement: '近侧足尖、腿长尺度、地线及真实摆动区间可用。', fallbackMethods: [], rejectionConditions: ['地线缺失', '足尖缺失', '摆动区间不明'] }),
  M11: define('M11', { ...common, necessaryLandmarks: [...arms, 23, 24], optionalLandmarks: [], requiredFeatures: ['left_reach', 'right_reach'], optionalFeatures: [], taskProtocol: ['seated_reach_bilateral'], viewRequirement: 'front', eventRequirement: 'none', identityRequirement: 'bilateral_stable', intervalRequirement: 'task_bout', qualityRequirement: '两侧从各自稳定起点完成可见触及。', fallbackMethods: ['人工复核动作边界'], rejectionConditions: ['任一侧缺失', '没有双侧动作'] }),
  M12: define('M12', { ...common, necessaryLandmarks: trunk, optionalLandmarks: feet, requiredFeatures: ['standing_stillness', 'trunk_sway'], optionalFeatures: [], taskProtocol: ['stand_quiet'], viewRequirement: 'front', eventRequirement: 'none', intervalRequirement: 'static_bout', qualityRequirement: '真实低运动站立区间，脚位和支撑不变。', fallbackMethods: ['人工确认站立区间'], rejectionConditions: ['无稳定站立区间', '支撑改变'] }),
  M13: define('M13', { ...common, necessaryLandmarks: [...trunk, ...legs], optionalLandmarks: feet, requiredFeatures: ['standing_stillness'], optionalFeatures: [], taskProtocol: ['stand_quiet'], viewRequirement: 'front', eventRequirement: 'task_events', externalInputs: ['reviewed_marks', 'end_reason'], intervalRequirement: 'reviewed_trial', qualityRequirement: '站立起止、支撑条件和结束原因均需确认。', fallbackMethods: ['可见站立区间候选'], rejectionConditions: ['结束原因缺失', '连续失点', '安全中止'] }),
  M14: define('M14', { ...common, necessaryLandmarks: [11, 15, 23], optionalLandmarks: [12, 16, 24], requiredFeatures: ['forward_reach'], optionalFeatures: [], taskProtocol: ['seated_reach_forward'], viewRequirement: 'side', directionRequirement: 'forward_axis', eventRequirement: 'none', identityRequirement: 'near_side_stable', intervalRequirement: 'task_bout', qualityRequirement: '稳定坐位起点与最大前伸均可见。', fallbackMethods: ['人工复核起止'], rejectionConditions: ['起点不稳', '最大前伸缺失'] }),
  M15: define('M15', { ...common, necessaryLandmarks: [11, 12, 15, 16], optionalLandmarks: [23, 24], requiredFeatures: ['alternating_wrist_motion'], optionalFeatures: [], taskProtocol: ['seated_touch_alternating'], viewRequirement: 'front', eventRequirement: 'task_events', identityRequirement: 'bilateral_stable', intervalRequirement: 'task_bout', temporalResolutionRequirement: 'event', qualityRequirement: '左右腕交替运动事件顺序清楚。', fallbackMethods: ['人工触及事件'], rejectionConditions: ['错序', '事件不足'] }),
  M16: define('M16', { ...common, necessaryLandmarks: [11, 12, 15, 16], optionalLandmarks: [], requiredFeatures: ['bilateral_wrist_onset'], optionalFeatures: [], taskProtocol: ['seated_touch_bimanual'], viewRequirement: 'front', eventRequirement: 'stimulus_and_response', identityRequirement: 'bilateral_stable', externalInputs: ['reviewed_marks'], intervalRequirement: 'reviewed_trial', temporalResolutionRequirement: 'reaction', qualityRequirement: '提示与双腕启动使用同一源时间轴。', fallbackMethods: ['人工确认提示帧'], rejectionConditions: ['提示缺失', '单手未启动', '采样分辨率不足'] }),
  M17: define('M17', { ...common, necessaryLandmarks: [...trunk, ...legs], optionalLandmarks: feet, requiredFeatures: ['functional_mobility'], optionalFeatures: [], taskProtocol: ['tug'], viewRequirement: 'side', eventRequirement: 'task_events', calibrationRequirement: 'fixed_layout', externalInputs: ['reviewed_marks'], intervalRequirement: 'reviewed_trial', qualityRequirement: '开始口令至坐回全过程清楚。', fallbackMethods: ['人工事件'], rejectionConditions: ['流程不完整', '起止不清'] }),
  M18: define('M18', { ...common, necessaryLandmarks: [...trunk, ...feet], optionalLandmarks: legs, requiredFeatures: ['turning_motion'], optionalFeatures: [], taskProtocol: ['turn_180'], viewRequirement: 'front', eventRequirement: 'task_events', identityRequirement: 'bilateral_stable', externalInputs: ['reviewed_marks'], intervalRequirement: 'reviewed_trial', temporalResolutionRequirement: 'event', qualityRequirement: '转身起止和换步事件可核对。', fallbackMethods: ['人工换步事件'], rejectionConditions: ['换步不可见', '转身区间不完整'] }),
  M19: define('M19', { ...common, necessaryLandmarks: [...trunk, ...legs], optionalLandmarks: feet, requiredFeatures: ['functional_mobility', 'obstacle_contact'], optionalFeatures: [], taskProtocol: ['obstacle_course'], viewRequirement: 'front', eventRequirement: 'task_events', calibrationRequirement: 'fixed_layout', externalInputs: ['reviewed_marks'], intervalRequirement: 'reviewed_trial', qualityRequirement: '完整固定路线与独立接触事件可见。', fallbackMethods: ['人工接触事件'], rejectionConditions: ['路线不完整', '碰撞不可核对'] }),
  M20: define('M20', { ...common, necessaryLandmarks: [11, 13, 15], optionalLandmarks: [12, 14, 16], requiredFeatures: ['visible_cue', 'confirmed_response'], optionalFeatures: [], taskProtocol: ['seated_go_no_go'], viewRequirement: 'front_oblique', eventRequirement: 'stimulus_and_response', externalInputs: ['reviewed_marks'], intervalRequirement: 'reviewed_trial', temporalResolutionRequirement: 'reaction', qualityRequirement: '刺激、响应手和实际按钮同框并使用源 PTS；腕接近不等于按键。', fallbackMethods: ['人工确认实际按键'], rejectionConditions: ['刺激不可见', '实际响应未确认', '局部时间分辨率不足'] }),
}

export function requirementsFor(metric: MotorMetricId) { return metricRequirements[metric] }
