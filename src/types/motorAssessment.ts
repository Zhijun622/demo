export type GmfcsLevel = 'I' | 'II' | 'III' | 'IV' | 'V'
export type MotorAssessmentSource = 'camera' | 'demo'
export type MeasurementStatus = 'valid' | 'needs_review' | 'invalid' | 'not_applicable' | 'unsafe_stop' | 'incomplete'
export type ConfidenceLevel = 'A' | 'B' | 'C'
export type MotorView = 'front' | 'side'
export type BodySide = 'left' | 'right'
export type MotorDimension = 'gait' | 'postural_control' | 'upper_limb' | 'functional_mobility' | 'response_to_cue'
export type MotorMetricId =
  | 'M01' | 'M02' | 'M03' | 'M04' | 'M05' | 'M06' | 'M07' | 'M08' | 'M09' | 'M10'
  | 'M11' | 'M12' | 'M13' | 'M14' | 'M15' | 'M16' | 'M17' | 'M18' | 'M19' | 'M20'
export type MotorTaskId =
  | 'walk_10m' | 'walk_side' | 'walk_front' | 'seated_reach_bilateral' | 'stand_quiet'
  | 'seated_reach_forward' | 'seated_touch_alternating' | 'seated_touch_bimanual'
  | 'tug' | 'turn_180' | 'obstacle_course' | 'seated_go_no_go' | 'supported_seated_engagement'

export interface MotorTaskSetup {
  posture: 'seated' | 'standing' | 'mobile'
  // An empty aids list explicitly records that no device was used.
  aids: readonly string[]
  posturalSupport: 'none' | 'seating' | 'standing' | 'mobility'
  physicalAssistance: 'none' | 'positioning' | 'continuous'
  supervision: 'adult_present' | 'professional_present'
}

export type MotorTaskReview =
  | { decision: 'approved'; reviewedAt: string; setup: MotorTaskSetup }
  | { decision: 'not_applicable'; reviewedAt: string; reason: string }

export interface MotorAssessmentProfile {
  profileId: string
  gmfcs:
    | { status: 'unrecorded' }
    | { status: 'professional_recorded'; level: GmfcsLevel; recordedAt: string }
  taskReviews: Readonly<Partial<Record<MotorTaskId, MotorTaskReview>>>
}

export interface MotorAssessmentTask {
  id: MotorTaskId
  variantId: string
  view: MotorView
  metricIds: readonly MotorMetricId[]
  setup: MotorTaskSetup
  instructionsVersion: string
  equipment: readonly string[]
  eventDefinitionVersion: string
  parameters: Readonly<Record<string, string | number | boolean>>
}

export interface MotorAssessmentProtocol {
  id: string
  version: string
  dictionaryVersion: '1.0'
  tasks: readonly MotorAssessmentTask[]
  qualityRuleVersion: string
  // A protocol may define engineering rules. These are separate from clinical bands.
  qualityRuleStatus: 'pending_validation' | 'validated_for_protocol'
}

type CaptureView = { view: 'front' } | { view: 'side'; nearSide: BodySide }
type PosePoint2D = Readonly<{ x: number; y: number; visibility: number; presence?: number }>

/** Transient normalized image coordinates, indexed by MediaPipe Pose ID. Never serialize frames. */
export type LandmarkFrame = CaptureView & {
  source: MotorAssessmentSource
  takeId: string
  sampleIndex: number
  mediaTimeMs: number
  sessionTimeMs: number
  imageWidthPx: number
  imageHeightPx: number
  points: readonly (PosePoint2D | null)[]
}

export type MeasurementMethod = 'pose_2d' | 'operator_timing' | 'operator_observation' | 'app_event'
export type MetricMaturity = 'operator_first' | 'prototype_candidate' | 'research_only'
type MetricUnit =
  | 'm/s' | 'steps/min' | 'm' | '%' | 'deg' | 'ratio' | 's' | 'ms' | 'count'

export interface MetricDefinition {
  id: MotorMetricId
  name: string
  dimension: MotorDimension
  functionalMeaning: string
  taskId: MotorTaskId
  view: MotorView
  poseRequirements: readonly { method: MeasurementMethod; side: BodySide | 'both' | null; indices: readonly number[] }[]
  handRequirement: 'none' | 'optional'
  formula: string
  units: readonly MetricUnit[]
  applicableLevels: readonly GmfcsLevel[]
  equipment: readonly string[]
  qualityChecks: readonly string[]
  confidenceRules: Readonly<Record<ConfidenceLevel, string>>
  referenceAnchors: readonly string[]
  maturity: MetricMaturity
  limitations: readonly string[]
  missingHandling: string
  clinicalBands: { status: 'disabled'; thresholdSource: null }
}

type MetricValue<K extends MotorMetricId> =
  K extends 'M18' ? { turnSeconds: number; stepCount: number }
    : K extends 'M19' ? { elapsedSeconds: number; confirmedContactCount: number }
    : number

type MetricOutcome<K extends MotorMetricId> =
  | {
    status: 'valid'
    confidence: 'A' | 'B'
    value: MetricValue<K>
    methods: readonly [MeasurementMethod, ...MeasurementMethod[]]
    supportingStats: Readonly<Record<string, number>>
  }
  | { status: 'needs_review'; confidence: 'B' | 'C'; value?: never; reason: string }
  | { status: 'invalid'; confidence: 'C'; value?: never; reason: string }
  | { status: 'not_applicable' | 'unsafe_stop' | 'incomplete'; confidence: null; value?: never; reason: string }

export type MetricResult = {
  [K in MotorMetricId]: {
    metricId: K
    attemptId: string
    // Laterality remains visible even when a side-specific measurement has no value.
    side: K extends 'M06' | 'M07' | 'M10' | 'M14' ? BodySide : null
  } & MetricOutcome<K>
}[MotorMetricId]

export type SafetyPromptId = 'S01' | 'S02' | 'S03' | 'S04' | 'S05' | 'S06'
export interface SafetyPromptDefinition {
  id: SafetyPromptId
  name: string
  trigger: string
  action: 'stop' | 'pause_and_review'
}

export interface SafetyEvent {
  promptId: SafetyPromptId
  attemptId: string
  sessionTimeMs: number
  observedBy: 'child_report' | 'adult_observation' | 'operator'
  disposition: 'unsafe_stop' | 'paused_for_review'
}

export type MotorAssessmentAttempt = CaptureView & {
  id: string
  taskId: MotorTaskId
  variantId: string
  setup: MotorTaskSetup
  takeId: string
  captureSetupId: string
  calibrationId: string | null
  endReason: 'completed' | 'protocol_limit' | 'safety_stop' | 'abandoned' | 'technical_failure'
}

/** Only derived results and protocol metadata belong in a stored session. */
export interface MotorAssessmentSession {
  schemaVersion: 1
  id: string
  profileId: string
  source: MotorAssessmentSource
  protocol: MotorAssessmentProtocol
  gmfcsAtSession: MotorAssessmentProfile['gmfcs']
  startedAt: string
  endedAt: string
  attempts: readonly MotorAssessmentAttempt[]
  results: readonly MetricResult[]
  safetyEvents: readonly SafetyEvent[]
}

export interface MotorAssessmentReport {
  sessionId: string
  profileId: string
  source: MotorAssessmentSource
  protocolId: string
  protocolVersion: string
  dictionaryVersion: '1.0'
  results: readonly MetricResult[]
  safetyEvents: readonly SafetyEvent[]
  statusCounts: Readonly<Record<MeasurementStatus, number>>
}
