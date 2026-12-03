import { walkingDirection } from '../catalog/walkingTracks'
import { interpretation, walkingTime } from '../catalog/metricInterpretation'
import { reviewTrialTiming } from '../videoAnalysis/reactionTiming'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PoseLandmarker } from '@mediapipe/tasks-vision'
import type { MetricResult } from '../../../types/motorAssessment'
import type { CaptureTaskId } from '../tasks/captureTasks'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { issueLabels, jointVisible, usableFrame } from '../videoAnalysis/videoQualityChecker'
import type { ReactionEvent, VideoEvents } from '../videoAnalysis/videoMeasurements'
import { videoTasks } from '../videoAnalysis/videoTasks'

const seconds = (time: number | null) => time === null ? '未标记' : time.toFixed(3) + ' 秒'

export default function VideoAnalysisResult({ url, task, analysis, events, edit, result, poor, changePoor, saved, save, custom, reviews, contacts }: {
  reviews?: number
  contacts?: readonly import('../catalog/gaitDetection').FootContact[]
  custom?: { name:string; help?:string; render:(time:number,current:boolean)=>import('react').ReactNode }
  url: string; task: CaptureTaskId; analysis: VideoAnalysis; events: VideoEvents
  edit: (events: VideoEvents, action: string) => void; result: MetricResult | null
  poor: boolean; changePoor: (value: boolean) => void; saved: boolean; save: () => void
}) {
  const [index, setIndex] = useState(0)
  const [skeleton, setSkeleton] = useState(true)
  const [shownTime, setShownTime] = useState<number | null>(null)
  const [needSync, setNeedSync] = useState(true)
  const [videoError, setVideoError] = useState(false)
  const player = useRef<HTMLVideoElement>(null)
  const sequence = analysis.frames
  const frame = sequence[index]
  const current = !videoError && !needSync && shownTime !== null && Math.abs(shownTime - frame.time) <= .001
  const movement=useMemo(()=>task==='walk_10m'?walkingDirection(sequence):null,[sequence,task])
  const guide = videoTasks[task]
  const [trialId, setTrialId] = useState<string>(events.trials[0]?.id ?? '')
  const trial = events.trials.find(item => item.id === trialId)
  const timing = task === 'seated_go_no_go' ? reviewTrialTiming(analysis, events.trials, poor) : []
  const marked = events.start !== null && events.end !== null ? sequence.filter(item =>
    item.time >= events.start! && item.time <= events.end!) : []

  useEffect(() => {
    const video = player.current
    if (!video || !video.requestVideoFrameCallback) return
    let callback = 0
    function observe(_tick: number, info: VideoFrameCallbackMetadata) {
      setShownTime(info.mediaTime)
      setNeedSync(false)
      let low = 0
      let high = sequence.length - 1
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (sequence[middle].time <= info.mediaTime + .0005) low = middle
        else high = middle - 1
      }
      setIndex(low)
      callback = video!.requestVideoFrameCallback(observe)
    }
    callback = video.requestVideoFrameCallback(observe)
    return () => video.cancelVideoFrameCallback(callback)
  }, [sequence])

  function seek(position: number) {
    const video = player.current
    const target = sequence[position]
    if (!video || !target) return
    video.pause()
    setIndex(position)
    if (shownTime !== null && Math.abs(shownTime - target.time) <= .001) return
    setNeedSync(true)
    video.currentTime = Math.max(0, target.time + Math.min(.001, (target.duration ?? .002) / 2))
  }

  function updateTrial(changes: Partial<ReactionEvent>, action: string) {
    if (!trial) return
    edit({ ...events, trials: events.trials.map(item => item.id === trial.id ? { ...item, ...changes } : item) }, action)
  }
  function addTrial(signal: ReactionEvent['signal']) {
    const id = '刺激-' + crypto.randomUUID().slice(0, 8)
    edit({ ...events, trials: [...events.trials, { id, signal, stimulus: frame.time, response: null, outcome: 'pending', confirmed: false }] }, '人工新增' + id)
    setTrialId(id)
  }

  return <section className="motor-video-panel">
    <h2>复核{custom?.name ?? guide.name}</h2>
    <p>{custom?.help??'选择清楚可见的事件帧，再确认本次测量。'}</p>
    {movement&&<p>躯干移动方向　{{left:'向左',right:'向右',toward:'朝镜头，请核对侧拍机位',away:'远离镜头，请核对侧拍机位',unknown:'未能自动确认，请复核过线画面'}[movement]}</p>}
    <div className="video-preview"  style={{ aspectRatio: analysis.metadata.width + '/' + analysis.metadata.height }}>
      <video ref={player} src={url} controls playsInline preload="auto" onSeeking={() => setNeedSync(true)} onError={() => setVideoError(true)} />
      {current && skeleton && <svg className="video-skeleton" aria-hidden="true" viewBox={`0 0 ${analysis.metadata.width} ${analysis.metadata.height}`}>
        {PoseLandmarker.POSE_CONNECTIONS.map(({ start, end }) => {
          const a = frame.points[start]
          const b = frame.points[end]
          return a && b && jointVisible(a) && jointVisible(b) && <line key={start + ':' + end}
            x1={a.x * analysis.metadata.width} y1={a.y * analysis.metadata.height}
            x2={b.x * analysis.metadata.width} y2={b.y * analysis.metadata.height} />
        })}
        {frame.points.map((point, i) => point && jointVisible(point) &&
          <circle key={i} cx={point.x * analysis.metadata.width} cy={point.y * analysis.metadata.height} r={analysis.metadata.width / 240} />)}
        {frame.torso && <circle className="video-torso" cx={frame.torso.x * analysis.metadata.width}
          cy={frame.torso.y * analysis.metadata.height} r={analysis.metadata.width / 125} />}
      </svg>}
      {current&&contacts?.filter(event=>event.sourceFrame===index+1).map(event=>
        <span className="gait-marker" data-side={event.side} key={event.eventId}
          style={{left:event.x*100+'%',top:event.y*100+'%'}}>{event.identity==='UNKNOWN'?'?':event.side==='left'?'左':'右'}</span>)}
    </div>
    {videoError && <p role="alert">无法播放原视频，不能确认事件。请转换后重新上传。</p>}
    <div className="video-timeline">
      <label><input type="checkbox" checked={skeleton} onChange={event => setSkeleton(event.target.checked)} />显示识别骨架</label>
      <p>当前帧 {index + 1} / {sequence.length} · 源时间 {seconds(frame.time)} · 总时长 {seconds(analysis.metadata.duration)}</p>
      <input aria-label="视频帧时间轴" type="range" min={0} max={sequence.length - 1} value={index} onChange={event => seek(Number(event.target.value))} />
      <div className="video-timeline-actions">
        <button disabled={index === 0} onClick={() => seek(index - 1)}>上一帧</button>
        <button disabled={index === sequence.length - 1} onClick={() => seek(index + 1)}>下一帧</button>
      </div>
      {!!contacts?.length&&<div className="video-timeline-actions">
        <button disabled={!contacts.some(e=>e.sourceFrame<index+1)} onClick={()=>seek(contacts.filter(e=>e.sourceFrame<index+1).at(-1)!.sourceFrame-1)}>上一事件</button>
        <button disabled={!contacts.some(e=>e.sourceFrame>index+1)} onClick={()=>seek(contacts.find(e=>e.sourceFrame>index+1)!.sourceFrame-1)}>下一事件</button>
        <button onClick={()=>seek(contacts[0].sourceFrame-1)}>首个事件</button>
        <button onClick={()=>seek(contacts.at(-1)!.sourceFrame-1)}>末个事件</button>
      </div>}
      {!current && !videoError && <small>等待播放器确认对应的视频帧。可以用时间轴重新定位。</small>}
    </div>
    {custom ? custom.render(frame.time,current) : result && <><fieldset disabled={saved || videoError} className="video-review">
      <legend>人工确认</legend>
      {task === 'seated_go_no_go' ? <>
        <p>请逐帧核对刺激出现与实际按下。手腕靠近按钮只是候选。</p>
        <button disabled={!current} onClick={() => addTrial('go')}>以当前帧新增绿灯</button>
        <button disabled={!current} onClick={() => addTrial('stop')}>以当前帧新增红灯</button>
        <ol>{events.trials.map((item, i) => <li key={item.id}>
          <button onClick={() => {
            setTrialId(item.id)
            seek(sequence.findIndex(sample => sample.time === item.stimulus))
          }}>{item.id} · {item.signal === 'go' ? '绿灯' : '红灯'} · {seconds(item.stimulus)}</button>
          {item.confirmed ? ' 已确认' : ' 待确认'}{item.response === null ? '' : ' · 响应 ' + seconds(item.response)}
          <span> · {timing[i].reason}</span>
          {timing[i].status === 'eligible' && timing[i].rangeMs && <small> · 源帧定位范围 {timing[i].rangeMs![0].toFixed(0)}–{timing[i].rangeMs![1].toFixed(0)} 毫秒</small>}
        </li>)}</ol>
        {trial && <div>
          <p>编辑 {trial.id}</p>
          <button disabled={!current} onClick={() => updateTrial({ stimulus: frame.time, confirmed: false }, '修正刺激帧')}>设为刺激起点</button>
          <button disabled={!current || frame.time <= trial.stimulus} onClick={() =>
            updateTrial({ response: frame.time, outcome: 'response', confirmed: false }, '修正响应帧')}>设为按下帧</button>
          <button onClick={() => updateTrial({ response: null, outcome: 'no_response', confirmed: false }, '标记无响应')}>无响应</button>
          <button onClick={() => updateTrial({ response: null, outcome: 'invalid', confirmed: false }, '标记无效试次')}>无效试次</button>
          <button disabled={trial.outcome === 'pending'} onClick={() => updateTrial({ confirmed: true }, '确认试次')}>确认该试次</button>
        </div>}
      </> : <>
        <p>{task === 'walk_10m' ? '躯干参考通过两条实测线的起点帧及终点帧' : '站稳及结束站立的帧'} · {seconds(events.start)} 至 {seconds(events.end)}</p>
        {marked.length > 0 && <p>所选区间关键点有效帧比例 {(100 * marked.filter(usableFrame).length / marked.length).toFixed(1)}%</p>}
        <button disabled={!current} onClick={() => edit({ ...events, start: frame.time }, '标记起点')}>标记动作开始</button>
        <button disabled={!current} onClick={() => edit({ ...events, end: frame.time }, '标记终点')}>标记动作结束</button>
      </>}
      <label className="video-confirm"><input type="checkbox" checked={poor} onChange={event => changePoor(event.target.checked)} />标记视频质量不足</label>
    </fieldset>
    <aside className="video-result measurement-card">
      <h3>{guide.name}</h3>
      {'value' in result && typeof result.value === 'number' ? <>
        <strong>{typeof result.value === 'number' && result.value.toFixed(2)} {guide.unit}</strong>
        <p>{task === 'seated_go_no_go' ? '视频估计值 · 已确认绿灯响应耗时中位数' :
          task === 'walk_10m' ? '实测 10 米 ÷ 两个确认事件的时间差' : '两个人工确认事件的源视频时间差'}</p>
         {task==='walk_10m'&&result.status==='valid'&&<p>实测距离 {result.supportingStats.verifiedDistanceM} m · 完成时间 {walkingTime(result.supportingStats.elapsedSeconds)} 秒 · 躯干过线源 PTS {events.start} → {events.end} 秒</p>}
        <p>本次读数描述{interpretation[guide.id].measure}。{interpretation[guide.id].boundary}</p>
        <p>人工复核 {reviews??0} 次</p>
        {task === 'seated_go_no_go' && <p>事件附近观测帧间隔 {result.supportingStats.observedStepMs.toFixed(1)} 毫秒。物理屏幕刺激起点精度待光学核验。</p>}
      </> : <p>{'reason' in result ? result.reason : '等待复核'}</p>}
      {task === 'walk_10m' && analysis.quality.intervals.some(i => i.issues.includes('far_foot')) &&
        <p>{issueLabels.far_foot}</p>}
      <p>本地视频 · 技术置信度 {result.confidence ?? '待确认'}</p>
      <button className="video-primary" disabled={saved} onClick={save}>{saved ? '已保存在本机' : '保存评估摘要'}</button>
    </aside></>}
    <details><summary>质量报告与时间戳</summary>
      <p>整段有效帧比例 {(100 * analysis.quality.coverage).toFixed(1)}% · {analysis.delegate} · {analysis.metadata.method}</p>
      <p>推理单帧平均 {(sequence.reduce((sum, item) => sum + item.completedAt - item.startedAt, 0) / sequence.length).toFixed(1)} 毫秒</p>
      <p>封装视频 {analysis.metadata.estimatedFrameRate?.toFixed(2) ?? '未知'} FPS · 实际所得 {analysis.quality.processedRate?.toFixed(2) ?? '未知'} FPS</p>
      <p>拍摄平面由操作员确认。测量时刻取自源视频帧。</p>
      <ul>{analysis.quality.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
      <ul>{analysis.quality.intervals.map((interval, i) =>
        <li key={i}>{seconds(interval.start)} 至 {seconds(interval.end)} · {interval.issues.map(issue => issueLabels[issue]).join(' ')}</li>)}</ul>
    </details>
  </section>
}
