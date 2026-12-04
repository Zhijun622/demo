import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import type { Id } from '../src/features/motorAssessment/catalog/demoScoringProfile'
import type { MotorTaskId } from '../src/types/motorAssessment'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import { executePhase51Metric, splitWalkingEvidence } from '../src/features/motorAssessment/experiments/phase5Execution'
import { extractMotionFeatures } from '../src/features/motorAssessment/experiments/motionFeatures'

const root=process.cwd(),docs=path.join(root,'docs/assessment')
const fullRoot=path.join(root,'.npm-cache/stage86-phase2/preprocessing/raw/full/V0_production')
const liteRoot=path.join(root,'.npm-cache/stage86-phase2/preprocessing/raw/lite/V0_production')
type Raw=VideoAnalysis&{video:string;videoSha256:string;model:string;modelSha256:string;endToEndMs?:number;settings?:unknown}
type SourceRow={videoId:string;videoSha256:string;taskId:MotorTaskId;metricId:Id;evaluationApplicable:boolean;scheme:string;
  measurementValue:number|null;measurementUnit:string;measurementMethod:string;resultStatus:string;confidenceGrade:string|null;
  analysisStart:number|null;analysisEnd:number|null;requiredLandmarkCoverage:number|null;failureReasons:unknown[];notes:string[];
  measurementKind?:string;detectedProtocolStatus?:string;selectedTaskMatches?:boolean;numericOutput?:boolean}
type Phase52={metricRows:SourceRow[];dataset:unknown;limitations:string[];robustness?:unknown[]}

function readRaw(directory:string){const map=new Map<string,Raw>();for(const name of fs.readdirSync(directory).filter(value=>value.endsWith('.json'))){const raw=JSON.parse(fs.readFileSync(path.join(directory,name),'utf8')) as Raw;map.set(raw.video.replaceAll('\\','/'),raw)}return map}
const full=readRaw(fullRoot),lite=readRaw(liteRoot)
const frozen=JSON.parse(fs.readFileSync(path.join(docs,'STAGE_8_6_PHASE5_2_RESULTS.json'),'utf8')) as Phase52
const f0=frozen.metricRows.filter(row=>row.scheme==='E0_production'),f1=frozen.metricRows.filter(row=>row.scheme==='E5_evidence')
const combinations=f1
const csvCell=(value:unknown)=>`"${(value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value)).replaceAll('"','""')}"`
function writeCsv(file:string,rows:Record<string,unknown>[]){const headers=rows.length?Object.keys(rows[0]):[];fs.writeFileSync(path.join(docs,file),[headers.map(csvCell).join(','),...rows.map(row=>headers.map(key=>csvCell(row[key])).join(','))].join('\n')+'\n')}

function frozenRow(source:SourceRow,scheme:'F0_production'|'F1_phase52_frozen'){
 const numeric=source.measurementValue!==null&&Number.isFinite(source.measurementValue)
 return {videoId:source.videoId,videoSha256:source.videoSha256,taskId:source.taskId,metricId:source.metricId,evaluationApplicable:source.evaluationApplicable,scheme,
  selectedTaskMatches:source.selectedTaskMatches??true,detectedProtocolStatus:source.detectedProtocolStatus??'unknown',userProtocolConfirmed:false,
  measurementReady:numeric,numericOutput:numeric,measurementKind:source.measurementKind??(numeric?'technical_estimate':'none'),analysisStart:source.analysisStart,
  analysisEnd:source.analysisEnd,intervalSource:scheme==='F0_production'?'production':'phase5_2_frozen',measurementMethod:source.measurementMethod,
  measurementValue:source.measurementValue,measurementUnit:source.measurementUnit,resultStatus:source.resultStatus,confidenceGrade:source.confidenceGrade,
  requiredLandmarkCoverage:source.requiredLandmarkCoverage,failureReasons:source.failureReasons,notes:source.notes,processingTimeMs:0,independentlyValidated:false}
}

