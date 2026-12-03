import type {Id} from './demoScoringProfile'
import type {Mark, Reading} from './videoMetrics'
export type Phase='前测'|'后测'
export interface Entry {
 id:string; profile:string; cycle:string; phase:Phase; metric:Id; date:string; source:'local_video'
 status:'已完成'|'数据质量不足'|'安全中止'|'待人工复核'
 grade:'A'|'B'|'C'|null; reading:Reading|null; marks:Mark[]
 reviewActions?:{at:string;action:string;marks:Mark[]}[]
 videoId?:string; gait?:{review?:{original:import('./gaitDetection').FootContact[];confirmed:boolean;distanceEndpoints:number[]|null;changes:{at:string;action:string;before:import('./gaitDetection').FootContact[];after:import('./gaitDetection').FootContact[]}[]};method?:string;compensatedSideFrames?:{side:string;time:number}[];phaseTimes?:number[];compensatedTimes?:number[];protocol:string; events:import('./gaitDetection').FootContact[]; start:number; end:number; steps:number; distance:number|null; coverage:number; fps:number};
 protocol?:string; conditions?:string; explanation?:string; quality?:string; reviews?:number; duration?:number; distance?:number
 reaction?: {eligible:number; noResponse:number; invalid:number; pending:number}
 travelDirection?:ReturnType<typeof import('./walkingTracks').walkingDirection>; endReason?:string; side?:string; direction?:number; posture?:string; method?:string
}
const prefix='rehab_motor_review_v1:'
export function saveEntry(entry:Entry){localStorage.setItem(prefix+entry.id,JSON.stringify(entry))}
export function entries(profile:string,cycle?:string):Entry[]{
 const rows:Entry[]=[]
 for(const key of Object.keys(localStorage)){
  if(!key.startsWith(prefix))continue
  try{const e=JSON.parse(localStorage.getItem(key)!) as Entry
   if(e.source==='local_video'&&e.profile===profile&&(cycle===undefined||e.cycle===cycle)&&key===prefix+e.id)rows.push(e)
  }catch{continue}
 }
 return rows.sort((a,b)=>b.date.localeCompare(a.date))
}

