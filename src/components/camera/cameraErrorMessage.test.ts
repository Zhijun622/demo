import { describe, expect, it } from 'vitest'
import { cameraErrorMessage } from './cameraErrorMessage'

describe('cameraErrorMessage', () => {
  it.each([
    ['NotAllowedError', '', '允许摄像头后重试'],
    ['NotFoundError', '', '检查设备连接后重试'],
    ['NotReadableError', '', '关闭其他应用后重试'],
    ['AbortError', '', '摄像头启动中断，请重新尝试。'],
    ['AbortError', 'The request was aborted', '摄像头启动中断，请重新尝试。'],
    ['SecurityError', '', 'localhost 或 HTTPS'],
    ['OverconstrainedError', 'Internal error', '摄像头启动失败'],
  ])('provides guidance for %s (%j)', (name, message, guidance) => {
    expect(cameraErrorMessage(new DOMException(message, name))).toContain(guidance)
  })

  it.each([
    new Error(''),
    new Error('  '),
    new Error('raw browser error'),
    null,
    undefined,
    {},
    { name: null, message: 123 },
    { name: 42, message: ['unexpected'] },
    'string rejection',
  ])('provides the fallback for %o', error => {
    expect(cameraErrorMessage(error)).toBe('摄像头启动失败，请检查设备和浏览器权限后重试。')
  })

  it('recognizes a named error without relying on its prototype or message', () => {
    expect(cameraErrorMessage({ name: 'AbortError', message: 0 })).toBe('摄像头启动中断，请重新尝试。')
  })
})
