import { describe, expect, it } from 'vitest'
import { referenceCsvColumns, validateReferenceCsv, validateReferenceJson } from './referenceData'
import csvTemplate from '../../../../docs/assessment/PHASE5_2_REFERENCE_DATA_TEMPLATE.csv?raw'
import jsonTemplate from '../../../../docs/assessment/PHASE5_2_REFERENCE_DATA_TEMPLATE.json?raw'

describe('real reference data templates', () => {
  it('keeps every CSV row aligned with the declared schema', () => {
    const result = validateReferenceCsv(csvTemplate)
    expect(result.header).toHaveLength(referenceCsvColumns.length)
    expect(result.rows).toHaveLength(12)
    expect(result.issues).toEqual([])
  })

  it('rejects shifted rows, identifying information, invalid hashes and ambiguous zero counts', () => {
    const valid = csvTemplate.trim().split(/\r?\n/)
    const shifted = `${valid[0]}\n${valid[1]},extra`
    expect(validateReferenceCsv(shifted).issues.some(issue => issue.field === 'row')).toBe(true)
    const bad = valid[1].split(',')
    bad[1] = '张三'
    bad[4] = 'not-a-hash'
    bad[26] = 'zero'
    const issues = validateReferenceCsv(`${valid[0]}\n${bad.join(',')}`).issues
    expect(issues.map(issue => issue.field)).toEqual(expect.arrayContaining(['participant_code','video_sha256','ic_observation_status']))
  })

  it('imports the structured JSON template without inventing reference values', () => {
    const parsed = JSON.parse(jsonTemplate)
    const result = validateReferenceJson(parsed)
    expect(result.records).toHaveLength(12)
    expect(result.issues).toEqual([])
    expect(result.records.every(record => record.metricReferences.length === 0 && record.events.length === 0)).toBe(true)
  })
})
