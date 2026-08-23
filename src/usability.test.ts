import { describe, expect, it } from 'vitest'
import type { Requirement } from './types'
import { findNextRequirementId } from './usability'

const requirement = (id: number, status: Requirement['status']): Requirement => ({
  id,
  title: `要求 ${id}`,
  type: '一般要求',
  source: '测试文件',
  risk: '低',
  status,
  mapping: '测试章节',
})

describe('findNextRequirementId', () => {
  it('opens the next pending requirement', () => {
    expect(findNextRequirementId([requirement(1, '待确认'), requirement(2, '缺资料')], 1)).toBe(2)
  })

  it('skips confirmed and not-applicable requirements', () => {
    expect(findNextRequirementId([requirement(1, '待确认'), requirement(2, '已确认'), requirement(3, '不适用'), requirement(4, '待确认')], 1)).toBe(4)
  })

  it('wraps to the start and returns null when everything else is handled', () => {
    const items = [requirement(1, '待确认'), requirement(2, '已确认'), requirement(3, '待确认')]
    expect(findNextRequirementId(items, 3)).toBe(1)
    expect(findNextRequirementId(items.map((item) => ({ ...item, status: '已确认' })), 3)).toBeNull()
  })
})
