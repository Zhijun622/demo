import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import type { Id } from '../src/features/motorAssessment/catalog/demoScoringProfile'
import type { MotorTaskId } from '../src/types/motorAssessment'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import { executePhase51Metric, type Phase51Scheme } from '../src/features/motorAssessment/experiments/phase5Execution'
import { extractMotionFeatures, featureCoverage } from '../src/features/motorAssessment/experiments/motionFeatures'
import { detectMotionPhases } from '../src/features/motorAssessment/experiments/motionPhases'
import { requirementsFor } from '../src/features/motorAssessment/experiments/metricRequirements'
import { topologyAblation } from '../src/features/motorAssessment/experiments/topologyQuality'

const root=process.cwd(),docs=path.join(root,'docs/assessment'),rawRoot=path.join(root,'.npm-cache/stage86-phase2/preprocessing/raw/full/V0_production')
type Raw=VideoAnalysis&{video:string;videoSha256:string;model:string}
type OldRow=Record<string,unknown>&{videoId:string;videoSha256:string;metricId:Id;taskId:MotorTaskId;scheme:string;protocolApplicable:boolean;
  measurementValue:number|null;measurementUnit:string;measurementMethod:string;resultStatus:string;confidenceGrade:string|null;
  requiredLandmarkCoverage:number|null;analysisStart:number|null;analysisEnd:number|null;failureReasons:unknown[];notes:string[]}
type OldResults={metricRows:OldRow[];dataset:unknown;limitations:string[]}
const old=JSON.parse(fs.readFileSync(path.join(docs,'STAGE_8_6_PHASE5_RESULTS.json'),'utf8')) as OldResults
const raws=new Map<string,Raw>()
for(const name of fs.existsSync(rawRoot)?fs.readdirSync(rawRoot).filter(value=>value.endsWith('.json')):[]){const row=JSON.parse(fs.readFileSync(path.join(rawRoot,name),'utf8')) as Raw;raws.set(row.video.replaceAll('\\','/'),row)}
const schemes:Phase51Scheme[]=['B0_production','B1_phase5_frozen','B2_metric_dependencies','B3_signal_intervals','B4_local_features','B5_user_inputs']
const base=old.metricRows.filter(row=>row.scheme==='A4_adaptive_metric')
const oldFor=(row:OldRow,scheme:string)=>old.metricRows.find(candidate=>candidate.videoId===row.videoId&&candidate.metricId===row.metricId&&candidate.scheme===scheme)
const csvCell=(value:unknown)=>`"${(value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value)).replaceAll('"','""')}"`
function writeCsv(file:string,rows:Record<string,unknown>[]){const headers=rows.length?Object.keys(rows[0]):[];fs.writeFileSync(path.join(docs,file),[headers.map(csvCell).join(','),...rows.map(row=>headers.map(key=>csvCell(row[key])).join(','))].join('\n')+'\n')}
const writeJson=(file:string,value:unknown)=>fs.writeFileSync(path.join(docs,file),JSON.stringify(value,null,2)+'\n')

function legacyRow(baseRow:OldRow,scheme:Phase51Scheme,source:OldRow){
  return {videoId:baseRow.videoId,videoSha256:baseRow.videoSha256,taskId:baseRow.taskId,metricId:baseRow.metricId,
    evaluationApplicable:baseRow.protocolApplicable,scheme,algorithmVersion:scheme==='B0_production'?'phase5-production-frozen':'phase5-A4-frozen',
    selectedTask:baseRow.taskId,detectedTaskEvidence:[],protocolPassed:null,legacyApplicabilityGate:true,numericOutput:source.measurementValue!==null,
    analysisStart:source.analysisStart,analysisEnd:source.analysisEnd,requiredLandmarkCoverage:source.requiredLandmarkCoverage,
    measurementMethod:source.measurementMethod,measurementValue:source.measurementValue,measurementUnit:source.measurementUnit,
    resultStatus:source.resultStatus,confidenceGrade:source.confidenceGrade,usedFeatures:[],unavailableFeatures:[],
    intervalSource:scheme==='B0_production'?'production':'phase5_frozen',firstFailure:source.failureReasons?.[0]??null,
    failureReasons:source.failureReasons,notes:source.notes,independentlyValidated:false,referenceValue:null,absoluteError:null,processingTimeMs:0}
}

