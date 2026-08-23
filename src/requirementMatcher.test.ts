import { describe, expect, it } from 'vitest'
import { matchRequirementToSection } from './requirementMatcher'
import type { Requirement } from './types'

const requirements: Requirement[] = [{
  id: 1,
  title: '报价文件不得超过 20MB',
  type: '格式要求',
  source: '第 2 页',
  risk: '低',
  status: '待确认',
  mapping: '交付文件配置',
}]

describe('matchRequirementToSection', () => {
  it('没有语义证据时保持未映射', () => {
    expect(matchRequirementToSection('售后培训计划', requirements)).toBeUndefined()
  })

  it('有明确语义证据时返回匹配要求', () => {
    expect(matchRequirementToSection('报价文件上传要求', requirements)?.id).toBe(1)
  })
})
