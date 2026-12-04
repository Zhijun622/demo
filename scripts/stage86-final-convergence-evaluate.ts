import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import type { Id } from '../src/features/motorAssessment/catalog/demoScoringProfile'
import type { MotorTaskId } from '../src/types/motorAssessment'
import type { VideoAnalysis } from '../src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer'
import { executePhase51Metric } from '../src/features/motorAssessment/experiments/phase5Execution'
import { extractMotionFeatures } from '../src/features/motorAssessment/experiments/motionFeatures'
import { summarizeBasicMotion } from '../src/features/motorAssessment/experiments/basicMotionSummary'

const root=process.cwd(),docs=path.join(root,'docs/assessment')
const rawRoot=path.join(root,'.npm-cache/stage86-phase2/preprocessing/raw/full/V0_production')
type Raw=VideoAnalysis&{video:string;videoSha256:string;model?:string;modelSha256?:string}
type FrozenRow={videoId:string;videoSha256:string;taskId:MotorTaskId;metricId:Id;evaluationApplicable:boolean;scheme:string;
  measurementValue:number|null;measurementUnit:string;measurementMethod:string;resultStatus:string;confidenceGrade:string|null;
  analysisStart:number|null;analysisEnd:number|null;requiredLandmarkCoverage:number|null;failureReasons:{code?:string;stage?:string;detail?:string}[];
  measurementKind?:string;numericOutput?:boolean}
type Frozen={metricRows:FrozenRow[];dataset?:unknown;limitations?:string[]}

const frozen=JSON.parse(fs.readFileSync(path.join(docs,'PHASE5_2_FINAL_RESULTS.json'),'utf8')) as Frozen
const baseline=frozen.metricRows.filter(row=>row.scheme==='F2_final')
const rawByVideo=new Map<string,Raw>()
for(const name of fs.readdirSync(rawRoot).filter(name=>name.endsWith('.json'))){
  const raw=JSON.parse(fs.readFileSync(path.join(rawRoot,name),'utf8')) as Raw
  rawByVideo.set(raw.video.replaceAll('\\','/'),raw)
}

const summaries=new Map<string,ReturnType<typeof summarizeBasicMotion>>()
const finalRows:Record<string,unknown>[]=[]
for(const source of baseline){
  const raw=rawByVideo.get(source.videoId.replaceAll('\\','/'))
  if(!raw){finalRows.push({...source,scheme:'FINAL_candidate',sourceAvailable:false,diagnosticConditions:[{code:'F01',stage:'raw_cache',detail:'未找到与冻结行绑定的原始姿态缓存。'}]});continue}
  const started=performance.now(),cache=extractMotionFeatures(raw),summary=summaries.get(source.videoId)??summarizeBasicMotion(raw,cache)
  summaries.set(source.videoId,summary)
  const result=executePhase51Metric({metric:source.metricId,analysis:raw,scheme:'B4_local_features',selectedTask:source.taskId,
    groundTruthApplicable:source.evaluationApplicable,featureCache:cache,basicMotionSummary:summary,videoId:source.videoId,
    videoHash:source.videoSha256,phase52Stage:'E5_evidence'})
  finalRows.push({videoId:source.videoId,videoSha256:source.videoSha256,taskId:source.taskId,metricId:source.metricId,
    evaluationApplicable:source.evaluationApplicable,scheme:'FINAL_candidate',sourceAvailable:true,selectedTaskMatches:result.selectedTaskMatches,
    detectedProtocolStatus:result.detectedProtocolStatus,measurementReady:result.measurementReady,numericOutput:result.numericOutput,
    measurementKind:result.measurementKind,measurementValue:result.value,measurementUnit:result.unit,measurementMethod:result.method,
    resultStatus:result.status,confidenceGrade:result.confidence,analysisStart:result.start,analysisEnd:result.end,
    requiredLandmarkCoverage:result.requiredLandmarkCoverage,leftRequiredLandmarkCoverage:result.leftRequiredLandmarkCoverage,
    rightRequiredLandmarkCoverage:result.rightRequiredLandmarkCoverage,availableMotionFeatures:result.availableMotionFeatures,
    localProxyCount:result.localProxyResults.length,localProxyResults:result.localProxyResults,failureReasons:result.failureReasons,
    diagnosticConditions:result.diagnosticConditions,processingTimeMs:performance.now()-started,independentlyValidated:false})
}