const rows:Record<string,unknown>[]=[]
const featureCache=new Map<string,ReturnType<typeof extractMotionFeatures>>()
for(const baseRow of base){
  const raw=raws.get(baseRow.videoId.replaceAll('\\','/'))
  if(!raw)continue
  for(const scheme of schemes){
    if(scheme==='B0_production'||scheme==='B1_phase5_frozen'){
      const source=oldFor(baseRow,scheme==='B0_production'?'A0_production':'A4_adaptive_metric')
      if(source)rows.push(legacyRow(baseRow,scheme,source));continue
    }
    if(scheme==='B5_user_inputs'){
      rows.push({videoId:baseRow.videoId,videoSha256:baseRow.videoSha256,taskId:baseRow.taskId,metricId:baseRow.metricId,
        evaluationApplicable:baseRow.protocolApplicable,scheme,algorithmVersion:'phase5.1-research.1',selectedTask:baseRow.taskId,
        detectedTaskEvidence:[],protocolPassed:null,legacyApplicabilityGate:false,numericOutput:false,analysisStart:null,analysisEnd:null,
        requiredLandmarkCoverage:null,measurementMethod:'none',measurementValue:null,measurementUnit:baseRow.measurementUnit,
        resultStatus:'BLOCKED',confidenceGrade:null,usedFeatures:[],unavailableFeatures:requirementsFor(baseRow.metricId).requiredFeatures,
        intervalSource:'none',firstFailure:{code:'F12',stage:'real_user_input',detail:'本轮没有真实用户距离、地线、刺激、按键或人工事件输入，B5 不执行。'},
        failureReasons:[{code:'F12',stage:'real_user_input',detail:'B5 requires real user input.'}],notes:['没有用默认值或评价标签冒充真实输入。'],
        independentlyValidated:false,referenceValue:null,absoluteError:null,processingTimeMs:0})
      continue
    }
    let cache=featureCache.get(baseRow.videoId);if(!cache){cache=extractMotionFeatures(raw);featureCache.set(baseRow.videoId,cache)}
    const started=performance.now(),result=executePhase51Metric({metric:baseRow.metricId,analysis:raw,scheme,selectedTask:baseRow.taskId,
      groundTruthApplicable:baseRow.protocolApplicable,featureCache:cache,measuredDistanceMeters:null,groundLineY:null,userConfirmedProtocol:false,endReason:null})
    rows.push({videoId:baseRow.videoId,videoSha256:baseRow.videoSha256,taskId:baseRow.taskId,metricId:baseRow.metricId,
      evaluationApplicable:baseRow.protocolApplicable,scheme,algorithmVersion:'phase5.1-research.1',selectedTask:result.selectedTask,
      detectedTaskEvidence:result.detectedTaskEvidence,protocolPassed:result.protocolPassed,legacyApplicabilityGate:false,numericOutput:result.numericOutput,
      analysisStart:result.start,analysisEnd:result.end,requiredLandmarkCoverage:result.requiredLandmarkCoverage,
      measurementMethod:result.method,measurementValue:result.value,measurementUnit:result.unit,resultStatus:result.status,
      confidenceGrade:result.confidence,usedFeatures:result.usedFeatures,unavailableFeatures:result.unavailableFeatures,
      intervalSource:result.intervalSource,firstFailure:result.firstFailure,failureReasons:result.failureReasons,notes:result.notes,
      independentlyValidated:false,referenceValue:null,absoluteError:null,processingTimeMs:performance.now()-started})
  }
}

