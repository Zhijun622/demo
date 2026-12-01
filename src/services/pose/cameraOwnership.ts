let occupied = false

/** Reserve camera and model startup until the owner and pending initialization release them. */
export async function claimCamera(): Promise<(() => void) | null> {
  if (occupied) return null
  occupied = true
  let released = false
  const releaseLocal = () => {
    if (released) return
    released = true
    occupied = false
  }
  const locks = globalThis.navigator?.locks
  if (!locks) return releaseLocal
  return new Promise(resolve => {
    void locks.request('rehab-camera-and-pose', { ifAvailable: true }, lock => {
      if (!lock) {
        releaseLocal()
        resolve(null)
        return
      }
      return new Promise<void>(unlock => resolve(() => { releaseLocal(); unlock() }))
    }).catch(() => {
      releaseLocal()
      resolve(null)
    })
  })
}
