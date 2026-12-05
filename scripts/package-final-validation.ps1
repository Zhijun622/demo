$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$package = Join-Path $root 'FINAL_DATA_VALIDATION_READY_PACKAGE'
$zip = Join-Path $root 'FINAL_DATA_VALIDATION_READY_PACKAGE.zip'
if (Test-Path -LiteralPath $package) { throw "Package directory already exists: $package" }
if (Test-Path -LiteralPath $zip) { throw "Package archive already exists: $zip" }

$files = @(
  'PROJECT_SPEC.md','CODEX_BUILD_GUIDE.md','package.json','package-lock.json',
  'docs/assessment/FINAL_DATA_VALIDATION_READY_REPORT.md','docs/assessment/FINAL_TEST_LOG.md',
  'docs/assessment/FINAL_RESULTS.json','docs/assessment/FINAL_METRIC_RESULTS.csv','docs/assessment/FINAL_BROWSER_RESULTS.json',
  'docs/assessment/FINAL_BATCH_VALIDATION_TOOL.md','docs/assessment/VIDEO_RECORDING_GUIDE.md',
  'docs/assessment/PHASE5_2_REFERENCE_DATA_TEMPLATE.csv','docs/assessment/PHASE5_2_REFERENCE_DATA_TEMPLATE.json',
  'docs/assessment/STAGE_8_6_PHASE5_2_DATASET_MANIFEST.csv',
  'scripts/stage86-final-convergence-evaluate.ts','scripts/stage86-final-browser.py','scripts/stage86-final-batch-validate.py',
  'src/features/motorAssessment/experiments/basicMotionSummary.ts',
  'src/features/motorAssessment/experiments/phase5Execution.ts',
  'src/features/motorAssessment/experiments/motionFeatures.ts','src/features/motorAssessment/experiments/motionPhases.ts',
  'src/features/motorAssessment/experiments/metricRequirements.ts','src/features/motorAssessment/experiments/rhythmResearch.ts',
  'src/features/motorAssessment/experiments/gaitEventResearch.ts','src/features/motorAssessment/experiments/eventRefinement.ts',
  'src/features/motorAssessment/experiments/gaitSignals.ts','src/features/motorAssessment/experiments/metricExecutionResearch.ts',
  'src/features/motorAssessment/experiments/walkingDirectionResearch.ts','src/features/motorAssessment/experiments/qualityRecovery.ts',
  'src/features/motorAssessment/experiments/topologyQuality.ts','src/features/motorAssessment/experiments/rgbEvidence.ts',
  'src/features/motorAssessment/catalog/videoMetrics.ts','src/features/motorAssessment/catalog/metricPoints.ts',
  'src/features/motorAssessment/components/Phase51PreviewPage.tsx','src/features/motorAssessment/components/motorAssessment.css',
  'src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer.ts','src/features/motorAssessment/videoAnalysis/videoQualityChecker.ts',
  'src/features/motorAssessment/validation/referenceData.ts','src/features/motorAssessment/validation/referenceData.test.ts',
  'src/features/motorAssessment/experiments/phase5.test.ts',
  '.npm-cache/stage86-final-browser/preview.png'
)
foreach ($relative in $files) {
  $source = Join-Path $root $relative
  if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw "Missing package file: $relative" }
  $destination = Join-Path $package $relative
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination) | Out-Null
  Copy-Item -LiteralPath $source -Destination $destination
}
@("Package created from the current workspace.","Videos, node_modules, build caches and personal data are intentionally excluded.") | Set-Content -LiteralPath (Join-Path $package 'PACKAGE_SCOPE.txt') -Encoding utf8
Compress-Archive -LiteralPath $package -DestinationPath $zip -CompressionLevel Optimal
Write-Output $zip
