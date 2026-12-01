import { consistentWalkingTime, explainChange, explainReading, interpretation } from '../catalog/metricInterpretation'
import {useState} from 'react'
import {catalog,demoLabel,demoOnly,formatReading,groups,type Card} from '../catalog/demoScoringProfile'
import {entries,type Entry} from '../catalog/reportRecords'
import {readVideoRecords} from '../videoAnalysis/videoRecords'
import {getMotorTaskEligibility} from '../taskAdaptation'
import {profileLabel} from '../tasks/captureTasks'
import type {MotorAssessmentProfile} from '../../../types/motorAssessment'
import {Child} from './FilmingGuide'
import {motorSafetyPrompts} from '../safetyPrompts'
const reasons=[
 '同样走十米，速度可以反映日常短距离移动所需的时间。','一分钟走多少步，有助于了解这段路的行走节奏。','一步向前走多远，有助于描述向前推进的方式。','平均步速接近时，每一步耗时仍可能忽长忽短。','分别看左右步时，可以发现平均值掩盖的两侧差异。','膝盖在一个步态周期弯伸多少，有助于描述腿部动作幅度。','观察髋部弯伸，有助于了解大腿相对躯干的活动范围。','侧面观察前倾，可描述走路时上身的朝向。','正面观察左右摆动，可描述直走时上身移动的范围。','摆动期脚尖与地面的间隔有助于观察抬脚过程。','双臂分别伸手，可以看出一侧是否比另一侧触及更远。','即使站立时间相同，上身左右摆动的范围也可能不同。','持续计时可描述在约定支撑下维持站姿的时间。','以躯干尺寸作参照，可描述一次主动前伸的相对距离。','左右交替碰目标的间隔反映双手节奏是否均匀。','分别观察两手何时开始移动，可描述启动的同步程度。','连续完成起立、行走、转身和坐回，能观察日常移动任务的整体耗时。','同时看耗时和换步数，有助于理解完成转向的方式。','同时记录通过时间和接触次数，可观察速度与避障表现。','从看到灯亮到确认按键的间隔，描述这项提示任务中的响应表现。']