const rows:Record<string,unknown>[]=[...f0.map(row=>frozenRow(row,'F0_production')),...f1.map(row=>frozenRow(row,'F1_phase52_frozen'))]
for(const base of combinations){
 const raw=full.get(base.videoId.replaceAll('\\','/'));if(!raw)continue
 const started=performance.now(),result=executePhase51Metric({metric:base.metricId,analysis:raw,scheme:'B4_local_features',selectedTask:base.taskId,
  groundTruthApplicable:base.evaluationApplicable,featureCache:extractMotionFeatures(raw),videoId:base.videoId,videoHash:base.videoSha256,phase52Stage:'E5_evidence'})
 rows.push({videoId:base.videoId,videoSha256:base.videoSha256,taskId:base.taskId,metricId:base.metricId,evaluationApplicable:base.evaluationApplicable,
  scheme:'F2_final',selectedTaskMatches:result.selectedTaskMatches,detectedProtocolStatus:result.detectedProtocolStatus,
  userProtocolConfirmed:result.userProtocolConfirmed,measurementReady:result.measurementReady,numericOutput:result.numericOutput,
  measurementKind:result.measurementKind,analysisStart:result.start,analysisEnd:result.end,intervalSource:result.intervalSource,
  measurementMethod:result.method,measurementValue:result.value,measurementUnit:result.unit,secondaryValue:result.secondaryValue??null,
  secondaryUnit:result.secondaryUnit??null,resultStatus:result.status,confidenceGrade:result.confidence,
  requiredLandmarkCoverage:result.requiredLandmarkCoverage,failureReasons:result.failureReasons,notes:result.notes,
  processingTimeMs:performance.now()-started,independentlyValidated:false})
}

function stats(scheme:string){const selected=rows.filter(row=>row.scheme===scheme),applicable=selected.filter(row=>row.evaluationApplicable===true),notApplicable=selected.filter(row=>row.evaluationApplicable===false)
 return {scheme,runs:selected.length,applicableRuns:applicable.length,formalMetricOutputs:applicable.filter(row=>row.measurementKind==='formal_metric'&&row.numericOutput===true).length,
  technicalEstimateOutputs:applicable.filter(row=>row.measurementKind==='technical_estimate'&&row.numericOutput===true).length,
  localProxyOutputs:applicable.filter(row=>row.measurementKind==='local_kinematic_proxy'&&row.numericOutput===true).length,
  needsReview:applicable.filter(row=>row.resultStatus==='needs_review').length,protocolFalseAcceptances:notApplicable.filter(row=>row.detectedProtocolStatus==='passed').length,
  nonApplicableFalseNumericOutputs:notApplicable.filter(row=>row.numericOutput===true).length,noFrameManualOperationRate:1,independentReferenceWithinErrorRate:null}}

function clone(raw:Raw,frames:Raw['frames']):Raw{return {...raw,frames,metadata:{...raw.metadata,duration:frames.length?frames.at(-1)!.time-frames[0].time:0},quality:{...raw.quality}}}
function mirror(raw:Raw){return clone(raw,raw.frames.map(frame=>({...frame,points:frame.points.map(point=>point?{...point,x:1-point.x}:null)})))}
function downsample(raw:Raw,target=10){let last=-Infinity;return clone(raw,raw.frames.filter(frame=>frame.time-last>=1/target-1e-6?(last=frame.time,true):false))}
function padStatic(raw:Raw){if(!raw.frames.length)return raw;const dt=1/30,prefix=Array.from({length:15},(_,index)=>({...raw.frames[0],time:index*dt}));const shift=.5-raw.frames[0].time,body=raw.frames.map(frame=>({...frame,time:frame.time+shift})),last=body.at(-1)!,suffix=Array.from({length:15},(_,index)=>({...last,time:last.time+(index+1)*dt}));return clone(raw,[...prefix,...body,...suffix])}
const targetedRobustness:Record<string,unknown>[]=[]
for(const base of combinations.filter(row=>['M02','M04','M05'].includes(row.metricId))){const raw=full.get(base.videoId.replaceAll('\\','/'));if(!raw)continue
 const variants:[string,Raw][]=[['original',raw],['static_prefix_suffix',padStatic(raw)],['downsample_10fps',downsample(raw)],['pose_domain_mirror',mirror(raw)]]
 for(const [transformation,variant] of variants){const result=executePhase51Metric({metric:base.metricId,analysis:variant,scheme:'B4_local_features',selectedTask:base.taskId,
   featureCache:extractMotionFeatures(variant),videoId:base.videoId,videoHash:base.videoSha256,phase52Stage:'E5_evidence'})
  targetedRobustness.push({videoId:base.videoId,metricId:base.metricId,evaluationApplicable:base.evaluationApplicable,transformation,
   effectiveFps:variant.frames.length>1?(variant.frames.length-1)/(variant.frames.at(-1)!.time-variant.frames[0].time):null,value:result.value,
   status:result.status,measurementKind:result.measurementKind,method:result.method,failureReasons:result.failureReasons,
   accuracyClaim:false,note:transformation==='pose_domain_mirror'?'关键点域镜像，不代表像素域模型测试。':transformation==='downsample_10fps'?'未提供独立 IC 参考，不评价准确率。':transformation==='static_prefix_suffix'?'静态片段不得单独制造步行协议与节律证据。':'原始缓存链路'})}}

