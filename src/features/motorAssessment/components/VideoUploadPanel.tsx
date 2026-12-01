import { useRef, useState } from 'react'
import type { BodySide } from '../../../types/motorAssessment'
import type { VideoMetadata } from '../videoAnalysis/videoDecoder'
import type { AnalysisSetup, VideoPoint } from '../videoAnalysis/videoQualityChecker'

export interface LocalVideo {
  id: string
  file: File
  url: string
  metadata: VideoMetadata | null
}

export default function VideoUploadPanel({ video, choose, remove, busy, setup, changeSetup, group, previewVisible = true }: {
  video: LocalVideo | null; choose: (file: File) => void; remove?: () => void; busy: boolean; group?: import('../catalog/videoCollection').VideoGroup; previewVisible?: boolean
  setup?: AnalysisSetup; changeSetup?: (setup: AnalysisSetup) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLVideoElement>(null)
  const [pick, setPick] = useState<'lightPoint' | 'buttonPoint' | null>(null)
  const [drag, setDrag] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  const videoMeta = video?.metadata

  return <div className="video-upload">
    {group&&<p><strong>{group.id} · {group.name}</strong>　关联指标 {group.metrics.join('、')}{video&&<><br/>视频编号 <code className="video-resource-id">{video.id}</code></>}</p>}
    <div className={'video-drop' + (drag ? ' dragging' : '')}
      onDragOver={event => { event.preventDefault(); if (!busy) setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={event => {
        event.preventDefault()
        setDrag(false)
        const file = event.dataTransfer.files[0]
        if (!busy && file) { setPick(null); setPreviewFailed(false); choose(file) }
      }}>
      <p>{video ? video.file.name : '将一段本地视频拖到这里，或点击选择。'}</p>
      <input ref={input} type="file" aria-label="选择本地视频" accept="video/*,.mp4,.webm,.mov,.mkv" hidden
        onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!busy && file) { setPick(null); setPreviewFailed(false); choose(file) }
        }} />
      <button disabled={busy} onClick={() => input.current?.click()}>{video ? '重新选择视频' : '选择视频'}</button>
      {video && remove && <button disabled={busy} onClick={() => { setPick(null); remove() }}>删除视频</button>}
      <small>MP4（H.264）、WebM 优先。单段上限 90 秒、200 MB。</small>
    </div>
    {video && videoMeta && previewVisible && <>
      <div className="video-preview" style={{ aspectRatio: videoMeta.width + '/' + videoMeta.height }}>
        <video ref={preview} key={video.id} src={video.url} controls playsInline preload="auto" onError={() => setPreviewFailed(true)} />
        {([setup?.lightPoint, setup?.buttonPoint] as (VideoPoint | null)[]).map((point, index) =>
          point && <span key={index} className="video-pin" style={{ left: point.x * 100 + '%', top: point.y * 100 + '%' }}>
            {index === 0 ? '灯' : '键'}</span>)}
        {pick && setup && changeSetup && <div className="video-pick" onClick={event => {
          const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
          changeSetup({ ...setup, [pick]: { x: (event.clientX - left) / width, y: (event.clientY - top) / height } })
          setPick(null)
        }} />}
      </div>
      {previewFailed && <p role="alert">浏览器的播放器无法预览此格式。请转换成 MP4（H.264）或 WebM 后重新选择。</p>}
      {setup?.task === 'seated_go_no_go' && changeSetup && <div className="video-review">
        <p>暂停在灯和按钮清楚的一帧，再分别点击画面中发光区域的中心和实际按钮位置。</p>
        <button disabled={busy || previewFailed} onClick={() => { preview.current?.pause(); setPick(pick === 'lightPoint' ? null : 'lightPoint') }}>
          {pick === 'lightPoint' ? '取消选灯' : setup.lightPoint ? '重选刺激灯中心' : '标记刺激灯中心'}</button>
        <button disabled={busy || previewFailed} onClick={() => { preview.current?.pause(); setPick(pick === 'buttonPoint' ? null : 'buttonPoint') }}>
          {pick === 'buttonPoint' ? '取消选按钮' : setup.buttonPoint ? '重选按钮位置' : '标记按钮位置'}</button>
        <label>响应手 <select disabled={busy} value={setup.hand}
          onChange={event => changeSetup({ ...setup, hand: event.target.value as BodySide })}>
          <option value="left">左手</option><option value="right">右手</option></select></label>
      </div>}
      <details><summary>视频信息</summary>
        <p>{videoMeta.duration.toFixed(2)} 秒 · {videoMeta.width} × {videoMeta.height} · {(videoMeta.bytes / 1048576).toFixed(2)} MB</p>
        <p>{videoMeta.estimatedFrameRate?.toFixed(2) ?? '待核实'} FPS · {videoMeta.totalFrames ?? '未知'} 帧</p>
      </details>
    </>}
  </div>
}
