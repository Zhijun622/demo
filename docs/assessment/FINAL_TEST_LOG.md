# Final convergence test log

执行环境：Windows、Node.js 22.14、TypeScript 5.8、Vitest 3.2.7、Vite 6.4.6、Microsoft Edge headless。

| 命令 | 结果 |
|---|---|
| `.\node_modules\.bin\tsc.cmd --noEmit` | PASS |
| `.\node_modules\.bin\vitest.cmd run` | PASS；59 files / 623 tests |
| `npm.cmd run build` | PASS |
| `.\node_modules\.bin\vite-node.cmd scripts\stage86-final-convergence-evaluate.ts` | PASS；97 frozen + 97 final rows，29 near-side pairs，37 historical high-coverage pairs |
| `python -X utf8 scripts\stage86-final-browser.py` | PASS；生产构建、骨骼叠加、双侧曲线、局部代理、侧别确认重算 |
| `python -X utf8 scripts\stage86-final-batch-validate.py --reference docs\assessment\PHASE5_2_REFERENCE_DATA_TEMPLATE.json --video-root .npm-cache\stage82-real-videos --output .npm-cache\final-real-validation-template-check --port 51325` | PASS；12 条未同意模板记录全部 SKIPPED |

浏览器结果：`FINAL_BROWSER_RESULTS.json`。  
最终数值与代理结果：`FINAL_RESULTS.json`、`FINAL_METRIC_RESULTS.csv`。  
独立参考误差：BLOCKED；本轮没有伪造新参考数据。
