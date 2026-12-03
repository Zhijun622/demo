// Frozen source PTS and independent-of-this-run reference annotations from stage 8.4.
import fs from 'node:fs'
import path from 'node:path'
import {gunzipSync} from 'node:zlib'
import {detectContacts,readGait} from '../src/features/motorAssessment/catalog/gaitDetection'
import {footTrajectories} from '../src/features/motorAssessment/catalog/footTrajectories'
const root='.npm-cache/stage84-diagnostics/after',out='.npm-cache/stage85-diagnostics'
fs.mkdirSync(out,{recursive:true})
const json=p=>JSON.parse(fs.readFileSync(p))
const save=(p,data)=>fs.writeFileSync(out+'/'+p,JSON.stringify(data,null,2))
const manifest=json(root+'/paths.json'), rows=[],annotations=[]
const tolerance=.1 // existing contact-reference protocol; match by time first, then inspect laterality
const refs={'side-crop.mp4':[5,19,32,46,60],'LJMU-side-bright-walk.mp4':[7,21,36,50,64]}
function score(pred,ref){
 const pairs=[]
 for(const [i,e] of pred.entries())for(const [j,r] of ref.entries()){
   const delta=e.timestamp-r.pts
   if(Math.abs(delta)<=tolerance)pairs.push({i,j,delta})
 }
 const used=new Set(),found=new Set(),matches=[]
 for(const p of pairs.sort((a,b)=>Math.abs(a.delta)-Math.abs(b.delta))){
   if(used.has(p.i)||found.has(p.j))continue
   used.add(p.i);found.add(p.j);matches.push(p)
 }
 const n=matches.length,correct=matches.filter(p=>pred[p.i].identity!=='UNKNOWN'&&pred[p.i].side===ref[p.j].side).length
 return {tp:n,fp:pred.length-n,fn:ref.length-n,precision:pred.length?n/pred.length:null,recall:n/ref.length,f1:2*n/(pred.length+ref.length),sideAccuracy:n?correct/n:null,maeMs:n?1000*matches.reduce((s,p)=>s+Math.abs(p.delta),0)/n:null,complete:correct===ref.length&&pred.length===ref.length}
}
for(const [file,hash] of Object.entries(manifest)){
 if(rows.some(r=>r.hash===hash))continue
 const s=json(root+'/'+hash+'.json'),name=path.basename(file)
 if(s.error){rows.push({file,hash,error:s.error});continue}
 const a={...s,frames:JSON.parse(gunzipSync(fs.readFileSync(root+'/'+hash+'.frames.gz')))}
 const trace=[],g=detectContacts(a,s.window.start,s.window.end,s.dir==='left'?-1:1,trace)
 const readings=Object.fromEntries(['M02','M03','M04','M05'].map(id=>[id,['right','left'].includes(s.dir)?readGait(id,g,null).reading:null]))
 const ref=(refs[name]??[]).map((n,i)=>({video:hash,frame:n,pts:a.frames[n-1].time,side:i%2?'left':'right',event:'initial_contact',occlusion:'未独立复核',annotator:name==='side-crop.mp4'?'stage833-contact-reference':'8.4 单人图像复核',dispute:'未双评；仅标注区间',independent:false}))
 annotations.push(...ref)
 const scoped=events=>events.filter(e=>e.timestamp>=ref[0].pts-tolerance&&e.timestamp<=ref.at(-1).pts+tolerance)
 const accepted=(ev)=>ev.grade!=='C'&&(!ev.path||ev.path==='contact')?ev.events:[]
 const category=name.includes('oblique')?'斜拍':name==='LJMU-front-walk.mp4'?'正面步行':name==='standing.mp4'?'静态站立':name==='LJMU-side-walk.mp4'?'暗侧拍':name.startsWith('LJMU-side-')?'清晰侧拍':['side-crop.mp4','side-walk.mp4'].includes(name)?'远景或重叠步行':'其他动作或协议对照'
 rows.push({file,hash,category,before:s.results,readings,unknown:g.events.filter(e=>e.identity==='UNKNOWN').length,candidates:g.events.length,grade:g.grade,reason:g.reason,requiresReview:!accepted(g).length,
 comparison:ref.length?{oldCandidates:score(scoped(s.gait.events),ref),newCandidates:score(scoped(g.events),ref),oldAccepted:score(scoped(accepted(s.gait)),ref),newAccepted:score(scoped(accepted(g)),ref)}:null})
 save(hash+'.json',{window:s.window,trace,events:g.events,rhythm:g.rhythm,tracks:footTrajectories(a,s.window.start,s.window.end)})
}
save('validation.json',rows);save('reference.json',annotations)
console.log(rows.filter(r=>r.comparison||r.category==='暗侧拍').map(r=>[r.file,r.unknown,r.readings,r.comparison]))

