export const gameCues = {
  rest: '休息一下，准备好再继续。',
  'show-hand': '请让肩、肘和小手回到画面里。',
  'show-torso': '请让两侧肩膀和髋部回到画面里。',
  calibrate: '坐稳后保持舒适的起始姿势约两秒。',
  'demo-fruit': '看小兔示范，把红苹果摘进篮子。',
  'demo-home': '看小企鹅把星星带回家。',
  'demo-left': '看小企鹅向左去接星星。',
  'demo-right': '看小企鹅向右去接星星。',
  'fruit-reward': '摘到了！苹果落进篮子啦。',
  'leave-fruit': '先把小手移开，再摘下一颗。',
  'hold-fruit': '碰到了，轻轻停一下。',
  'reach-fruit': '跟着箭头，用小手碰红苹果。',
  'star-reward': '星星到家啦！',
  'return-home': '慢慢回到中间发光的小窝。',
  'approach-star': '慢慢靠近星星。',
  'move-left': '跟着箭头，轻轻向左移动。',
  'move-right': '跟着箭头，轻轻向右移动。',
} as const

export type GameCue = keyof typeof gameCues
