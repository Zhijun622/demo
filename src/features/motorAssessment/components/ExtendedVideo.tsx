import { isAutoGait,gaitProtocol } from '../catalog/gaitDetection'
import type { VideoGroup } from '../catalog/videoCollection'
import AutoGaitReview,{type AutoReading} from './AutoGaitReview'
import MeasurementCard from './MeasurementCard'
import { cycleProtocol } from '../catalog/assessmentCycle'
import {useEffect,useMemo,useRef,useState} from 'react'
import type {Card} from '../catalog/demoScoringProfile'
import {demoOnly} from '../catalog/demoScoringProfile'
import {walkingDirection} from '../catalog/walkingTracks'
import {reviewMetric,labels,type Mark} from '../catalog/videoMetrics'
import {saveEntry,type Phase} from '../catalog/reportRecords'
import {analyzeVideo,type VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'
import {emptyEvents} from '../videoAnalysis/videoMeasurements'
import VideoUploadPanel,{type LocalVideo} from './VideoUploadPanel'
import VideoAnalysisResult from './VideoAnalysisResult'
import { measuredDistance } from '../catalog/measuredDistance'
export default function ExtendedVideo({c,profile,cycle,phase,supported,inspectionOnly,validate,onSaved,video,group,choose,selecting,selectionMessage,initialConsent}:{c:Card;profile:string;cycle:string;phase:Phase;supported:boolean;inspectionOnly:boolean;video:LocalVideo|null;group:VideoGroup;choose:(file:File)=>void;
 selecting:boolean;selectionMessage?:string;initialConsent:boolean;validate:(conditions:string,stop:boolean)=>void;onSaved:()=>void}){
 const [a,setA]=useState<VideoAnalysis|null>(null)
 const [distance,setDistance]=useState('')
 const [busy,setBusy]=useState(false),[msg,message]=useState(''),[marks,mark]=useState<Mark[]>([])
 const audit=useRef<{at:string;action:string;marks:Mark[]}[]>([])
 function revise(next:Mark[],action:string){mark(next);confirm(false);audit.current.push({at:new Date().toISOString(),action,marks:next})}
 const [consent,agree]=useState(initialConsent||!!video),[confirmed,confirm]=useState(false),[done,finish]=useState(false)
 const [side,setSide]=useState(true),[manual,direction]=useState<1|-1|null>(null),[posture,setPosture]=useState('按已审核站姿')
 const walking=c.id<='M10'
 const detected=useMemo(()=>a&&walking?walkingDirection(a.frames):'unknown',[a,walking])
 const forward=detected==='left'?-1:detected==='right'?1:manual??1
 const needsDirection=walking&&detected==='unknown'&&c.id!=='M09'
 const mismatch=walking&&(c.id==='M09'?detected==='left'||detected==='right':detected==='toward'||detected==='away')
 const directionReady=!mismatch&&(!needsDirection||manual!==null)
 const op=useRef<AbortController|null>(null)
 const setup={task:'stand_quiet' as const,metric:c.id,nearSide:side?'left' as const:'right' as const,hand:'right' as const,lightPoint:null,buttonPoint:null}
 function release(){op.current?.abort();op.current=null}
 useEffect(()=>()=>release(),[])
 function reset(){release();started.current=null;direction(null);setDistance('');setBusy(false);setA(null);mark([]);audit.current=[];confirm(false);message('')}
 async function run(){
  if(!video||op.current||selecting)return
  const ctrl=new AbortController();op.current=ctrl;setBusy(true)
  try{
   const result=await analyzeVideo(video.file,video.url,setup,false,ctrl.signal,p=>{
    if(op.current===ctrl)message('分析中 · '+p.processed+' 帧')})
   if(op.current===ctrl){setA(result);message(isAutoGait(c.id)?'已分析姿态，请核对选取的区间。':'待人工复核')}
  }catch(e){if(op.current===ctrl)message(ctrl.signal.aborted?'已取消分析':String(e instanceof Error?e.message:e))}
  finally{if(op.current===ctrl){op.current=null;setBusy(false)}}
 }
 const started=useRef<string|null>(null)
 useEffect(()=>{
   if(!isAutoGait(c.id)||!video||!consent||done||selecting||a||busy||started.current===video.id)return
   // Defer one turn so development StrictMode cleanup cancels only the scheduled start.
   const timer=setTimeout(()=>{started.current=video.id;void run()},0)
   return ()=>clearTimeout(timer)
 },[video,consent,done,selecting,a,busy,c.id])
 const reviewed=useMemo(()=>a&&confirmed&&directionReady?reviewMetric(c.id,a,marks,side,forward):null,[a,confirmed,directionReady,c.id,marks,side,forward])
 const reading=reviewed?.reading??null
 function save(stop:boolean,automatic?:AutoReading){
  if(!video||done)return
  const conditions=JSON.stringify([c.view,setup.nearSide,walking&&(detected==='toward'||detected==='away')?detected:forward,posture,...(isAutoGait(c.id)?[gaitProtocol,automatic?.gait?.method??'unknown']:[])])
  const result=stop?null:automatic?automatic.reading:reading
  try{validate(conditions,stop);saveEntry({protocol:cycleProtocol,conditions,reviews:audit.current.length,quality:a?.quality.status,id:crypto.randomUUID(),videoId:video.id,metric:c.id,profile,cycle,phase,source:'local_video',date:new Date().toISOString(),marks,side:setup.nearSide,travelDirection:walking?(detected==='unknown'&&manual?(manual===1?'right':'left'):detected):undefined,direction:forward,posture,method:a?.metadata.method,reviewActions:audit.current,
   gait:automatic?.gait,explanation:automatic?.explanation||reviewed?.reason||undefined,reading:result,grade:stop||demoOnly[c.id]?null:automatic?.grade??(result?'B':'C'),status:stop?'安全中止':result?'已完成':demoOnly[c.id]?'待人工复核':'数据质量不足'})
   onSaved();release();setA(null);finish(true);message(stop?'安全中止，已保存摘要。':'本次评估摘要已保存。')
  }catch(error){message(error instanceof Error?error.message:'保存失败，请检查本地存储后重试。')}
 }
 return <section className="motor-video-panel"><h2>{c.name} · {phase}</h2><p>原视频仅在当前页面本地处理。刷新后需重新选择，历史仅保留摘要。</p>
 {msg&&<p role="status">{msg}</p>}{selectionMessage&&<p role="status">{selectionMessage}</p>}
 {consent&&<VideoUploadPanel video={video} group={group} choose={choose} busy={busy||selecting} previewVisible={!a&&!done} setup={setup}/>}
 {consent&&video&&!done&&c.id==='M03'&&<div className="video-review">
  <label>请输入所选行走片段对应的实际测量距离（米）。
   <input aria-label="实测距离（米）" inputMode="decimal" value={distance}
    aria-invalid={distance!==''&&measuredDistance(distance)===null} onChange={e=>setDistance(e.target.value)}/>
  </label>
  {distance!==''&&measuredDistance(distance)===null&&<p role="alert">请输入大于零的米数，例如 1.25。</p>}
  <p>沿行走方向测量第一个与最后一个清晰落脚点之间的地面距离。N 次连续交替落脚对应 N−1 个完整步；画面两端拍不全的步不计入。距离可随复核摘要单独保存，改变区间后需重新填写。</p>
 </div>}
 {!done&&<><label><input type="checkbox" checked={consent} onChange={e=>{agree(e.target.checked);reset()}}/> 成年人同意本地技术验证</label>
 {consent&&!video&&!busy&&<p>待上传视频</p>}
 {consent&&video&&!a&&<>{['M06','M07','M08','M10','M14'].includes(c.id)&&<label>靠近摄像头的一侧（用于选择测量关节） <select disabled={busy} value={side?'左':'右'} onChange={e=>setSide(e.target.value==='左')}><option>左</option><option>右</option></select></label>}
 {c.id==='M14'&&<label>坐位前伸方向 <select disabled={busy} value={forward} onChange={e=>direction(e.target.value==='-1'?-1:1)}><option value={1}>向右</option><option value={-1}>向左</option></select></label>}
 {c.id==='M12'&&<label>批准的站姿 <select value={posture} disabled={busy} onChange={e=>setPosture(e.target.value)}>{(supported?['按已审核站姿','批准的支持站立']:['按已审核站姿','并足','前后脚','经专业人员确认安全的单腿站立']).map(x=><option key={x}>{x}</option>)}</select></label>}
 <p>{c.capture.replace(/^\S+，/,'')}。开始前检查：{c.action}</p>
 <button disabled={busy||selecting} onClick={()=>void run()}>分析本地视频</button></>}
 {busy&&<button onClick={()=>op.current?.abort()}>取消分析</button>}
 {a&&walking&&<p>画面移动方向　{{left:'向左',right:'向右',toward:'朝镜头',away:'远离镜头',unknown:'未能自动确定'}[detected]}</p>}
 {a&&!directionReady&&<p>已处理 {a.frames.length} 帧，检测到人体 {a.frames.filter(f=>f.points.length>0).length} 帧。当前无法核实侧面行走事件。</p>}
 {a&&needsDirection&&<label>请核对侧面行走方向 <select value={manual??''} onChange={e=>{setDistance('');direction(e.target.value==='1'?1:e.target.value==='-1'?-1:null)}}><option value="">选择方向</option><option value="1">向右</option><option value="-1">向左</option></select></label>}
 {a&&mismatch&&<p>移动方向与本指标的拍摄视角不符，请选择对应机位的视频。</p>}
 {video&&a&&isAutoGait(c.id)&&<AutoGaitReview key={String(manual)} card={c} id={c.id} url={video.url} analysis={a} distance={distance} clearDistance={()=>setDistance('')} direction={forward===-1?-1:1} viewIssue={directionReady?undefined:mismatch?'移动方向与侧面直走协议不符，请更换机位。':'未能确认连续侧向前进。请核对动作和方向。'} onSave={value=>save(false,value)}/>}
 {video&&a&&!isAutoGait(c.id)&&<VideoAnalysisResult task="stand_quiet" url={video.url} analysis={a} events={emptyEvents} edit={()=>{}} poor={false} changePoor={()=>{}} saved={false} save={()=>{}} result={null}
 custom={{name:c.name,render:(time,current)=><div className="video-review">
 <p>全段姿态质量 {a.quality.confidence} · 有效帧 {(a.quality.coverage*100).toFixed(1)}%</p>
 <p>{demoOnly[c.id]??'按时间顺序选帧标记。确认所有可见事件，遗漏时请撤销并重选。'}</p>
 {labels[c.id]?.includes('基线开始')&&<p>静态基线区间用于测量参考躯干长度。先选姿势稳定的起止帧，再标记实际动作，两段分别参与归一化和动作测量。</p>}
 {(labels[c.id]??[]).map(l=><button key={l} disabled={!current||(marks.at(-1)?.time??-Infinity)>=time} onClick={()=>{revise([...marks,{label:l,time}],'标记'+l)}}>{({'基线开始':'标记静态基线开始','基线结束':'标记静态基线结束','开始':'标记动作开始','结束':'标记动作结束'} as Record<string,string>)[l]??l}</button>)}
 <ol>{marks.map(m=><li key={m.time}>{m.label} · {m.time.toFixed(3)} 秒</li>)}</ol>
 {!!marks.length&&<button onClick={()=>{revise(marks.slice(0,-1),'撤销末次标记')}}>撤销末次标记</button>}
 <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/> 已逐帧核对本任务的取景、标定、机位水平和全部事件；记录段内动作连续，没有漏记。无接触或换步时确认计数为零。</label>
 <MeasurementCard id={c.id} name={c.name} unit={c.unit} attempt={reviewed?.reason||'请完成本任务标记并确认复核。'} value={reading?.value} grade={reading?'B':demoOnly[c.id]?null:'C'}>
  {reading?.count!==undefined&&<p>人工确认计数 {reading.count} 次</p>}
 </MeasurementCard>
 {reading?.phases&&<p>各阶段用时 {reading.phases.map(n=>n.toFixed(2)).join(' / ')} 秒</p>}
 {!inspectionOnly&&<button onClick={()=>save(false)}>保存复核摘要</button>}</div>}}/>}
 {video&&!inspectionOnly&&<button onClick={()=>save(true)}>安全中止</button>}</>}</section>
}

