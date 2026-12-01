import type { CaptureTaskId } from '../tasks/captureTasks'
import { motorSafetyPrompts } from '../safetyPrompts'
import { videoTasks } from '../videoAnalysis/videoTasks'

export function Child({ x, y, side, seated }: { x: number; y: number; side: boolean; seated: boolean }) {
  return <g transform={`translate(${x} ${y})`} strokeLinecap="round" strokeLinejoin="round">
    {seated && <path d="M-26 8v43h55m-44 0-5 36m39-36 6 36" fill="none" stroke="#36616a" strokeWidth="7" />}
    <path d={seated ? 'M-10 39l35 5-1 31m-30-34 39 9 2 25' : side ? 'M-7 37l-5 18-17 19m32-36 15 16 10 20' : 'M-9 37l-5 37m22-37 5 37'}
      fill="none" stroke="#31506c" strokeWidth="12" />
    <path d={seated ? 'M19 77h11m2 0h12' : side ? 'M-31 77h13m43 0h12' : 'M-23 77h12m21 0h13'}
      stroke="#ffe185" strokeWidth="9" />
    <path d={side ? 'M-12 7q12-10 26 0l-1 32h-25Z' : 'M-17 9q17-11 34 0l-2 31h-30Z'} fill="#fa785e" />
    <path d={seated ? 'M13 13l22 14 15-2' : side ? 'M1 13l12 13 11-9' : 'M-15 13l-9 23m38-23 9 23'}
      fill="none" stroke="#f1ad88" strokeWidth="9" />
    <circle cy="-12" r="17" fill="#f6bf99" />
    {side && <path d="M12-18l8 7-8 3" fill="#f6bf99" />}
    <path d="M-17-10q-7-21 15-23 16 0 19 16-10 1-16-5-7 8-18 12" fill="#233a4d" />
    <circle cx={side ? 10 : -6} cy="-13" r="1.8" fill="#203545" />
    {!side && <circle cx="6" cy="-13" r="1.8" fill="#203545" />}
    <path d={side ? 'M8-5q4 2 7-1' : 'M-5-5q5 5 10 0'} fill="none" stroke="#9b4943" strokeWidth="1.7" />
    <path d="M-3 9q5-3 10 0" stroke="#ffe1b6" strokeWidth="2" />
  </g>
}

function FilmingIllustration({ task, correct }: { task: CaptureTaskId; correct: boolean }) {
  const walk = task === 'walk_10m'
  const react = task === 'seated_go_no_go'
  const cameraX = walk ? 160 : react ? 280 : 153
  const frameX = correct ? 18 : walk ? 96 : react ? 177 : 80
  const frameWidth = correct ? 284 : walk ? 153 : react ? 105 : 146
  const phoneY = 162
  return <svg className="video-guide-art" viewBox="0 0 320 210" role="img"
    aria-label={correct ? '正确取景示意' : '错误取景示意'}>
    <rect width="320" height="210" rx="16" fill={correct ? '#e4f5ee' : '#fff0e5'} />
    <path d="M0 137q92-13 160-3t160 0v76H0Z" fill={correct ? '#bee3d8' : '#f6dbcb'} />
    <path d={`M${cameraX} ${phoneY}L${frameX} 136H${frameX + frameWidth}Z`} fill={correct ? '#76cabc' : '#f2b491'} opacity=".55" />
    <rect x={frameX} y="19" width={frameWidth} height={correct ? 131 : react ? 88 : 100}
      rx="10" fill="none" stroke={correct ? '#167866' : '#ad4d35'} strokeWidth="2" strokeDasharray="5 4" />
    {walk && <>
      <path d="M43 130h234" stroke="#2f7368" strokeWidth="5" />
      <path d="M44 113v36m232-36v36M192 67h43l-10-8m10 8-10 8" fill="none" stroke="#24685e" strokeWidth="3" />
      <text x="26" y="107" fill="#215a53" fontSize="12">起点</text><text x="259" y="107" fill="#215a53" fontSize="12">终点</text>
      <text x="114" y="147" fill="#215a53" fontSize="12">实测 10 米</text>
    </>}
    {react && <>
      <rect x="164" y="53" width="77" height="49" rx="5" fill="#294753" />
      <rect x="171" y="59" width="63" height="34" rx="4" fill="#f6fcf8" />
      <circle cx="190" cy="76" r="8" fill="#e16d57" /><circle cx="213" cy="76" r="8" fill="#36a572" />
      <path d="M202 100v13m-66 0h107m-97 0v35m88-35v35" stroke="#4c7181" strokeWidth="5" />
      <rect x="147" y="105" width="21" height="7" rx="3" fill="#eaab37" />
    </>}
    <Child x={walk ? 135 : react ? 100 : 153} y={react ? 79 : 57} side={walk || react} seated={react} />
    <g transform={`translate(${cameraX} ${phoneY})`}>
      <path d="M0 11v18m0-12-14 22m14-22 14 22" stroke="#315461" strokeWidth="3" fill="none" />
      <rect x="-20" y="-11" width="40" height="26" rx="5" fill="#253d4a" />
      <rect x="-15" y="-7" width="30" height="16" rx="2" fill="#7dc2cf" />
      <circle fill="#def5f5" r="3" cy="1" />
    </g>
    <text x="19" y="188" fill={correct ? '#14574f' : '#8d3f2a'} fontWeight="700" fontSize="12">
      {correct ? walk ? '侧面固定机位' : react ? '手机朝向手、按钮和屏幕' : '手机正对人物' : walk ? '取景漏掉两条计时线' : react ? '取景漏掉响应手和装置' : '取景裁掉头或双脚'}
    </text>
  </svg>
}

export default function FilmingGuide({ task, next }: { task: CaptureTaskId; next: () => void }) {
  const guide = videoTasks[task]
  return <section className="motor-video-panel">
    <h2>{guide.name}拍摄教程</h2>
    <p>{guide.action}</p>
    <div className="video-guide-pictures">
      {[true, false].map(correct => <figure key={String(correct)}>
        <FilmingIllustration task={task} correct={correct} />
        <figcaption>{correct ? '正确示范' : '错误示范'}</figcaption>
      </figure>)}
    </div>
    <dl className="video-meta"><div><dt>手机放哪里</dt><dd>{guide.position}</dd></div>
      <div><dt>画面要拍到什么</dt><dd>{guide.body}</dd></div>
      <div><dt>常见拍摄问题</dt><dd>{guide.pitfalls}</dd></div></dl>
    <h3>拍完后检查</h3>
    <ul>{guide.checklist.map(item => <li key={item}>{item}</li>)}</ul>
    <details><summary>安全提醒</summary><ul>{Object.values(motorSafetyPrompts).map(prompt =>
      <li key={prompt.id}>{prompt.trigger}{prompt.action === 'stop' ? '停止任务。' : '暂停并检查条件。'}</li>)}</ul></details>
    <button className="video-primary" onClick={next}>我知道怎么拍摄了，开始上传视频</button>
  </section>
}
