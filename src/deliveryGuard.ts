import type { DeliveryPart, Requirement } from './types'

export type DeliveryGate = {
  canExport: boolean
  blockers: string[]
  warnings: string[]
}

export type DeliveryGateContext = {
  activePageIndices?: number[]
  hasTenderSource?: boolean
  requireTenderSource?: boolean
  requireConfirmedParts?: boolean
  complianceBlockers?: string[]
}

export function evaluateDeliveryGate(
  requirements: Requirement[],
  parts: DeliveryPart[],
  assignments: Record<number, number[]>,
  context: DeliveryGateContext = {},
): DeliveryGate {
  const blockers: string[] = []
  const warnings: string[] = []

  if (context.requireTenderSource && !context.hasTenderSource) blockers.push('尚未导入招标文件原件')
  context.complianceBlockers?.forEach((item) => blockers.push(`合规检查：${item}`))

  requirements
    .filter((item) => item.status !== '不适用' && item.status !== '已确认' && item.risk === '高' && (item.type === '废标项' || item.type === '资格项'))
    .forEach((item) => blockers.push(`${item.type}“${item.title}”尚未确认`))

  parts.forEach((part) => {
    const pages = assignments[part.id] ?? []
    if (part.required && pages.length === 0) blockers.push(`必传部件“${part.name}”未分配页面`)
    if (part.size > part.maxSize && part.size > 0) blockers.push(`“${part.name}”${part.size} MB，超过 ${part.maxSize} MB 上限`)
    if (context.requireConfirmedParts && part.required && part.confirmed !== true) blockers.push(`必传部件“${part.name}”的规则尚未确认`)
    if (part.conflicts?.length) blockers.push(`“${part.name}”仍有 ${part.conflicts.length} 项规则冲突`)
    if ((part.confidence ?? 100) < 85) warnings.push(`“${part.name}”规则可信度较低，需要人工复核`)
  })

  if (context.activePageIndices) {
    const activePages = new Set(context.activePageIndices)
    const owners = new Map<number, number[]>()
    Object.entries(assignments).forEach(([partId, pages]) => pages.forEach((page) => {
      owners.set(page, [...(owners.get(page) ?? []), Number(partId)])
      if (!activePages.has(page)) blockers.push(`页面 ${page + 1} 已删除或不存在，但仍被分配到切片`)
    }))
    context.activePageIndices.forEach((page) => {
      const assigned = owners.get(page) ?? []
      if (!assigned.length) blockers.push(`整册第 ${page + 1} 页尚未分配到任何切片`)
      if (assigned.length > 1) blockers.push(`整册第 ${page + 1} 页被重复分配到 ${assigned.length} 个切片`)
    })
  }

  return { canExport: blockers.length === 0, blockers: Array.from(new Set(blockers)), warnings: Array.from(new Set(warnings)) }
}
