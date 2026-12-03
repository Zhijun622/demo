import { useMemo, useState } from 'react'
import type { Card } from '../catalog/demoScoringProfile'
import { detectContacts, readGait, gaitProtocol, type GaitEvidence } from '../catalog/gaitDetection'
import { emptyEvents } from '../videoAnalysis/videoMeasurements'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import type { Entry } from '../catalog/reportRecords'
import {recommendWindow} from '../catalog/walkingTracks'
import FootTrajectories from './FootTrajectories'
import MeasurementCard from './MeasurementCard'
import VideoAnalysisResult from './VideoAnalysisResult'
import { measuredDistance } from '../catalog/measuredDistance'
import { contactAtFrame, reviewedContacts } from '../catalog/reviewedContacts'
import type {FootContact} from '../catalog/gaitDetection'

export type AutoReading = Pick<Entry,'reading'|'gait'|'grade'|'explanation'>
export default function AutoGaitReview({card,id,analysis,url,direction,viewIssue,onSave,distance,clearDistance}:{card:Card;id:'M02'|'M03'|'M04'|'M05';distance:string;clearDistance:()=>void;
  analysis:VideoAnalysis;url:string;direction:1|-1;viewIssue?:string;onSave:(result:AutoReading)=>void}) {
  const recommended=useMemo(()=>recommendWindow(analysis),[analysis])
  const [window,setWindow]=useState(recommended)
  const automatic=useMemo(()=>detectContacts(analysis,window.start,window.end,direction),[analysis,window,direction])
  const [manual,setManual]=useState(false)
  const [marks,setMarks]=useState<FootContact[]>([])
  const [confirmed,confirm]=useState(false)
  const evidence:GaitEvidence=manual?reviewedContacts(analysis,automatic,window.start,window.end,marks,confirmed):automatic
  const meters=measuredDistance(distance)
  const result=viewIssue?{reading:null,reason:viewIssue,steps:0}:readGait(id,evidence,meters)
  const phaseEstimate=!viewIssue&&id==='M02' && !!evidence.rhythm && (evidence.grade==='C'||evidence.path==='alternating')
  const method=phaseEstimate?'rhythm':evidence.path??'contact'
  const grade=result.reading?(phaseEstimate?'B':evidence.grade):'C'
  const selected=analysis.frames.filter(f=>f.time>=window.start && f.time<=window.end)
  const people=selected.filter(f=>f.points.length && !f.issues.includes('multiple')).length
  const minimum=id==='M04'||id==='M05'?3:2
  const [changes,setChanges]=useState<NonNullable<NonNullable<Entry['gait']>['review']>['changes']>([])
  function revise(next:FootContact[],action:string){
    next=[...next].sort((a,b)=>a.timestamp-b.timestamp)
    const ends=(xs:FootContact[])=>[xs[0],xs.at(-1)].map(e=>e?.sourceFrame+'-'+e?.side).join(':')
    if(ends(marks)!==ends(next))clearDistance()
    setChanges(rows=>[...rows,{at:new Date().toISOString(),action,before:marks.filter(e=>!next.includes(e)),after:next.filter(e=>!marks.includes(e))}])
    setMarks(next);confirm(false)
  }
  function resetInputs(){revise([],'重设复核范围或方式');clearDistance()}
  function change(time:number,bound:'start'|'end') {
    if(time===window[bound])return
    setWindow(value=>({...value,[bound]:time}))
    resetInputs()
  }
  return <VideoAnalysisResult task="stand_quiet" url={url} analysis={analysis} events={emptyEvents} edit={()=>{}}
    result={null} poor={false} changePoor={()=>{}} saved={false} save={()=>{}}
    contacts={evidence.events} custom={{name:card.name,help:'选择连续侧面直走的区间。逐帧查看候选，确认脚首次接触地面的时刻。',render:(time,current)=>
      <div className="video-review">
        <FootTrajectories analysis={analysis} start={window.start} end={window.end} time={time}/>
        <p>分析区间 {window.start.toFixed(3)}–{window.end.toFixed(3)} 秒</p>
        <button disabled={!current||time>=window.end} onClick={()=>change(time,'start')}>标记动作开始</button>
        <button disabled={!current||time<=window.start} onClick={()=>change(time,'end')}>标记动作结束</button>
        <button onClick={()=>{if(window.start!==recommended.start||window.end!==recommended.end){setWindow(recommended);resetInputs()}}}>使用系统推荐的完整行走片段</button>
        <p>推荐区间 {recommended.start.toFixed(2)}–{recommended.end.toFixed(2)} 秒 · 当前区间 {Math.max(0,window.end-window.start).toFixed(2)} 秒</p>
        <p>单人识别 {people}/{selected.length} 帧 · 双侧完整下肢 {Math.round(selected.length*evidence.coverage)} 帧</p>
        {evidence.sideCoverage&&<p>可跟踪足部轨迹　左 {Math.round(evidence.sideCoverage[0]*100)}% · 右 {Math.round(evidence.sideCoverage[1]*100)}% · 短缺口补偿 {evidence.filled??0} 个侧帧</p>}
        <p>双侧法至少需要 {minimum} 次交替落脚{id==='M02'?'；同侧估算至少 2 个完整周期，双足分合法至少 4 个实测峰。':'。'}</p>
        <p>自动候选 {automatic.events.length} 次 · 双侧关键点可用帧 {(100*evidence.coverage).toFixed(1)}%</p>
        {automatic.grade==='C'&&<p>{automatic.reason}</p>}
        {!viewIssue&&!automatic.viewConflict&&<label><input type="checkbox" checked={manual} onChange={e=>{setManual(e.target.checked);resetInputs()}}/>逐帧复核落脚</label>}
        {manual&&!viewIssue&&<div>
          <p>在侧面直走区间内，找到一只脚首次接触地面的帧，按人物自身的左右标记。每次落脚只标一次。</p>
          <button disabled={!!marks.length||!automatic.events.length} onClick={()=>revise(automatic.events.map(e=>({...e,verified:false})),'载入待确认候选')}>载入候选逐项复核</button>
          {(['left','right'] as const).map(side=>{
            const event=current?contactAtFrame(analysis,time,side):null
            const existing=marks.find(e=>e.timestamp===time)
            return <button key={side} disabled={!event||time<window.start||time>window.end}
              onClick={()=>{if(event)revise([...marks.filter(e=>e.timestamp!==time),{...event,verified:true}],existing?'修改并确认当前事件':'新增并确认事件')}}>标记{side==='left'?'左':'右'}脚落地</button>
          })}
          <button disabled={!marks.length} onClick={()=>revise(marks.slice(0,-1),'撤销末次落脚')}>撤销末次落脚</button>
          <label><input type="checkbox" disabled={marks.length<2} checked={confirmed} onChange={e=>confirm(e.target.checked)}/>已核对侧面机位、连续落脚、左右及首末位置</label>
        </div>}
        {evidence.events.length>0&&<details open><summary>{manual?'人工标记落脚':'自动候选（需核对侧别与接触）'}</summary><ol className="gait-events">
          {evidence.events.map(event=><li key={event.eventId} data-side={event.side}>
            {event.timestamp.toFixed(3)} 秒 · {event.identity==='UNKNOWN'?'侧别待核对':event.side==='left'?'左脚':'右脚'} · 第 {event.sourceFrame} 帧 · {event.confidence} · {event.issue|| (event.eventType==='excursion_peak'?'前摆峰':'接触')} {manual&&(event.verified?'已逐帧确认':'待确认')}
            {manual&&<button onClick={()=>revise(marks.filter(e=>e!==event),'删除事件')}>删除第 {event.sourceFrame} 帧事件</button>}
          </li>)}
        </ol></details>}
        <MeasurementCard id={id} name={card.name} unit={card.unit} value={result.reading?.value} grade={grade} attempt={result.reason}>
          {phaseEstimate&&<p>{result.reason} 分合峰源时间（秒）：{evidence.rhythm!.times.map(t=>t.toFixed(3)).join('、')}。</p>}
          {method==='stride'&&<p>{evidence.reason} 观察到 {evidence.events.length-1} 个同侧完整周期。</p>}
          {grade!=='C' && !phaseEstimate && method!=='stride'&&<p>有效落脚 {evidence.events.length} 次 · 完整步数 {result.steps}{id==='M03'&&result.reading?' · 实测 '+meters+' m':''}</p>}
          <p>实际源采样率 {evidence.fps.toFixed(1)} FPS · 自动识别结果用于视频技术估计。</p>
        </MeasurementCard>
        <button disabled={id==='M03'&&distance!==''&&meters===null} onClick={()=>onSave({reading:result.reading,grade,explanation:result.reason,gait:{
          review:{original:automatic.events,changes,confirmed:manual&&confirmed,distanceEndpoints:id==='M03'&&result.reading?[evidence.events[0].sourceFrame,evidence.events.at(-1)!.sourceFrame]:null},protocol:gaitProtocol,events:evidence.events,start:window.start,end:window.end,steps:result.reading?result.steps:0,method,compensatedSideFrames:evidence.compensated,phaseTimes:phaseEstimate?evidence.rhythm?.times:undefined,compensatedTimes:evidence.rhythm?.filledTimes,
          distance:id==='M03'&&meters!==null&&meters>0&&Number.isFinite(meters)?meters:null,coverage:evidence.coverage,fps:evidence.fps
        }})}>保存复核摘要</button>
      </div>}} />
}

