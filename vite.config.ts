import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { defineConfig, normalizePath, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function disableMediaPipeTelemetry(): Plugin {
  const dependency = '@mediapipe/tasks-vision'
  const require = createRequire(import.meta.url)
  const packageDir = dirname(require.resolve(dependency))
  const bundle = normalizePath(join(packageDir, 'vision_bundle.mjs'))
  const expectedVersion = '1.2.3'
  // TaskRunner guards the optional logger at graph setup, inference and close.
  // Removing its initializer also removes its minute timer and close-time flush.
  const initializer = ',function(t,e){e=e.runningMode??"";var r=t.h.Sa();t.o=new Nh(t.D(),e,r)}(t,n)'
  return {
    name: 'disable-mediapipe-telemetry',
    enforce: 'pre',
    config: () => ({ optimizeDeps: { exclude: [dependency] } }),
    resolveId(id) {
      if (id === dependency) return bundle
    },
    load(id) {
      if (id !== bundle) return
      const { version } = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'))
      const source = readFileSync(bundle, 'utf8')
      if (version !== expectedVersion || source.split(initializer).length !== 2) {
        this.error(`Review the MediaPipe telemetry patch for ${dependency}@${version} (expected ${expectedVersion}).`)
      }
      const code = source.replace(initializer, '').replace(/\/\/# sourceMappingURL=[^\r\n]+/, '')
      return { code, map: null }
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: mode === 'github-pages' ? '/demo/' : '/',
  plugins: [disableMediaPipeTelemetry(), react()],
  test: { exclude: ['**/node_modules/**', '**/dist/**', 'PHASE5_2_REVIEW/**'] },
}))
