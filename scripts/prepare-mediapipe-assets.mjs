import { cp, mkdir } from 'node:fs/promises'

const target = new URL('../public/wasm/', import.meta.url)
await mkdir(target, { recursive: true })
await cp(new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url), target, { recursive: true })
console.log('已复制当前安装版本的 MediaPipe WASM 文件。')
