import type { TrainingSession } from '../../types/training'

export const trainingPrefix = 'rehab_demo_training_v1:'

function isSession(value: unknown): value is TrainingSession {
  if (!value || typeof value !== 'object') return false
  const s = value as TrainingSession
  const numbers = [s.durationSeconds, s.totalTargets, s.completedTargets, s.successRate, s.score]
  return typeof s.id === 'string' && !!s.id.trim() && typeof s.profileId === 'string' && !!s.profileId.trim() && typeof s.cycleId === 'string' && s.cycleId === 'local-' + s.source &&
    (s.motorCycleId === undefined || (typeof s.motorCycleId === 'string' && !!s.motorCycleId.trim())) &&
    ['camera', 'demo'].includes(s.source) && ['rabbit-fruit', 'penguin-delivery', 'star-reach', 'boat-balance'].includes(s.gameId) &&
    typeof s.startTime === 'string' && typeof s.endTime === 'string' && Number.isFinite(Date.parse(s.startTime)) && Number.isFinite(Date.parse(s.endTime)) &&
    numbers.every(n => Number.isFinite(n) && n >= 0) && Number.isSafeInteger(s.totalTargets) && Number.isSafeInteger(s.completedTargets) &&
    Date.parse(s.endTime) >= Date.parse(s.startTime) && s.completedTargets <= s.totalTargets && s.score === s.completedTargets &&
    s.successRate === (s.totalTargets ? s.completedTargets / s.totalTargets : 0) && !!s.metrics && typeof s.metrics === 'object' &&
    !Array.isArray(s.metrics) && Object.entries(s.metrics).every(([name, value]) => {
      if (name === 'movementDirection') return ['left', 'right', 'both'].includes(String(value))
      if (name === 'selectedArm') return value === 'left' || value === 'right'
      if (name === 'returnedToCenterCount') return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= s.completedTargets
      return typeof value === 'number' && Number.isFinite(value) && value >= 0
    })
}

export function readTrainingSessions(): { sessions: TrainingSession[]; message: string } {
  const sessions: TrainingSession[] = []
  let message = ''
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key?.startsWith(trainingPrefix)) continue
      try {
        const record: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
        if (!isSession(record) || key !== trainingPrefix + record.id) throw new Error('记录格式无效')
        sessions.push(record)
      } catch { message = '部分本地训练记录格式异常，已跳过。' }
    }
    sessions.sort((a, b) => b.startTime.localeCompare(a.startTime))
    return { sessions, message }
  } catch { return { sessions: [], message: '无法读取本地训练记录，请检查浏览器存储权限。' } }
}

/** One atomic value per session prevents concurrent sessions from overwriting each other. */
export function saveTrainingSession(session: TrainingSession) {
  if (!isSession(session)) throw new Error('训练记录校验失败')
  localStorage.setItem(trainingPrefix + session.id, JSON.stringify(session))
}

export function clearTrainingSessions(preserveAssessment = false) {
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
  keys.filter((key): key is string => !!key?.startsWith(trainingPrefix)).forEach(key => {
    if (preserveAssessment) {
      try { if (JSON.parse(localStorage.getItem(key) ?? 'null')?.motorCycleId) return } catch { /* legacy malformed record */ }
    }
    localStorage.removeItem(key)
  })
}
