import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { MotorMetricId, MotorTaskId } from '../../../types/motorAssessment'
import { catalog } from '../catalog/demoScoringProfile'
import { analyzeVideo, type AnalysisProgress, type VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import type { AnalysisSetup } from '../videoAnalysis/videoQualityChecker'
import { executePhase51Metric, splitWalkingEvidence, type AnalysisInterval, type DistanceMeasurementRecord } from '../experiments/phase5Execution'
import { extractMotionFeatures } from '../experiments/motionFeatures'
import { summarizeBasicMotion, type MotionSeriesSummary } from '../experiments/basicMotionSummary'
import type { BimanualOnsetTrial, Mark } from '../catalog/videoMetrics'
import type { ReactionEvent } from '../videoAnalysis/videoMeasurements'
import './motorAssessment.css'

const taskLabels:Record<MotorTaskId,string>={walk_10m:'10 米步行',walk_side:'侧面连续行走',walk_front:'正面连续行走',seated_reach_bilateral:'双侧上肢触及',stand_quiet:'静态站立',seated_reach_forward:'坐位前伸',seated_touch_alternating:'双手交替触及',seated_touch_bimanual:'双手协同启动',tug:'TUG 功能移动',turn_180:'180° 转身',obstacle_course:'绕障碍物行走',seated_go_no_go:'红绿灯反应',supported_seated_engagement:'支持坐位参与'}
type SideChoice='unknown'|'left'|'right'
type DirectionChoice='unknown'|'left'|'right'
function analyzerTask(task:MotorTaskId){if(task==='seated_go_no_go')return 'seated_go_no_go' as const;if(task==='stand_quiet'||task.startsWith('seated_'))return 'stand_quiet' as const;return 'walk_10m' as const}
const finitePositive=(value:string)=>{const number=Number(value);return value!==''&&Number.isFinite(number)&&number>0?number:null}
const finite=(value:string)=>{const number=Number(value);return value!==''&&Number.isFinite(number)?number:null}
const list=(value:string)=>value.split(/[;,，；\s]+/).map(Number).filter(Number.isFinite)
async function sha256(file:File){const bytes=await file.arrayBuffer();return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('')}

const poseConnections=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[27,29],[29,31],[24,26],[26,28],[28,30],[30,32]] as const
function MotionChart({series}:{series:MotionSeriesSummary}){
 const values=series.points.map(point=>point.value),times=series.points.map(point=>point.time)
 if(values.length<2)return <p>{series.label}：有效样本不足。</p>
 const min=Math.min(...values),max=Math.max(...values),start=Math.min(...times),end=Math.max(...times),span=Math.max(max-min,1e-6),duration=Math.max(end-start,1e-6)
 const points=series.points.map(point=>`${((point.time-start)/duration*100).toFixed(2)},${(40-(point.value-min)/span*36).toFixed(2)}`).join(' ')
 return <figure className="phase-final-chart"><figcaption>{series.label} · 覆盖 {(series.coverage*100).toFixed(1)}% · 局部范围 {series.localRange?.toFixed(2)??'—'} {series.unit==='deg'?'°':'躯干长度'}</figcaption><svg viewBox="0 0 100 42" role="img" aria-label={`${series.label}时序曲线`}><line x1="0" y1="40" x2="100" y2="40"/><polyline points={points}/></svg></figure>
}

function WristTrajectory({side,series}:{side:'left'|'right';series:MotionSeriesSummary[]}){
 const xs=series.find(item=>item.feature===`${side}_wrist_relative_x`)?.points??[],ys=new Map((series.find(item=>item.feature===`${side}_wrist_relative_y`)?.points??[]).map(point=>[point.frame,point.value]))
 const points=xs.flatMap(point=>ys.has(point.frame)?[{x:point.value,y:ys.get(point.frame)!}]:[])
 if(points.length<2)return null
 const xMin=Math.min(...points.map(point=>point.x)),xMax=Math.max(...points.map(point=>point.x)),yMin=Math.min(...points.map(point=>point.y)),yMax=Math.max(...points.map(point=>point.y)),xSpan=Math.max(xMax-xMin,1e-6),ySpan=Math.max(yMax-yMin,1e-6)
 const polyline=points.map(point=>`${((point.x-xMin)/xSpan*96+2).toFixed(2)},${((point.y-yMin)/ySpan*36+2).toFixed(2)}`).join(' ')
 return <figure className="phase-final-chart"><figcaption>{side==='left'?'左':'右'}腕相对躯干二维轨迹</figcaption><svg viewBox="0 0 100 40" role="img" aria-label={`${side==='left'?'左':'右'}腕二维轨迹`}><polyline points={polyline}/></svg></figure>
}

