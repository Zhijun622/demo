import { formatReading, type Id } from '../catalog/demoScoringProfile'
import { interpretation } from '../catalog/metricInterpretation'
import type { ReactNode } from 'react'
export default function MeasurementCard({id,name,unit,value,grade,attempt,children}:{id:Id;name:string;unit:string;
  value?:number;grade:'A'|'B'|'C'|null;attempt?:string;children?:ReactNode}) {
  const metric=interpretation[id]
  const usable=value!==undefined&&Number.isFinite(value)&&grade!=='C'&&grade!==null
  return <aside className="video-result measurement-card" aria-label={id+' 测量结果'}>
    <h3>{id} · {name}</h3>
    {usable?<strong>{formatReading(value,unit)} <small>{unit}</small></strong>:<p>{attempt??'尚无可报告的测量值'}</p>}
    <p>技术置信度 {grade??'—'} · {metric.measure}</p>
    {usable&&<p>{metric.boundary}</p>}
    {children}
  </aside>
}

