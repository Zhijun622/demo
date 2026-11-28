import { expect, it, vi } from 'vitest'
import { CuePlayback } from './cuePlayback'
import { GuidedTraining, initialSettings } from './guidedTraining'
import type { GameCue } from './gameCues'

class TestAudio extends EventTarget {
  currentTime = 0
  paused = true
  play = vi.fn(async () => { this.paused = false })
  pause() { this.paused = true }
  end() { this.paused = true; this.dispatchEvent(new Event('ended')) }
}

function fixture() {
  const clips: { cue: GameCue; audio: TestAudio }[] = []
  const player = new CuePlayback(cue => {
    const audio = new TestAudio()
    clips.push({ cue, audio })
    return audio as unknown as HTMLAudioElement
  })
  return { player, clips, audio: () => clips.at(-1)!.audio }
}

it.each([3.6, 5.4])('waits for each ended event in the %s-second penguin demonstration', async exampleSeconds => {
  const { player, clips, audio } = fixture()
  const game = new GuidedTraining('penguin-delivery', { ...initialSettings, exampleSeconds }, player.ready)
  let now = 0
  function advance(ms: number) {
    for (let count = 0; count < ms; count += 50) {
      player.sync(game.cue, game.paused, now)
      game.accept(game.simulatedPose({ x: 0.5, y: 0.5 }), now)
      now += 50
    }
  }

  advance(3000)
  await Promise.resolve()
  expect(game.phase).toBe('calibration')
  audio().end()
  advance(3500)
  expect(game.exampleProgress).toBe(0.5)
  expect(clips.map(clip => clip.cue)).toEqual(['calibrate', 'demo-right'])
  audio().end()
  advance(3500)
  expect(game.phase).toBe('example')
  expect(game.exampleProgress).toBe(1)
  expect(clips.map(clip => clip.cue)).toEqual(['calibrate', 'demo-right', 'demo-home'])
  audio().end()
  advance(50)
  expect(game.phase).toBe('play')
})

it('replays from zero, pauses and resumes in place, and ignores replaced clips and exit events', () => {
  const { player, audio, clips } = fixture()
  player.sync('demo-home', false, 0)
  const original = audio()
  original.currentTime = 1.25
  player.sync('rest', true, 10)
  expect(original.paused).toBe(true)
  expect(player.ready('demo-home')).toBe(false)
  player.sync('demo-home', false, 20000)
  expect(original.currentTime).toBe(1.25)
  expect(original.play).toHaveBeenCalledTimes(2)
  player.replay('demo-home', 21000)
  expect(original.paused).toBe(true)
  expect(audio().currentTime).toBe(0)
  original.end()
  expect(player.ready('demo-home')).toBe(false)
  player.sync('move-right', false, 22000)
  expect(clips).toHaveLength(2)
  const replay = audio()
  player.stop()
  expect(replay.paused).toBe(true)
  player.sync('demo-home', false, 23000)
  replay.end()
  expect(player.ready('demo-home')).toBe(false)
  audio().end()
  expect(player.ready('demo-home')).toBe(true)
})

it('holds the cue on decoder error or a stalled load until the user acknowledges it', () => {
  const { player, audio } = fixture()
  player.sync('calibrate', false, 0)
  audio().dispatchEvent(new Event('error'))
  expect(player.failedCue).toBe('calibrate')
  expect(player.ready('calibrate')).toBe(false)
  player.acknowledge()
  expect(player.ready('calibrate')).toBe(true)
  player.sync('demo-fruit', false, 1)
  player.sync('demo-fruit', false, 9001)
  expect(player.failedCue).toBe('demo-fruit')
  expect(player.ready('demo-fruit')).toBe(false)
})

it('requires acknowledgement when play is rejected and ignores a rejected play from a disposed clip', async () => {
  const { player, audio } = fixture()
  player.sync('calibrate', false, 0)
  player.sync('rest', true, 10)
  audio().play.mockRejectedValueOnce(new Error('Autoplay denied'))
  player.sync('calibrate', false, 20)
  await Promise.resolve()
  expect(player.failedCue).toBe('calibrate')
  player.stop()
  player.sync('demo-fruit', false, 30)
  expect(player.failedCue).toBeNull()
})
