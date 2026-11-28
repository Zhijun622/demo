import { writeFile, rename, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
const response = await fetch(url)
if (!response.ok) throw new Error('模型下载失败，HTTP ' + response.status)
const bytes = Buffer.from(await response.arrayBuffer())
if (createHash('sha256').update(bytes).digest('hex') !== '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a') throw new Error('模型校验失败。')
await mkdir(new URL('../public/models/', import.meta.url), { recursive: true })
const target = new URL('../public/models/pose_landmarker_lite.task', import.meta.url)
const temporary = new URL('../public/models/pose_landmarker_lite.task.download', import.meta.url)
await writeFile(temporary, bytes)
await rename(temporary, target)
console.log('本地 Lite 模型下载与校验完成。')
