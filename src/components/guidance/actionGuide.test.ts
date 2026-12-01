import { describe, expect, it } from 'vitest'
import { GuidedTraining, initialSettings } from '../../features/training/guidedTraining'
import { penguinAction, penguinExampleFrame, penguinInstruction } from './actionGuide'

describe('penguin visual guidance', () => {
  it('starts at home, collects the star, returns and celebrates at home', () => {
    expect(penguinExampleFrame(0)).toMatchObject({ amount: 0, collected: false, home: false })
    expect(penguinExampleFrame(.43)).toMatchObject({ amount: 1, collected: true, returning: false })
    expect(penguinExampleFrame(.75).amount).toBeGreaterThan(0)
    expect(penguinExampleFrame(.75).amount).toBeLessThan(1)
    expect(penguinExampleFrame(1)).toMatchObject({ amount: 0, returning: true, home: true })
    expect(penguinExampleFrame(0, true)).toMatchObject({ amount: 1, returning: true, collected: true })
  })

  it.each(['left', 'right'] as const)('shows movement only toward the configured %s target in the outward example', direction => {
    const game = new GuidedTraining('penguin-delivery', { ...initialSettings, direction })
    game.phase = 'example'
    game.exampleTime = initialSettings.exampleSeconds * 350
    expect(penguinAction(game)).toMatchObject({ kind: 'shift', direction })
    expect(penguinInstruction(game)).toContain(direction === 'left' ? '向左' : '向右')
    expect(game.cue).toBe('demo-' + direction)
  })

  it('uses actual correction direction after overshooting a right-hand star', () => {
    const game = new GuidedTraining('penguin-delivery', { ...initialSettings, direction: 'right' })
    game.phase = 'play'
    game.penguin = { ...game.penguin, phase: 'MOVE_TO_TARGET', position: .91 }
    const before = penguinAction(game, 0)
    const after = penguinAction(game, .5)
    const end = penguinAction(game, 1)
    expect(before).toMatchObject({ kind: 'shift', direction: 'left' })
    expect(before.kind === 'shift' && after.kind === 'shift' && after.offset < before.offset).toBe(true)
    expect(end.kind === 'shift' && after.kind === 'shift' && end.offset <= after.offset).toBe(true)
    expect(penguinInstruction(game)).toContain('向左调整')
    expect(game.cue).toBe('approach-star')
  })
})