const baselineRows=baseline.map(row=>({...row,scheme:'F2_frozen',localProxyCount:0,independentlyValidated:false}))
const applicable=(rows:Record<string,unknown>[])=>rows.filter(row=>row.evaluationApplicable===true)
function statistics(rows:Record<string,unknown>[],scheme:string){
  const app=applicable(rows),non=rows.filter(row=>row.evaluationApplicable===false)
  return {scheme,runs:rows.length,applicableRuns:app.length,
    formalMetricOutputs:app.filter(row=>row.measurementKind==='formal_metric'&&row.numericOutput===true).length,
    technicalEstimateOutputs:app.filter(row=>row.measurementKind==='technical_estimate'&&row.numericOutput===true).length,
    primaryLocalProxyOutputs:app.filter(row=>row.measurementKind==='local_kinematic_proxy'&&row.numericOutput===true).length,
    rowsWithIndependentLocalProxyEvidence:app.filter(row=>Number(row.localProxyCount)>0).length,
    localProxyValues:app.reduce((sum,row)=>sum+Number(row.localProxyCount??0),0),
    applicableWithoutPrimaryValue:app.filter(row=>row.numericOutput!==true).length,
    protocolFalseAcceptances:non.filter(row=>row.detectedProtocolStatus==='passed').length,
    nonApplicableFalseNumericOutputs:non.filter(row=>row.numericOutput===true).length,
    independentlyValidatedWithinError:0,independentValidationStatus:'BLOCKED'}
}

const nearSideFrozen=baseline.filter(row=>row.evaluationApplicable&&row.failureReasons.some(failure=>failure.code==='F04'&&failure.stage==='near_side'))
const nearSidePairs=nearSideFrozen.map(old=>{
  const current=finalRows.find(row=>row.videoId===old.videoId&&row.metricId===old.metricId)!
  return {videoId:old.videoId,metricId:old.metricId,frozenPrimaryValue:old.measurementValue,finalPrimaryValue:current.measurementValue,
    leftCoverage:current.leftRequiredLandmarkCoverage,rightCoverage:current.rightRequiredLandmarkCoverage,
    availableMotionFeatures:current.availableMotionFeatures,localProxyCount:current.localProxyCount,
    outcome:Number(current.localProxyCount)>0?'formal_still_blocked_local_proxy_recovered':'diagnostics_recovered_no_metric_proxy'}
})

const historical=JSON.parse(fs.readFileSync(path.join(docs,'STAGE_8_6_PHASE5_2_RESULTS.json'),'utf8')) as Frozen
const historicalE5=historical.metricRows.filter(row=>row.scheme==='E5_evidence'&&row.evaluationApplicable&&row.measurementValue===null&&Number(row.requiredLandmarkCoverage)>=.8)
const highCoveragePairs=historicalE5.map(old=>{
  const current=finalRows.find(row=>row.videoId===old.videoId&&row.metricId===old.metricId)
  return {videoId:old.videoId,metricId:old.metricId,historicalCoverage:old.requiredLandmarkCoverage,
    currentPrimaryValue:current?.measurementValue??null,currentMeasurementKind:current?.measurementKind??'missing_row',
    currentLocalProxyCount:current?.localProxyCount??0,currentCoverage:current?.requiredLandmarkCoverage??null,
    outcome:current?.numericOutput===true?'primary_value_recovered':Number(current?.localProxyCount)>0?'local_proxy_recovered':
      current?.requiredLandmarkCoverage!==null&&current?.requiredLandmarkCoverage!==undefined?'still_unmeasurable_with_diagnostics':'statistics_field_missing'}
})

