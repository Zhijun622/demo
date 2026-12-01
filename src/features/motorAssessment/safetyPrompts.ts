import type { SafetyPromptDefinition, SafetyPromptId } from '../../types/motorAssessment'

export const motorSafetyPrompts = {
  S01: { id: 'S01', name: '疼痛或明显不适', trigger: '儿童报告疼痛，或成人观察到明显不适。', action: 'stop' },
  S02: { id: 'S02', name: '头晕或呼吸异常', trigger: '儿童报告头晕、气促，或成人观察到异常。', action: 'stop' },
  S03: { id: 'S03', name: '失衡或险些跌倒', trigger: '成人观察到失去稳定支撑、险些跌倒或实际跌倒。', action: 'stop' },
  S04: { id: 'S04', name: '辅助器具或体位支撑异常', trigger: '成人确认座椅、支撑或辅具发生不安全的移动或失效。', action: 'pause_and_review' },
  S05: { id: 'S05', name: '环境或陪护条件变化', trigger: '成人发现通道被占、地面条件改变或约定的陪护离场。', action: 'pause_and_review' },
  S06: { id: 'S06', name: '主动停止或观察到疲劳', trigger: '儿童要求停止、撤回配合，或成人观察到疲劳影响安全完成。', action: 'stop' },
} as const satisfies Record<SafetyPromptId, SafetyPromptDefinition>
