import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import type { Id } from '../src/features/motorAssessment/catalog/demoScoringProfile'
import type { MotorTaskId } from '../src/types/motorAssessment'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import { executePhase51Metric } from '../src/features/motorAssessment/experiments/phase5Execution'
import { extractMotionFeatures } from '../src/features/motorAssessment/experiments/motionFeatures'

const root=process.cwd(),docs=path.join(root,'docs/assessment')
const rawRoot=path.join(root,'.npm-cache/stage86-phase2/preprocessing/raw/full/V0_production')
type Raw=VideoAnalysis&{video:string;videoSha256:string;model:string}
type FrozenRow={videoId:string;videoSha256:string;taskId:MotorTaskId;metricId:Id;evaluationApplicable:boolean;scheme:string;
  measurementValue:number|null;measurementUnit:string;measurementMethod:string;resultStatus:string;confidenceGrade:string|null;
  analysisStart:number|null;analysisEnd:number|null;requiredLandmarkCoverage:number|null;failureReasons:unknown[];notes:string[]}
type Frozen={metricRows:FrozenRow[];dataset:unknown;limitations:string[]}
const frozen=JSON.parse(fs.readFileSync(path.join(docs,'STAGE_8_6_PHASE5_1_RESULTS.json'),'utf8')) as Frozen
const combinations=frozen.metricRows.filter(row=>row.scheme==='B4_local_features')
const raws=new Map<string,Raw>()
for(const name of fs.readdirSync(rawRoot).filter(value=>value.endsWith('.json'))){const raw=JSON.parse(fs.readFileSync(path.join(rawRoot,name),'utf8')) as Raw;raws.set(raw.video.replaceAll('\\','/'),raw)}
const csvCell=(value:unknown)=>`"${(value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value)).replaceAll('"','""')}"`
function writeCsv(file:string,rows:Record<string,unknown>[]){const headers=rows.length?Object.keys(rows[0]):[];fs.writeFileSync(path.join(docs,file),[headers.map(csvCell).join(','),...rows.map(row=>headers.map(key=>csvCell(row[key])).join(','))].join('\n')+'\n')}
const schemes=['E0_production','E1_phase51_frozen','E2_interval','E3_formula','E4_normalization','E5_evidence'] as const
type Scheme=typeof schemes[number]

function frozenRow(base:FrozenRow,scheme:Scheme,source:FrozenRow){return {videoId:base.videoId,videoSha256:base.videoSha256,taskId:base.taskId,metricId:base.metricId,
  evaluationApplicable:base.evaluationApplicable,scheme,implementationDelta:scheme==='E1_phase51_frozen'?'frozen Phase 5.1 B4':'',selectedTaskMatches:true,
  detectedProtocolStatus:'unknown',measurementReady:source.measurementValue!==null,numericOutput:source.measurementValue!==null,
  measurementKind:source.measurementValue!==null?'technical_estimate':'none',analysisStart:source.analysisStart,analysisEnd:source.analysisEnd,
  sourceStartFrame:null,sourceEndFrame:null,intervalSource:scheme==='E1_phase51_frozen'?'phase5_1_frozen':'production',measurementMethod:source.measurementMethod,
  measurementValue:source.measurementValue,measurementUnit:source.measurementUnit,resultStatus:source.resultStatus,confidenceGrade:source.confidenceGrade,
  requiredLandmarkCoverage:source.requiredLandmarkCoverage,failureReasons:source.failureReasons,notes:source.notes,processingTimeMs:0,
  independentlyValidated:false,referenceValue:null,absoluteError:null}}

