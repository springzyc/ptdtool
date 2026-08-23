import { describe, expect, it } from 'vitest'
import { evaluateDeliveryGate } from './deliveryGuard'
import type { DeliveryPart, Requirement } from './types'

const requirement = (patch: Partial<Requirement> = {}): Requirement => ({
  id: 1,
  title: '投标文件须加盖公章',
  type: '废标项',
  source: '第 1 页',
  risk: '高',
  status: '待确认',
  mapping: '投标函',
  ...patch,
})

const part = (patch: Partial<DeliveryPart> = {}): DeliveryPart => ({
  id: 1,
  name: '资格证明文件',
  required: true,
  maxSize: 50,
  size: 4,
  format: 'PDF',
  materials: '',
  status: 'ready',
  ...patch,
})

describe('evaluateDeliveryGate', () => {
  it('阻止存在未确认高风险要求的正式交付', () => {
    const result = evaluateDeliveryGate([requirement()], [part()], { 1: [0] })
    expect(result.canExport).toBe(false)
    expect(result.blockers[0]).toContain('废标项')
  })

  it('阻止必传部件没有页面或超过大小上限', () => {
    const result = evaluateDeliveryGate(
      [requirement({ status: '已确认' })],
      [part({ size: 51 })],
      { 1: [] },
    )
    expect(result.canExport).toBe(false)
    expect(result.blockers.join(' ')).toContain('未分配页面')
    expect(result.blockers.join(' ')).toContain('超过')
  })

  it('全部高风险要求确认且必传部件有效时允许导出', () => {
    const result = evaluateDeliveryGate(
      [requirement({ status: '已确认' })],
      [part()],
      { 1: [0, 1] },
    )
    expect(result).toEqual({ canExport: true, blockers: [], warnings: [] })
  })

  it('严格交付模式要求招标来源和人工确认规则', () => {
    const result = evaluateDeliveryGate(
      [requirement({ status: '已确认' })],
      [part({ confirmed: false })],
      { 1: [0] },
      { requireTenderSource: true, hasTenderSource: false, requireConfirmedParts: true, activePageIndices: [0] },
    )
    expect(result.blockers.join(' ')).toContain('招标文件原件')
    expect(result.blockers.join(' ')).toContain('规则尚未确认')
  })

  it('阻止漏页、重复分配和已删除页面残留分配', () => {
    const result = evaluateDeliveryGate(
      [requirement({ status: '已确认' })],
      [part({ id: 1, confirmed: true }), part({ id: 2, name: '技术文件', confirmed: true })],
      { 1: [0, 2], 2: [0] },
      { activePageIndices: [0, 1], hasTenderSource: true, requireTenderSource: true, requireConfirmedParts: true },
    )
    expect(result.blockers.join(' ')).toContain('第 1 页被重复分配')
    expect(result.blockers.join(' ')).toContain('第 2 页尚未分配')
    expect(result.blockers.join(' ')).toContain('页面 3 已删除或不存在')
  })

  it('把合规检查中的确定性错误纳入正式交付门禁', () => {
    const result = evaluateDeliveryGate(
      [requirement({ status: '已确认' })],
      [part({ confirmed: true })],
      { 1: [0] },
      { complianceBlockers: ['“资格证明”存在未替换内容'] },
    )
    expect(result.canExport).toBe(false)
    expect(result.blockers).toContain('合规检查：“资格证明”存在未替换内容')
  })
})
