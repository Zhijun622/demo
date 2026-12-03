import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'
import {jointVisible} from '../videoAnalysis/videoQualityChecker'

// Compare both assignments in pelvis-relative pixel space. Never relabel a limb automatically.
export function identityIssue(a:VideoAnalysis,index:number,side:'left'|'right'){
  const frames=a.frames.slice(Math.max(0,index-2),index+2)
  if(index<1||index+1>=a.frames.length||frames.length<3)return '事件靠近片段边界'
  const {width,height}=a.metadata
  function chain(f:typeof frames[number],offset:number){
    const hip=f.points[23+offset]
    if(!hip||!jointVisible(hip))return null
    const points=[25,27,29,31].map(j=>f.points[j+offset])
    if(!points.every(p=>p&&jointVisible(p)))return null
    return points.map(p=>[(p!.x-hip.x)*width,(p!.y-hip.y)*height])
  }
  const dist=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1])
  const offset=side==='left'?0:1
  for(let i=1;i<frames.length;i++){
    const prev=frames[i-1],cur=frames[i],dt=cur.time-prev.time
    if(!(dt>0&&dt<=.085)||[prev,cur].some(f=>f.issues.some(k=>['absent','multiple','scene_change'].includes(k))))return '轨迹或时间轴中断'
    const p=chain(prev,offset),q=chain(cur,offset)
    if(!p||!q)return '事件邻域下肢链缺点'
    const scale=Math.hypot(...p[0])+dist(p[0],p[1])
    if(scale<20)return '腿部投影太小'
    const cost=(x:number[][],y:number[][])=>x.reduce((s,pt,k)=>s+dist(pt,y[k]),0)/(x.length*scale)
    const direct=cost(p,q),other=chain(prev,1-offset),nextOther=chain(cur,1-offset)
    if(other&&nextOther&&direct>.10&&cost(other,q)+cost(p,nextOther)+.10<direct+cost(other,nextOther))return '双侧运动链疑似交换'
    if(direct>Math.min(.28,5*dt+.05))return '同侧运动链跳变'
  }
  return ''
}
