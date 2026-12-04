import { isAutoGait, gaitProtocol } from '../catalog/gaitDetection'
import { videoCollection, groupFor, slotKey, currentVideoRow, type VideoGroup } from '../catalog/videoCollection'
import { useVideoCollection, readVideoSlots } from './useVideoCollection'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useTrainingRecords } from '../../../hooks/useTrainingRecords'
import { useAppBack } from '../../../components/layout/BackButton'
import { canRecord, cycleProtocol, cycleTraining, phaseReady, readMotorCycles, saveMotorCycle } from '../catalog/assessmentCycle'
import {catalog,demoOnly,formatReading,type Id} from '../catalog/demoScoringProfile'
import {MetricDetail,Portfolio,videoRows} from './Portfolio'
import ExtendedVideo from './ExtendedVideo'
import {entries,type Entry,type Phase} from '../catalog/reportRecords'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BodySide } from '../../../types/motorAssessment'
import { readCaptures, presetExample } from '../storage/captureStorage'
import { getMotorTaskEligibility } from '../taskAdaptation'
import { demoProfiles, profileLabel, type CaptureTaskId } from '../tasks/captureTasks'
import { emptyEvents, measureVideo, reactionCandidates, type VideoEvents } from '../videoAnalysis/videoMeasurements'
import { analyzeVideo, type AnalysisProgress, type VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import { reviewTrialTiming } from '../videoAnalysis/reactionTiming'
import { qualityOf, type AnalysisSetup } from '../videoAnalysis/videoQualityChecker'
import { readVideoRecords, saveVideoRecord, videoProtocol, type ReviewAction, type VideoRecord } from '../videoAnalysis/videoRecords'
import { videoTasks } from '../videoAnalysis/videoTasks'
import FilmingGuide from './FilmingGuide'
import VideoAnalysisResult from './VideoAnalysisResult'
import VideoUploadPanel from './VideoUploadPanel'
import './motorAssessment.css'

type Screen = 'list' | 'guide' | 'upload' | 'review' | 'history'
const initialSetup: AnalysisSetup = { task: 'walk_10m', nearSide: 'left', hand: 'right', lightPoint: null, buttonPoint: null }
const videoLifecycle = '视频只在当前页面本地处理，原始视频不会自动上传。历史记录仅保留评估摘要。刷新或关闭页面后，重新分析需要重新选择视频。'
const openTasks = new Set(['M01', 'M13', 'M20'])
const qualityLabels = {
  ready: '可以分析', limited: '可以分析，但部分指标不支持',
  retake: '视频质量不足，建议重新拍摄', undecodable: '视频无法解码',
}

function readChoice(key:string,fallback:string){try{return localStorage.getItem('rehab_motor_ui:'+key)??fallback}catch{return fallback}}
export default function MotorAssessmentPage() {
  const [query,setQuery] = useSearchParams()
  const appBack = useAppBack('/')
  const {sessions} = useTrainingRecords()
  const [cycleTick,refreshCycles] = useState(0)
  const [trainingSource,setTrainingSource] = useState<'camera'|'demo'>('camera')
  const [planned,setPlanned] = useState<Id[]>([])
  const [screen,setScreen]=useState<Screen>('list')
  const [mode,setMode]=useState<'video'|'report'|'demo'>(()=>{if(query.get('view')==='report')return 'report';try {return localStorage.getItem('rehab_motor_demo_open')==='yes'?'demo':readChoice('mode','video')==='report'?'report':'video'}catch{return 'video'}})
  const [selected,select]=useState<Id|null>(null)
  const [extra,setExtra]=useState(false)
  const [cycleChoice,setCycleChoice]=useState(()=>query.get('cycle')??readChoice('cycle',''))
  const card=catalog.find(c=>c.id===selected)
  function navigate(next:typeof mode){if(query.has('view')){const nextQuery=new URLSearchParams(query);nextQuery.delete('view');setQuery(nextQuery,{replace:true})}clearVideo();select(null);setExtra(false);setScreen('list');setMode(next)
    try{localStorage.setItem('rehab_motor_demo_open',next==='demo'?'yes':'no')}catch{/* storage unavailable */}}
  const [profileIndex, setProfileIndex] = useState(()=>{const match=demoProfiles.findIndex(p=>p.profileId===query.get('profile'));return match>=0?match:Math.min(demoProfiles.length-1, Math.max(0,Number(readChoice('profile','0'))||0))})
  const [setup, setSetup] = useState<AnalysisSetup>(initialSetup)
  const [notice, setNotice] = useState('')
  const [permission, setPermission] = useState(false)
  const [endReason,setEndReason]=useState<Exclude<VideoRecord['endReason'],'安全中止'>>()
  const [stance,setStance]=useState('按审核脚位')
  const [conditions, setConditions] = useState(false)
  const [progress, setProgress] = useState<AnalysisProgress | null>(null)
  const [check, setCheck] = useState<VideoAnalysis['quality'] | null>(null)
  const [analysis, setAnalysis] = useState<VideoAnalysis | null>(null)
  const [events, setEvents] = useState<VideoEvents>(emptyEvents)
  const [candidates, setCandidates] = useState<VideoEvents['trials']>([])
  const [reviewActions, setReviewActions] = useState<ReviewAction[]>([])
  const [poor, setPoor] = useState(false)
  const [saved, setSaved] = useState(false)
  const [sessionId, setSessionId] = useState('')
  const partial = useRef<(() => VideoAnalysis) | null>(null)
  const [stopReason, setStopReason] = useState('')
  const [stopped, setStopped] = useState<VideoRecord | null>(null)
  const operation = useRef<AbortController | null>(null)
  const savedRecord = useRef<VideoRecord | null>(null)
  const { task } = setup
  const guide = videoTasks[task]
  const profile = demoProfiles[profileIndex]
  const cycles = useMemo(() => {
    try { return readMotorCycles(profile.profileId) } catch { return [] }
  }, [profile.profileId, cycleTick])
  const activeCycle = cycles.find(item => item.id === cycleChoice) ?? cycles[0]
  const cycle = activeCycle?.id ?? ''
  const phase: Phase = activeCycle?.preClosedAt ? '后测' : '前测'
  useEffect(()=>{
    try {
      for(const [key,value] of Object.entries({profile:profileIndex,cycle,mode})) localStorage.setItem('rehab_motor_ui:'+key,String(value))
    }catch{/* read-only browser */}
  },[profileIndex,cycle,mode])
  useEffect(()=>{const sync=()=>refreshCycles(n=>n+1);window.addEventListener('storage',sync);return ()=>window.removeEventListener('storage',sync)},[])
  useEffect(()=>{if(query.get('view')==='report')setMode('report')},[query])
  const eligibility = getMotorTaskEligibility(profile, task)
  const collection = useVideoCollection()
  const group = groupFor(card?.id ?? guide.id)
  const keyFor = (entry:VideoGroup) => slotKey(cycle||profile.profileId,phase,entry.id)
  const video = collection.files[keyFor(group)] ?? null
  const loading = collection.pending[keyFor(group)]
  const [collectionConsent,setCollectionConsent] = useState(false)
  const cycleRows = useMemo(() => {
    try { return cycle ? videoRows(profile.profileId,cycle).filter(row=>currentVideoRow(row,cycle,collection.latest)) : [] } catch { return [] }
  }, [profile.profileId, cycle,cycleTick,selected,screen,mode,collection.latest])
  const approved = catalog.filter(c=>!demoOnly[c.id]&&getMotorTaskEligibility(profile,c.task).status==='eligible')
  const training = activeCycle ? cycleTraining(activeCycle,sessions) : []
  const allowed = (id:Id) => canRecord(activeCycle,id,phase,sessions)
  function checkPair(id:Id,conditions:string) {
    const live = readMotorCycles(profile.profileId).find(item=>item.id===cycle)
    if(!canRecord(live,id,phase,sessions))throw new Error('请返回周期核对当前阶段。')
    if(phase==='后测'){
      const baseline=videoRows(profile.profileId,cycle).find(row=>row.metric===id&&row.phase==='前测')
      if(isAutoGait(id)&&baseline&&!baseline.conditions?.includes(gaitProtocol))
        throw new Error('此前步态前测使用不同版本的事件协议。请保留原记录，归档该周期后用自动事件协议重新前测。')
      if(baseline?.conditions!==conditions)
        throw new Error('本次采集条件与前测不同。请核对脚位、近镜侧、方向及响应手。前测条件可在历史摘要中查看。')
    }
  }
  function beginCycle() {
    const tasks = approved.map(c=>c.id).filter(id=>planned.includes(id))
    if (!tasks.length) return
    const next: import('../catalog/assessmentCycle').MotorCycle = {id:crypto.randomUUID(), profileId:profile.profileId,tasks,trainingSource,protocol:cycleProtocol,createdAt:new Date().toISOString()}
    try {if(readMotorCycles(profile.profileId).some(item=>!item.postClosedAt&&!item.archivedAt)){refreshCycles(n=>n+1);return}
      saveMotorCycle(next);setCycleChoice(next.id);refreshCycles(n=>n+1);setPlanned([]);setNotice('前测已开放。')}
    catch {setNotice('无法创建周期，请检查本地存储。')}
  }
  function closePhase() {
    if(!activeCycle)return
    try {
      const current=readMotorCycles(profile.profileId).find(item=>item.id===cycle)
      const rows=videoRows(profile.profileId,cycle).filter(row=>currentVideoRow(row,cycle,readVideoSlots()))
      if(!current||!canRecord(current,current.tasks[0],phase,sessions)||!phaseReady(current,rows,phase))return
      saveMotorCycle({...current,[phase==='前测'?'preClosedAt':'postClosedAt']:new Date().toISOString()})
      refreshCycles(n=>n+1)
      if(phase==='后测')navigate('report')
    }catch{setNotice('无法确认本阶段，请检查本地存储。')}
  }
  const busy = loading || progress !== null

  useEffect(() => {
    function cleanup() {
      const job = operation.current
      operation.current = null
      job?.abort()
    }
    window.addEventListener('pagehide', cleanup)
    return () => { window.removeEventListener('pagehide', cleanup); cleanup() }
  }, [])

  function clearVideo() {
    const job = operation.current
    operation.current = null
    job?.abort()
    partial.current = null
    setSessionId('')
    setStopReason('')
    setStopped(null)
    setProgress(null)
    setCheck(null)
    setAnalysis(null)
    setEndReason(undefined)
    setStance('按审核脚位')
    setConditions(false)
    setEvents(emptyEvents)
    setReviewActions([])
    setCandidates([])
    setPoor(false)
    setSaved(false)
    savedRecord.current = null
    setNotice('')
    setSetup(previous => ({ ...previous, lightPoint: null, buttonPoint: null }))
  }

  function enterTask(id: CaptureTaskId) {
    clearVideo()
    setSetup({ ...initialSetup, task: id })
    setPermission(collectionConsent || !!collection.files[keyFor(groupFor(videoTasks[id].id))])
    setScreen('guide')
    window.scrollTo(0, 0)
  }

  function choose(file: File, source=group) {
    if (operation.current) return
    const track=source.metrics.some(id=>allowed(id))
    if(screen==='review'){clearVideo();setScreen('upload')}
    else if(screen==='upload'){clearVideo()}
    void collection.choose(keyFor(source),file,source.metrics,track)
  }

  async function run(precheck: boolean) {
    if (!permission || !video || !conditions || operation.current || eligibility.status !== 'eligible') return
    const controller = new AbortController()
    operation.current = controller
    setNotice('')
    if(!precheck)setSessionId(crypto.randomUUID())
    setProgress({ phase: 'model', processed: 0, total: null })
    try {
      const output = await analyzeVideo(video.file, video.url, setup, precheck, controller.signal, value => {
        if (operation.current === controller) setProgress(value)
      }, snapshot => { partial.current = snapshot })
      if (operation.current !== controller || controller.signal.aborted) return
      if (precheck) setCheck(output.quality)
      else {
        const suggested = task === 'seated_go_no_go' ? reactionCandidates(output, setup) : []
        setAnalysis(output)
        setEvents({ ...emptyEvents, trials: suggested })
        setCandidates(suggested)
        setReviewActions([])
        setPoor(false)
        setSaved(false)
        setScreen('review')
        window.scrollTo(0, 0)
      }
    } catch (error) {
      if (operation.current !== controller) return
      setNotice(controller.signal.aborted ? '已取消。视频可以重新预检或分析。' : '处理失败。' + (error as Error).message)
    } finally {
      if (operation.current === controller) {
        partial.current = null
        operation.current = null
        setProgress(null)
      }
    }
  }

  function edit(next: VideoEvents, action: string) {
    setEvents(next)
    setReviewActions(previous => [...previous, { at: new Date().toISOString(), action, events: next }])
  }

  const measured = analysis && measureVideo(sessionId, task, analysis, events, conditions, poor)
  const result: typeof measured = measured?.metricId==='M01'&&measured.status==='valid'&&analysis?.quality.rejectedTimestamps
    ? {metricId:'M01',attemptId:sessionId,side:null,status:'needs_review',confidence:'C',reason:'源视频存在异常时间戳，请核对两次躯干过线事件。'}
    : measured
  function persist(stop = false) {
    if (!video?.metadata || saved || savedRecord.current || eligibility.status !== 'eligible') return
    if(!stop&&task==='stand_quiet'&&result?.status==='valid'&&!endReason){setNotice('请先选择本次站立的结束原因，再保存有效时长。');return}
    const snapshot = analysis ?? partial.current?.()
    const metadata = video.metadata
    const quality = snapshot?.quality ?? check ?? qualityOf(metadata, task, [])
    const annotations = stop && !analysis && snapshot && task === 'seated_go_no_go'
      ? { ...emptyEvents, trials: reactionCandidates(snapshot, setup) } : events
    const recordId=sessionId||crypto.randomUUID()
    const metric = stop ? { metricId: guide.id, attemptId: recordId, side: null, status: 'unsafe_stop' as const,
      confidence: null, reason: stopReason.trim() || '因安全原因中止任务' } : result
    if (!metric) return
    const recordingConditions = JSON.stringify([guide.view,task==='stand_quiet'?stance:null,guide.view==='side'?setup.nearSide:null,
      task==='seated_go_no_go'?setup.hand:null,eligibility.setup])
    try {
      if(stop){
        if(!allowed(guide.id))throw new Error('当前阶段无法保存。')
      } else checkPair(guide.id,recordingConditions)
    }catch(e){setNotice(e instanceof Error?e.message:'无法读取周期。');return}
    const record: VideoRecord = {
      assessmentSessionId: recordId, childProfileId: profile.profileId, gmfcs: profile.gmfcs, taskSetup: eligibility.setup,
      cycle,phase,assessmentProtocol:cycleProtocol,conditions:recordingConditions,...(task==='stand_quiet'?{stance,endReason:stop?'安全中止':endReason}:{}),taskId: task, source: 'local_video', videoId: video.id,
      videoDuration: metadata.duration, videoWidth: metadata.width, videoHeight: metadata.height,
      estimatedFrameRate: metadata.estimatedFrameRate, timestampMethod: metadata.method, captureView: guide.view,
      nearSide: guide.view === 'side' ? setup.nearSide : null,
      regions: { stimulus: setup.lightPoint, button: setup.buttonPoint, hand: task === 'seated_go_no_go' ? setup.hand : null },
      analysisStatus: stop ? 'safety-aborted' : 'completed',
      ...(stop && stopReason.trim() ? { safetyReason: stopReason.trim() } : {}), qualityStatus: poor ? 'retake' : quality.status, quality,
      protocolVersion: videoProtocol, metricResults: [metric], eventAnnotations: annotations, candidates: analysis ? candidates : annotations.trials,
      trialTiming: task === 'seated_go_no_go' && snapshot ? reviewTrialTiming(snapshot, annotations.trials, poor) : undefined,
      reviewActions, createdAt: new Date().toISOString(),
    }
    if (stop) {
      const job = operation.current
      operation.current = null
      job?.abort()
      partial.current = null
      setProgress(null)
      setStopped(record)
        setAnalysis(null)
    }
    writeSummary(record)
  }
  function writeSummary(record: VideoRecord) {
    try {
      saveVideoRecord(record)
      savedRecord.current = record
      setSaved(true)
      refreshCycles(n=>n+1)
      setNotice('评估摘要已保存在本机。')
    } catch { setNotice('未能保存摘要，请检查本地存储空间和浏览器权限后重试。') }
  }

  let history: VideoRecord[] = []
  let extendedHistory:Entry[]=[]
  let historyError = false
  if (screen === 'history') {
    try { history = readVideoRecords(profile.profileId); extendedHistory=entries(profile.profileId) } catch { historyError = true }
  }
  const past = screen === 'history' ? (['camera', 'demo'] as const).flatMap(source =>
    (['validation-a', 'validation-b'] as const).flatMap(cycleId => readCaptures({ source, cycleId, profileId: profile.profileId }).records)) : []

  function getFitReason(){const fit=card&&getMotorTaskEligibility(profile,card.task);if(!fit)return ''
    if(fit.status!=='eligible')return fit.reason
    return '按审核条件进行 · '+(fit.setup.aids.join('、')||'无指定辅具')+' · '+(fit.setup.supervision==='professional_present'?'专业人员在场':'成人在场')}
  function goBack() {
    if(screen==='review'){clearVideo();setScreen('upload')}
    else if(screen==='upload'){clearVideo();setScreen('guide')}
    else if(screen==='guide'){clearVideo();setScreen('list')}
    else if(screen==='history'){setScreen('list')}
    else if(extra){setExtra(false)}
    else if(selected){select(null)}
    else if(mode!=='video'){navigate('video')}
    else appBack()
    window.scrollTo(0,0)
  }
  const rows = cycleRows
  return <article className="motor-video">
    <button type="button" className="app-back" onClick={goBack} aria-label="返回上一页" title="返回上一页"><ChevronLeft aria-hidden /></button>
    <header className="motor-video-heading">
      <div><h1>运动功能评估</h1><p>通过标准化动作视频，提取运动表现指标。</p></div>
      <button onClick={() => { navigate('video'); setScreen(screen === 'history' ? 'list' : 'history') }}>
        {screen === 'history' ? '返回任务' : '评估历史'}</button>
    </header>
    {notice && <p className="video-notice" role="status">{notice}</p>}
    {!selected && mode!=='demo' && (screen === 'list' || screen === 'history') && <label className="video-profile">评估档案
      <select value={profileIndex} onChange={event => {setProfileIndex(Number(event.target.value));setCycleChoice('');setPlanned([])}}>
        {demoProfiles.map((item, index) => <option value={index} key={item.profileId}>{profileLabel(item)}</option>)}
      </select></label>}
    <nav className="motor-toolbar" aria-label="评估模式">
      <button aria-pressed={mode==='video'&&screen!=='history'} onClick={()=>navigate('video')}>视频评估</button>
      <button aria-pressed={mode==='report'} onClick={()=>navigate('report')}>视频测量报告</button>
      {mode==='demo'?<button onClick={()=>{if(window.confirm('返回视频评估并重置演示界面？'))navigate('video')}}>重置演示</button>:<button onClick={()=>navigate('demo')}>加载完整演示案例</button>}
      <Link to="/assessment/phase51-preview">Phase 5.1 实验预览</Link>
    </nav>
    {screen==='list'&&!selected&&<>
      {mode!=='demo'&&<section className="motor-video-panel">
        <h2>评估周期</h2>
        {!!cycles.length&&<label>查看周期 <select value={cycle} onChange={e=>setCycleChoice(e.target.value)}>
          {cycles.map(c=><option key={c.id} value={c.id}>{new Date(c.createdAt).toLocaleString('zh-CN')} · {c.archivedAt?'已归档':c.postClosedAt?'已完成':c.preClosedAt?'训练或后测':'前测'}</option>)}</select></label>}
        {activeCycle&&<><p>本地视频前测 → {activeCycle.trainingSource==='demo'?'模拟输入训练':'真实摄像头训练'} → 本地视频后测</p>
          <p>{activeCycle.archivedAt?'未完成 · 已归档':activeCycle.postClosedAt?'周期已完成':!activeCycle.preClosedAt?'进行前测':training.length?'后测已开放':'请先完成本周期训练'}</p>
          <p>协议 {activeCycle.protocol}</p>
          <p>{phase==='后测'?'后测沿用前测的机位、任务布置、辅助与口令。请在复核时确认条件。':''}</p>
          <p>计划任务 {activeCycle.tasks.join('、')} · 有效训练 {training.length} 次</p>
          {!!training.length&&<ul>{training.map(row=><li key={row.id}>{row.gameId==='rabbit-fruit'?'小兔采果子':'小企鹅送星星'} · {row.durationSeconds} 秒</li>)}</ul>}
          {!activeCycle.postClosedAt && !activeCycle.archivedAt && (activeCycle.preClosedAt ?
            <><Link to={'/training?profile='+encodeURIComponent(profile.profileId)+'&cycle='+encodeURIComponent(cycle)}>进入本周期康复训练</Link>
              {training.length>0&&<button disabled={!phaseReady(activeCycle,rows,'后测')} onClick={closePhase}>确认后测并生成报告</button>}</> :
            <button disabled={!phaseReady(activeCycle,rows,'前测')} onClick={closePhase}>确认前测并开放训练</button>)}
          {mode==='video'&&!activeCycle.postClosedAt&&!activeCycle.archivedAt&&<button onClick={()=>{
            if(!window.confirm('归档这个未完成的周期？已有评估与训练摘要会保留。'))return
            try{const current=readMotorCycles(profile.profileId).find(item=>item.id===cycle)
              if(current&&!current.postClosedAt&&!current.archivedAt){saveMotorCycle({...current,archivedAt:new Date().toISOString()});refreshCycles(n=>n+1)}
            }catch{setNotice('无法归档，请检查本地存储。')}
          }}>归档未完成周期</button>}
        </>}
        {mode==='video'&&!cycles.some(c=>!c.postClosedAt&&!c.archivedAt)&&<details open={!cycles.length}><summary>新建评估周期</summary>
          <p>选择本周期适用的任务，前后测使用同一清单。前测至少保存一项可用测量，并为每个计划项保存复核结果。</p>
          <fieldset><legend>经审核且支持视频测量的任务</legend>{approved.map(c=><label className="cycle-task-choice" key={c.id}>
            <input type="checkbox" checked={planned.includes(c.id)} onChange={e=>setPlanned(e.target.checked?[...planned,c.id]:planned.filter(id=>id!==c.id))}/> {c.id} {c.name}</label>)}</fieldset>
          <label>训练输入 <select value={trainingSource} onChange={e=>setTrainingSource(e.target.value as typeof trainingSource)}>
            <option value="camera">真实摄像头</option><option value="demo">本机模拟输入</option></select></label>
          <button disabled={!approved.some(c=>planned.includes(c.id))} onClick={beginCycle}>开始训练前评估</button>
        </details>}
      </section>}
      {mode==='video'&&activeCycle&&!activeCycle.archivedAt&&!activeCycle.postClosedAt&&activeCycle.tasks.some(allowed)&&<section className="motor-video-panel">
        <h2>{phase}视频采集清单</h2><p>{videoLifecycle}</p>
        <label><input type="checkbox" checked={collectionConsent} onChange={e=>setCollectionConsent(e.target.checked)}/> 确认视频中的成年人同意本地技术验证</label>
        {videoCollection.filter(item=>item.metrics.some(id=>activeCycle.tasks.includes(id))).map(item=>
          <details key={item.id}><summary>{item.id} · {item.name} · {collection.files[keyFor(item)]?'已选择':'待选择'} </summary>
            <p>{item.guide}</p>
            {collectionConsent&&<VideoUploadPanel video={collection.files[keyFor(item)]??null} group={item} previewVisible={false}
              choose={file=>choose(file,item)} busy={!!collection.pending[keyFor(item)]}/>}
            {collection.messages[keyFor(item)]&&<p role="status">{collection.messages[keyFor(item)]}</p>}
          </details>)}
      </section>}
      {mode==='video'?<div className="video-task-grid">{catalog.map(c=>{
        const fit=getMotorTaskEligibility(profile,c.task), record=rows.find(r=>r.metric===c.id&&r.phase===phase)
        return <section key={c.id} className={'video-task-card'+(openTasks.has(c.id)?' available':'')}>
        <small>{c.id} · {c.meaning.split('。')[0]} · {c.family}</small><h2>{c.name}</h2><p>{c.ability}</p><p>{c.action}</p>
        <small>{demoOnly[c.id]?'视频质检 · 数值演示专用':'支持视频 · '+c.mode}</small>
        <p>{fit.status==='eligible'?record?.status??'未开始':fit.status==='not_applicable'?'不适用':'待专业审核'}</p>
        <button onClick={()=>{select(c.id);window.scrollTo(0,0)}}>查看详情</button></section>})}</div>:
        <Portfolio key={mode+cycle+profile.profileId} demo={mode==='demo'} profile={profile} cycle={cycle} rows={rows}/>}</>}
    {card&&screen==='list'&&<>
      <MetricDetail c={card}/>
      {!extra&&(allowed(card.id)||!!demoOnly[card.id])&&<>
        <label><input type="checkbox" checked={collectionConsent} onChange={e=>setCollectionConsent(e.target.checked)}/> 确认视频中的成年人同意本地技术验证</label>
        {collectionConsent&&<VideoUploadPanel video={video} group={group} previewVisible={false} choose={choose} busy={!!loading}/>}
      </>}<p>{profileLabel(profile)} · {cycle} · {phase} · {getFitReason()}</p>
      {!extra?<button disabled={(!allowed(card.id)&&!demoOnly[card.id])||getMotorTaskEligibility(profile,card.task).status!=='eligible'} onClick={()=>{
        if(openTasks.has(card.id))enterTask(card.task as CaptureTaskId);else setExtra(true)
      }}>查看拍摄教程并导入视频</button>:<ExtendedVideo key={card.id+'-'+(video?.id??'empty')} c={card} video={video} group={group}
        choose={choose} selecting={!!loading} selectionMessage={collection.messages[keyFor(group)]} initialConsent={collectionConsent} profile={profile.profileId} cycle={cycle} phase={phase} inspectionOnly={!!demoOnly[card.id]} validate={(value,stop)=>{if(!stop)checkPair(card.id,value);else if(!allowed(card.id))throw new Error('当前阶段无法保存。')}} onSaved={()=>refreshCycles(n=>n+1)} supported={profile.gmfcs.status==='professional_recorded'&&profile.gmfcs.level==='IV'}/>}
      {!allowed(card.id)&&<p>{demoOnly[card.id]?'此项数值见虚构案例。':'任务需列入当前周期，且对应阶段已开放。'}</p>}
      <p>分析流程：本地上传 → 姿态识别 → 逐帧复核 → 保存测量摘要。</p>
      <button onClick={()=>navigate('demo')}>展示儿童 A 的评估报告</button></>}
    {screen === 'guide' && <FilmingGuide task={task} next={() => { setScreen('upload'); window.scrollTo(0, 0) }} />}
    {screen === 'upload' && !stopped && <section className="motor-video-panel">
      <h2>导入{guide.name}视频</h2>
      <p>请选择自愿参与的成人验证视频。{videoLifecycle}</p>
      <label className="video-confirm"><input type="checkbox" checked={permission} disabled={busy} onChange={event => {
        if (!event.target.checked) clearVideo()
        setPermission(event.target.checked)
      }} />确认文件中的成年人同意用于本地技术验证</label>
      {permission && <VideoUploadPanel video={video} group={group} choose={choose}
        busy={busy} setup={setup} changeSetup={next => { setSetup(next); setCheck(null) }} />}
      {collection.messages[keyFor(group)]&&<p role="status">{collection.messages[keyFor(group)]}</p>}
      {loading && <p role="status">正在检查文件与首帧…</p>}
      {permission && video && <div className="video-review">
        {task==='stand_quiet'&&<label>本次批准的脚位 <select value={stance} disabled={busy} onChange={e=>{setStance(e.target.value);setConditions(false);setCheck(null)}}>
          {(eligibility.status==='eligible'&&eligibility.setup.posturalSupport==='standing'?['按审核脚位','批准的支持站立']:['按审核脚位','并足站立','前后站立','经专业人员明确批准的单腿站立']).map(x=><option key={x}>{x}</option>)}</select></label>}
        {guide.view === 'side' && <label>靠近摄像头的一侧（用于定位躯干与检查近侧脚） <select value={setup.nearSide ?? 'left'} disabled={busy}
          onChange={event => { setSetup({ ...setup, nearSide: event.target.value as BodySide }); setCheck(null) }}>
          <option value="left">左侧</option><option value="right">右侧</option>
        </select></label>}
        <label className="video-confirm"><input type="checkbox" checked={conditions} disabled={busy}
          onChange={event => { setConditions(event.target.checked); setCheck(null) }} />
          {task === 'walk_10m' ? '确认是固定侧拍、原速无剪辑，实测 10 米两线与全程均完整可见'
            : task === 'stand_quiet' ? '确认是固定水平正拍、原速无剪辑，人物、双脚及地面均可见'
              : '确认是固定正面偏侧拍摄、原速无剪辑，刺激、响应手和实际按钮同时可见'}
        </label>
        {check && <aside className="video-result"><strong>{qualityLabels[check.status]}</strong>
          <ul>{check.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
          <small>预检为抽样辅助判断。完整分析会另行检查全程。</small>
        </aside>}
        <button disabled={busy || !conditions || task === 'seated_go_no_go' && (!setup.lightPoint || !setup.buttonPoint)}
          onClick={() => void run(true)}>预检查画面</button>
        <button className="video-primary" disabled={busy || !conditions || !check} onClick={() => void run(false)}>
          {check?.status === 'retake' ? '继续分析，仅用于人工复核' : '开始完整分析'}</button>
      </div>}
      {progress && <div className="video-progress" role="status">
        <p>{progress.phase === 'model' ? '正在准备本地姿态模型' : progress.phase === 'checking' ? '正在预检查' : '正在分析视频帧'}</p>
        <progress value={progress.total ? progress.processed : undefined} max={progress.total ?? undefined} />
        <p>已处理 {progress.processed} 帧 · 预计总数 {progress.total ?? '未知'}</p>
        <button onClick={() => operation.current?.abort()}>取消分析</button>
      </div>}
    </section>}
    {screen === 'review' && video && analysis && result && <>
      {task==='stand_quiet'&&<label>站立结束原因 <select disabled={saved} value={endReason??''} onChange={e=>setEndReason(e.target.value as typeof endReason)}>
        <option value="">尚未确认</option>{['姿势失效','支撑改变','达到协议时长上限'].map(x=><option key={x}>{x}</option>)}</select></label>}
      <VideoAnalysisResult url={video.url} task={task} analysis={analysis} events={events} edit={edit}
        result={result} poor={poor} changePoor={value => { setPoor(value); edit(events, value ? '标记质量不足' : '撤回质量标记') }}
        reviews={reviewActions.length} saved={saved} save={() => persist()} />
      <VideoUploadPanel video={video} group={group} previewVisible={false} choose={choose} busy={!!loading||busy}/>
    </>}
    {permission && video && (screen==='upload'||screen==='review') && !saved && !stopped && <section className="motor-video-panel">
      <label>中止原因（选填） <input maxLength={160} value={stopReason} onChange={e => setStopReason(e.target.value)} /></label>
      <button onClick={() => persist(true)}>因不适或安全原因中止任务</button>
    </section>}
    {stopped && screen !== 'history' && <section className="motor-video-panel"><h2>安全中止</h2>
      <p>{stopped.safetyReason || '本次任务已中止。'} 本次没有测量值。</p>
      {!saved && <button onClick={() => writeSummary(stopped)}>重试保存中止摘要</button>}
      <button onClick={() => { navigate('video'); setScreen('history') }}>查看历史摘要</button>
    </section>}
    {screen === 'history' && <section className="motor-video-panel">
      <h2>本地视频评估记录</h2>
      <Link to="/assessment/history/legacy">旧版上肢触及、坐位侧移回中与训练历史</Link>
      <p>{videoLifecycle}</p>
      {historyError && <p role="alert">无法读取浏览器的本地评估记录。</p>}
      {!history.length && !extendedHistory.length && !historyError && <p>当前档案还没有视频评估摘要。</p>}
      {extendedHistory.map(e=><details key={e.id}><summary>{e.metric} · {catalog.find(c=>c.id===e.metric)?.name} · {e.status} · {e.phase}</summary>
        <p>{e.protocol??'8.3-Demo 视频复核'} · {e.cycle} · {new Date(e.date).toLocaleString('zh-CN')} · 本地视频 · {e.grade??'不评级'}</p>
        <p>{e.reading?formatReading(e.reading.value,catalog.find(c=>c.id===e.metric)?.unit??'')+' '+catalog.find(c=>c.id===e.metric)?.unit:'无测量值'} {e.reading?.count!==undefined?' · '+e.reading.count+' 次':''}</p>
        {e.conditions&&<p>采集设置　{e.posture} · {e.side==='left'?'左侧':'右侧'} · {e.travelDirection?({left:'图像向左',right:'图像向右',toward:'朝镜头',away:'远离镜头',unknown:'方向未确定'}[e.travelDirection]):e.direction===1?'图像向右':'图像向左'}</p>}
        {e.gait&&<p>足地协议 {e.gait.protocol} · 区间 {e.gait.start.toFixed(3)}–{e.gait.end.toFixed(3)} 秒 · 有效完整步 {e.gait.steps}</p>}
        {e.explanation&&<p>{e.explanation}</p>}
        <p>{e.marks.map(m=>m.label+' '+m.time.toFixed(3)+' 秒').join('、')}</p></details>)}
      {history.map(record => <details key={record.assessmentSessionId}>
        <summary>{record.analysisStatus === 'safety-aborted' ? '安全中止 · ' : ''}{videoTasks[record.taskId]?.name ?? '视频评估'} · {new Date(record.createdAt).toLocaleString('zh-CN')}</summary>
        <p>{record.captureView === 'side' ? '侧面' : record.captureView === 'front' ? '正面' : '正面偏侧'} · {record.videoWidth} × {record.videoHeight} · {record.videoDuration.toFixed(2)} 秒</p>
        {record.metricResults.map(item => <p key={item.metricId}>{'value' in item ? item.value + ' ' + videoTasks[record.taskId].unit : item.reason} · 技术置信度 {item.confidence ?? '待确认'}</p>)}
        <p>{record.analysisStatus === 'safety-aborted' ? '安全中止' : qualityLabels[record.qualityStatus]} · 人工复核记录 {record.reviewActions.length} 次</p>
        {record.quality.intervals.some(i => i.issues.includes('far_foot')) && <p>远侧足部检查不完整，仅供人工过线测速。</p>}
        {record.taskId==='stand_quiet'&&<p>站立结束原因　{record.endReason??(record.analysisStatus==='safety-aborted'?'安全中止':'未记录')}</p>}
        {record.nearSide&&<p>近镜侧　{record.nearSide==='left'?'左':'右'}</p>}
        {record.stance&&<p>前测脚位记录　{record.stance}</p>}
        {record.regions.hand&&<p>响应手　{record.regions.hand==='left'?'左':'右'}</p>}
        <p>协议 {record.protocolVersion}{record.assessmentProtocol&&' · '+record.assessmentProtocol}</p>
        <p>评估编号 {record.assessmentSessionId}</p>
      </details>)}
      <details><summary>旧版实时采集历史与预置案例</summary>
        {past.length ? <ul>{past.map(record => <li key={record.session.id}>
          {record.session.source === 'camera' ? '旧版摄像头' : '旧版模拟'} · {record.session.results[0].metricId} · {new Date(record.createdAt).toLocaleString('zh-CN')}
        </li>)}</ul> : <p>当前档案没有旧版记录。</p>}
        <p>只读预置示范 · {presetExample.taskLabel} · {presetExample.durationSeconds} 秒。</p>
      </details>
    </section>}
  </article>
}
