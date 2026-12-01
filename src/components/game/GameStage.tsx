import type { MotorCycle } from '../../features/motorAssessment/catalog/assessmentCycle'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import CameraPanel from '../camera/CameraPanel'
import { PenguinActionGuide, PenguinTutorial } from '../guidance/PenguinActionGuide'
import { penguinGuideScale } from '../guidance/actionGuide'
import { GuidedTraining, initialSettings, type Settings } from '../../features/training/guidedTraining'
import { gameCues } from '../../features/training/gameCues'
import { CuePlayback } from '../../features/training/cuePlayback'
import { TrainingAttempt } from '../../features/training/trainingRecorder'
import { saveTrainingSession } from '../../services/storage/trainingStorage'
import { useDemoCase } from '../../hooks/useDemoCase'
import { maxFrameGapMs } from '../../games/displayFrame'
import { penguinTuning } from '../../games/penguinDelivery/penguinMotion'
import { drawGame } from './gameScene'
import type { DataSource, GameId, TrainingSession } from '../../types/training'

function Choice({ label, value, options, change }: { label: string; value: number; options: [number,string][]; change: (n: number) => void }) {
  return <label>{label} <select value={value} onChange={e => change(Number(e.target.value))}>
    {!options.some(([n]) => n === value) && <option value={value}>调试值 {value}</option>}
    {options.map(([n,title]) => <option key={n} value={n}>{title}</option>)}</select></label>
}

function PenguinTuningPanel({ settings, change }: { settings: Settings; change: <K extends keyof Settings>(key: K, value: Settings[K]) => void }) {
  const motion = settings.penguinMotion
  const sliders = [
    { label: '控制增益', value: settings.sensitivity, min: 1, max: 1.8, step: 0.01,
      set: (value: number) => change('sensitivity', value) },
    { label: '死区（肩宽比）', value: motion.deadZone, min: 0, max: 0.08, step: 0.005,
      set: (value: number) => change('penguinMotion', { ...motion, deadZone: value }) },
    { label: '平滑时间常数（ms）', value: motion.smoothingMs, min: 200, max: 700, step: 25,
      set: (value: number) => change('penguinMotion', { ...motion, smoothingMs: value }) },
    { label: '最大速度（640 基准 px/s）', value: motion.maxSpeed * 640, min: 12, max: 36, step: 1,
      set: (value: number) => change('penguinMotion', { ...motion, maxSpeed: value / 640 }) },
    { label: '最大加速度（640 基准 px/s²）', value: motion.maxAcceleration * 640, min: 15, max: 60, step: 1,
      set: (value: number) => change('penguinMotion', { ...motion, maxAcceleration: value / 640 }) },
    { label: '最大减速度（640 基准 px/s²）', value: motion.maxDeceleration * 640, min: 20, max: 90, step: 1,
      set: (value: number) => change('penguinMotion', { ...motion, maxDeceleration: value / 640 }) },
    { label: '目标保持时间（ms）', value: settings.penguinDwell, min: 300, max: 500, step: 25,
      set: (value: number) => change('penguinDwell', value) },
  ]
  return <details><summary>企鹅控制调参</summary><fieldset><legend>开发调试参数</legend>
    {sliders.map(({ label, value, min, max, step, set }) => <label key={label}>{label} <output>{value}</output>
      <input type="range" value={value} min={min} max={max} step={step} onChange={event => set(event.currentTarget.valueAsNumber)} />
    </label>)}
  </fieldset></details>
}

