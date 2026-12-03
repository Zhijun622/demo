import {expect,it} from 'vitest'
import {identityIssue} from './footIdentity'
import {footTrajectories} from './footTrajectories'
import {contactAtFrame,reviewedContacts} from './reviewedContacts'
import {readGait} from './gaitDetection'
import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'

function sample():VideoAnalysis{
  const frames=Array.from({length:10},(_,i)=>({time:i/30,issues:[],points:Array.from({length:33},(_,j)=>({
    x:.5+(j>=25?(j%2?.12:-.12):0),y:j>=27?.8:j>=25?.6:.4,visibility:1,presence:1}))}))
  return {frames,metadata:{width:640,height:480},quality:{rejectedTimestamps:0}} as unknown as VideoAnalysis
}
it('keeps continuous anatomical labels and flags a sudden bilateral swap',()=>{
 const a=sample()
 expect(identityIssue(a,4,'left')).toBe('')
 a.frames[4].points=a.frames[4].points.map((p,j)=>j>=25?a.frames[3].points[j%2?j+1:j-1]:p)
 expect(identityIssue(a,4,'left')).toContain('交换')
})
it('rejects dim low-visibility observations and keeps holes in the visual track',()=>{
 const a=sample()
 for(const f of a.frames.slice(3,6))f.points=f.points.map(p=>p&&({...p,visibility:.2}))
 expect(identityIssue(a,4,'left')).toContain('缺点')
 expect(footTrajectories(a,0,1)[0].slice(3,6).every(p=>p.raw===null&&p.smooth===null)).toBe(true)
})
it('does not bridge a discontinuous source clock or connect a jumping limb',()=>{
 const a=sample()
 a.frames[4].time+=.20
 expect(identityIssue(a,4,'left')).toContain('中断')
 a.frames[4].time=4/30
 a.frames[4].points=a.frames[4].points.map((p,j)=>p&&j>=25&&j%2===1?{...p,x:.95}:p)
 expect(identityIssue(a,4,'left')).toContain('跳变')
})
it('never upgrades imported unverified peaks by confirming the whole window',()=>{
 const a=sample(), base={grade:'C' as const,events:[],reason:'',coverage:1,fps:30}
 const first=contactAtFrame(a,0,'left')!,last=contactAtFrame(a,9/30,'right')!
 for(const e of [{...first,verified:false},{...first,identity:'UNKNOWN' as const},{...first,eventType:'excursion_peak' as const}]){
   const reviewed=reviewedContacts(a,base,0,1,[e,last],true)
   expect(readGait('M03',reviewed,2).reading).toBeNull()
 }
})
it('allows two chains to cross the image center continuously on nonuniform PTS',()=>{
 const a=sample()
 for(const [i,f] of a.frames.entries()){
   f.time=i/30+(i%2)*.002
   f.points=f.points.map((p,j)=>p&&j>=25?{...p,x:.5+(j%2?1:-1)*(i-4)*.003}:p)
 }
 expect(identityIssue(a,4,'left')).toBe('')
 expect(identityIssue(a,4,'right')).toBe('')
})
it('withholds an event bracketed by a missing person or truncated at the last frame',()=>{
 const a=sample()
 a.frames[3].points=[];a.frames[3].issues=['absent']
 expect(identityIssue(a,4,'left')).toContain('中断')
 expect(contactAtFrame(a,a.frames[3].time,'left')).toBeNull()
 expect(identityIssue(a,9,'right')).toContain('边界')
})
it('retains missing measurements on low rate, view conflict and duplicate sides',()=>{
 const a=sample(),base={grade:'C' as const,events:[],reason:'',coverage:1,fps:30}
 const ends=[contactAtFrame(a,0,'right')!,contactAtFrame(a,9/30,'left')!]
 for(const extra of [{fps:10},{viewConflict:true}]){
   expect(reviewedContacts(a,{...base,...extra},0,1,ends,true).grade).toBe('C')
 }
 expect(reviewedContacts(a,base,0,1,[ends[0],{...ends[1],side:'right'}],true).grade).toBe('C')
})

