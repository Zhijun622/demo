import type { DemoCase } from '../../services/storage/storageService'
import { requiresNewPre, sessionsDuringAssessment, trainingUnlocksPost } from '../../services/storage/assessmentStorage'
import type { DataSource, TrainingSession } from '../../types/training'
import type { AssessmentCycle } from './assessmentProtocol'

export type CycleSource = 'fixture' | DataSource
export const cycleSources: Record<CycleSource, string> = {
  fixture: '预置演示案例', camera: '真实摄像头采集', demo: '本机模拟输入'
}

export function selectCycle(source: CycleSource, data: DemoCase, local: AssessmentCycle | null, records: TrainingSession[]) {
  const fixture = source === 'fixture'
  const profileId = data.profile.id
  const cycle = !fixture && local?.profileId === profileId && local.source === source ? local : null
  const sessions: TrainingSession[] = fixture
    ? data.sessions.filter(record => record.cycleId === data.cycle?.id && record.profileId === profileId && record.source === 'demo')
    : cycle ? sessionsDuringAssessment(cycle, records) : records.filter(record => !record.motorCycleId && record.profileId === profileId && record.source === source)
  const pre = fixture ? data.assessments.find(record => record.phase === 'pre') : cycle?.pre
  const post = fixture ? data.assessments.find(record => record.phase === 'post') : cycle?.post
  const restart = !!cycle && requiresNewPre(cycle)
  const postUnlocked = !!cycle && !restart && !post && trainingUnlocksPost(sessions)
  const status = post ? '已完成' : restart ? '待重新前测' : !pre ? '待开始' : postUnlocked ? '等待后测' : '等待训练'
  return { cycle, sessions, pre, post, restart, postUnlocked, status }
}
