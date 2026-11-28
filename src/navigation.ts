export const sections = [
  { path: '/', title: '首页总览', description: '从运动功能评估开始，沿训练流程查看各个环节。' },
  { path: '/assessment', title: '运动功能评估', description: '训练前后评估将在此记录。当前尚无评估记录。' },
  { path: '/training', title: '康复训练中心', description: '选择游戏，查看对应的训练页面。' },
  { path: '/report', title: '训练效果报告', description: '完成评估与训练后，可在此查看对比报告。当前尚无报告。' },
  { path: '/settings', title: '演示设置', description: '摄像头未连接。当前版本无需授予摄像头权限。' }
]
export const games = [
  { id: 'rabbit-fruit', title: '小兔采果子' },
  { id: 'penguin-delivery', title: '小企鹅送星星' }
] as const

export function historicalGameTitle(id: string) {
  if (id === 'star-reach') return '星星收集（旧版）'
  if (id === 'boat-balance') return '小船平衡（旧版）'
  return games.find(game => game.id === id)?.title ?? '未知游戏'
}
