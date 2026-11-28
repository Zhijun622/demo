import { demoProfile } from './demoProfile'

export const demoCycle = {
  id: 'demo-cycle-01', profileId: demoProfile.id, title: '上肢触及与坐姿控制训练周期',
  startDate: '2026-05-04', endDate: '2026-05-11', status: 'completed',
  plannedSessions: 6, completedSessions: 6, preAssessmentId: 'demo-pre', postAssessmentId: 'demo-post'
} as const