const statistics=schemes.map(scheme=>{
  const selected=rows.filter(row=>row.scheme===scheme),applicable=selected.filter(row=>row.evaluationApplicable===true),nonApplicable=selected.filter(row=>row.evaluationApplicable===false)
  const numeric=applicable.filter(row=>row.numericOutput),falseNumeric=nonApplicable.filter(row=>row.numericOutput)
  return {scheme,applicableRuns:applicable.length,numericOutputs:numeric.length,researchCandidates:numeric.filter(row=>row.resultStatus==='research_candidate').length,
    needsReview:numeric.filter(row=>row.resultStatus==='needs_review').length,nonApplicableRuns:nonApplicable.length,falseNumericOutputs:falseNumeric.length,
    nonApplicableNumericOutputRate:nonApplicable.length?falseNumeric.length/nonApplicable.length:null,independentlyValidatedWithinErrorRate:null}
})
const byMetric=([...new Set(base.map(row=>row.metricId))] as Id[]).map(metric=>{
  const selected=rows.filter(row=>row.scheme==='B4_local_features'&&row.metricId===metric&&row.evaluationApplicable===true)
  return {metric,applicableRuns:selected.length,numericOutputs:selected.filter(row=>row.numericOutput).length,needsReview:selected.filter(row=>row.resultStatus==='needs_review').length,
    independentlyValidated:0,numericCoverage:selected.length?selected.filter(row=>row.numericOutput).length/selected.length:null}
})

const uniqueRaws=[...new Map(base.map(row=>[row.videoId,raws.get(row.videoId.replaceAll('\\','/'))])).entries()].filter((entry):entry is [string,Raw]=>!!entry[1])
const featureRows:Record<string,unknown>[]=[]
for(const [videoId,raw] of uniqueRaws){
  const cache=featureCache.get(videoId)??extractMotionFeatures(raw),task=base.find(row=>row.videoId===videoId)!.taskId
  const phases=detectMotionPhases(raw,cache,task),topology=topologyAblation(raw),rgbFrames=raw.frames.filter(frame=>frame.imageEvidence).length
  featureRows.push({videoId,ablation:'F0_pose_only',status:'executed',availableFeatures:0,phaseCount:0,localFlags:0,note:'MediaPipe 原始关键点基线。'},
    {videoId,ablation:'F1_traceable_motion_features',status:'executed',availableFeatures:Object.keys(cache.samples).filter(key=>featureCoverage(cache,key as keyof typeof cache.samples)>=.35).length,phaseCount:0,localFlags:0,note:'相对几何、二维角度和真实 PTS 运动特征。'},
    {videoId,ablation:'F2_local_topology',status:'executed',availableFeatures:0,phaseCount:0,localFlags:topology.at(-1)!.flaggedFrames,note:'只做局部证据标记，不修正关键点。'},
    {videoId,ablation:'F3_signal_phase',status:'executed',availableFeatures:0,phaseCount:phases.length,localFlags:0,note:phases.map(phase=>`${phase.kind}:${phase.start.toFixed(3)}-${phase.end.toFixed(3)}`).join('|')},
    {videoId,ablation:'F4_rgb_evidence',status:rgbFrames?'executed':'not_tested_cached_rgb_unavailable',availableFeatures:0,phaseCount:0,localFlags:0,note:rgbFrames?`${rgbFrames} 帧包含本地 RGB 质量证据。`:'旧姿态缓存没有 RGB 像素；不伪造亮度、清晰度或光流结果。'})
}

