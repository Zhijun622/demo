export function cameraErrorMessage(error: unknown): string {
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : undefined
  switch (name) {
    case 'NotAllowedError':
      return '摄像头权限被拒绝，请在浏览器中允许摄像头后重试。'
    case 'NotFoundError':
      return '未找到摄像头，请检查设备连接后重试。'
    case 'NotReadableError':
      return '无法读取摄像头，可能被其他应用占用，请关闭其他应用后重试。'
    case 'AbortError':
      return '摄像头启动中断，请重新尝试。'
    case 'SecurityError':
      return '浏览器安全设置阻止了摄像头，请通过 localhost 或 HTTPS 打开并检查摄像头权限。'
    default:
      return '摄像头启动失败，请检查设备和浏览器权限后重试。'
  }
}
