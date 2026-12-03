/** A blank field means no calibration. Preserve intermediate decimal text while editing. */
export function measuredDistance(text: string): number | null {
  const value = text.trim()
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null
  const metres = Number(value)
  return Number.isFinite(metres) && metres > 0 ? metres : null
}
