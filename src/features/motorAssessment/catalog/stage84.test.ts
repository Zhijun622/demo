import {it,expect} from 'vitest'
import {measuredDistance} from './measuredDistance'
import {detectContacts,readGait} from './gaitDetection'
import {contactAtFrame,reviewedContacts} from './reviewedContacts'
import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'

const frames=Array.from({length:61},(_,i)=>({time:i/30,issues:[],points:Array.from({length:33},(_,j)=>({x:.4+i*.003,y:j===11||j===12?.4-i*.002:.65,visibility:1}))}))
const clip={frames,metadata:{width:640,height:480},quality:{rejectedTimestamps:0}} as unknown as VideoAnalysis
it('rejects depth change even during horizontal travel',()=>{
 expect(detectContacts(clip,0,2,1)).toMatchObject({grade:'C',viewConflict:true,events:[]})
})
it('accepts only finite positive decimal calibration',()=>{
 expect(['','0','-1','Infinity','abc','0x2'].map(measuredDistance)).toEqual(Array(6).fill(null))
 expect(measuredDistance('1.375')).toBe(1.375)
})
it('requires confirmed alternating observed contacts and uses N−1',()=>{
 const base={grade:'C' as const,events:[],reason:'',coverage:1,fps:30}
 const events=[contactAtFrame(clip,0,'right')!,contactAtFrame(clip,.5,'left')!,contactAtFrame(clip,1,'right')!]
 const review=(confirmed:boolean)=>reviewedContacts(clip,base,0,2,events,confirmed)
 expect(readGait('M03',review(false),1).reading).toBeNull()
 expect(readGait('M03',review(true),1)).toMatchObject({steps:2,reading:{value:.5}})
 expect(readGait('M04',review(true),null).reading?.value).toBe(0)
 expect(readGait('M05',review(true),null).reading?.value).toBe(0)
 expect(reviewedContacts(clip,base,.5,2,events,true).grade).toBe('C')
})