function clone(raw:Raw,frames:Raw['frames']):Raw{return {...raw,frames,metadata:{...raw.metadata,duration:frames.length?frames.at(-1)!.time-frames[0].time:0},quality:{...raw.quality}}}
function downsample(raw:Raw,target:number){let last=-Infinity;return clone(raw,raw.frames.filter(frame=>frame.time-last>=1/target-1e-6?(last=frame.time,true):false))}
function mirror(raw:Raw){return clone(raw,raw.frames.map(frame=>({...frame,points:frame.points.map(point=>point?{...point,x:1-point.x}:null)})))}
function occlude(raw:Raw,metric:Id){const required=new Set(requirementsFor(metric).necessaryLandmarks),middle=(raw.frames[0].time+raw.frames.at(-1)!.time)/2;return clone(raw,raw.frames.map(frame=>Math.abs(frame.time-middle)>.12?frame:{...frame,points:frame.points.map((point,index)=>required.has(index)?null:point)}))}
function trim(raw:Raw){const start=raw.frames[0].time+.1*(raw.frames.at(-1)!.time-raw.frames[0].time),end=raw.frames.at(-1)!.time-.1*(raw.frames.at(-1)!.time-raw.frames[0].time);return clone(raw,raw.frames.filter(frame=>frame.time>=start&&frame.time<=end))}
const robustness:Record<string,unknown>[]=[]
for(const baseRow of base){
  const raw=raws.get(baseRow.videoId.replaceAll('\\','/'));if(!raw)continue
  const transformations:[string,Raw|null,string][]=[['original',raw,'original pose cache'],['mirror_landmarks',mirror(raw),'algorithm-domain mirror; not a pose-model test'],
    ['downsample_15fps',downsample(raw,15),'source-PTS preserving decimation'],['downsample_10fps',downsample(raw,10),'source-PTS preserving decimation'],
    ['downsample_7fps',downsample(raw,7),'source-PTS preserving decimation'],['brief_required_point_occlusion',occlude(raw,baseRow.metricId),'240 ms controlled landmark loss'],
    ['edge_trim_10pct',trim(raw),'removes both temporal edges'],['resolution_pixel_domain',null,'NOT TESTED: cached pose has no pixels'],
    ['brightness_pixel_domain',null,'NOT TESTED: cached pose has no pixels'],['contrast_pixel_domain',null,'NOT TESTED: cached pose has no pixels'],
    ['crop_pixel_domain',null,'NOT TESTED: cached pose has no pixels']]
  for(const [transformation,variant,note] of transformations){
    if(!variant){robustness.push({videoId:baseRow.videoId,metricId:baseRow.metricId,evaluationApplicable:baseRow.protocolApplicable,transformation,executionStatus:'NOT_TESTED',value:null,status:null,method:null,note});continue}
    const result=executePhase51Metric({metric:baseRow.metricId,analysis:variant,scheme:'B4_local_features',selectedTask:baseRow.taskId})
    robustness.push({videoId:baseRow.videoId,metricId:baseRow.metricId,evaluationApplicable:baseRow.protocolApplicable,transformation,executionStatus:'executed',value:result.value,status:result.status,method:result.method,note})
  }
}

const manifest=(fs.readFileSync(path.join(docs,'STAGE_8_6_PHASE5_DATASET_MANIFEST.csv'),'utf8').trim().split(/\r?\n/))
fs.writeFileSync(path.join(docs,'STAGE_8_6_PHASE5_1_DATASET_MANIFEST.csv'),manifest.join('\n')+'\n')
const highCoverage=rows.filter(row=>row.scheme==='B4_local_features'&&row.evaluationApplicable===true&&row.numericOutput===false&&Number(row.requiredLandmarkCoverage)>=.8)
const results={generatedAt:new Date().toISOString(),phase:'8.6 Phase 5.1',productionIntegrated:false,labelLeakageRule:'groundTruthApplicable is evaluation-only and is never read by executePhase51Metric',
  baseline:{videos:29,videoMetricCombinations:97,rows:582,applicableCombinations:68},metricRows:rows,statistics:{byScheme:statistics,byMetric},
  featureAblation:featureRows,robustness,highCoverageFailures:highCoverage,dataset:old.dataset,limitations:[...old.limitations,
    '没有独立人工参考，独立误差合格率仍为 BLOCKED。','旧缓存没有 RGB 像素；像素域分辨率、亮度、对比度和裁剪鲁棒性未伪造。','B5 没有真实用户距离、地线和事件输入，因此相应指标保留缺失状态。']}
writeJson('STAGE_8_6_PHASE5_1_RESULTS.json',results)
writeCsv('STAGE_8_6_PHASE5_1_METRIC_RESULTS.csv',rows)
writeCsv('STAGE_8_6_PHASE5_1_FEATURE_ABLATION.csv',featureRows)
writeCsv('STAGE_8_6_PHASE5_1_ROBUSTNESS_RESULTS.csv',robustness)
console.log(JSON.stringify({rows:rows.length,base:base.length,statistics,highCoverageFailures:highCoverage.length},null,2))
