import { describe, expect, it } from 'vitest'
import { GuidedTraining, initialSettings } from './guidedTraining'
import type { Point2D } from '../../types/pose'

function driver(game: GuidedTraining) {
  let time=0
  return (ms: number, pointer: Point2D={x:.5,y:.5})=>{
    for (let i=0;i<ms;i+=50) {
      game.accept(game.simulatedPose(pointer),time)
      game.advanceReward(time)
      time+=50
    }
  }
}
describe('guided game sessions',()=>{
  it('keeps an earned fruit hit while its cue plays, even after the hand moves away', () => {
    let holdCueEnded = false
    const game = new GuidedTraining('rabbit-fruit', { ...initialSettings, rounds: 1 },
      cue => cue !== 'hold-fruit' || holdCueEnded)
    const advance = driver(game)
    advance(6000)
    advance(500, game.rabbit.target)
    expect(game.hits).toBe(0)
    expect(game.recordedHits).toBe(1)
    advance(1000, { x: 0.1, y: 0.1 })
    expect(game.hits).toBe(0)
    holdCueEnded = true
    advance(50, { x: 0.1, y: 0.1 })
    expect(game.hits).toBe(1)
    expect(game.rabbit.phase).toBe('REWARD')
  })

  it('slows the demonstration and gives a separate return cue without awarding a round', () => {
    const game = new GuidedTraining('penguin-delivery', { ...initialSettings, exampleSeconds: 5.4 })
    const advance = driver(game)
    advance(5900)
    expect(game.phase).toBe('example')
    advance(1700)
    expect(game.phase).toBe('play')
    advance(9400, { x: game.goalX, y: 0.5 })
    expect(game.returnExampleOnly).toBe(true)
    expect(game).toMatchObject({ hits: 1, rounds: 0 })
    const elapsed = game.elapsed
    advance(1400)
    expect(game).toMatchObject({ phase: 'example', elapsed, hits: 1, rounds: 0 })
    advance(17000)
    expect(game.rounds).toBe(1)
  })

  it('calibrates, demonstrates without scoring, breaks dwell on loss and finishes after the fruit reward',()=>{
    const g=new GuidedTraining('rabbit-fruit',{...initialSettings, rounds:1})
    const advance=driver(g)
    advance(2100)
    expect(g.phase).toBe('example')
    advance(1500,g.rabbit.target)
    expect(g.hits).toBe(0)
    g.repeat()
    advance(3700)
    expect(g.phase).toBe('play')
    advance(200,g.rabbit.target)
    g.unavailable()
    g.unavailable()
    advance(200,g.rabbit.target)
    expect(g.hits).toBe(0)
    g.pause()
    const elapsed=g.elapsed
    advance(2000,g.rabbit.target)
    expect(g.elapsed).toBe(elapsed)
    g.resume()
    advance(500,g.rabbit.target)
    expect(g.hits).toBe(1)
    expect(g.phase).toBe('play')
    g.unavailable()
    const activeTime=g.elapsed
    g.advanceReward(20000)
    g.advanceReward(21000)
    expect(g.elapsed).toBe(activeTime)
    expect(g.phase).toBe('complete')
    expect(g.metrics()).toMatchObject({pauseCount:1,interruptionCount:1,selectedArm:'left'})
  })
  it.each(['left','right'] as const)('requires return on both consecutive %s rounds',direction=>{
    const g=new GuidedTraining('penguin-delivery',{...initialSettings,direction,rounds:2})
    const advance=driver(g)
    advance(6000)
    for(let round=1;round<=2;round++){
      advance(9600,{x:g.goalX,y:.5})
      expect(g.hits).toBe(round)
      expect(g.rounds).toBe(round-1)
      g.repeat()
      advance(3800,{x:g.goalX,y:.5})
      expect(g.rounds).toBe(round-1)
      advance(14000)
      expect(g.rounds).toBe(round)
      expect(g.penguin.direction).toBe(direction)
    }
    advance(1000)
    expect(g.phase).toBe('complete')
    expect(g.metrics()).toMatchObject({returnedToCenterCount:2,movementDirection:direction})
  })
})
