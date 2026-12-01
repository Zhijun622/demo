import { describe,it,expect } from 'vitest'
import { detectContacts,readGait } from './gaitDetection'
import { currentVideoRow,groupFor,slotKey,videoCollection } from './videoCollection'
import type { AnalyzedFrame } from '../videoAnalysis/videoQualityChecker'
import type { VideoAnalysis } from '../videoAnalysis/videoPoseAnalyzer'

function walking(fps=60, duration=6):VideoAnalysis {
  const frames:AnalyzedFrame[]=Array.from({length:fps*duration+1},(_,i)=>{
    const time=i/fps
    const points:AnalyzedFrame['points'][number][]=Array(33).fill(null)
    for(const side of [0,1]){
      const offset=.5+side*.5
      const stride=Math.floor(time-offset)
      const phase=time-offset-stride
      const swing=Math.max(0,(phase-.58)/.42)
      const x=.18+(offset+stride)*.10+.038+.10*(3*swing*swing-2*swing*swing*swing)
      const lift=Math.sin(swing*Math.PI)**2*.065
      const point=(x:number,y:number)=>({x,y,presence:1,visibility:1})
      points[23+side]=point(.18+time*.10,.43)
      points[25+side]=point((.18+time*.10+x)/2,.61-lift*.33)
      points[27+side]=point(x,.77-lift)
      points[29+side]=point(x-.014,.83-lift)
      points[31+side]=point(x+.018,.83-lift)
    }
    return {time,points,duration:1/fps,issues:[],light:null,startedAt:0,completedAt:1}
  })
  return {frames,metadata:{width:640,height:480,duration,estimatedFrameRate:fps},quality:{confidence:'A',rejectedTimestamps:0}} as VideoAnalysis
}
describe('automatic feet events and calibrated step length',()=>{
  it('detects the 11 complete alternating contacts in a ground-truth trajectory',()=>{
    const data=walking()
    const evidence=detectContacts(data,.1,5.65,1)
    expect(evidence.grade).not.toBe('C')
    expect(evidence.events).toHaveLength(11)
    evidence.events.forEach((event,i)=>{
      expect(event.side).toBe(i%2?'right':'left')
      expect(Math.abs(event.timestamp-(.5+i*.5))).toBeLessThan(.09)
      expect(data.frames[event.sourceFrame-1].time).toBe(event.timestamp)
    })
    expect(readGait('M03',evidence,5)).toMatchObject({steps:10,reading:{value:.5}})
    expect(readGait('M02',evidence,null).reading?.value).toBeCloseTo(120)
    expect(readGait('M04',evidence,null).reading?.value).toBeCloseTo(0)
    expect(readGait('M05',evidence,null).reading?.value).toBeCloseTo(0)
  })
  it.each([null,0,-5,Infinity,NaN])('rejects invalid distance %s',distance=>{
    const evidence=detectContacts(walking(),.1,5.65,1)
    expect(readGait('M03',evidence,distance).reading).toBeNull()
  })
  it('uses only the selected PTS interval',()=>{
    const clip=walking()
    const evidence=detectContacts(clip,1.1,3.65,1)
    expect(evidence.events).toHaveLength(5)
    expect(evidence.events.every(e=>e.timestamp>=1.1&&e.timestamp<=3.65)).toBe(true)
    expect(detectContacts(clip,3.65,1.1,1).grade).toBe('C')
  })
  it('rejects obscured points and insufficient FPS',()=>{
    const clip=walking()
    clip.frames[90].points=[]
    expect(detectContacts(clip,.1,5.65,1).grade).toBe('C')
    expect(detectContacts(walking(10),.1,5.6,1).grade).toBe('C')
  })
  it('rejects duplicate sides and insufficient events',()=>{
    const evidence=detectContacts(walking(),.1,5.65,1)
    expect(readGait('M05',{...evidence,events:evidence.events.map(e=>({...e,side:'left'}))},null).reading).toBeNull()
    expect(readGait('M03',{...evidence,events:[]},5).reading).toBeNull()
  })
})
it('deduplicates all 20 metrics into 8 phase-scoped video slots',()=>{
  expect(new Set(videoCollection.flatMap(group=>[...group.metrics])).size).toBe(20)
  const v1=groupFor('M01').id
  expect(['M02','M03','M04','M05','M06','M07','M08','M10'].every(id=>groupFor(id as 'M01').id===v1)).toBe(true)
  const key=slotKey('a','前测',v1)
  const previous={metric:'M03' as const,phase:'前测',videoId:'old'}
  expect(currentVideoRow(previous,'a',{[key]:'old'})).toBe(true)
  expect(currentVideoRow(previous,'a',{[key]:'new'})).toBe(false)
  expect(currentVideoRow(previous,'b',{[key]:'new'})).toBe(true)
  expect(currentVideoRow({...previous,metric:'M09'},'a',{[key]:'new'})).toBe(true)
})


