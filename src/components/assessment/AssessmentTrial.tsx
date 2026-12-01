import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import CameraPanel from '../camera/CameraPanel'
import AssessmentActionGuide, { assessmentInstruction } from '../guidance/AssessmentActionGuide'
import type { AssessmentTask } from '../../features/assessment/assessmentTask'
import type { DataSource } from '../../types/training'
import type { Point2D, PoseLandmark } from '../../types/pose'
import { clamp } from '../../utils/math'

export const taskNames = { reach: '上肢目标触及测试', trunk: '坐位躯干侧向移动与回中' }
const center = { x: .5, y: .54 }
const styleAt = ({ x, y }: Point2D) => ({ left: x * 100 + '%', top: y * 100 + '%' })

export default function AssessmentTrial({ task, source, done }: { task: AssessmentTask; source: DataSource; done: () => void }) {
  const [started, setStarted] = useState(false)
  const [, publish] = useState('')
  const pointer = useRef<Point2D>(center)
  const demoMarker = useRef<HTMLSpanElement>(null)
  const path = useRef<HTMLSpanElement>(null)
  const [example, setExample] = useState(0)
  const runningExample = useRef(0)
  const exampleSerial = useRef(0)
  const demo = source === 'demo'
  const finished = task.finished
  const suspended = task.paused || task.demonstrating

  const paint = useCallback(() => {
    const cursor = started ? task.cursor : center
    if (demoMarker.current) Object.assign(demoMarker.current.style, styleAt(cursor))
    const target = task.target
    const line = path.current
    if (!line || !target) return
    const distance = Math.abs(target.x - cursor.x)
    line.hidden = distance <= task.radius
    line.style.left = Math.min(target.x, cursor.x) * 100 + '%'
    line.style.width = distance * 100 + '%'
    const arrow = target.x < cursor.x ? '←' : '→'
    if (line.textContent !== arrow) line.textContent = arrow
  }, [started, task])

  const lastSnapshot = useRef('')
  const sync = useCallback(() => {
    paint()
    const target = task.target
    const snapshot = JSON.stringify([task.ready, task.finished, task.index, task.hits, Math.floor(task.elapsedMs / 1000),
      assessmentInstruction(task, started), task.paused, task.demonstrating, target?.x, target?.y, task.radius])
    if (lastSnapshot.current === snapshot) return
    lastSnapshot.current = snapshot
    publish(snapshot)
  }, [paint, started, task])

  useLayoutEffect(paint)
  const accept = useCallback((points: PoseLandmark[], now: number) => {
    if (task.paused || task.demonstrating || task.finished) return
    task.accept(points, now)
    sync()
  }, [sync, task])

  useEffect(() => {
    if (!started || finished || suspended) return
    const timer = window.setInterval(() => {
      const now = performance.now()
      if (demo) accept(task.simulatedPose(pointer.current), now)
      else { task.checkStale(now); sync() }
    }, demo ? 50 : 100)
    return () => window.clearInterval(timer)
  }, [accept, demo, finished, started, suspended, sync, task])

  useEffect(() => {
    if (!started || finished) return
    const pauseHidden = () => {
      if (document.hidden && !task.paused) { task.togglePause(); sync() }
    }
    document.addEventListener('visibilitychange', pauseHidden)
    return () => document.removeEventListener('visibilitychange', pauseHidden)
  }, [finished, started, sync, task])

  const cancelExample = useCallback(() => {
    if (!runningExample.current) return
    runningExample.current = 0
    setExample(0)
    task.setDemonstrating(false)
  }, [task])
  useEffect(() => () => {
    runningExample.current = 0
    if (task.demonstrating) task.setDemonstrating(false)
  }, [task])
  const finishExample = useCallback(() => {
    if (!example || runningExample.current !== example) return
    cancelExample()
    sync()
  }, [cancelExample, example, sync])

  const target = task.target
  const setPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!demo) return
    const rect = event.currentTarget.getBoundingClientRect()
    pointer.current = { x: clamp((event.clientX - rect.left) / rect.width, 0, 1), y: clamp((event.clientY - rect.top) / rect.height, 0, 1) }
  }
  const movePointer = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = .025
    const shifts: Record<string, Point2D> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } }
    const shift = shifts[event.key]
    if (!demo || !shift) return
    event.preventDefault()
    pointer.current = { x: clamp(pointer.current.x + shift.x, 0, 1), y: clamp(pointer.current.y + shift.y, 0, 1) }
  }
  const watchExample = () => {
    if (!target) return
    if (started) task.setDemonstrating(true)
    runningExample.current = ++exampleSerial.current
    setExample(runningExample.current)
    sync()
  }

  if (finished) return <section aria-label="任务结果"><h2>{taskNames[task.task]}{task.timedOut ? '采集已结束' : '已完成'}</h2>
    {task.timedOut && <p>已达到采集时限，未回中的回合未计入成绩。</p>}
    <p>完成目标 {task.hits} / {task.totalTargets}{task.task === 'trunk' && ' · 回中 ' + task.returns + ' 次'}。</p>
    <button onClick={done}>{task.task === 'reach' ? '进入坐位侧移任务' : '查看本次结果'}</button>
  </section>

  return <div className="action-workspace">
    <section aria-label={taskNames[task.task]}>
      <h2>{taskNames[task.task]}</h2>
      <div className="action-guide-grid"><AssessmentActionGuide key={`${example}:${task.direction}:${task.returning}:${task.ready}:${!!target}`}
        task={task} started={started} playing={example > 0} finish={finishExample} />
      <div>
      {started && <p className="action-progress">任务 {task.index + 1} / {task.totalTargets} · 已完成 {task.hits} 次 · 有效用时 {Math.floor(task.elapsedMs / 1000)} 秒</p>}
      <div className="assessment-board" tabIndex={started && demo ? 0 : undefined} onPointerMove={setPointer} onKeyDown={movePointer} aria-label="评估动作与目标区域">
        {target && (task.ready || !started) && <span aria-hidden="true" className={'assessment-target action-target ' + (task.returning ? 'action-target-home' : '')}
          style={{ ...styleAt(target), width: task.radius * 200 + '%' }}>{task.task === 'reach' ? '🍎' : task.returning ? '🏠' : '🎈'}</span>}
        {target && task.task === 'trunk' && (task.ready || !started) &&
          <span ref={path} className="assessment-path" aria-hidden="true" />}
        <span ref={demoMarker} aria-hidden="true" className="assessment-marker" style={styleAt(center)} />
      </div>
      </div></div>
      {!started ? <>
        <div className="actions"><button onClick={watchExample}>播放示范</button><button onClick={() => {
          cancelExample()
          setStarted(true)
        }}>开始任务</button></div>
      </> : <>
        {demo && <p>模拟输入 · 在画布移动鼠标，或聚焦画布后使用方向键。</p>}
        <div className="actions">
          <button onClick={() => { task.togglePause(); sync() }}>{task.paused ? '继续任务' : '暂停休息'}</button>
          <button disabled={!target || !task.ready} onClick={watchExample}>重新观看动作示范</button>
        </div>
      </>}
    </section>
    {started && !demo && <CameraPanel gameId={task.gameId} side={task.plan.side} autoStart onPose={accept} />}
  </div>
}