export default function GameStage({ gameId, assessment }: { gameId: GameId; assessment?: MotorCycle }) {
  const { data } = useDemoCase()
  const [source,setSource] = useState<DataSource>(assessment?.trainingSource ?? 'camera')
  const [settings,setSettings] = useState(initialSettings)
  const [active, setActive] = useState<{ game: GuidedTraining; attempt: TrainingAttempt } | null>(null)
  const game = active?.game
  const [result,setResult] = useState<TrainingSession | null>(null)
  const [saveMessage,setSaveMessage] = useState('')
  const [muted, setMuted] = useState(false)
  const [voice] = useState(() => new CuePlayback(cue => new Audio(import.meta.env.BASE_URL + 'audio/' + cue + '.wav')))
  const [,refresh] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointer = useRef({x:.5,y:.5})
  const lastInput = useRef(-Infinity)
  const rabbit = gameId === 'rabbit-fruit'
  const demo = source === 'demo'
  const sourceLabel = demo ? '模拟输入 · 演示模拟数据' : '真实摄像头采集'
  const feedback = game?.feedback ?? ''
  const change = <K extends keyof Settings>(key: K,value: Settings[K]) => setSettings(s => ({...s,[key]:value}))

  const save = useCallback((record: TrainingSession) => {
    try {
      saveTrainingSession(record)
      window.dispatchEvent(new Event('training-records-changed'))
      setSaveMessage('本次训练已保存到本地。')
    } catch { setSaveMessage('保存失败，请检查浏览器存储权限或空间后重试。') }
  }, [])
  const finish = useCallback(() => {
    if (!active) return
    const { game, attempt } = active
    const record = attempt.finish({ profileId:assessment?.profileId ?? data.profile.id, motorCycleId:assessment?.id, gameId, durationSeconds:Math.round(game.elapsed/1000),
      totalTargets:game.settings.rounds, completedTargets:game.recordedHits, metrics:game.metrics() })
    if (record === undefined) return
    voice.stop()
    if (!record) {
      setActive(null)
      setSaveMessage('没有检测到摄像头画面，本次训练未保存。请检查摄像头后重新开始。')
      return
    }
    setResult(record)
    save(record)
  }, [active,gameId,data.profile.id,assessment,save,voice])

  useEffect(() => () => voice.stop(), [voice])

  useEffect(() => {
    if (!active || result) return
    const { game: session, attempt } = active
    let id = 0, lastSimulation = -Infinity, lastPaint = -Infinity, lastHud = ''
    function draw(now: number) {
      if (attempt.ended) return
      voice.sync(session.cue, session.paused, now)
      if (demo && now-lastSimulation >= 50) {
        session.accept(session.simulatedPose(pointer.current),now)
        lastSimulation = now
      } else if (!demo && Number.isFinite(lastInput.current) && now-lastInput.current > maxFrameGapMs) session.unavailable()
      session.advanceReward(now)
      if (now-lastPaint >= 32) {
        const context = canvas.current?.getContext('2d')
        if (context) drawGame(context,session,demo)
        lastPaint=now
      }
      if (session.phase === 'complete') { finish(); return }
      const hud=[session.feedback,voice.failedCue,session.hits,session.rounds,Math.floor(session.elapsed/1000),
        canvas.current?.closest('.game-area')?.querySelector('details[open]') ? session.debug : ''].join('|')
      if (hud!==lastHud) { refresh(n=>n+1); lastHud=hud }
      id=requestAnimationFrame(draw)
    }
    id=requestAnimationFrame(draw)
    const hide=()=>{ if (document.hidden) { session.pause(); voice.sync(session.cue, true, performance.now()) } }
    document.addEventListener('visibilitychange',hide)
    return ()=>{ cancelAnimationFrame(id); document.removeEventListener('visibilitychange',hide) }
  },[active,result,demo,finish,voice])

  function start() {
    lastInput.current=-Infinity
    pointer.current={x:.5,y:.5}
    setSaveMessage('')
    const session = new GuidedTraining(gameId, settings, voice.ready)
    voice.sync(session.cue, false, performance.now())
    setActive({ game: session, attempt: new TrainingAttempt(source) })
  }
  if (result) {
    const m=result.metrics
    return <section aria-label="训练总结"><h2>本次训练总结</h2><p className="notice">{sourceLabel} · 虚构档案 {assessment?.profileId ?? data.profile.name}</p>
      <dl><dt>有效训练时长</dt><dd>{result.durationSeconds} 秒</dd><dt>{rabbit?'采到的水果':'收集的星星'}</dt><dd>{result.completedTargets} / {result.totalTargets}</dd>
      <dt>目标完成率</dt><dd>{Math.round(result.successRate*100)}%</dd><dt>得分</dt><dd>{result.score}</dd>
      {rabbit ? <><dt>训练侧</dt><dd>{m.selectedArm==='left'?'左手':'右手'}</dd><dt>平均触及距离比</dt><dd>{m.averageReachRatio?.toFixed(2)??'暂无有效样本'}</dd></> :
        <><dt>训练方向</dt><dd>{m.movementDirection==='both'?'双侧':m.movementDirection==='left'?'仅左':'仅右'}</dd>
        <dt>送回窝里的星星</dt><dd>{m.returnedToCenterCount} / {result.totalTargets}</dd>
        <dt>平均 / 最大躯干中心位移比</dt><dd>{m.averageShiftRatio?.toFixed(2)??'暂无有效样本'} / {m.maxShiftRatio?.toFixed(2)??'暂无有效样本'}</dd></>}
      <dt>暂停 / 识别中断</dt><dd>{m.pauseCount} / {m.interruptionCount} 次</dd></dl>
      <p role="status">{saveMessage}</p><p>以上为本 App 的任务表现统计，不代表临床疗效。</p><div className="actions">
      {saveMessage.startsWith('保存失败') && <button onClick={()=>save(result)}>重试保存</button>}
      <button onClick={()=>{setActive(null);setResult(null);setSaveMessage('')}}>再次训练</button><Link to="/training">查看训练记录</Link>{assessment&&<Link to={'/assessment?profile='+encodeURIComponent(assessment.profileId)+'&cycle='+encodeURIComponent(assessment.id)}>返回同周期评估</Link>}</div></section>
  }
  const previewDirection = settings.direction === 'left' ? 'left' : 'right'
  const previewAmplitude = penguinGuideScale(settings.distance, settings.sensitivity, settings.penguinMotion.deadZone)
  const gameCanvas = <canvas ref={canvas} width={640} height={480} aria-label={rabbit ? feedback : '小企鹅游戏画面'} tabIndex={demo?0:-1}
    onPointerMove={e=>{if(demo){const r=e.currentTarget.getBoundingClientRect();pointer.current={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}}}}
    onKeyDown={e=>{if(!demo || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault()
      const p=pointer.current; p.x=Math.max(0,Math.min(1,p.x+(e.key==='ArrowLeft'?-.025:e.key==='ArrowRight'?.025:0)))
      p.y=Math.max(0,Math.min(1,p.y+(e.key==='ArrowUp'?-.025:e.key==='ArrowDown'?.025:0)))}}/>
  return <>{!game && <><p>请由专业人员确定坐姿、支撑方式和舒适动作范围。</p>
    {!rabbit && <PenguinTutorial key={previewDirection + settings.exampleSeconds + settings.distance + previewAmplitude}
      direction={previewDirection} duration={settings.exampleSeconds} distance={settings.distance} amplitude={previewAmplitude} />}
    <fieldset><legend>训练设置</legend>
    <label>输入模式 <select disabled={!!assessment} value={source} onChange={e=>setSource(e.target.value as DataSource)}><option value="camera">真实摄像头</option><option value="demo">模拟输入</option></select></label>
    <Choice label="回合数" value={settings.rounds} options={[[1,'1 回合'],[3,'3 回合'],[5,'5 回合']]} change={n=>change('rounds',n)}/>
    <Choice label="示范速度" value={settings.exampleSeconds} options={[[3.6,'标准'],[5.4,'慢速']]} change={n=>change('exampleSeconds',n)}/>
    {rabbit ? <Choice label="目标保持" value={settings.dwell} options={[[250,'短暂 · 0.25 秒'],[350,'0.35 秒'],[600,'0.6 秒']]} change={n=>change('dwell',n)}/>
      : <Choice label="目标保持" value={settings.penguinDwell} options={[[300,'0.3 秒'],[450,'0.45 秒'],[500,'0.5 秒']]} change={n=>change('penguinDwell',n)}/>}
    {rabbit ? <><label>训练侧 <select value={settings.side} onChange={e=>change('side',e.target.value as Settings['side'])}><option value="left">左手</option><option value="right">右手</option></select></label>
      <Choice label="单侧触及范围" value={settings.extent} options={[[.3,'小幅'],[.55,'中幅'],[.8,'较宽']]} change={n=>change('extent',n)}/>
      <Choice label="水果大小" value={settings.radius} options={[[.08,'标准'],[.11,'大']]} change={n=>change('radius',n)}/></> :
      <><label>训练方向 <select value={settings.direction} onChange={e=>change('direction',e.target.value as Settings['direction'])}><option value="left">仅左</option><option value="right">仅右</option><option value="both">双侧</option></select></label>
      <Choice label="目标距离" value={settings.distance} options={[[penguinTuning.nearDistance,'近'],[penguinTuning.mediumDistance,'中']]} change={n=>change('distance',n)}/>
      <Choice label="移动灵敏度" value={settings.sensitivity} options={[[penguinTuning.lowGain,'低'],[penguinTuning.gain,'标准'],[penguinTuning.highGain,'高']]} change={n=>change('sensitivity',n)}/></>}
    </fieldset>{import.meta.env.DEV && !rabbit && <PenguinTuningPanel settings={settings} change={change}/>}</>}
    {!game && saveMessage && <p role="status">{saveMessage}</p>}
    <p className="notice">{demo ? sourceLabel + ' · 非真实患儿数据' : '摄像头模式 · 画面仅在本机处理'}</p>
    {!game ? <button onClick={start}>开始训练</button> : <div className={!rabbit ? 'action-workspace' : demo ? 'training-grid training-grid-demo' : 'training-grid'}><section className="game-area">
      <div className="game-hud">
        <strong>已完成 {game.rounds} / {settings.rounds} 回合</strong>
        <span>得分 {game.hits} · 有效用时 {Math.floor(game.elapsed/1000)} 秒</span>
        <div className="actions">
          <button onClick={() => {
            if (game.paused) game.resume()
            else game.pause()
            voice.sync(game.cue, game.paused, performance.now())
            refresh(n => n + 1)
          }}>{game.paused ? '继续训练' : '暂停休息'}</button>
          <button onClick={finish}>结束训练</button>
        </div>
      </div>
      {rabbit ? gameCanvas : <div className="action-guide-grid"><PenguinActionGuide game={game} />{gameCanvas}</div>}
      {rabbit && <p className="game-instruction" role="status"><strong>{feedback}</strong></p>}
      <div className="actions">
      <button disabled={!game.canRepeat} onClick={()=>{game.repeat();voice.replay(game.cue, performance.now())}}>重复示范</button>
      <button disabled={muted || game.paused} onClick={()=>voice.replay(voice.failedCue ?? game.cue, performance.now())}>重听提示</button>
      <button aria-pressed={muted} onClick={()=>{
        voice.muted = !muted
        voice.sync(game.cue, game.paused, performance.now())
        setMuted(voice.muted)
      }}>静音</button></div>
      {!muted && voice.failedCue && <div role="status">
        <p>语音未能播放。请先阅读提示：{gameCues[voice.failedCue]}</p>
        <button disabled={game.paused} onClick={()=>{voice.acknowledge();refresh(n=>n+1)}}>已阅读，继续训练</button>
      </div>}
      {demo && <p>模拟操作：移动鼠标，或聚焦画布后按方向键。</p>}
      {!demo && game.lost && <p>摄像头无法恢复时，可结束训练，再选择模拟输入。</p>}
      {import.meta.env.DEV && !rabbit && <details><summary>查看动作调试数值</summary>
        <p>原始位移比 / 死区后位移比 / 增益 / 目标位置 / 平滑位置 / 显示位置 / 速度 / 最高速度 / 距星星距离（画布宽度基准）</p>
        <output>{game.debug || '等待有效动作样本'}</output>
        <p>{game.phase} · {game.penguin.phase} · {game.paused ? 'PAUSED' : game.lost ? 'POSE_UNAVAILABLE' : game.penguin.status} · 引导 {game.penguinGuidance.direction}</p>
      </details>}
    </section>{!demo && <CameraPanel gameId={gameId} side={settings.side} autoStart onVideoFrame={active?.attempt.receiveVideoFrame} onPose={(points,time)=>{
      if (!active || active.attempt.ended) return
      lastInput.current=time;game.accept(points,time)
    }}/>}</div>}
  </>
}
