import type { ArmSide, Point2D } from '../../types/pose'
import type { GuidedTraining } from '../../features/training/guidedTraining'
import { clamp } from '../../utils/math'

export type Direction = 'left' | 'right'
export type ChildAction =
  | { kind: 'sit'; side?: ArmSide }
  | { kind: 'reach'; side: ArmSide; target: Point2D; range: number; amount: number }
  | { kind: 'shift'; offset: number; direction: Direction | 'hold' }

export const directionSign = (side: Direction) => side === 'left' ? -1 : 1
export const sideText = (side: Direction) => side === 'left' ? '左' : '右'
// The drawing uses 72 units between shoulders and a 17-unit proxy shift at full stroke.
export const guideShiftScale = (range: number) => clamp(range * 72 / 17, 0, 1)
export const penguinGuideScale = (distance: number, sensitivity: number, deadZone: number) =>
  guideShiftScale(distance / sensitivity + deadZone)
export const ease = (progress: number) => {
  const value = clamp(progress, 0, 1)
  return value * value * (3 - 2 * value)
}

export function penguinExampleFrame(progress: number, returnOnly = false) {
  const returning = returnOnly || progress > .5
  const amount = returnOnly ? 1 - ease((progress - .08) / .82)
    : returning ? 1 - ease((progress - .56) / .36) : ease((progress - .10) / .31)
  return { amount, returning, collected: returnOnly || progress >= .41, home: returning && amount === 0 }
}

export function penguinAction(game: GuidedTraining, progress = 0): ChildAction {
  if (game.paused || game.lost || game.phase === 'calibration' || game.penguin.phase === 'ROUND_COMPLETE') return { kind: 'sit' }
  const amplitude = penguinGuideScale(game.settings.distance, game.settings.sensitivity, game.settings.penguinMotion.deadZone)
  if (game.phase === 'example') {
    const frame = penguinExampleFrame(game.exampleProgress, game.returnExampleOnly)
    const direction = game.penguin.direction
    return { kind: 'shift', offset: frame.amount * directionSign(direction) * amplitude,
      direction: frame.returning ? direction === 'left' ? 'right' : 'left' : direction }
  }
  const guide = game.penguinGuidance
  const scale = game.settings.distance
  if (guide.direction === 'hold') return { kind: 'shift', offset: clamp((guide.x - .5) / scale, -1, 1) * amplitude, direction: 'hold' }
  const direction = guide.direction === 'left' ? 'left' : 'right'
  const sign = directionSign(direction)
  const to = clamp((guide.x - .5) / scale, -.9, .9)
  // Keep a small visible stroke in the actual correction direction, even just outside a goal.
  const from = clamp(sign > 0 ? Math.min(to - .18, (game.penguin.position - .5) / scale)
    : Math.max(to + .18, (game.penguin.position - .5) / scale), -1.18, 1.18)
  const amount = ease((progress - .12) / .72)
  return { kind: 'shift', offset: clamp((from + (to - from) * amount) * amplitude, -1, 1), direction }
}

export function penguinInstruction(game: GuidedTraining) {
  if (game.paused) return game.feedback
  if (game.lost) return '请大人帮忙调一下镜头。'
  if (game.phase === 'calibration') return '我们先坐好，身体在中间。'
  if (game.phase === 'example') {
    if (game.returnExampleOnly && game.exampleProgress < .08) return '拿到星星啦！'
    if (game.exampleReturning) return '看小企鹅把星星带回家。慢慢回到中间坐好。'
    const side = sideText(game.penguin.direction)
    return `看小企鹅向${side}去接星星。身体慢慢向${side}边靠一靠。`
  }
  if (game.penguin.phase === 'ROUND_COMPLETE') return '小企鹅到家啦！'
  const { direction, star } = game.penguinGuidance
  if (direction === 'hold') return star ? '在星星附近轻轻停一下。' : '到小窝了，轻轻停一下。'
  return star ? `身体轻轻向${direction === 'left' ? '左' : '右'}调整，靠近星星。` : '慢慢回到中间，送小企鹅回家！'
}
