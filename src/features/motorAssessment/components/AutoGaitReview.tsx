import { useMemo, useState } from 'react'
import type { Card } from '../catalog/demoScoringProfile'
import { detectContacts, readGait, gaitProtocol, type GaitEvidence } from '../catalog/gaitDetection'
import { emptyEvents } from '../videoAnalysis/videoMeasurements'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'
import type { Entry } from '../catalog/reportRecords'
import {recommendWindow} from '../catalog/walkingTracks'
import MeasurementCard from './MeasurementCard'
import VideoAnalysisResult from './VideoAnalysisResult'

export type AutoReading = Pick<Entry,'reading'|'gait'|'grade'|'explanation'>
export default function AutoGaitReview({card,id,analysis,url,direction,viewIssue,onSave}:{card:Card;id:'M02'|'M03'|'M04'|'M05';
  analysis:VideoAnalysis;url:string;direction:1|-1;viewIssue?:string;onSave:(result:AutoReading)=>void}) {
  const recommended=useMemo(()=>recommendWindow(analysis),[analysis])
  const [window,setWindow]=useState(recommended)
  const [distance,setDistance]=useState('')
  const evidence:GaitEvidence=useMemo(()=>detectContacts(analysis,window.start,window.end,direction),[analysis,window,direction])
  const meters=distance.trim()===''?null:Number(distance)
  const result=viewIssue?{reading:null,reason:viewIssue,steps:0}:readGait(id,evidence,meters)
  const phaseEstimate=!viewIssue&&id==='M02' && !!evidence.rhythm && (evidence.grade==='C'||evidence.path==='alternating')
  const method=phaseEstimate?'rhythm':evidence.path??'contact'
  const grade=result.reading?(phaseEstimate?'B':evidence.grade):'C'
  const selected=analysis.frames.filter(f=>f.time>=window.start && f.time<=window.end)
  const people=selected.filter(f=>f.points.length && !f.issues.includes('multiple')).length
  const minimum=id==='M04'||id==='M05'?3:2
  function change(time:number,bound:'start'|'end') {
    setWindow(value=>({...value,[bound]:time}))
    setDistance('')
  }
  return <VideoAnalysisResult task="stand_quiet" url={url} analysis={analysis} events={emptyEvents} edit={()=>{}}
    result={null} poor={false} changePoor={()=>{}} saved={false} save={()=>{}}
    contacts={evidence.events} custom={{name:card.name,help:'选择连续侧面直走的区间。系统自动找出左右脚的落地时刻。',render:(time,current)=>
      <div className="video-review">
        <p>分析区间 {window.start.toFixed(3)}–{window.end.toFixed(3)} 秒</p>
        <button disabled={!current||time>=window.end} onClick={()=>change(time,'start')}>标记动作开始</button>
        <button disabled={!current||time<=window.start} onClick={()=>change(time,'end')}>标记动作结束</button>
        <button onClick={()=>{setWindow(recommended);setDistance('')}}>使用系统推荐的完整行走片段</button>
        <p>推荐区间 {recommended.start.toFixed(2)}–{recommended.end.toFixed(2)} 秒 · 当前区间 {Math.max(0,window.end-window.start).toFixed(2)} 秒</p>
        <p>单人识别 {people}/{selected.length} 帧 · 双侧完整下肢 {Math.round(selected.length*evidence.coverage)} 帧</p>
        {evidence.sideCoverage&&<p>可跟踪足部轨迹　左 {Math.round(evidence.sideCoverage[0]*100)}% · 右 {Math.round(evidence.sideCoverage[1]*100)}% · 短缺口补偿 {evidence.filled??0} 个侧帧</p>}
        <p>双侧法至少需要 {minimum} 次交替落脚{id==='M02'?'；同侧估算至少 2 个完整周期，双足分合法至少 4 个实测峰。':'。'}</p>
        <p>自动候选 {evidence.events.length} 次 · 双侧关键点可用帧 {(100*evidence.coverage).toFixed(1)}%</p>
        {evidence.events.length>0&&<details open><summary>自动落脚记录</summary><ol className="gait-events">
          {evidence.events.map(event=><li key={event.eventId} data-side={event.side}>
            {event.timestamp.toFixed(3)} 秒 · {event.side==='left'?'左脚':'右脚'} · 第 {event.sourceFrame} 帧 · {event.confidence}
          </li>)}
        </ol></details>}
        {id==='M03'&&<><label>首末两个有效落脚位置之间的实测距离（米）
          <input type="number" min="0" step="any" value={distance} disabled={evidence.grade==='C'}
            onChange={event=>setDistance(event.target.value)} /></label>
          <p>请用这两次落脚在地面上的位置测距。区间改变后需重新填写。</p></>}
        <MeasurementCard id={id} name={card.name} unit={card.unit} value={result.reading?.value} grade={grade} attempt={result.reason}>
          {phaseEstimate&&<p>{result.reason} 识别到 {evidence.rhythm!.times.length} 个分合峰。</p>}
          {method==='stride'&&<p>{evidence.reason} 观察到 {evidence.events.length-1} 个同侧完整周期。</p>}
          {grade!=='C' && !phaseEstimate && method!=='stride'&&<p>有效落脚 {evidence.events.length} 次 · 完整步数 {result.steps}{id==='M03'&&result.reading?' · 实测 '+meters+' m':''}</p>}
          <p>实际源采样率 {evidence.fps.toFixed(1)} FPS · 自动识别结果用于视频技术估计。</p>
        </MeasurementCard>
        <button onClick={()=>onSave({reading:result.reading,grade,explanation:result.reason,gait:{
          protocol:gaitProtocol,events:evidence.events,start:window.start,end:window.end,steps:result.reading?result.steps:0,method,compensatedSideFrames:evidence.compensated,phaseTimes:phaseEstimate?evidence.rhythm?.times:undefined,compensatedTimes:evidence.rhythm?.filledTimes,
          distance:id==='M03'&&meters!==null&&meters>0&&Number.isFinite(meters)?meters:null,coverage:evidence.coverage,fps:evidence.fps
        }})}>保存复核摘要</button>
      </div>}} />
}