const metricImplementationAudit=[
  {metric:'M01',automaticRecognition:false,userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'需要绑定实测距离和人工核对的躯干过线时刻。'},
  {metric:'M03',automaticRecognition:'technical_only',userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'正式值仍需独立确认 IC；工程步频仅能形成技术估计。'},
  {metric:'M14',automaticRecognition:'stable_baseline_candidate',userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'双腕轨迹自动保留；正式前伸仍需前方轴和稳定基线。'},
  {metric:'M16',automaticRecognition:false,userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'使用提示后双腕启动时间的多试次中位数。'},
  {metric:'M17',automaticRecognition:false,userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'完整 TUG 事件仍由用户核对。'},
  {metric:'M18',automaticRecognition:false,userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'转身开始、结束与换步仍由用户核对。'},
  {metric:'M19',automaticRecognition:false,userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'绕障时间及接触次数仍由用户核对。'},
  {metric:'M20',automaticRecognition:false,userAssistedInput:true,formulaImplemented:true,realVideoEndToEnd:false,independentReferenceError:false,note:'真实刺激与实体响应事件不能从人体动作反推。'},
]

const allRows=[...baselineRows,...finalRows]
const result={generatedAt:new Date().toISOString(),phase:'final engineering convergence',comparison:['F2_frozen','FINAL_candidate'],
  definitions:{formal:'严格满足原指标定义和必要证据。',technical:'工程推导值，不属于正式指标。',localProxy:'明确命名的二维局部运动信息，不属于完整周期或三维关节角。'},
  statistics:[statistics(baselineRows,'F2_frozen'),statistics(finalRows,'FINAL_candidate')],nearSideUnknownPairs:nearSidePairs,
  historicalHighCoveragePairs:highCoveragePairs,basicMotionByVideo:[...summaries].map(([videoId,summary])=>({videoId,summary})),
  metricRows:allRows,metricImplementationAudit,datasetRoles:{allPreviouslyUsedSamples:'development_regression',WeightGait:'difficult_development_regression'},
  limitations:['没有新增真实成人工程录像或独立参考数据，独立误差验证仍为 BLOCKED。','近镜侧候选不等于确认；正式侧别指标仍需一次画面确认。','二维局部代理不作为临床评分、诊断或疗效结论。']}

fs.writeFileSync(path.join(docs,'FINAL_RESULTS.json'),JSON.stringify(result,null,2)+'\n')
const csvRows=allRows.map(row=>({videoId:row.videoId,videoSha256:row.videoSha256,taskId:row.taskId,metricId:row.metricId,
  evaluationApplicable:row.evaluationApplicable,scheme:row.scheme,measurementKind:row.measurementKind,measurementValue:row.measurementValue,
  measurementUnit:row.measurementUnit,measurementMethod:row.measurementMethod,resultStatus:row.resultStatus,
  requiredLandmarkCoverage:row.requiredLandmarkCoverage,leftRequiredLandmarkCoverage:row.leftRequiredLandmarkCoverage??null,
  rightRequiredLandmarkCoverage:row.rightRequiredLandmarkCoverage??null,localProxyCount:row.localProxyCount??0,
  localProxyResults:row.localProxyResults??[],failureReasons:row.failureReasons??[],diagnosticConditions:row.diagnosticConditions??[],
  independentlyValidated:row.independentlyValidated??false}))
const csvCell=(value:unknown)=>`"${(value===null||value===undefined?'':typeof value==='object'?JSON.stringify(value):String(value)).replaceAll('"','""')}"`
const headers=Object.keys(csvRows[0]??{})
fs.writeFileSync(path.join(docs,'FINAL_METRIC_RESULTS.csv'),[headers.map(csvCell).join(','),...csvRows.map(row=>headers.map(header=>csvCell(row[header as keyof typeof row])).join(','))].join('\n')+'\n')
console.log(JSON.stringify({statistics:result.statistics,nearSideUnknownPairs:nearSidePairs.length,nearSideWithLocalProxy:nearSidePairs.filter(pair=>pair.localProxyCount>0).length,
  historicalHighCoveragePairs:highCoveragePairs.length,highCoverageLocalProxyRecovered:highCoveragePairs.filter(pair=>pair.outcome==='local_proxy_recovered').length},null,2))
