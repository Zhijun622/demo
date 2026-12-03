// Replay the same metric functions used by the review pages on Edge's observed frames.
import fs from 'node:fs'
import path from 'node:path'
import {gunzipSync} from 'node:zlib'
import {catalog, demoOnly} from '../src/features/motorAssessment/catalog/demoScoringProfile'
import {reviewMetric} from '../src/features/motorAssessment/catalog/videoMetrics'
import {frameIssues, qualityOf, torsoPoint} from '../src/features/motorAssessment/videoAnalysis/videoQualityChecker'
import {emptyEvents, measureVideo, reactionCandidates} from '../src/features/motorAssessment/videoAnalysis/videoMeasurements'
import {detectContacts,readGait} from '../src/features/motorAssessment/catalog/gaitDetection'
import {contactAtFrame,reviewedContacts} from '../src/features/motorAssessment/catalog/reviewedContacts'

const phase=process.argv.at(-1)
const dir=path.join('.npm-cache','stage84-diagnostics',phase==='replay'?'before':phase)
const output=path.join('.npm-cache','stage84-diagnostics',phase)
fs.mkdirSync(output,{recursive:true})
const paths=JSON.parse(fs.readFileSync(path.join(dir,'paths.json')))
const results={}
for(const [file,hash] of Object.entries(paths)){
  if(results[hash])continue
  const scan=JSON.parse(fs.readFileSync(path.join(dir,hash+'.json')))
  const rows=results[hash]={}
  if(scan.error)continue
  const source=JSON.parse(gunzipSync(fs.readFileSync(path.join(dir,hash+'.frames.gz'))))
  const name=path.basename(file)
  if(phase==='replay'){
    const a={...scan,frames:source},trace=[]
    const e=detectContacts(a,scan.window.start,scan.window.end,scan.dir==='left'?-1:1,trace)
    for(const id of Object.keys(scan.results)){
      if(['left','right'].includes(scan.dir))scan.results[id]=readGait(id,e,null)
    }
    const reviewed={}
    if(name==='LJMU-side-bright-walk.mp4'){
      const contacts=[7,21,36,50,64].map((n,i)=>contactAtFrame(a,source[n-1].time,i%2?'left':'right'))
      if(contacts.every(Boolean)){
        const confirmed=reviewedContacts(a,e,scan.window.start,scan.window.end,contacts,true)
        for(const id of ['M03','M04','M05'])reviewed[id]=readGait(id,confirmed,null)
        reviewed.frames=contacts.map(e=>e.sourceFrame)
      }
    }
    fs.writeFileSync(path.join(output,hash+'.json'),JSON.stringify({gait:e,trace,results:scan.results,reviewed}))
  }
  for(const card of catalog){
    const id=card.id
    const task=({M01:'walk_10m',M13:'stand_quiet',M20:'seated_go_no_go'})[id]??'stand_quiet'
    const special=['M01','M13','M20'].includes(id)
    // Bright, rightward side-view recording. The near side is the subject's right.
    const nearLeft=name!=='LJMU-side-bright-walk.mp4'
    const setup={task,metric:special?undefined:id,nearSide:nearLeft?'left':'right',hand:'right',lightPoint:null,buttonPoint:null}
    const frames=source.map(f=>{
      const issues=frameIssues(f.points, f.issues.includes('multiple')?2:f.points.length?1:0,setup,scan.metadata.width/scan.metadata.height)
      if(f.issues.includes('scene_change'))issues.push('scene_change')
      return {...f,issues,torso:task==='walk_10m'?torsoPoint(f.points,setup.nearSide):null}
    })
    const a={...scan,frames,quality:qualityOf(scan.metadata,task,frames,scan.quality.rejectedTimestamps,true)}
    const indexed=(labels,numbers)=>labels.map((label,i)=>({label,time:frames[numbers[i]-1].time}))
    let marks=[]
    if(name==='LJMU-side-bright-walk.mp4'){
      if(id==='M06'||id==='M07')marks=indexed(['近侧着地','近侧着地','近侧着地'],[7,36,64])
      if(id==='M08')marks=indexed(['开始','结束'],[7,64])
    }
    if(name==='standing.mp4'&&id==='M12')
      marks=indexed(['基线开始','基线结束','开始','结束'],[1,12,13,60])
    if(id in scan.results){rows[id]=scan.results[id];continue}
    if(demoOnly[id]){rows[id]={reading:null,reason:demoOnly[id]};continue}
    if(special){
      const bounded=id==='M13'&&name==='standing.mp4'
      const events=bounded?{start:frames[0].time,end:frames.at(-1).time,trials:[]}:id==='M20'?{...emptyEvents,trials:reactionCandidates(a,setup)}:emptyEvents
      const r=measureVideo('local-probe',task,a,events,bounded,false)
      rows[id]={reading:r.value===undefined?null:{value:r.value},grade:r.confidence,reason:r.reason,events,scope:bounded?'仅录像内可见站立区间，不证明完整站立能力':null}
    }else{
      const r=reviewMetric(id,a,marks,nearLeft,scan.dir==='left'?-1:1)
      rows[id]={...r,grade:r.reading?'B':'C',marks,nearSide:setup.nearSide}
    }
  }
}
fs.writeFileSync(path.join(output,'measurements.json'),JSON.stringify(results,null,2))
console.log(phase,Object.keys(results).length,'distinct files; all 20 metric routes evaluated or decoder rejection recorded')

