import type { GameCue } from './gameCues'

const stallTimeoutMs = 8000

/** Serialize spoken cues. A failed cue stays pending until acknowledged. */
export class CuePlayback {
  muted = false
  private clip: {
    cue: GameCue
    audio: HTMLAudioElement
    status: 'pending' | 'ended' | 'failed'
    paused: boolean
    attempt: number
    position: number
    lastProgress: number
    cleanup: () => void
  } | null = null

  constructor(private readonly createAudio: (cue: GameCue) => HTMLAudioElement) {}

  get failedCue() { return this.clip?.status === 'failed' ? this.clip.cue : null }

  ready = (cue: GameCue) => this.muted || (this.clip?.cue === cue && this.clip.status === 'ended')

  sync(cue: GameCue, paused: boolean, now: number) {
    if (this.muted) { this.stop(); return }
    const clip = this.clip
    if (paused) {
      if (clip?.status === 'pending' && !clip.paused) {
        clip.paused = true
        clip.attempt++
        clip.audio.pause()
      }
      return
    }
    if (!clip || (clip.status === 'ended' && clip.cue !== cue)) { this.start(cue, now); return }
    if (clip.status !== 'pending') return
    if (clip.paused) { this.play(clip, now); return }
    if (clip.audio.currentTime !== clip.position) {
      clip.position = clip.audio.currentTime
      clip.lastProgress = now
    } else if (now - clip.lastProgress >= stallTimeoutMs) {
      clip.status = 'failed'
      clip.audio.pause()
    }
  }

  replay(cue: GameCue, now: number) {
    if (!this.muted) this.start(cue, now)
  }

  acknowledge() {
    if (this.clip?.status === 'failed') this.clip.status = 'ended'
  }

  stop() {
    const clip = this.clip
    this.clip = null
    clip?.cleanup()
    clip?.audio.pause()
  }

  private start(cue: GameCue, now: number) {
    this.stop()
    const audio = this.createAudio(cue)
    const ended = () => {
      if (this.clip === clip && clip.status === 'pending') clip.status = 'ended'
    }
    const fail = () => {
      if (this.clip === clip && clip.status === 'pending') {
        clip.status = 'failed'
        audio.pause()
      }
    }
    const clip: NonNullable<CuePlayback['clip']> = {
      cue, audio, status: 'pending', paused: false, attempt: 0, position: 0, lastProgress: now,
      cleanup: () => {
        audio.removeEventListener('ended', ended)
        audio.removeEventListener('error', fail)
      },
    }
    this.clip = clip
    audio.addEventListener('ended', ended)
    audio.addEventListener('error', fail)
    this.play(clip, now)
  }

  private play(clip: NonNullable<CuePlayback['clip']>, now: number) {
    clip.paused = false
    clip.lastProgress = now
    const attempt = ++clip.attempt
    void clip.audio.play().catch(() => {
      if (this.clip === clip && clip.attempt === attempt && clip.status === 'pending') {
        clip.status = 'failed'
        clip.audio.pause()
      }
    })
  }
}