const eventAudit:Record<string,unknown>[]=[]
for(const [videoId,raw] of full){if(!videoId.includes('侧面直线行走')&&!videoId.includes('side'))continue
 const walking=splitWalkingEvidence(raw),all=walking.eventCandidates.slice().sort((a,b)=>a.time-b.time),accepted=walking.events
 for(const [index,event] of all.entries()){
  const same=(candidate:{time:number;sourceFrame:number;eventType:string;side:string})=>candidate.sourceFrame===event.sourceFrame&&candidate.eventType===event.eventType&&candidate.side===event.side&&Math.abs(candidate.time-event.time)<1e-6
  const kept=accepted.find(same),rejected=walking.rejectedEvents.find(same),sameSide=accepted.filter(candidate=>candidate.eventType===event.eventType&&candidate.side===event.side).sort((a,b)=>a.time-b.time),position=kept?sameSide.indexOf(kept):-1
  const previous=position>0?sameSide[position-1]:null,next=position>=0&&position<sameSide.length-1?sameSide[position+1]:null
  const expected=walking.rhythm?.cadenceStepsPerMinute?120/walking.rhythm.cadenceStepsPerMinute:null,gap=previous&&kept?kept.time-previous.time:null
  eventAudit.push({videoId,videoSha256:raw.videoSha256,sourceFrame:event.sourceFrame,sourcePtsSeconds:event.time,eventType:event.eventType,side:event.side,
   candidateSource:'C6_multi_signal',candidateEvidence:event.evidence,algorithmCandidate:true,engineeringAccepted:!!kept,
   filterReason:kept?'C9 工程筛选保留；不是人工确认。':rejected?.rejectionReason??event.rejectionReason??'未进入最终工程事件',
   adjacentCandidateGapSeconds:index?event.time-all[index-1].time:null,sameSidePreviousBoundarySeconds:previous?.time??null,
   sameSideNextBoundarySeconds:next?.time??null,sameSideGapSeconds:gap,expectedSameSidePeriodSeconds:expected,
   rhythmGapDifferenceSeconds:gap!==null&&expected!==null?gap-expected:null,continuity:event.continuity,interpolated:event.interpolated,
   identityDoubt:event.evidence.some(value=>/identity|swap|身份/i.test(value)),sufficientCycleEvidence:false,
   independentlyConfirmed:false,semanticLevel:kept?'engineering_filtered_event':'algorithm_candidate'})
 }
}

const modelRows:Record<string,unknown>[]=[]
for(const [videoId,liteRaw] of lite){const fullRaw=full.get(videoId);if(!fullRaw)continue
 for(const base of combinations.filter(row=>row.videoId.replaceAll('\\','/')===videoId))for(const raw of [liteRaw,fullRaw]){
  const started=performance.now(),result=executePhase51Metric({metric:base.metricId,analysis:raw,scheme:'B4_local_features',selectedTask:base.taskId,
   groundTruthApplicable:base.evaluationApplicable,featureCache:extractMotionFeatures(raw),videoId:base.videoId,videoHash:base.videoSha256,phase52Stage:'E5_evidence'})
  modelRows.push({videoId,metricId:base.metricId,evaluationApplicable:base.evaluationApplicable,model:raw.model,modelSha256:raw.modelSha256,
   tasksVisionVersion:'1.2.3',delegate:raw.delegate,settings:raw.settings??null,sourceVideoSha256:raw.videoSha256,
   sourceEstimatedFps:raw.metadata.estimatedFrameRate,sourcePtsStart:raw.frames[0]?.time??null,sourcePtsEnd:raw.frames.at(-1)?.time??null,
   preprocessing:'V0_production',coverage:result.requiredLandmarkCoverage,detectedProtocolStatus:result.detectedProtocolStatus,
   numericOutput:result.numericOutput,measurementKind:result.measurementKind,value:result.value,status:result.status,
   cachedBrowserEndToEndMs:raw.endToEndMs??null,finalChainComputeMs:performance.now()-started,independentlyValidated:false})}}