export default function Phase51PreviewPage(){
 const [task,setTask]=useState<MotorTaskId>('walk_side'),[metric,setMetric]=useState<MotorMetricId>('M02')
 const [nearSide,setNearSide]=useState<SideChoice>('unknown'),[direction,setDirection]=useState<DirectionChoice>('unknown')
 const [file,setFile]=useState<File|null>(null),[videoHash,setVideoHash]=useState(''),[url,setUrl]=useState(''),[analysis,setAnalysis]=useState<VideoAnalysis|null>(null)
 const [progress,setProgress]=useState<AnalysisProgress|null>(null),[message,setMessage]=useState('')
 const [distance,setDistance]=useState(''),[distanceStart,setDistanceStart]=useState(''),[distanceEnd,setDistanceEnd]=useState('')
 const [distanceStartPosition,setDistanceStartPosition]=useState('起点线'),[distanceEndPosition,setDistanceEndPosition]=useState('终点线'),[distanceMethod,setDistanceMethod]=useState('卷尺实测')
 const [groundLine,setGroundLine]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState('')
 const [baselineStart,setBaselineStart]=useState(''),[baselineEnd,setBaselineEnd]=useState('')
 const [confirmed,setConfirmed]=useState(false),[endReason,setEndReason]=useState('')
 const [bimanualText,setBimanualText]=useState(''),[taskEventText,setTaskEventText]=useState(''),[zeroCountConfirmed,setZeroCountConfirmed]=useState(false)
 const [reactionText,setReactionText]=useState('')
 const [videoTime,setVideoTime]=useState(0)
 const operation=useRef<AbortController|null>(null)
 const taskMetrics=useMemo(()=>catalog.filter(item=>item.task===task),[task])
 const featureCache=useMemo(()=>analysis?extractMotionFeatures(analysis):null,[analysis])
 const basicMotion=useMemo(()=>analysis&&featureCache?summarizeBasicMotion(analysis,featureCache,nearSide==='unknown'?null:nearSide):null,[analysis,featureCache,nearSide])
 const walkingEvidence=useMemo(()=>analysis&&task.startsWith('walk')?splitWalkingEvidence(analysis):null,[analysis,task])
 useEffect(()=>{if(!taskMetrics.some(item=>item.id===metric))setMetric(taskMetrics[0]?.id??'M02')},[taskMetrics,metric])
 useEffect(()=>()=>{operation.current?.abort();if(url)URL.revokeObjectURL(url)},[url])
 const invalidate=()=>setConfirmed(false)
 const resetInputs=()=>{setDistance('');setDistanceStart('');setDistanceEnd('');setDistanceStartPosition('起点线');setDistanceEndPosition('终点线');setDistanceMethod('卷尺实测');setGroundLine('');setStart('');setEnd('');setBaselineStart('');setBaselineEnd('');setConfirmed(false);setEndReason('');setBimanualText('');setTaskEventText('');setReactionText('');setZeroCountConfirmed(false);setNearSide('unknown');setDirection('unknown')}
 const choose=async(next:File|null)=>{operation.current?.abort();if(url)URL.revokeObjectURL(url);resetInputs();setFile(next);setVideoHash('');setUrl(next?URL.createObjectURL(next):'');setAnalysis(null);setMessage(next?'正在建立本地视频关联…':'');if(next){try{setVideoHash(await sha256(next));setMessage('已选择视频。原始视频只在本页本地处理，不会写入正式历史。')}catch{setMessage('无法建立当前视频关联，请重新选择视频。')}}}
 const switchTask=(next:MotorTaskId)=>{operation.current?.abort();setTask(next);setAnalysis(null);setMessage(file?'任务已切换，请重新运行本地姿态分析。':'');resetInputs()}
 const run=async()=>{if(!file||!url||!videoHash)return;operation.current?.abort();const controller=new AbortController();operation.current=controller;setAnalysis(null);setMessage('');setProgress({phase:'model',processed:0,total:null})
  const setup:AnalysisSetup={task:analyzerTask(task),nearSide:nearSide==='unknown'?null:nearSide,hand:'right',lightPoint:null,buttonPoint:null}
  try{const next=await analyzeVideo(file,url,setup,false,controller.signal,setProgress);if(controller.signal.aborted)return;setAnalysis(next);setMessage('姿态分析完成；所有指标复用本次姿态结果，按各自证据独立计算。')}
  catch(error){if(!controller.signal.aborted)setMessage(error instanceof Error&&error.message?error.message:'视频分析失败。')}
  finally{if(operation.current===controller)operation.current=null;setProgress(null)}}
 const intervalState=useMemo(()=>{const startValue=finite(start),endValue=finite(end),attempted=start!==''||end!==''
  if(!analysis)return {attempted,valid:false,interval:null as AnalysisInterval|null}
  const valid=startValue!==null&&endValue!==null&&startValue>=0&&endValue>startValue&&endValue<=analysis.metadata.duration
  if(!valid)return {attempted,valid:false,interval:null as AnalysisInterval|null}
  const indexed=analysis.frames.map((frame,index)=>({frame,index})).filter(({frame})=>frame.time>=startValue&&frame.time<=endValue)
  if(!indexed.length)return {attempted,valid:false,interval:null as AnalysisInterval|null}
  return {attempted,valid:true,interval:{videoId:file?.name??null,videoHash:videoHash||null,sourceStartTimestamp:indexed[0].frame.time,
    sourceEndTimestamp:indexed.at(-1)!.frame.time,sourceStartFrame:indexed[0].index,sourceEndFrame:indexed.at(-1)!.index,
    source:'reviewed_marks' as const,task,metric,userConfirmed:confirmed,measuredDistanceMeters:finitePositive(distance),groundLineY:finite(groundLine)}}
 },[analysis,start,end,file,videoHash,task,metric,confirmed,distance,groundLine])
 const snap=(value:number)=>analysis?.frames.reduce((best,frame)=>Math.abs(frame.time-value)<Math.abs(best.time-value)?frame:best,analysis.frames[0]).time??value
 const distanceRecord=useMemo<DistanceMeasurementRecord|null>(()=>{
  const meters=finitePositive(distance),routeStart=finite(distanceStart),routeEnd=finite(distanceEnd),interval=intervalState.interval
  if(!file||!videoHash||meters===null||routeStart===null||routeEnd===null||!interval)return null
  return {videoId:file.name,videoHash,meters,startPosition:distanceStartPosition,endPosition:distanceEndPosition,startSeconds:snap(routeStart),endSeconds:snap(routeEnd),
    method:distanceMethod,confirmed,analysisStartSeconds:interval.sourceStartTimestamp,analysisEndSeconds:interval.sourceEndTimestamp}
 },[distance,distanceStart,distanceEnd,distanceStartPosition,distanceEndPosition,distanceMethod,file,videoHash,intervalState.interval,confirmed,analysis])
 const bimanualTrials=useMemo<BimanualOnsetTrial[]>(()=>bimanualText.split(/[;；\n]+/).flatMap(row=>{const values=row.split(/[,，\s]+/).map(Number);return values.length===3&&values.every(Number.isFinite)?[{cueTime:snap(values[0]),leftOnsetTime:snap(values[1]),rightOnsetTime:snap(values[2])}]:[]}),[bimanualText,analysis])
 const reactionTrials=useMemo<ReactionEvent[]>(()=>reactionText.split(/[;；\n]+/).flatMap((row,index)=>{const [signalRaw,stimulusRaw,responseRaw]=row.split(/[,，\s]+/),stimulus=Number(stimulusRaw),response=responseRaw==='无'?null:Number(responseRaw);if(!['go','stop'].includes(signalRaw)||!Number.isFinite(stimulus)||response!==null&&!Number.isFinite(response))return [];return [{id:`试次-${index+1}`,signal:signalRaw as 'go'|'stop',stimulus:snap(stimulus),response:response===null?null:snap(response),outcome:response===null?'no_response':'response',confirmed:true}]}),[reactionText,analysis])
 const taskMarks=useMemo<Mark[]|undefined>(()=>{if(!analysis)return undefined;const values=list(taskEventText).map(snap)
  if(task==='tug'&&values.length===5)return ['开始口令','站起','开始转身','完成转身','坐回'].map((label,index)=>({label,time:values[index]}))
  if((task==='turn_180'||task==='obstacle_course')&&values.length>=2){const middle=values.slice(1,-1),middleLabel=task==='turn_180'?'换步':'独立接触';return [{label:'开始',time:values[0]},...middle.map(time=>({label:middleLabel,time})),{label:'结束',time:values.at(-1)!}]}
  if(intervalState.interval)return [{label:'开始',time:intervalState.interval.sourceStartTimestamp},{label:'结束',time:intervalState.interval.sourceEndTimestamp}]
  return undefined},[analysis,task,taskEventText,intervalState.interval])
 const results=useMemo(()=>{if(!analysis||!featureCache)return []
  const forward=direction==='right'?1:direction==='left'?-1:undefined,baselineA=finite(baselineStart),baselineB=finite(baselineEnd)
  return taskMetrics.map(card=>({
   card,
   result:executePhase51Metric({metric:card.id,analysis,scheme:confirmed?'B5_user_inputs':'B4_local_features',selectedTask:task,
    nearLeft:nearSide==='unknown'?undefined:nearSide==='left',forward,featureCache,distanceRecord,groundLineY:finite(groundLine),marks:taskMarks,
    basicMotionSummary:basicMotion??undefined,
    userConfirmedProtocol:confirmed,endReason:endReason||null,videoId:file?.name,videoHash,analysisInterval:intervalState.interval?{...intervalState.interval,metric:card.id}:undefined,
    invalidRequestedInterval:intervalState.attempted&&!intervalState.valid,stableBaseline:baselineA!==null&&baselineB!==null?{startSeconds:snap(baselineA),endSeconds:snap(baselineB),confirmed}:null,
    bimanualTrials,reactionTrials,eventCountConfirmed:zeroCountConfirmed||((task==='turn_180'||task==='obstacle_course')&&list(taskEventText).length>2)})
  }))
 },[analysis,featureCache,basicMotion,taskMetrics,task,nearSide,direction,distanceRecord,groundLine,taskMarks,confirmed,endReason,file,videoHash,intervalState,baselineStart,baselineEnd,bimanualTrials,reactionTrials,zeroCountConfirmed,taskEventText])
 const selected=results.find(item=>item.card.id===metric)??results[0]??null,ground=finite(groundLine)
 const currentFrame=useMemo(()=>analysis?.frames.reduce((best,frame)=>Math.abs(frame.time-videoTime)<Math.abs(best.time-videoTime)?frame:best,analysis.frames[0])??null,[analysis,videoTime])
 const grouped=useMemo(()=>[
  {id:'formal',label:'原定义运动指标',items:results.filter(item=>item.result.measurementKind==='formal_metric')},
  {id:'technical',label:'技术估计',items:results.filter(item=>item.result.measurementKind==='technical_estimate')},
  {id:'proxy',label:'局部二维运动学代理',items:results.filter(item=>item.result.measurementKind==='local_kinematic_proxy'||item.result.localProxyResults.length>0)},
  {id:'missing',label:'缺少必要条件的指标',items:results.filter(item=>item.result.measurementKind==='none'&&item.result.localProxyResults.length===0)},
 ],[results])
 useEffect(()=>{if(!analysis||!basicMotion)return;const snapshot={video:{name:file?.name??null,sha256:videoHash},analysis,featureCache,basicMotion,walkingEvidence,results:results.map(({card,result})=>({metric:card.id,name:card.name,result}))};(window as Window&{__finalValidationSnapshot?:unknown}).__finalValidationSnapshot=snapshot;return()=>{delete (window as Window&{__finalValidationSnapshot?:unknown}).__finalValidationSnapshot}},[analysis,basicMotion,featureCache,walkingEvidence,results,file,videoHash])
 return <article className="motor-video phase51-preview">
  <header className="motor-video-heading"><div><h1>Phase 5.2 最终多指标分析</h1><p>上传一次、推理一次，再按指标独立计算。研究结果不会写入正式评估历史。</p></div><Link to="/assessment">返回正式评估</Link></header>
  <section className="motor-video-panel"><h2>1. 选择任务和本地视频</h2>
   <label>任务 <select value={task} disabled={!!progress} onChange={event=>switchTask(event.target.value as MotorTaskId)}>{Object.entries(taskLabels).filter(([id])=>id!=='supported_seated_engagement').map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <div className="phase51-inputs"><label>近镜侧 <select value={nearSide} onChange={event=>{setNearSide(event.target.value as SideChoice);invalidate()}}><option value="unknown">未知 / 尚未确认</option><option value="left">左侧</option><option value="right">右侧</option></select></label><label>画面中的前进/前伸方向 <select value={direction} onChange={event=>{setDirection(event.target.value as DirectionChoice);invalidate()}}><option value="unknown">未知 / 尚未确认</option><option value="left">向左</option><option value="right">向右</option></select></label></div>
   <label>视频文件 <input type="file" accept="video/*" disabled={!!progress} onChange={event=>void choose(event.target.files?.[0]??null)}/></label><p>原始视频不会上传或保存；刷新或离开后需重新选择。历史记录只保存结构化摘要。</p>
   {url&&<div className="phase51-video-wrap"><video controls src={url} onTimeUpdate={event=>setVideoTime(event.currentTarget.currentTime)}/>{currentFrame&&<svg className="phase-final-pose-overlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-label="当前视频帧骨骼叠加">{poseConnections.map(([a,b])=>{const A=currentFrame.points[a],B=currentFrame.points[b];return A&&B&&A.visibility>=.5&&B.visibility>=.5?<line key={`${a}-${b}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y}/>:null})}{currentFrame.points.map((point,index)=>point&&point.visibility>=.5?<circle key={index} cx={point.x} cy={point.y} r=".006"/>:null)}</svg>}{ground!==null&&ground>=0&&ground<=1&&<span className="phase51-ground-line" style={{top:`${ground*100}%`}}><b>地线</b></span>}</div>}
  </section>
  {file&&<section className="motor-video-panel"><h2>2. 测量信息与实际区间</h2><p>请在分析前先填写确实测量或核对过的信息。修改视频、任务、区间或标定后，确认会失效。</p>
   <div className="phase51-inputs"><label>分析开始（秒）<input type="number" min="0" step="0.001" value={start} onChange={event=>{setStart(event.target.value);invalidate()}}/></label><label>分析结束（秒）<input type="number" min="0" step="0.001" value={end} onChange={event=>{setEnd(event.target.value);invalidate()}}/></label><label>实测距离（米）<input type="number" min="0" step="0.01" value={distance} onChange={event=>{setDistance(event.target.value);invalidate()}}/></label><label>路线过起点时间（秒）<input type="number" min="0" step="0.001" value={distanceStart} onChange={event=>{setDistanceStart(event.target.value);invalidate()}}/></label><label>路线过终点时间（秒）<input type="number" min="0" step="0.001" value={distanceEnd} onChange={event=>{setDistanceEnd(event.target.value);invalidate()}}/></label><label>起点标志<input value={distanceStartPosition} onChange={event=>{setDistanceStartPosition(event.target.value);invalidate()}}/></label><label>终点标志<input value={distanceEndPosition} onChange={event=>{setDistanceEndPosition(event.target.value);invalidate()}}/></label><label>距离测量方式<input value={distanceMethod} onChange={event=>{setDistanceMethod(event.target.value);invalidate()}}/></label><label>地线 y（0–1）<input type="range" min="0" max="1" step="0.001" value={groundLine||.9} onChange={event=>{setGroundLine(event.target.value);invalidate()}}/><span>{groundLine||'未标记'}</span></label></div>
   {task==='seated_reach_forward'&&<div className="phase51-inputs"><label>稳定基线开始（秒）<input type="number" step="0.001" value={baselineStart} onChange={event=>{setBaselineStart(event.target.value);invalidate()}}/></label><label>稳定基线结束（秒）<input type="number" step="0.001" value={baselineEnd} onChange={event=>{setBaselineEnd(event.target.value);invalidate()}}/></label></div>}
   {task==='seated_touch_bimanual'&&<label>双手启动试次（每行：提示,左手启动,右手启动）<textarea value={bimanualText} onChange={event=>{setBimanualText(event.target.value);invalidate()}} placeholder={'0.500,0.800,0.850\n2.000,2.300,2.420'}/></label>}
   {task==='seated_go_no_go'&&<label>反应试次（每行：go/stop,刺激时刻,实体响应时刻；无响应写“无”）<textarea value={reactionText} onChange={event=>{setReactionText(event.target.value);invalidate()}} placeholder={'go,0.500,0.830\ngo,2.000,2.360\nstop,3.500,无'}/></label>}
   {['tug','turn_180','obstacle_course'].includes(task)&&<><label>{task==='tug'?'依次填写：开始口令、站起、开始转身、完成转身、坐回':task==='turn_180'?'依次填写：开始、各次换步、结束':'依次填写：开始、各次独立接触、结束'}（秒，逗号分隔）<textarea value={taskEventText} onChange={event=>{setTaskEventText(event.target.value);invalidate()}}/></label>{task!=='tug'&&<label className="video-confirm"><input type="checkbox" checked={zeroCountConfirmed} onChange={event=>{setZeroCountConfirmed(event.target.checked);invalidate()}}/>若中间未填事件，我已确认本次确为零次。</label>}</>}
   {task==='stand_quiet'&&<label>站立结束原因 <select value={endReason} onChange={event=>{setEndReason(event.target.value);invalidate()}}><option value="">尚未确认</option><option value="姿势失效">姿势失效</option><option value="支撑改变">支撑改变</option><option value="达到协议时长上限">达到协议时长上限</option><option value="安全中止">安全中止</option></select></label>}
   <label className="video-confirm"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>我已按当前视频画面核对任务条件、实际区间和所填外部测量信息。</label>
   {intervalState.attempted&&!intervalState.valid&&<p role="alert">人工区间无效；相关计算会被明确阻止，不会静默回退到自动区间。</p>}
   <button disabled={!file||!videoHash||!!progress} onClick={()=>void run()}>运行一次本地姿态分析</button>
   {progress&&<div role="status"><p>{progress.phase==='model'?'准备本地模型':'分析源视频帧'} · {progress.processed}/{progress.total??'未知'}</p><progress value={progress.total?progress.processed:undefined} max={progress.total??undefined}/><button onClick={()=>{operation.current?.abort();setAnalysis(null);setMessage('已取消本次分析。')}}>取消</button></div>}{message&&<p role="status">{message}</p>}
   {analysis?.modelConfig&&<p><small>离线姿态模型：{analysis.modelConfig.name} · {analysis.modelConfig.delegate} · Tasks Vision {analysis.modelConfig.tasksVisionVersion} · 模型 SHA-256 {analysis.modelConfig.sha256.slice(0,12)}…</small></p>}
  </section>}
  {basicMotion&&<section className="motor-video-panel phase-final-basic"><h2>3. 基础运动信息</h2><p>人体可见帧 {(basicMotion.visibleFrameRatio*100).toFixed(1)}% · 左侧必要链覆盖 {(basicMotion.leftLandmarkCoverage*100).toFixed(1)}% · 右侧 {(basicMotion.rightLandmarkCoverage*100).toFixed(1)}%</p><p><strong>近镜侧：</strong>{nearSide==='unknown'?'尚未确认':nearSide==='left'?'已确认左侧':'已确认右侧'}；自动候选：{basicMotion.nearSide.candidate==='unknown'?'证据不足':basicMotion.nearSide.candidate==='left'?'左侧候选':'右侧候选'}。候选不会自动授权正式指标。</p><ul>{basicMotion.nearSide.evidence.map(note=><li key={note}>{note}</li>)}</ul>{nearSide==='unknown'&&<div className="phase-final-confirm-side"><span>看画面确认一次：</span><button onClick={()=>{setNearSide('left');invalidate()}}>左侧靠近镜头</button><button onClick={()=>{setNearSide('right');invalidate()}}>右侧靠近镜头</button></div>}<p>可见区间：{basicMotion.visibleIntervals.length?basicMotion.visibleIntervals.map(interval=>`${interval.start.toFixed(2)}–${interval.end.toFixed(2)} 秒`).join('；'):'无'}</p><div className="phase-final-charts">{basicMotion.series.filter(series=>['left_knee_angle_deg','right_knee_angle_deg','left_hip_angle_deg','right_hip_angle_deg','trunk_angle_deg'].includes(series.feature)).map(series=><MotionChart key={series.feature} series={series}/>)}<WristTrajectory side="left" series={basicMotion.series}/><WristTrajectory side="right" series={basicMotion.series}/></div>{walkingEvidence&&<details><summary>步态事件候选（研究状态）</summary><p>原始候选 {walkingEvidence.eventCandidates.length} 个 · 工程筛选后 {walkingEvidence.events.length} 个 · 精确事件证据：{walkingEvidence.preciseEventsAvailable?'候选存在，仍需独立确认':'不足'}</p><ol>{walkingEvidence.eventCandidates.slice(0,30).map((event,index)=><li key={index}>{event.eventType} · {event.side} · {event.time.toFixed(3)} 秒</li>)}</ol></details>}<p>二维角度、轨迹与局部范围不等同三维关节角、完整周期活动范围或临床量表。</p></section>}
  {!!results.length&&<section className="motor-video-panel"><h2>4. 分层多指标结果</h2>{grouped.map(group=><div key={group.id} className="phase-final-result-group" data-result-layer={group.id}><h3>{group.label}（{group.items.length}）</h3>{group.items.length?<div className="phase52-results">{group.items.map(({card,result})=><button key={`${group.id}-${card.id}`} className={metric===card.id?'selected':''} onClick={()=>setMetric(card.id)}><strong>{card.id} · {card.name}</strong><span>{card.ability}</span><span>{result.value===null?result.localProxyResults.length?`保留 ${result.localProxyResults.length} 项双侧/局部代理`:'未形成数值':`${result.value.toFixed(3)} ${result.unit}`}</span><small>{result.measurementKind} · {result.status}</small></button>)}</div>:<p>当前任务无此类结果。</p>}</div>)}</section>}
  {selected&&<section className="motor-video-panel" aria-live="polite"><h2>5. 当前指标详情</h2><p><strong>{selected.card.id} · {selected.card.name}</strong> · {selected.result.value===null?'原定义指标无数值':`${selected.result.value.toFixed(3)} ${selected.result.unit}`}</p><p>评估能力：{selected.card.ability}</p><p>方法：{selected.result.method} · 类型：{selected.result.measurementKind} · 技术状态：{selected.result.status}</p><p>实际区间：{selected.result.start===null?'未形成':`${selected.result.start.toFixed(3)}–${selected.result.end?.toFixed(3)} 秒`} · 来源：{selected.result.intervalSource}</p><p>左右必要链覆盖：{selected.result.leftRequiredLandmarkCoverage===null?'未记录':`${(selected.result.leftRequiredLandmarkCoverage*100).toFixed(1)}%`} / {selected.result.rightRequiredLandmarkCoverage===null?'未记录':`${(selected.result.rightRequiredLandmarkCoverage*100).toFixed(1)}%`}</p><p>任务选择匹配：{selected.result.selectedTaskMatches?'是':'否'} · 自动协议证据：{selected.result.detectedProtocolStatus} · 用户确认：{selected.result.userProtocolConfirmed?'是':'否'}</p>{selected.result.secondaryValue!==undefined&&<p>配套计数：{selected.result.secondaryValue===null?'未记录':`${selected.result.secondaryValue} ${selected.result.secondaryUnit}`}</p>}{!!selected.result.localProxyResults.length&&<><h3>B 层局部代理</h3><ul>{selected.result.localProxyResults.map(proxy=><li key={proxy.id}>{proxy.label}：{proxy.value.toFixed(3)} {proxy.unit}；{proxy.limitation}</li>)}</ul></>}{!!selected.result.usedFeatures.length&&<p>已用特征：{selected.result.usedFeatures.join('、')}</p>}{!!selected.result.diagnosticConditions.length&&<><h3>全部已发现缺失条件</h3><ul>{selected.result.diagnosticConditions.map((failure,index)=><li key={`${failure.stage}-${index}`}>{failure.code} · {failure.detail}</li>)}</ul></>}{!!selected.result.notes.length&&<ul>{selected.result.notes.map((note,index)=><li key={`${index}-${note}`}>{note}</li>)}</ul>}<p>正式指标、技术估计和局部代理已分开显示；研究候选不属于临床量表评分，也不代表诊断或疗效。</p></section>}
 </article>
}