import {recommendWindow,walkingDirection} from './walkingTracks'
import {reviewMetric} from './videoMetrics'
describe('video tolerance and estimation boundaries',()=>{
 it.each([24,30,60])('uses raw events across scattered short gaps at %i fps',fps=>{
   const clip=walking(fps)
   clip.frames.forEach((f,i)=>{if(i%7===2)for(const j of [27,29,31])f.points=[...f.points.slice(0,j),null,...f.points.slice(j+1)]})
   const ev=detectContacts(clip,0,6,1),r=readGait('M02',ev,null)
   expect(ev.coverage).toBeGreaterThan(.80);expect(ev.coverage).toBeLessThan(.90)
   expect(r.reading?.value).toBeCloseTo(120,-1)
   for(const t of ev.rhythm?.times??[])expect(clip.frames.find(f=>f.time===t)?.points[27]).toBeTruthy()
   expect(clip.frames[2].points[27]).toBeNull()
 })
 it('estimates cadence from strides without manufacturing opposite contacts or asymmetry',()=>{
   const clip=walking(30)
   for(const f of clip.frames)f.points=f.points.map((p,j)=>[28,30,32].includes(j)?null:p)
   const ev=detectContacts(clip,0,6,1)
   expect(ev.path).toBe('stride')
   expect(ev.events.every(e=>e.side==='left')).toBe(true)
   expect(readGait('M02',ev,null).reading?.value).toBeCloseTo(120,-1)
   for(const id of ['M03','M04','M05'] as const)expect(readGait(id,ev,5).reading).toBeNull()
 })
 it('recommends a continuous window after tracking loss and withholds a short interval',()=>{
   const clip=walking(30)
   clip.frames.slice(0,21).forEach(f=>{f.issues=['absent'];f.points=[]})
   expect(recommendWindow(clip)).toEqual({start:.7,end:6})
   const ev=detectContacts(clip,1,1.1,1)
   expect(readGait('M02',ev,null).reading).toBeNull();expect(ev.reason.length).toBeGreaterThan(0)
 })
 it('rejects stationary motion and distinguishes depth direction',()=>{
   const clip=walking(30)
   const stationary=clip.frames.map(f=>({...f,points:clip.frames[0].points}))
   expect(walkingDirection(stationary)).toBe('unknown')
   expect(readGait('M02',detectContacts({...clip,frames:stationary},0,6,1),null).reading).toBeNull()
   for(const f of clip.frames){f.points=f.points.map((p,i)=>[11,12,23,24].includes(i)?{x:.5,y:i<20?.45-f.time*.04:.55,visibility:1}:p)}
   expect(walkingDirection(clip.frames)).toBe('toward')
   expect(walkingDirection([...clip.frames].reverse())).toBe('away')
 })
 it('can measure knee excursion with the far leg and toes missing',()=>{
   const clip=walking(30)
   clip.quality.confidence='C'
   for(const f of clip.frames)f.points=f.points.map((p,j)=>[24,26,28,29,30,31,32].includes(j)?null:p)
   const marks=[{label:'近侧着地',time:1},{label:'近侧着地',time:2}]
   expect(reviewMetric('M06',clip,marks,true,1).reading?.value).toBeTypeOf('number')
   expect(reviewMetric('M06',clip,marks,false,1).reading).toBeNull()
 })
})