const observations=['同样十米的路程用时缩短','每分钟完成的步数增加','平均每一步向前的距离增加','相邻步时的相对波动减小','左右脚步时的差异缩小','侧面可见的膝屈伸范围增大','髋部二维屈伸范围增大','走路时的躯干前倾角减小','直线行走时躯干左右摆动减小','脚尖离地代理值增大','左右手触及范围更接近','所选站立窗口中的二维摆幅减小','相同支撑条件下站立时间延长','前伸距离相对躯干长度增加','交替触及的间隔更均匀','双手开始动作的时间差缩小','完成起立至坐回的时间缩短','转身用时缩短，换步次数减少','绕障用时缩短，碰到障碍的次数减少','绿灯至可见按键的估计时间缩短']
const idx=(c:Card)=>Number(c.id.slice(1))-1
const ranking=[...catalog].sort((a,b)=>(b.postScore-b.preScore)-(a.postScore-a.preScore))
export function MetricDetail({c}:{c:Card}){
 const seated=['上肢触及','双手协调','红绿灯反应'].includes(c.family)
 return <section className="motor-video-panel"><small>{c.id} · {c.family} · {c.mode}</small><h2>{c.name}</h2>
 <h3>本动作评估什么能力？</h3><p><strong>{c.ability}</strong>。{reasons[idx(c)]}</p>
 <svg viewBox="0 0 320 145" role="img" aria-label={c.family+'动作与'+c.view+'固定机位'} style={{width:'min(100%,360px)',background:'#e2f3eb',borderRadius:12}}>
 <Child x={90} y={47} seated={seated} side={c.view.includes('侧')}/>
 {c.family==='绕障碍'&&<path d="m140 120 10-23 10 23Z" fill="#d88742"/>}
 {c.family==='起立、行走与转身'&&<g stroke="#526f75" strokeWidth="4" fill="none"><path d="M30 69v34h32m-28 0v20m25-20v20M125 109h47q17-14-7-17m2-5-9 5 9 4"/></g>}
 {c.family==='直线行走'&&<path d="M48 116v14m110-14v14m-100-6h88" stroke="#547683" strokeWidth="3"/>}
 {c.family==='双手协调'&&<g fill="#519887"><circle cx="44" cy="65" r="8"/><path d="m45 81 5 5 4-7"/></g>}
 {c.family==='红绿灯反应'&&<g><rect x="133" y="25" width="40" height="25" rx="3" fill="#34515b"/><circle cx="145" cy="38" r="6" fill="#e09e87"/><circle cx="162" cy="38" r="6" fill="#60c499"/></g>}
 {seated&&<circle cx="147" cy="65" r="8" fill="#d88742"/>}
 <path d="M20 126h274M173 83l46-24m-7 0h7v7" stroke="#658980" fill="none"/>
 <rect x="219" y="35" width="38" height="23" rx="5" fill="#294d58"/><circle cx="240" cy="46" r="6" fill="#94d4cc"/>
 <text x="193" y="84" fontSize="13">{c.view}固定机位</text></svg>
 <h3>怎么做</h3><p>{c.action}</p>
 <p><strong>摄像机位置</strong>　{c.view}固定机位。{c.id==='M01'?'躯干与实测相距 10 米的两条线必须全程同框。':c.capture.replace(/^\S+，/,'')}</p>
 <p><strong>画面和识别部位</strong>　{c.points}</p><p><strong>关键观察</strong>　{interpretation[c.id].measure}。{interpretation[c.id].boundary}</p>
 <p><strong>输出</strong>　{c.name}（{c.unit}{c.count?'、次':''}）。{demoOnly[c.id]??c.missing}</p><details><summary>识别、计算和质量要求</summary><p>{c.points}</p><p>{c.formula}</p><p>{c.quality}</p><p>{c.missing}</p></details>
 {demoOnly[c.id]&&<p>{demoOnly[c.id]}。可分析录像画面，数值仅在虚构案例展示。</p>}
 <details><summary>安全提醒</summary>{Object.values(motorSafetyPrompts).map(x=><p key={x.id}>{x.trigger}</p>)}</details></section>
}
export function videoRows(profile:string,cycle:string){
 const rows=entries(profile,cycle)
 for(const r of readVideoRecords(profile)){
  if(r.cycle!==cycle||!r.phase)continue
  for(const m of r.metricResults){
   const stats=m.status==='valid'?m.supportingStats:undefined
   const duration=stats?.elapsedSeconds, distance=stats?.verifiedDistanceM
   const passesTiming = m.status!=='valid'||m.metricId!=='M01'||typeof m.value==='number'&&consistentWalkingTime(r.eventAnnotations.start,r.eventAnnotations.end,m.value,duration,distance)
   const valid=r.analysisStatus!=='safety-aborted'&&m.status==='valid'&&typeof m.value==='number'&&Number.isFinite(m.value)&&passesTiming
   const timing=r.trialTiming??[]
   const reaction=m.metricId==='M20'&&r.trialTiming?{
     eligible:timing.filter(t=>t.status==='eligible').length,
     noResponse:timing.filter(t=>t.status==='no_response').length,
     invalid:timing.filter(t=>t.status==='invalid').length,
     pending:timing.filter(t=>t.status==='needs_review').length,
   }:undefined
   rows.push({reaction,videoId:r.videoId,id:r.assessmentSessionId,profile,cycle,phase:r.phase,source:'local_video',metric:m.metricId,date:r.createdAt,
   protocol:r.assessmentProtocol, conditions:r.conditions, quality:r.qualityStatus, reviews:r.reviewActions.length, duration, distance,
   explanation:'reason' in m?m.reason:passesTiming?undefined:'源帧时间、距离与保存速度不一致，待人工复核。',
   endReason:r.endReason, side:r.nearSide??r.regions.hand??undefined, posture:JSON.stringify([r.taskSetup,r.stance]), grade:passesTiming||r.analysisStatus==='safety-aborted'?m.confidence:'C',reading:valid&&typeof m.value==='number'?{value:m.value}:null,marks:[],
   status:r.analysisStatus==='safety-aborted'?'安全中止':valid?'已完成':(!passesTiming||m.status==='needs_review')?'待人工复核':'数据质量不足'})}}
 return rows.sort((a,b)=>b.date.localeCompare(a.date))
}
export function Portfolio({demo,profile,cycle,rows}:{demo:boolean;profile:MotorAssessmentProfile;cycle:string;rows:Entry[]}){
 const [expanded,expand]=useState('')
 const [view,setView]=useState('前后对比')
 const date=demo?'2026-11-01 / 2026-11-15':rows[0]?.date.slice(0,10)??'尚未采集'
 return <section className="motor-video-panel"><h2>{demo?'演示儿童 A':'视频评估'} · 运动表现报告</h2>
 <p className="video-notice">{demo?demoLabel:'本地视频测量 · 尚无经验证的评分标准'}</p>
 <p>{demo?'虚构档案 · GMFCS II · 演示周期 01':profileLabel(profile)+' · '+cycle} · {date} · {demo?'案例完整':rows.length?'已保存摘要':'待评估'}</p>
 <h3>整体运动功能概览</h3>
 <div className="video-task-grid">{groups.map(g=>{const set=catalog.filter(c=>c.group===g)
 const avg=(post:boolean)=>Math.round(set.reduce((n,c)=>n+(post?c.postScore:c.preScore),0)/set.length)
 const missing=set.filter(c=>demo||!rows.some(r=>r.metric===c.id&&r.reading))
 return <section className="video-task-card" key={g}><h3>{g}</h3><small>{set.map(c=>c.id).join(' · ')}</small>
 {demo&&<p>前测 {avg(false)} <meter min="0" max="100" value={avg(false)}/><br/>后测 {avg(true)} <meter min="0" max="100" value={avg(true)}/>（+{avg(true)-avg(false)}）</p>}
 <p>{['综合观察走得多快、每一步是否均匀以及两侧是否对称。','描述下肢弯伸和躯干姿势的二维表现。','观察摆动期脚尖与地面的相对距离。','结合站立时长和摆幅观察同一站姿的表现。','分别观察伸手距离、交替节奏和双手启动时差。','结合移动耗时、换步及接触次数观察完成任务的方式。','描述提示出现到可见按键之间的时间。'][groups.indexOf(g)]}</p>{!demo&&<p>尚无真实测量值：{missing.map(c=>c.id).join('、')||'无'}</p>}</section>})}</div>
 {demo&&<nav className="motor-tabs" aria-label="报告时点">{['前测','后测','前后对比'].map(v=><button key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v}</button>)}</nav>}
 <div style={{overflowX:'auto'}}><table className="motor-report"><caption>20 项指标 · {demo?view:'前后对照'}</caption><thead><tr>{(demo?(view==='前后对比'?['指标','评估能力','前测结果','后测结果','前测演示分','后测演示分','变化']:['指标','评估能力',view+'结果',view+'演示分']):['指标','评估能力','前测结果','后测结果','测量变化']).map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{catalog.map(c=>{
 const fit=getMotorTaskEligibility(profile,c.task)
 const prev=rows.find(r=>r.metric===c.id&&r.phase==='前测'),post=rows.find(r=>r.metric===c.id&&r.phase==='后测')
 const comparable=prev?.status==='已完成'&&post?.status==='已完成'&&!demoOnly[c.id]&&!!prev?.conditions&&prev.conditions===post?.conditions&&prev.protocol===post?.protocol&&prev.grade!=='C'&&post?.grade!=='C'
 const display=(r:Entry|undefined)=>demoOnly[c.id]?'演示专用':r?.reading&&r.grade!=='C'&&r.status==='已完成'?formatReading(r.reading.value,c.unit)+' '+c.unit+(r.reading.count!==undefined?' / '+r.reading.count+' 次':''):r?.status??(fit.status==='not_applicable'?'不适用':'未开始')
 const demoVal=(v:number,i:number)=>v+' '+c.unit+(c.count?' / '+c.count[i]+' 次':'')
 const cells=[c.id+' '+c.name,c.ability,demo?demoVal(c.pre,0):display(prev),demo?c.preScore:'—',demo?demoVal(c.post,1):display(post),demo?c.postScore:'—',demo?'+'+(c.postScore-c.preScore)+' 分':prev?.reading&&post?.reading&&comparable?formatReading(post.reading.value-prev.reading.value,c.unit)+' '+c.unit:'—']
 return <ReportRow key={c.id} cells={!demo?[cells[0],cells[1],cells[2],cells[4],cells[6]]:view==='前后对比'?[cells[0],cells[1],cells[2],cells[4],cells[3],cells[5],cells[6]]:[cells[0],cells[1],...cells.slice(view==='前测'?2:4,view==='前测'?4:6)]}
 open={expanded===c.id} toggle={()=>expand(expanded===c.id?'':c.id)}
 detail={<><p><strong>为什么评估</strong>　{reasons[idx(c)]}</p>{demo?<p>{observations[idx(c)]}。前测 {demoVal(c.pre,0)}，后测 {demoVal(c.post,1)}；演示分 {c.preScore}/100 → {c.postScore}/100（+{c.postScore-c.preScore}）。</p>:<p>人工复核状态：前测 {prev?.status??'未开始'}，后测 {post?.status??'未开始'}。{c.id==='M13'&&('站立结束原因：前测 '+(prev?.endReason??'未记录')+'，后测 '+(post?.endReason??'未记录'))}</p>}<p>{c.action} {c.meaning}</p><p>{c.points}</p><p>{c.formula}</p><p>{demo?demoLabel+'。前后分按虚构剧情目标 '+c.target+' '+c.unit+' 的接近程度计算，质量等级不适用。':'来源：本地视频。前测质量 '+(prev?.grade??'—')+'，后测质量 '+(post?.grade??'—')+'。仅比较相同拍摄、动作与支撑条件。'}</p>{!demo&&<>{[prev,post].map((row,i)=>row&&<div key={row.id}><strong>{i?'后测':'前测'}</strong><p>{explainReading(c,row)}</p>{row.reaction&&<p>合格 {row.reaction.eligible} · 无响应 {row.reaction.noResponse} · 无效 {row.reaction.invalid} · 待复核 {row.reaction.pending}</p>}
 <p>技术置信度 {row.grade??'—'} · {row.status} · 人工复核 {row.reviews??0} 次{row.quality?' · '+({ready:'可分析',limited:'部分条件受限',retake:'建议重拍',undecodable:'无法解码'}[row.quality]??'待核对'):''}</p></div>)}<p>{demoOnly[c.id]??explainChange(c,prev,post)}</p></>}
 <p>{interpretation[c.id].boundary}</p><p>{c.missing}</p>{demo&&c.count&&<p>此项演示分综合耗时和{c.id==='M18'?'换步':'碰撞'}次数，两项各占一半。</p>}
 {!demo&&post?.reading?.phases&&<p>后测各阶段用时 {post.reading.phases.map(x=>x.toFixed(2)).join(' / ')} 秒</p>}</>}/>}
 )}</tbody></table></div><h3>如何理解本次结果</h3>{demo?<><p>按本案例的固定演示分比较，{ranking[0].name}变化较大（+{ranking[0].postScore-ranking[0].preScore} 分），对应的任务表现是{observations[idx(ranking[0])]}。{ranking.at(-1)!.name}变化较小（+{ranking.at(-1)!.postScore-ranking.at(-1)!.preScore} 分），对应{observations[idx(ranking.at(-1)!)]}。</p><p>分数取决于虚构案例的目标设置。步行过线计时与按键时间仍需独立参照，儿童实际表现和训练效果需另行验证。</p></>:<p>请在相同支撑和任务条件下查看两次测量。尚无经验证的评分标准。</p>}</section>
}
function ReportRow({cells,open,toggle,detail}:{cells:(number|string)[];open:boolean;toggle:()=>void;detail:import('react').ReactNode}){
 return <><tr><th><button aria-expanded={open} onClick={toggle}>{cells[0]}</button></th>{cells.slice(1).map((v,i)=><td key={i}>{v}</td>)}</tr>{open&&<tr><td colSpan={cells.length}>{detail}</td></tr>}</>
}

