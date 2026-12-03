import { afterEach, expect, it, vi } from 'vitest'
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { createPoseLandmarker } from './poseLandmarker'

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() }
}))
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals() })

it('falls back to CPU when GPU initialization fails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([1]))))
  vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({ wasmLoaderPath: '/wasm/loader.js', wasmBinaryPath: '/wasm/file.wasm' })
  const model = {} as PoseLandmarker
  vi.mocked(PoseLandmarker.createFromOptions).mockRejectedValueOnce(new Error('GPU unavailable')).mockResolvedValueOnce(model)
  expect(await createPoseLandmarker()).toEqual({ model, delegate: 'CPU' })
  expect(vi.mocked(PoseLandmarker.createFromOptions).mock.calls.map(call => call[1].baseOptions?.delegate)).toEqual(['GPU', 'CPU'])
  expect(vi.mocked(PoseLandmarker.createFromOptions).mock.calls[1][1]).toMatchObject({ runningMode: 'VIDEO', numPoses: 1 })
})

it('can load an explicitly selected official model for an isolated benchmark', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array([1])))
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({ wasmLoaderPath: '/wasm/loader.js', wasmBinaryPath: '/wasm/file.wasm' })
  vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({} as PoseLandmarker)
  await createPoseLandmarker({ modelUrl: '/@fs/stage86/pose_landmarker_full.task' })
  expect(fetchMock).toHaveBeenCalledWith('/@fs/stage86/pose_landmarker_full.task', { signal: undefined })
})

it('reports missing local model without creating an inference instance', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })))
  await expect(createPoseLandmarker()).rejects.toThrow('本地姿态模型加载失败')
  expect(PoseLandmarker.createFromOptions).not.toHaveBeenCalled()
})

it('recognizes an HTML fallback response as a missing model', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })))
  await expect(createPoseLandmarker()).rejects.toThrow('本地姿态模型加载失败')
  expect(PoseLandmarker.createFromOptions).not.toHaveBeenCalled()
})

it('provides a resource initialization message when both delegates fail', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array([1]))))
  vi.mocked(PoseLandmarker.createFromOptions).mockRejectedValue(new Error('ModuleFactory missing'))
  await expect(createPoseLandmarker()).rejects.toThrow('模型或 WASM 初始化失败')
})
