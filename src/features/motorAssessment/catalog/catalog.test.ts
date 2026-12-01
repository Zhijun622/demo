import {describe,it,expect,vi} from 'vitest'
import {catalog,demoOnly,groups} from './demoScoringProfile'
import {calculate,labels,type Mark} from './videoMetrics'
import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'
import {getMotorTaskEligibility} from '../taskAdaptation'
import {demoProfiles} from '../tasks/captureTasks'
const frames=Array.from({length:121},(_,i)=>({time:i/30,issues:[],points:Array.from({length:33},(_,j)=>({
 x:.2+j*.008+(j===15||j===16?i*.0002:0),y:.2+j*.009,visibility:1,presence:1})),duration:1/30,light:null,startedAt:0,completedAt:1}))
const data={frames,quality:{confidence:'A',rejectedTimestamps:0},metadata:{width:640,height:480}} as unknown as VideoAnalysis
describe('metric catalog and real input boundaries',()=>{
 it.each(catalog)('$id detail and fictional comparison',c=>{
  expect([c.points,c.formula,c.capture,c.action,c.ability,c.quality,c.missing].every(Boolean)).toBe(true)
  expect(c.preScore).toBeGreaterThanOrEqual(0);expect(c.postScore).toBeLessThanOrEqual(100)
  expect(c.postScore).toBeGreaterThan(c.preScore)
  expect(getMotorTaskEligibility(demoProfiles[0],c.task).status).toBe('eligible')
  if(demoOnly[c.id])expect(calculate(c.id,data,[],true,1)).toBeNull()
 })
 it('covers 20 IDs in seven display groups',()=>{
  expect(new Set(catalog.map(c=>c.id)).size).toBe(20)
  expect(new Set(catalog.map(c=>c.group)).size).toBe(groups.length)
 })
 it.each(catalog.filter(c=>labels[c.id]))('$id uses ordered evidence and rejects C',c=>{
  const required=labels[c.id]!
  const sequence=required.length===1?[required[0],required[0]]:required[0]==='左侧'?[...required,...required]:required
  const marks:Mark[]=sequence.map((label,i)=>({time:i/2,label}))
  const r=calculate(c.id,data,marks,true,1)
  expect(r?.value).toBeTypeOf('number')
  expect(calculate(c.id,data,[...marks].reverse(),true,1)).toBeNull()
  expect(calculate(c.id,{...data,quality:{...data.quality,confidence:'C'}},marks,true,1)).toBeNull()
  if(c.id==='M02')expect(r?.value).toBe(120)
  if(['M04','M05','M15'].includes(c.id))expect(r?.value).toBe(0)
  if(['M18','M19'].includes(c.id))expect(r).toEqual({value:1,count:1})
 })
})


import {saveEntry,entries,type Entry} from './reportRecords'
it('keeps profile, phase, cycle, zero and withheld results distinct',()=>{
 const storage:Record<string,unknown>={}
 Object.defineProperties(storage,{
  setItem:{value:(k:string,v:string)=>{storage[k]=v}},getItem:{value:(k:string)=>storage[k]??null}
 })
 vi.stubGlobal('localStorage',storage)
 try{
  const e:Entry={id:'pre',metric:'M19',profile:'A',cycle:'one',phase:'前测',date:'2026-01-01',
   source:'local_video',grade:'B',status:'已完成',marks:[],reading:{value:10,count:0}}
  saveEntry(e);saveEntry({...e,id:'stop',phase:'后测',grade:null,status:'安全中止',reading:null})
  saveEntry({...e,id:'poor',grade:'C',status:'数据质量不足',reading:null})
  saveEntry({...e,id:'other',profile:'B'});saveEntry({...e,id:'other-cycle',cycle:'two'})
  const rows=entries('A','one')
  expect(rows).toHaveLength(3)
  expect(rows.find(r=>r.id==='pre')?.reading?.count).toBe(0)
  expect(rows.filter(r=>r.id!=='pre').every(r=>r.reading===null)).toBe(true)
  expect(Object.keys(storage).every(k=>k.startsWith('rehab_motor_review_v1:'))).toBe(true)
 }finally{vi.unstubAllGlobals()}
})

it('measures knee excursion in pixel space and signed forward lean',()=>{
 const clip={...data,metadata:{...data.metadata,width:600,height:600},frames:data.frames.map((f,i)=>{
  const points=f.points.map(p=>p&&({...p}))
  const set=(j:number,x:number,y:number)=>{points[j]={x,y,visibility:1,presence:1}}
  set(23,.4,.4);set(25,.4,.6);set(27,i<10?.4:.6,i<10?.8:.6)
  set(11,.6,.2)
  return {...f,points}
 })}
 const interval=[{label:'开始',time:0},{label:'结束',time:1}]
 expect(calculate('M06',clip,interval.map(m=>({...m,label:'近侧着地'})),true,1)?.value).toBeCloseTo(90)
 expect(calculate('M08',clip,interval,true,1)?.value).toBeCloseTo(45)
 expect(calculate('M08',clip,interval,true,-1)?.value).toBeCloseTo(-45)
})
