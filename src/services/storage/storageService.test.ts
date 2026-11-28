import { afterEach, expect, it, vi } from 'vitest'
import { completeCase, emptyCase, readCase, storageKey, writeCase } from './storageService'

afterEach(() => vi.unstubAllGlobals())

it('reads a valid v1 snapshot regardless of whitespace and property order', () => {
  const reordered = Object.fromEntries(Object.entries(completeCase).reverse())
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(reordered, null, 2) })
  expect(readCase()).toEqual({ data: completeCase, message: '' })
})

it.each(['{', '{}', JSON.stringify({ ...completeCase, sessions: [] })])('rejects an incomplete or malformed case', raw => {
  vi.stubGlobal('localStorage', { getItem: () => raw })
  expect(readCase().data).toEqual(emptyCase)
  expect(readCase().message).toBeTruthy()
})

it('keeps unrelated local values across load and reset', () => {
  const values = new Map([['unrelated', 'keep']])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key)
  })
  writeCase(completeCase)
  expect(readCase().data).toEqual(completeCase)
  writeCase(emptyCase)
  expect(values.has(storageKey)).toBe(false)
  expect(values.get('unrelated')).toBe('keep')
  expect(readCase().data).toEqual(emptyCase)
})
