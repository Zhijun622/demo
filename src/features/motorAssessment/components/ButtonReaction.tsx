import { useEffect, useRef, useState } from 'react'
import { ButtonTrial, maxPresentationWindowMs, responseWindowMs, type ButtonTrialResult, type ReactionCue } from '../tasks/taskTiming'

const cues: readonly ReactionCue[] = ['go', 'stop', 'go', 'stop', 'go']
const intervals = [850, 650, 1050, 760, 960]

export default function ButtonReaction({ origin, onDone, onProgress }: {
  origin: number
  onDone: (trials: readonly ButtonTrialResult[]) => void
  onProgress: (trials: readonly ButtonTrialResult[]) => void
}) {
  const [index, setIndex] = useState(0)
  const [cue, setCue] = useState<ReactionCue | null>(null)
  const [armed, setArmed] = useState(false)
  const light = useRef<HTMLDivElement>(null)
  const trial = useRef<ButtonTrial | null>(null)
  const results = useRef<ButtonTrialResult[]>([])
  const timer = useRef<number>(0)
  const callbacks = useRef({ onDone, onProgress })
  callbacks.current = { onDone, onProgress }
  const responseButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    responseButton.current?.scrollIntoView({ block: 'center' })
    responseButton.current?.focus({ preventScroll: true })
  }, [])

  function proceed(result: ButtonTrialResult | null) {
    if (!result) return
    window.clearTimeout(timer.current)
    results.current = [...results.current, result]
    callbacks.current.onProgress(results.current)
    setArmed(false)
    setCue(null)
    if (results.current.length === cues.length) callbacks.current.onDone(results.current)
    else setIndex(results.current.length)
  }
  const advance = useRef(proceed)
  advance.current = proceed

  useEffect(() => {
    const next = new ButtonTrial('button-' + (index + 1), cues[index])
    trial.current = next
    timer.current = window.setTimeout(() => setCue(cues[index]), intervals[index])
    return () => window.clearTimeout(timer.current)
  }, [index])

  useEffect(() => {
    if (!cue) return
    let second = 0
    const first = requestAnimationFrame(beforePaint => {
      second = requestAnimationFrame(afterPaint => {
        const target = light.current
        const rect = target?.getBoundingClientRect()
        const visible = !!rect?.width && !!rect.height && document.visibilityState === 'visible' &&
          target?.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
        if (!visible || !trial.current?.present(beforePaint - origin, afterPaint - beforePaint)) {
          advance.current(trial.current?.timeout() ?? null)
          return
        }
        if (afterPaint - beforePaint > maxPresentationWindowMs) {
          advance.current(trial.current.invalidateTiming())
          return
        }
        setArmed(true)
        timer.current = window.setTimeout(() => advance.current(trial.current?.timeout() ?? null), responseWindowMs)
      })
    })
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second) }
  }, [cue, origin])

  return <div className="motor-reaction">
    <p>第 {index + 1} / {cues.length} 次</p>
    <div ref={light} className={'motor-light ' + (cue ?? 'wait')}>
      {cue === 'go' ? '▶ 按一下' : cue === 'stop' ? '■ 等一等' : '准备'}
    </div>
    <button ref={responseButton} className="motor-response" aria-disabled={!armed}
      onClick={event => {
        if (!armed) return
        proceed(trial.current?.respond(event.timeStamp - origin) ?? null)
      }}>响应按钮</button>
    <p>绿灯按一次。红灯等一等。</p>
  </div>
}