const rows:Record<string,unknown>[]=[]
for(const base of combinations){
  const raw=raws.get(base.videoId.replaceAll('\\','/'));if(!raw)continue
  const perFrame=extractMotionFeatures(raw,'per_frame'),fixed=extractMotionFeatures(raw,'fixed_reference')
  for(const scheme of schemes){
    if(scheme==='E1_phase51_frozen'){rows.push(frozenRow(base,scheme,base));continue}
    const started=performance.now()
    const result=executePhase51Metric({metric:base.metricId,analysis:raw,scheme:scheme==='E0_production'?'B0_production':'B4_local_features',
      selectedTask:base.taskId,groundTruthApplicable:base.evaluationApplicable,featureCache:scheme==='E2_interval'||scheme==='E3_formula'?perFrame:fixed,
      phase52Stage:scheme==='E2_interval'?'E2_interval':scheme==='E3_formula'?'E3_formula':scheme==='E4_normalization'?'E4_normalization':'E5_evidence'})
    rows.push({videoId:base.videoId,videoSha256:base.videoSha256,taskId:base.taskId,metricId:base.metricId,evaluationApplicable:base.evaluationApplicable,
      scheme,implementationDelta:scheme==='E0_production'?'actual current production wrapper':scheme==='E2_interval'?'reported interval drives calculation; Phase 5.1 formulas and per-frame normalization':scheme==='E3_formula'?'original metric formula restored; per-frame normalization retained':scheme==='E4_normalization'?'fixed reference scale normalization':scheme==='E5_evidence'?'independent rhythm candidates and split task/protocol/measurement states':'',
      selectedTaskMatches:result.selectedTaskMatches,detectedProtocolStatus:result.detectedProtocolStatus,measurementReady:result.measurementReady,
      numericOutput:result.numericOutput,measurementKind:result.measurementKind,analysisStart:result.start,analysisEnd:result.end,
      sourceStartFrame:result.analysisInterval?.sourceStartFrame??null,sourceEndFrame:result.analysisInterval?.sourceEndFrame??null,
      intervalSource:result.intervalSource,measurementMethod:result.method,measurementValue:result.value,measurementUnit:result.unit,
      secondaryValue:result.secondaryValue??null,secondaryUnit:result.secondaryUnit??null,resultStatus:result.status,confidenceGrade:result.confidence,
      requiredLandmarkCoverage:result.requiredLandmarkCoverage,failureReasons:result.failureReasons,notes:result.notes,
      rhythmCandidates:result.rhythmCandidates.map(candidate=>({method:candidate.method,value:candidate.cadenceStepsPerMinute,status:candidate.evidenceLevel})),
      processingTimeMs:performance.now()-started,independentlyValidated:false,referenceValue:null,absoluteError:null})
  }
}

const statistics=schemes.map(scheme=>{const selected=rows.filter(row=>row.scheme===scheme),applicable=selected.filter(row=>row.evaluationApplicable===true),nonApplicable=selected.filter(row=>row.evaluationApplicable===false)
  const formal=applicable.filter(row=>row.measurementKind==='formal_metric'&&row.numericOutput===true),proxy=applicable.filter(row=>row.measurementKind==='local_kinematic_proxy'&&row.numericOutput===true)
  return {scheme,applicableRuns:applicable.length,formalMetricOutputs:formal.length,localProxyOutputs:proxy.length,technicalEstimateOutputs:applicable.filter(row=>row.measurementKind==='technical_estimate'&&row.numericOutput===true).length,
    needsReview:applicable.filter(row=>row.resultStatus==='needs_review').length,nonApplicableRuns:nonApplicable.length,falseNumericOutputs:nonApplicable.filter(row=>row.numericOutput===true).length,
    independentlyValidatedWithinErrorRate:null}})
const byMetric=([...new Set(combinations.map(row=>row.metricId))] as Id[]).map(metric=>{const selected=rows.filter(row=>row.scheme==='E5_evidence'&&row.metricId===metric&&row.evaluationApplicable===true)
  return {metric,applicableRuns:selected.length,formalMetricOutputs:selected.filter(row=>row.measurementKind==='formal_metric'&&row.numericOutput===true).length,
    localProxyOutputs:selected.filter(row=>row.measurementKind==='local_kinematic_proxy'&&row.numericOutput===true).length,
    technicalEstimateOutputs:selected.filter(row=>row.measurementKind==='technical_estimate'&&row.numericOutput===true).length,independentlyValidated:0}})