function modelStats(model:string){const selected=modelRows.filter(row=>row.model===model),app=selected.filter(row=>row.evaluationApplicable===true),non=selected.filter(row=>row.evaluationApplicable===false)
 const times=selected.map(row=>Number(row.cachedBrowserEndToEndMs)).filter(value=>Number.isFinite(value)&&value>0).sort((a,b)=>a-b),middle=Math.floor(times.length/2)
 const coverage=app.map(row=>Number(row.coverage)).filter(Number.isFinite)
 return {model,runs:selected.length,formalOutputs:app.filter(row=>row.measurementKind==='formal_metric'&&row.numericOutput===true).length,
  technicalOutputs:app.filter(row=>row.measurementKind==='technical_estimate'&&row.numericOutput===true).length,
  proxyOutputs:app.filter(row=>row.measurementKind==='local_kinematic_proxy'&&row.numericOutput===true).length,
  protocolFalseAcceptances:non.filter(row=>row.detectedProtocolStatus==='passed').length,nonApplicableFalseNumericOutputs:non.filter(row=>row.numericOutput===true).length,
  meanRequiredLandmarkCoverage:coverage.length?coverage.reduce((sum,value)=>sum+value,0)/coverage.length:null,referenceErrorRate:null,
  medianCachedBrowserEndToEndMs:times.length?(times.length%2?times[middle]:(times[middle-1]+times[middle])/2):null}}

const finalRows=rows.filter(row=>row.scheme==='F2_final'),highCoverageFailures=finalRows.filter(row=>row.evaluationApplicable===true&&Number(row.requiredLandmarkCoverage)>=.8&&row.numericOutput===false)
const result={generatedAt:new Date().toISOString(),phase:'8.6 Phase 5.2 final supplemental fix',productionIntegrated:false,
 definitions:{formal_metric:'仅满足原指标定义和必要证据的数值。',technical_estimate:'工程推导值，不计入原指标正式成功率。',local_kinematic_proxy:'单独命名的局部二维运动学范围。',independentValidation:'没有独立参考时为 BLOCKED。'},
 statistics:['F0_production','F1_phase52_frozen','F2_final'].map(stats),metricRows:rows,targetedRobustness,
 highCoverageFailures:{count:highCoverageFailures.length,rows:highCoverageFailures},modelComparison:{rows:modelRows,statistics:[modelStats('lite'),modelStats('full')],
  finalOfflineCandidate:'lite',reason:'在现有 6 段同源浏览器缓存的小规模对照中未获得足以证明 Full 提升独立参考误差的证据；最终网站继续使用本地 Lite，实时游戏配置不变。'},
 dataset:frozen.dataset,limitations:[...frozen.limitations,'C9 accepted 仅表示工程筛选，不再作为独立确认接触或完整周期。','F2 未提供真实距离、地线、刺激/按钮和人工事件时会保留无值。','Lite/Full 对照仅覆盖 6 段同源缓存，独立参考误差仍为 BLOCKED。']}
fs.writeFileSync(path.join(docs,'PHASE5_2_FINAL_RESULTS.json'),JSON.stringify(result,null,2)+'\n')
writeCsv('PHASE5_2_FINAL_METRIC_RESULTS.csv',rows)
fs.writeFileSync(path.join(docs,'PHASE5_2_FINAL_EVENT_AUDIT.json'),JSON.stringify({generatedAt:new Date().toISOString(),semanticBoundary:'engineeringAccepted is not independentlyConfirmed',events:eventAudit},null,2)+'\n')
console.log(JSON.stringify({rows:rows.length,statistics:result.statistics,eventAudit:eventAudit.length,highCoverageFailures:highCoverageFailures.length,modelComparison:result.modelComparison.statistics},null,2))
