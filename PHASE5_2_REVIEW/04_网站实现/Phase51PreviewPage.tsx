import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { MotorMetricId, MotorTaskId } from '../../../types/motorAssessment'
import { catalog } from '../catalog/demoScoringProfile'
import { analyzeVideo, type AnalysisProgress, type VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import type { AnalysisSetup } from '../videoAnalysis/videoQualityChecker'
import { executePhase51Metric } from '../experiments/phase5Execution'
import { extractMotionFeatures } from '../experiments/motionFeatures'
import './motorAssessment.css'

const taskLabels:Record<MotorTaskId,string>={walk_10m:'10 米步行',walk_side:'侧面连续行走',walk_front:'正面连续行走',seated_reach_bilateral:'双侧上肢触及',stand_quiet:'静态站立',seated_reach_forward:'坐位前伸',seated_touch_alternating:'双手交替触及',seated_touch_bimanual:'双手协同启动',tug:'TUG 功能移动',turn_180:'180° 转身',obstacle_course:'绕障碍物行走',seated_go_no_go:'红绿灯反应',supported_seated_engagement:'支持坐位参与'}
type SideChoice='unknown'|'left'|'right'
type DirectionChoice='unknown'|'left'|'right'
function analyzerTask(task:MotorTaskId){if(task==='seated_go_no_go')return 'seated_go_no_go' as const;if(task==='stand_quiet'||task.startsWith('seated_'))return 'stand_quiet' as const;return 'walk_10m' as const}
const finitePositive=(value:string)=>{const number=Number(value);return value!==''&&Number.isFinite(number)&&number>0?number:null}
const finite=(value:string)=>{const number=Number(value);return value!==''&&Number.isFinite(number)?number:null}

export default function Phase51PreviewPage(){
 const [task,setTask]=useState<MotorTaskId>('walk_side'),[metric,setMetric]=useState<MotorMetricId>('M02')
 const [nearSide,setNearSide]=useState<SideChoice>('unknown'),[direction,setDirection]=useState<DirectionChoice>('unknown')
 const [file,setFile]=useState<File|null>(null),[url,setUrl]=useState(''),[analysis,setAnalysis]=useState<VideoAnalysis|null>(null)
 const [progress,setProgress]=useState<AnalysisProgress|null>(null),[message,setMessage]=useState('')
 const [distance,setDistance]=useState(''),[groundLine,setGroundLine]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState('')
 const [confirmed,setConfirmed]=useState(false),[endReason,setEndReason]=useState('')
 const operation=useRef<AbortController|null>(null)
 const taskMetrics=useMemo(()=>catalog.filter(item=>item.task===task),[task])
 const featureCache=useMemo(()=>analysis?extractMotionFeatures(analysis):null,[analysis])
 useEffect(()=>{if(!taskMetrics.some(item=>item.id===metric))setMetric(taskMetrics[0]?.id??'M02')},[taskMetrics,metric])
 useEffect(()=>()=>{operation.current?.abort();if(url)URL.revokeObjectURL(url)},[url])
 const resetInputs=()=>{setDistance('');setGroundLine('');setStart('');setEnd('');setConfirmed(false);setEndReason('');setNearSide('unknown');setDirection('unknown')}
 const choose=(next:File|null)=>{operation.current?.abort();if(url)URL.revokeObjectURL(url);resetInputs();setFile(next);setUrl(next?URL.createObjectURL(next):'');setAnalysis(null);setMessage(next?'已选择视频。原始视频只在本页本地处理，不会写入正式历史。':'')}
 const switchTask=(next:MotorTaskId)=>{operation.current?.abort();setTask(next);setAnalysis(null);setMessage(file?'任务已切换，请重新运行本地姿态分析。':'');resetInputs()}
 const run=async()=>{if(!file||!url)return;operation.current?.abort();const controller=new AbortController();operation.current=controller;setAnalysis(null);setMessage('');setProgress({phase:'model',processed:0,total:null})
  const setup:AnalysisSetup={task:analyzerTask(task),nearSide:nearSide==='right'?'right':'left',hand:'right',lightPoint:null,buttonPoint:null}
  try{const next=await analyzeVideo(file,url,setup,false,controller.signal,setProgress);if(controller.signal.aborted)return;setAnalysis(next);setMessage('姿态分析完成；已按当前任务自动计算所有相关指标。')}
  catch(error){if(!controller.signal.aborted)setMessage(error instanceof Error&&error.message?error.message:'视频分析失败。')}
  finally{if(operation.current===controller)operation.current=null;setProgress(null)}}
 const results=useMemo(()=>{if(!analysis||!featureCache)return []
  const startValue=finite(start),endValue=finite(end),duration=analysis.metadata.duration
  const validInterval=startValue!==null&&endValue!==null&&startValue>=0&&endValue>startValue&&endValue<=duration
  const marks=validInterval?[{label:'开始',time:startValue},{label:'结束',time:endValue}]:undefined
  const forward=direction==='right'?1:direction==='left'?-1:undefined
  return taskMetrics.map(card=>({card,result:executePhase51Metric({metric:card.id,analysis,scheme:confirmed?'B5_user_inputs':'B4_local_features',selectedTask:task,nearLeft:nearSide==='unknown'?undefined:nearSide==='left',forward,featureCache,measuredDistanceMeters:finitePositive(distance),groundLineY:finite(groundLine),marks,userConfirmedProtocol:confirmed,endReason:endReason||null,videoId:file?.name})}))
 },[analysis,featureCache,taskMetrics,task,nearSide,direction,distance,groundLine,start,end,confirmed,endReason,file])
 const selected=results.find(item=>item.card.id===metric)??results[0]??null
 const intervalValid=analysis&&finite(start)!==null&&finite(end)!==null&&finite(start)!>=0&&finite(end)!>finite(start)!&&finite(end)!<=analysis.metadata.duration
 return <article className="motor-video phase51-preview">
  <header className="motor-video-heading"><div><h1>Phase 5.2 多指标分析预览</h1><p>上传一次、推理一次，再按指标独立计算。研究结果不会写入正式评估历史。</p></div><Link to="/assessment">返回正式评估</Link></header>
  <section className="motor-video-panel"><h2>1. 选择任务和本地视频</h2>
   <label>任务 <select value={task} disabled={!!progress} onChange={event=>switchTask(event.target.value as MotorTaskId)}>{Object.entries(taskLabels).filter(([id])=>id!=='supported_seated_engagement').map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <div className="phase51-inputs"><label>近镜侧 <select value={nearSide} onChange={event=>setNearSide(event.target.value as SideChoice)}><option value="unknown">未知 / 尚未确认</option><option value="left">左侧</option><option value="right">右侧</option></select></label><label>画面中的前进/前伸方向 <select value={direction} onChange={event=>setDirection(event.target.value as DirectionChoice)}><option value="unknown">未知 / 尚未确认</option><option value="left">向左</option><option value="right">向右</option></select></label></div>
   <label>视频文件 <input type="file" accept="video/*" disabled={!!progress} onChange={event=>choose(event.target.files?.[0]??null)}/></label><p>原始视频不会上传或保存；刷新或离开后需重新选择。历史记录只保存结构化摘要。</p>
   {url&&<video controls src={url}/>}<button disabled={!file||!!progress} onClick={()=>void run()}>运行一次本地姿态分析</button>
   {progress&&<div role="status"><p>{progress.phase==='model'?'准备本地模型':'分析源视频帧'} · {progress.processed}/{progress.total??'未知'}</p><progress value={progress.total?progress.processed:undefined} max={progress.total??undefined}/><button onClick={()=>{operation.current?.abort();setAnalysis(null);setMessage('已取消本次分析。')}}>取消</button></div>}{message&&<p role="status">{message}</p>}
  </section>
  {analysis&&<section className="motor-video-panel"><h2>2. 可选的真实测量信息</h2><p>自动指标不要求填写。只有确实量过或核对过的信息才应输入；切换视频或任务会全部清空。</p>
   <div className="phase51-inputs"><label>实测距离（米）<input type="number" min="0" step="0.01" value={distance} onChange={event=>setDistance(event.target.value)}/></label><label>地线 y（0–1）<input type="number" min="0" max="1" step="0.001" value={groundLine} onChange={event=>setGroundLine(event.target.value)}/></label><label>区间开始（秒）<input type="number" min="0" max={analysis.metadata.duration} step="0.001" value={start} onChange={event=>setStart(event.target.value)}/></label><label>区间结束（秒）<input type="number" min="0" max={analysis.metadata.duration} step="0.001" value={end} onChange={event=>setEnd(event.target.value)}/></label>{task==='stand_quiet'&&<label>站立结束原因 <select value={endReason} onChange={event=>setEndReason(event.target.value)}><option value="">尚未确认</option><option value="姿势失效">姿势失效</option><option value="支撑改变">支撑改变</option><option value="达到协议时长上限">达到协议时长上限</option><option value="安全中止">安全中止</option></select></label>}</div>
   <label className="video-confirm"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>我已按视频画面核对上述区间、任务条件和所填测量信息。</label>{(start||end)&&!intervalValid&&<p role="alert">人工区间必须位于 0–{analysis.metadata.duration.toFixed(3)} 秒内，且结束晚于开始；当前输入不会参与计算。</p>}
  </section>}
  {!!results.length&&<section className="motor-video-panel"><h2>3. 本任务的全部指标</h2><div className="phase52-results">{results.map(({card,result})=><button key={card.id} className={metric===card.id?'selected':''} onClick={()=>setMetric(card.id)}><strong>{card.id} · {card.name}</strong><span>{card.ability}</span><span>{result.value===null?'未形成数值':`${result.value.toFixed(3)} ${result.unit}`}</span><small>{result.measurementKind} · {result.status}</small></button>)}</div></section>}
  {selected&&<section className="motor-video-panel" aria-live="polite"><h2>4. 当前指标详情</h2><p><strong>{selected.card.id} · {selected.card.name}</strong> · {selected.result.value===null?'无数值':`${selected.result.value.toFixed(3)} ${selected.result.unit}`}</p><p>评估能力：{selected.card.ability}</p><p>方法：{selected.result.method} · 类型：{selected.result.measurementKind} · 技术状态：{selected.result.status}</p><p>实际区间：{selected.result.start===null?'未形成':`${selected.result.start.toFixed(3)}–${selected.result.end?.toFixed(3)} 秒`} · 来源：{selected.result.intervalSource}</p>{!!selected.result.usedFeatures.length&&<p>已用特征：{selected.result.usedFeatures.join('、')}</p>}{!!selected.result.failureReasons.length&&<ul>{selected.result.failureReasons.map((failure,index)=><li key={index}>{failure.code} · {failure.detail}</li>)}</ul>}{!!selected.result.notes.length&&<ul>{selected.result.notes.map((note,index)=><li key={`${index}-${note}`}>{note}</li>)}</ul>}<p>研究候选、技术估计和局部代理均不是临床量表评分，也不代表诊断或疗效。</p></section>}
 </article>
}
