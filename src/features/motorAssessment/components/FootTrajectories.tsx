import {useMemo} from 'react'
import {footTrajectories} from '../catalog/footTrajectories'
import type {VideoAnalysis} from '../videoAnalysis/videoPoseAnalyzer'

export default function FootTrajectories({analysis,start,end,time}:{analysis:VideoAnalysis;start:number;end:number;time:number}){
  const x=(t:number)=>300*(t-start)/Math.max(.001,end-start)
  const paths=useMemo(()=>footTrajectories(analysis,start,end).map(track=>{
    let connected=false
    return track.map((p,i)=>{
      if(p.smooth===null){connected=false;return ''}
      const cmd=connected&&p.time-track[i-1].time<=.085?'L':'M'
      connected=true
      return cmd+x(p.time).toFixed(1)+' '+(50-100*p.smooth).toFixed(1)
    }).join(' ')
  }),[analysis,start,end])
  return <details><summary>左右脚运动轨迹</summary><p>踝相对同侧髋的水平位置随源时间变化。蓝色为模型左脚，橙色为模型右脚，缺测处断开。竖线表示当前帧。</p>
    <svg viewBox="0 0 300 100" width="100%" height="100" aria-label="足部投影轨迹">
      {paths.map((d,i)=><path key={i} d={d} fill="none" stroke={i?'#c45b00':'#1764ac'}/>)}
      <path d={'M'+x(time)+' 0v100'} stroke="currentColor"/>
    </svg></details>
}