function clone(raw:Raw,frames:Raw['frames']):Raw{return {...raw,frames,metadata:{...raw.metadata,duration:frames.length?frames.at(-1)!.time-frames[0].time:0},quality:{...raw.quality}}}
function mirror(raw:Raw){return clone(raw,raw.frames.map(frame=>({...frame,points:frame.points.map(point=>point?{...point,x:1-point.x}:null)})))}
function downsample(raw:Raw,target=10){let last=-Infinity;return clone(raw,raw.frames.filter(frame=>frame.time-last>=1/target-1e-6?(last=frame.time,true):false))}
function padStatic(raw:Raw){if(!raw.frames.length)return raw;const dt=1/30,prefix=Array.from({length:15},(_,index)=>({...raw.frames[0],time:index*dt}));const shift=.5-raw.frames[0].time
  const body=raw.frames.map(frame=>({...frame,time:frame.time+shift})),last=body.at(-1)!;const suffix=Array.from({length:15},(_,index)=>({...last,time:last.time+(index+1)*dt}));return clone(raw,[...prefix,...body,...suffix])}
const robustness:Record<string,unknown>[]=[]
for(const base of combinations){const raw=raws.get(base.videoId.replaceAll('\\','/'));if(!raw)continue
  const variants:[string,Raw][]=[['original',raw],['mirror_landmarks',mirror(raw)],['downsample_10fps',downsample(raw)],['static_prefix_suffix',padStatic(raw)]]
  const evaluated=variants.map(([name,variant])=>{const result=executePhase51Metric({metric:base.metricId,analysis:variant,scheme:'B4_local_features',selectedTask:base.taskId,featureCache:extractMotionFeatures(variant),phase52Stage:'E5_evidence'});return {name,result,effectiveFps:variant.frames.length>1?(variant.frames.length-1)/(variant.frames.at(-1)!.time-variant.frames[0].time):null}})
  const original=evaluated[0].result
  for(const item of evaluated){const difference=item.result.value!==null&&original.value!==null?item.result.value-original.value:null
    robustness.push({videoId:base.videoId,metricId:base.metricId,evaluationApplicable:base.evaluationApplicable,transformation:item.name,effectiveFps:item.effectiveFps,
      originalValue:original.value,transformedValue:item.result.value,absoluteDifference:difference===null?null:Math.abs(difference),relativeDifference:difference===null||original.value===0?null:Math.abs(difference/original.value),
      originalStatus:original.status,transformedStatus:item.result.status,originalMethod:original.method,transformedMethod:item.result.method,newFailureCodes:item.result.failureReasons.map(failure=>failure.code).filter(code=>!original.failureReasons.some(failure=>failure.code===code)),
      independentSubject:false,note:item.name==='mirror_landmarks'?'pose-domain mirror; not a pose-model test':item.name==='downsample_10fps'?'source-PTS preserving decimation':'paired derivative of the same cached sequence'})}}

const result={generatedAt:new Date().toISOString(),phase:'8.6 Phase 5.2',productionIntegrated:false,baseline:{videos:29,videoMetricCombinations:97,phase51Rows:582,applicableCombinations:68},
  definitions:{numericOutput:'any finite formal, proxy, or technical value',formalMetricOutput:'value using the original metric definition',localProxyOutput:'separately named local kinematic feature; excluded from formal success',independentValidation:'BLOCKED without independent references'},
  metricRows:rows,statistics:{byScheme:statistics,byMetric},robustness,dataset:frozen.dataset,limitations:[...frozen.limitations,'E0 uses the actual current production wrapper but lacks new independent references.','E1 is copied from the frozen Phase 5.1 B4 rows.','E2-E5 are controlled code paths over the same cached pose input; they are not independent subjects.','M01 real 10 m, M20 true stimulus/button, and clinical validity remain BLOCKED.']}
fs.writeFileSync(path.join(docs,'STAGE_8_6_PHASE5_2_RESULTS.json'),JSON.stringify(result,null,2)+'\n')
writeCsv('STAGE_8_6_PHASE5_2_METRIC_RESULTS.csv',rows)
writeCsv('STAGE_8_6_PHASE5_2_ROBUSTNESS_RESULTS.csv',robustness)
const sourceManifest=path.join(docs,'STAGE_8_6_PHASE5_1_DATASET_MANIFEST.csv')
fs.copyFileSync(sourceManifest,path.join(docs,'STAGE_8_6_PHASE5_2_DATASET_MANIFEST.csv'))
console.log(JSON.stringify({rows:rows.length,robustnessRows:robustness.length,statistics},null,2))
