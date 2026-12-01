import { useEffect, useState } from 'react'
import type { GuidedTraining } from '../../features/training/guidedTraining'
import ActionGuideCharacter, { useGuidePlayback } from './ActionGuideCharacter'
import { directionSign, penguinAction, penguinExampleFrame, penguinInstruction, sideText, type Direction } from './actionGuide'

export function PenguinActionGuide({ game }: { game: GuidedTraining }) {
  const [progress, setProgress] = useState(0)
  const teaching = game.phase === 'example'
  const guide = game.penguinGuidance
  const moving = !game.paused && !game.lost && (teaching ||
    (game.phase === 'play' && game.penguin.phase !== 'ROUND_COMPLETE' && guide.direction !== 'hold'))
  const step = teaching ? 'example' : `${guide.star}:${guide.direction}`
  useEffect(() => {
    if (!moving) return
    setProgress(0)
    let id = 0
    let previous = 0
    let elapsed = 0
    const draw = (now: number) => {
      if (game.paused || game.lost || game.phase === 'complete') return
      if (now - previous >= 32) {
        if (previous) elapsed += Math.min(65, now - previous)
        previous = now
        setProgress(Math.min(1, elapsed / 2200))
      }
      if (teaching || elapsed < 2200) id = requestAnimationFrame(draw)
    }
    id = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(id)
  }, [game, moving, step, teaching])
  return <div className="action-guide" aria-label="儿童动作示范" data-guide-phase={game.phase}>
    <ActionGuideCharacter action={penguinAction(game, progress)} />
    <p className="action-guide-instruction game-instruction" role="status">{penguinInstruction(game)}</p>
  </div>
}

function PreviewClip({ direction, duration, distance, amplitude, playing, finish }: {
  direction: Direction; duration: number; distance: number; amplitude: number; playing: boolean; finish: () => void
}) {
  const progress = useGuidePlayback(duration * 1000, playing, finish)
  const frame = penguinExampleFrame(progress)
  const sign = directionSign(direction)
  const x = 160 + sign * frame.amount * distance * 320
  const instruction = frame.home ? '小企鹅到家啦！' : !playing ? '用身体帮小企鹅拿星星。'
    : frame.returning ? '慢慢回到中间，送小企鹅回家。'
    : frame.collected ? '拿到星星啦！'
    : progress < .10 ? '我们先坐好，身体在中间。' : `身体慢慢向${sideText(direction)}边靠一靠。`
  return <div className="action-guide-grid" aria-label="企鹅完整教学" data-preview-progress={progress.toFixed(3)}>
    <div className="action-guide">
      <ActionGuideCharacter action={playing ? { kind: 'shift', offset: sign * frame.amount * amplitude,
        direction: frame.returning ? (direction === 'left' ? 'right' : 'left') : direction } : { kind: 'sit' }} />
      <p className="action-guide-instruction" role="status">{instruction}</p>
    </div>
    <svg className="action-preview-scene" viewBox="0 0 320 232" aria-hidden="true">
      <rect width="320" height="232" rx="18" fill="#e0f1f5" />
      <path d="M0 180Q100 152 205 173T320 174v58H0" fill="#f7fcfb" />
      <path d="M126 164a34 39 0 0 1 68 0Z" fill="#c0e7f1" stroke="#548ba0" strokeWidth="3" />
      <path d="M148 164a12 23 0 0 1 24 0Z" fill="#34576d" />
      {!frame.collected && <text x={160 + sign * distance * 320} y="106" textAnchor="middle" fontSize="38">⭐</text>}
      <text x={x} y="166" textAnchor="middle" fontSize="55">🐧</text>
      {frame.collected && !frame.home && <text x={x} y="126" textAnchor="middle" fontSize="25">⭐</text>}
      {frame.home && <text x="160" y="90" textAnchor="middle" fontSize="32">✨</text>}
    </svg>
  </div>
}

export function PenguinTutorial({ direction, duration, distance, amplitude }: { direction: Direction; duration: number; distance: number; amplitude: number }) {
  const [playing, setPlaying] = useState(false)
  const [serial, setSerial] = useState(0)
  const [finished, setFinished] = useState(false)
  return <div className="penguin-tutorial">
    <PreviewClip key={serial} direction={direction} duration={duration} distance={distance} amplitude={amplitude} playing={playing && !finished}
      finish={() => setFinished(true)} />
    <button onClick={() => { setSerial(serial + 1); setFinished(false); setPlaying(true) }}>观看完整示范</button>
  </div>
}
