# Phase 5.2 独立审查包文件清单

生成日期：2026-12-04（Asia/Shanghai）

SHA-256 对审查包内实际文件计算；`FILE_MANIFEST.md` 不记录自身哈希，避免自引用。`本轮修改` 指 Phase 5.2 实施或本次打包生成，不代表 Git 提交状态。

| 审查包路径 | 原始路径 | 字节 | SHA-256 | 用途 | 本轮修改 |
|---|---|---:|---|---|---|
| `01_实验结果与报告/STAGE_8_6_PHASE5_2_DATASET_MANIFEST.csv` | `docs/assessment/STAGE_8_6_PHASE5_2_DATASET_MANIFEST.csv` | 15273 | `b4f4d801a2a273526042ed06691aab4786ed55ae292bf100a64c4335442efebc` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `01_实验结果与报告/STAGE_8_6_PHASE5_2_FINAL_REPORT.md` | `docs/assessment/STAGE_8_6_PHASE5_2_FINAL_REPORT.md` | 6317 | `60b4e36babcecfcf633e45654e5fabe144bb8567af178e22708925b5d13551fb` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `01_实验结果与报告/STAGE_8_6_PHASE5_2_FORMULA_AUDIT.md` | `docs/assessment/STAGE_8_6_PHASE5_2_FORMULA_AUDIT.md` | 4031 | `425f223b53f6f887e93007144f7c1dfa4acc714919fa58ee27e86fc4676e2ee6` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `01_实验结果与报告/STAGE_8_6_PHASE5_2_METRIC_RESULTS.csv` | `docs/assessment/STAGE_8_6_PHASE5_2_METRIC_RESULTS.csv` | 326703 | `8c6e38a6560a7eff8c0d37d1c8b2c0d38dfd9d0657e85a558d1ab9b8fda6be57` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `01_实验结果与报告/STAGE_8_6_PHASE5_2_RESULTS.json` | `docs/assessment/STAGE_8_6_PHASE5_2_RESULTS.json` | 1075583 | `78256c3c88c31757fbb88b98e5e2a3c3cbc7e000fc090b8c860ac092bb34b739` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `01_实验结果与报告/STAGE_8_6_PHASE5_2_ROBUSTNESS_RESULTS.csv` | `docs/assessment/STAGE_8_6_PHASE5_2_ROBUSTNESS_RESULTS.csv` | 91518 | `e86dc60e11371ed7e8811e675827ce86a207b893ccdd08115c844bb4240b0add` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `01_实验结果与报告/STAGE_8_6_PHASE5_2_TEST_REPORT.md` | `docs/assessment/STAGE_8_6_PHASE5_2_TEST_REPORT.md` | 3396 | `f669b3fab526d39369b80e56b726252e54d999d75c7cb8a8257c6715ce84d5c5` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `01_实验结果与报告/VIDEO_RECORDING_PROTOCOL_AND_TODO.md` | `docs/assessment/VIDEO_RECORDING_PROTOCOL_AND_TODO.md` | 3415 | `0fc271abe7a59a83ad8e02aee0ea844969056bfbe303f072efcc5be18a34f504` | Phase 5.2 实验结果、报告或录制协议 | 是 |
| `02_核心算法源码/adaptiveRhythm.ts` | `src/features/motorAssessment/experiments/adaptiveRhythm.ts` | 3326 | `f94d067e38cb4a552c36249a3bc508f47ce8a73dbbf8bbd6dbebbd38ac30e019` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/eventRefinement.ts` | `src/features/motorAssessment/experiments/eventRefinement.ts` | 9440 | `e7f29c7fb3b386b80927780a0a9c8daab80c209d5179ff63e2f1e4f4f2861f5e` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/gaitDetection.ts` | `src/features/motorAssessment/catalog/gaitDetection.ts` | 11995 | `9ff0156514ace0541fe6abb4cfaf1bfaf486b092c4f375b5f9538e08daac96e4` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/gaitEventResearch.ts` | `src/features/motorAssessment/experiments/gaitEventResearch.ts` | 10067 | `580a6101d55a9d799000a2bd5e08831560f2ae12664d6623b41002dbb0a21570` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/gaitSignals.ts` | `src/features/motorAssessment/experiments/gaitSignals.ts` | 7796 | `5793e34b41008424004e2a149cf4e9856a3f8920ba5010fcabca3a4809763763` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/metricDependencies.ts` | `src/features/motorAssessment/experiments/metricDependencies.ts` | 8953 | `86de55f88f4b5096ae659925c1ecb8eb2c69c2289f49fe8e9813e3c40ca67e7c` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/metricExecutionResearch.ts` | `src/features/motorAssessment/experiments/metricExecutionResearch.ts` | 10132 | `5c83c8f0311a2b207e127e4e0634af1e7334b490723daba4b3922649a0b8dbbe` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/metricPoints.ts` | `src/features/motorAssessment/catalog/metricPoints.ts` | 551 | `60596b4ef4f2979e8e0d214afb018d2d9c5183d50f96e7ab433c3c0f0732fd4c` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/metricRequirements.ts` | `src/features/motorAssessment/experiments/metricRequirements.ts` | 13757 | `3e8066d4d999a15a62b5d55fc655c679b0e9c4cf0d123c8cf41e05356ab06112` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/motionFeatures.ts` | `src/features/motorAssessment/experiments/motionFeatures.ts` | 11683 | `1c4e1198dac996da1e2caf2d7318c06548d9287377a34db7782431b43d043957` | 实际计算链及其直接依赖源码 | 是 |
| `02_核心算法源码/motionPhases.ts` | `src/features/motorAssessment/experiments/motionPhases.ts` | 6470 | `f26cdc10d4e3246dcf8766e6a979411507bb6f5b30ee12a6830ec401bce52875` | 实际计算链及其直接依赖源码 | 是 |
| `02_核心算法源码/phase5Execution.ts` | `src/features/motorAssessment/experiments/phase5Execution.ts` | 46416 | `cea364571209fc6faa6680026b2cef9cadd903e58883251878066e74dc7252f9` | 实际计算链及其直接依赖源码 | 是 |
| `02_核心算法源码/qualityRecovery.ts` | `src/features/motorAssessment/experiments/qualityRecovery.ts` | 3208 | `0cdbdbe54e0c80d879fea68d2fcab1c9ab0a92a9869d44972d51130ba41ef90b` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/rgbEvidence.ts` | `src/features/motorAssessment/experiments/rgbEvidence.ts` | 2287 | `0a6e19113265a79d65cd11f03f1f07bbdf832313726a16d02044d955206eba5f` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/rhythmResearch.ts` | `src/features/motorAssessment/experiments/rhythmResearch.ts` | 13596 | `eee1d9c3076292a7953d47feb0ac7b71ad00bc992fc5a998c99201f9dda4db39` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/topologyQuality.ts` | `src/features/motorAssessment/experiments/topologyQuality.ts` | 3182 | `626d39d31fcf88a1f9ba378d20c5fc4bbaeeed584c3e91953c3e5683ec7ce3c4` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/videoMetrics.ts` | `src/features/motorAssessment/catalog/videoMetrics.ts` | 7188 | `07ed5582d17c36d54cf3829d685fe17ab6995e45b8f60a4b3f64241ab5c56494` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/walkingDirectionResearch.ts` | `src/features/motorAssessment/experiments/walkingDirectionResearch.ts` | 8680 | `46ad91eef3a4417ccec9b6d3a1248f0e9307e6c334fc7f52c3538db602602c57` | 实际计算链及其直接依赖源码 | 否 |
| `02_核心算法源码/walkingTracks.ts` | `src/features/motorAssessment/catalog/walkingTracks.ts` | 8823 | `2240b421754aaf1a22e56ee39cb92cbc121ec0ba5eee20fa3f162f2127d28d1e` | 实际计算链及其直接依赖源码 | 否 |
| `03_实验脚本与测试/browser-run/results.json` | `.npm-cache/stage86-phase52-browser/results.json` | 1135 | `eac3a66713e92984c4a813fef66fc2f2058075a4f2cbce670dc16e9bcadafcc2` | 实验执行、自动化测试、依赖或浏览器结果 | 是 |
| `03_实验脚本与测试/package-lock.json` | `package-lock.json` | 97357 | `f7b66009f4a30a4f9e05c4ab4972810ca9b5d5b7bf01af239acd39c9ed28c024` | 实验执行、自动化测试、依赖或浏览器结果 | 否 |
| `03_实验脚本与测试/package.json` | `package.json` | 474 | `c24b483f093b0e6322400ffa4f8abcc2a258566420d9337f5b6950387b10752e` | 实验执行、自动化测试、依赖或浏览器结果 | 否 |
| `03_实验脚本与测试/phase5.test.ts` | `src/features/motorAssessment/experiments/phase5.test.ts` | 11792 | `d106207ce129c7c70c0d69ba69b0791588eae4fa687463eaa163a90ef37187a1` | 实验执行、自动化测试、依赖或浏览器结果 | 是 |
| `03_实验脚本与测试/stage86-phase52-browser.py` | `scripts/stage86-phase52-browser.py` | 5060 | `8fddf27b2c47c0777b8790386569d45c33853c0a706be13d2bb8be16259fc4da` | 实验执行、自动化测试、依赖或浏览器结果 | 是 |
| `03_实验脚本与测试/stage86-phase52-evaluate.ts` | `scripts/stage86-phase52-evaluate.ts` | 11633 | `78e7b87a855ee51147ff7acf30506bb36ba4103f53d97973639d72bff4e5197a` | 实验执行、自动化测试、依赖或浏览器结果 | 是 |
| `04_网站实现/demoScoringProfile.ts` | `src/features/motorAssessment/catalog/demoScoringProfile.ts` | 5212 | `c5856aa49df81535f56f0192be46909796ebcaf1c293cd212a87a880074f38a6` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/motorAssessment.css` | `src/features/motorAssessment/components/motorAssessment.css` | 9341 | `97f84e75f0a1a653ff53ef18cf3279edad94304cf7f70d23fd373790e23eebf1` | 实验预览、视频分析、输入状态及结果展示实现 | 是 |
| `04_网站实现/motorAssessment.ts` | `src/types/motorAssessment.ts` | 6456 | `d51d24353dcce9488d585e3446d7166f6b260571284850a901218b25b6c1197d` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/MotorAssessmentPage.tsx` | `src/features/motorAssessment/components/MotorAssessmentPage.tsx` | 35757 | `974d2c8b4f466cfdc5c47646f9806f3b0128a04c8e599c0a6520a97014d0234f` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/Phase51PreviewPage.tsx` | `src/features/motorAssessment/components/Phase51PreviewPage.tsx` | 10973 | `fdcc12ea45a818102215a974b24cc4a25f853251dc6bc48361199c316952a355` | 实验预览、视频分析、输入状态及结果展示实现 | 是 |
| `04_网站实现/poseLandmarker.ts` | `src/services/pose/poseLandmarker.ts` | 1342 | `03b65ace601d16359842668f499860a336d60b74e5d312efdc060e87184f0903` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/router.tsx` | `src/router.tsx` | 1744 | `54fd397072f33650a01ff713eba204bcc6dd974e8264c73579d1c2ff651d3612` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/videoDecoder.ts` | `src/features/motorAssessment/videoAnalysis/videoDecoder.ts` | 7903 | `e81cdc72899eca56eb893f6c3217c232d4a9ecbbec992b755fccdad24a05f25f` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/videoPoseAnalyzer.ts` | `src/features/motorAssessment/videoAnalysis/videoPoseAnalyzer.ts` | 6904 | `e79ae09784fc8532dc3cfa159578a4a21ba47fa62cd10c933bba92a3ac170675` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/videoQualityChecker.ts` | `src/features/motorAssessment/videoAnalysis/videoQualityChecker.ts` | 6520 | `a1d7099ecf7dbd4d9cc561a2acca1428a3ad9a39e26ec1bd1fd72891086fac7f` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `04_网站实现/videoTasks.ts` | `src/features/motorAssessment/videoAnalysis/videoTasks.ts` | 5038 | `ebc16faf5187e6bae41841df7db1c87efcb00884c081a1a842f6c114e4a28614` | 实验预览、视频分析、输入状态及结果展示实现 | 否 |
| `05_指标定义与参考资料/MOTOR_METRIC_DICTIONARY_V1.md` | `docs/assessment/MOTOR_METRIC_DICTIONARY_V1.md` | 32873 | `20d213543e5c5e30f0478bd6c6fdb40b1e4ec817feb65aa726752a3bb3ddc5ab` | 指标定义、原实现说明与项目依据 | 否 |
| `05_指标定义与参考资料/PROJECT_SPEC.md` | `PROJECT_SPEC.md` | 76556 | `53a28a11c380abcb2d254d20de03cde021a0dcef98efaf9fb81be3a233095cc5` | 指标定义、原实现说明与项目依据 | 否 |
| `05_指标定义与参考资料/STAGE_8_3_DEMO_IMPLEMENTATION.md` | `docs/assessment/STAGE_8_3_DEMO_IMPLEMENTATION.md` | 14672 | `e78ed214a4698ea2aa177ac1d85871bab480c91b968b0acfb95204d64f36a912` | 指标定义、原实现说明与项目依据 | 否 |
| `06_历史对照/STAGE_8_6_PHASE5_1_FINAL_REPORT.md` | `docs/assessment/STAGE_8_6_PHASE5_1_FINAL_REPORT.md` | 7138 | `a5fafe9e999904cfa98d782d49342e8dd052a26128672c517bb9ba34019861d2` | Phase 5.1 冻结历史对照 | 否 |
| `06_历史对照/STAGE_8_6_PHASE5_1_METRIC_RESULTS.csv` | `docs/assessment/STAGE_8_6_PHASE5_1_METRIC_RESULTS.csv` | 400480 | `503b169c4bf9ac88e17c82037095f69ce88af6d8d77744c4570fa257e0efd019` | Phase 5.1 冻结历史对照 | 否 |
| `06_历史对照/STAGE_8_6_PHASE5_1_RESULTS.json` | `docs/assessment/STAGE_8_6_PHASE5_1_RESULTS.json` | 1377349 | `c34054a76cb4de3883eef0c03c2ca63b1691ef59612f91265e51e07d1ea2f2c1` | Phase 5.1 冻结历史对照 | 否 |
| `06_历史对照/STAGE_8_6_PHASE5_1_ROBUSTNESS_RESULTS.csv` | `docs/assessment/STAGE_8_6_PHASE5_1_ROBUSTNESS_RESULTS.csv` | 183223 | `6bbe0e46ee3ef23177dcd6288816eb9b90fe374c6fe802cc0adc04a8a05d633a` | Phase 5.1 冻结历史对照 | 否 |
| `MISSING_FILES.md` | `（审查包生成文件）` | 2460 | `79a5e3f732df7f3a94d04bfa44ab7e61089d23ea8d82033963be1ef8eb5b62db` | 缺失文件、未执行实验与阻塞原因 | 是 |
