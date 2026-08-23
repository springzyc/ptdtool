import { bodyOutline } from './documentOutline'
import { confirmedFacts } from './projectMaterials'
import type { AdoptedReference, BidSection, DeliveryPart, EditorDocument, ProjectMaterials, Requirement, ViewId } from './types'
import { draftHasContent } from './wordContent'
import { buildComplianceReview, type ComplianceReview } from './complianceReview'

export type WorkItem = {
  id: string
  level: '阻断' | '警告' | '建议'
  title: string
  meta: string
  action: string
  goTo: ViewId
  requirementId?: number
  sectionId?: string
}

export type EvidenceNeed = 'performance' | 'team' | 'company'

export type ProjectHealth = {
  compliance: ComplianceReview
  actionable: Requirement[]
  confirmedRequirements: Requirement[]
  pendingRequirements: Requirement[]
  missingEvidence: Requirement[]
  blockers: WorkItem[]
  warnings: WorkItem[]
  suggestions: WorkItem[]
  items: WorkItem[]
  next: WorkItem | null
  metrics: {
    requirementRate: number
    requirementDetail: string
    evidenceRate: number
    evidenceDetail: string
    blockerCount: number
    deliveryReady: number
    deliveryTotal: number
    deliveryDetail: string
    score: number
  }
  counts: {
    requirements: number
    facts: number
    sections: number
    filledSections: number
    parts: number
  }
}

const requirementText = (requirement: Requirement) => `${requirement.type} ${requirement.title} ${requirement.mapping} ${requirement.excerpt ?? ''}`

export function normalizeRequirement(requirement: Requirement): Requirement {
  const status = requirement.status === '不适用' || requirement.status === '已确认' || requirement.status === '缺资料' ? requirement.status : '待确认'
  return {
    ...requirement,
    excerpt: requirement.excerpt?.trim() || requirement.title,
    status,
  }
}

export function normalizeRequirements(requirements?: Requirement[] | null) {
  return Array.isArray(requirements) ? requirements.map(normalizeRequirement) : []
}

export function isActionableRequirement(requirement: Requirement) {
  return requirement.status !== '不适用'
}

export function neededCount(text: string, fallback: number) {
  const match = text.match(/不少于\s*(\d+)|不少于(\d+)|至少\s*(\d+)|(\d+)\s*个同类|(\d+)\s*人/)
  const value = match ? Number(match[1] || match[2] || match[3] || match[4] || match[5]) : NaN
  return Number.isFinite(value) && value > 0 ? value : fallback
}

export function inferEvidenceNeed(requirement: Requirement): EvidenceNeed | null {
  const text = requirementText(requirement)
  if (/业绩|同类项目|合同金额|中标通知/.test(text)) return 'performance'
  if (/团队|人员配置|项目经理|高级职称|不少于\d+人|不少于\s*\d+\s*人/.test(text)) return 'team'
  if (/营业执照|信用代码|资质证书|资格证明文件/.test(text) && !/业绩/.test(text)) return 'company'
  return null
}

export function evidenceStatus(requirement: Requirement, materials: ProjectMaterials) {
  const need = inferEvidenceNeed(requirement)
  const facts = confirmedFacts(materials)
  if (need === 'performance') {
    const have = facts.filter((fact) => fact.type === '业绩项目').length
    const needCount = neededCount(requirementText(requirement), 3)
    return { need, have, needCount, ok: have >= needCount, label: `同类业绩 ${have}/${needCount}` }
  }
  if (need === 'team') {
    const have = [...new Set(facts.filter((fact) => fact.type === '人员').map((fact) => fact.value))].length
    const needCount = neededCount(requirementText(requirement), 1)
    return { need, have, needCount, ok: have >= needCount, label: `已确认人员 ${have}/${needCount}` }
  }
  if (need === 'company') {
    const have = facts.some((fact) => fact.type === '企业名称' || fact.type === '统一社会信用代码') ? 1 : 0
    return { need, have, needCount: 1, ok: have > 0, label: have ? '已确认企业主体' : '缺少营业执照或信用代码' }
  }
  return null
}

export function syncRequirementEvidence(requirements: Requirement[], materials: ProjectMaterials) {
  return requirements.map((requirement) => {
    if (requirement.status === '不适用' || requirement.status === '已确认') return requirement
    const evidence = evidenceStatus(requirement, materials)
    if (!evidence) return requirement.status === '缺资料' ? { ...requirement, status: '待确认' as const } : requirement
    if (!evidence.ok) return requirement.status === '缺资料' ? requirement : { ...requirement, status: '缺资料' as const }
    return requirement.status === '缺资料' ? { ...requirement, status: '待确认' as const } : requirement
  })
}

export function evidenceSummary(requirement: Requirement, materials: ProjectMaterials) {
  const evidence = evidenceStatus(requirement, materials)
  if (requirement.status === '缺资料') {
    return evidence ? `尚缺证明：${evidence.label}` : '尚缺证明材料'
  }
  if (evidence?.ok) return `已关联资料 · ${evidence.label}`
  if (requirement.status === '已确认') return '要求已确认，可在编写页引用'
  if (requirement.status === '不适用') return '已标记为不适用'
  return evidence ? `待确认 · ${evidence.label}` : '待确认要求和响应位置'
}

function sectionForRequirement(requirement: Requirement, outline: BidSection[]) {
  const text = requirementText(requirement)
  return outline.find((section) => {
    const title = section.title
    if (/签字|盖章|授权|投标函/.test(text)) return /投标函|授权|签署/.test(title)
    if (/业绩|合同/.test(text)) return /业绩|资格|证明/.test(title)
    if (/团队|人员|项目经理/.test(text)) return /团队|人员|组织/.test(title)
    if (/实施|方案|技术/.test(text)) return /实施|方案|技术|总体/.test(title)
    return title && text.includes(title)
  })
}

export function buildProjectHealth(
  requirements: Requirement[],
  materials: ProjectMaterials,
  document: EditorDocument,
  parts: DeliveryPart[],
  adoptedReference: AdoptedReference | null,
): ProjectHealth {
  const actionable = requirements.filter(isActionableRequirement)
  const confirmedRequirements = actionable.filter((item) => item.status === '已确认')
  const pendingRequirements = actionable.filter((item) => item.status !== '已确认')
  const missingEvidence = actionable.filter((item) => item.status === '缺资料')
  const sections = bodyOutline(document.outline)
  const emptySections = sections.filter((section) => !draftHasContent(document.drafts[section.id]))
  const filledSections = sections.length - emptySections.length
  const requiredParts = parts.filter((part) => part.required)
  const deliveryTotal = requiredParts.length || parts.length
  const oversized = parts.filter((part) => part.size > part.maxSize)
  const emptyRequiredParts = requiredParts.filter((part) => part.status === 'empty' || (!part.size && part.status !== 'ready'))
  const readyParts = requiredParts.filter((part) => part.status === 'ready' && part.size <= part.maxSize)
  const facts = confirmedFacts(materials)
  const mappings = adoptedReference?.requirementMappings ?? []
  const unmapped = adoptedReference
    ? adoptedReference.sections.filter((section) => !mappings.some((mapping) => mapping.sectionId === section.id)).length
    : 0

  const blockers: WorkItem[] = []
  const warnings: WorkItem[] = []
  const suggestions: WorkItem[] = []

  pendingRequirements
    .filter((item) => item.risk === '高' && (item.type === '废标项' || item.type === '资格项') && item.status !== '缺资料')
    .forEach((item) => {
      blockers.push({
        id: `req-${item.id}`,
        level: '阻断',
        title: `确认${item.type}：${item.title}`,
        meta: `${item.source} · ${item.status}`,
        action: '去确认',
        goTo: 'requirements',
        requirementId: item.id,
      })
    })

  missingEvidence.forEach((item) => {
    const evidence = evidenceStatus(item, materials)
    blockers.push({
      id: `evidence-${item.id}`,
      level: '阻断',
      title: item.title,
      meta: evidence ? `${item.type} · ${evidence.label}` : `${item.type} · 缺证明材料`,
      action: '补材料',
      goTo: 'assets',
      requirementId: item.id,
    })
  })

  oversized.forEach((part) => {
    warnings.push({
      id: `size-${part.id}`,
      level: '警告',
      title: `压缩「${part.name}」到 ${part.maxSize} MB 以内`,
      meta: `当前 ${part.size} MB · 上限 ${part.maxSize} MB`,
      action: '去压缩',
      goTo: 'delivery',
    })
  })

  pendingRequirements
    .filter((item) => item.type === '评分项' || item.risk === '中')
    .slice(0, 3)
    .forEach((item) => {
      warnings.push({
        id: `score-${item.id}`,
        level: '警告',
        title: `确认评分要求：${item.title}`,
        meta: item.source,
        action: '去确认',
        goTo: 'requirements',
        requirementId: item.id,
      })
    })

  emptyRequiredParts.forEach((part) => {
    warnings.push({
      id: `empty-part-${part.id}`,
      level: '警告',
      title: `必传部件「${part.name}」还没有文件`,
      meta: '生成或分配页面后才能交付',
      action: '去处理',
      goTo: 'delivery',
    })
  })

  if (unmapped > 0) {
    suggestions.push({
      id: 'unmapped',
      level: '建议',
      title: `${unmapped} 个参考章节还没对应招标要求`,
      meta: adoptedReference?.fileName ?? '参考标书',
      action: '去映射',
      goTo: 'editor',
    })
  }

  emptySections.slice(0, 4).forEach((section) => {
    const mapped = sectionForRequirement(
      pendingRequirements[0] ?? confirmedRequirements[0] ?? actionable[0] ?? { id: 0, title: section.title, type: '评分项', source: '', risk: '低', status: '待确认', mapping: '' },
      [section],
    )
    suggestions.push({
      id: `empty-${section.id}`,
      level: '建议',
      title: `完善「${section.number} ${section.title}」正文`,
      meta: mapped ? '本章还没有可检查的内容' : '空章节',
      action: '去编写',
      goTo: 'editor',
      sectionId: section.id,
    })
  })

  const compliance = buildComplianceReview(requirements, document, materials, parts)
  compliance.findings.forEach((finding) => {
    const item: WorkItem = {
      id: `compliance-${finding.id}`,
      level: finding.level,
      title: finding.title,
      meta: finding.detail,
      action: finding.goTo === 'editor' ? '去修改' : finding.goTo === 'assets' ? '去核对资料' : finding.goTo === 'delivery' ? '去处理交付' : '去确认',
      goTo: finding.goTo,
      requirementId: finding.requirementId,
      sectionId: finding.sectionId,
    }
    if (item.level === '阻断') blockers.push(item)
    else if (item.level === '警告') warnings.push(item)
    else suggestions.push(item)
  })

  const seen = new Set<string>()
  const items = [...blockers, ...warnings, ...suggestions].filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })

  const requirementRate = actionable.length ? Math.round(confirmedRequirements.length / actionable.length * 100) : 0
  const evidenceNeeds = actionable.map((item) => evidenceStatus(item, materials)).filter(Boolean)
  const evidenceOk = evidenceNeeds.filter((item) => item?.ok).length
  const evidenceRate = evidenceNeeds.length ? Math.round(evidenceOk / evidenceNeeds.length * 100) : (facts.length ? 100 : 0)
  const deliveryReady = readyParts.length
  const score = Math.max(0, Math.min(100, 100 - blockers.length * 12 - warnings.length * 5 - suggestions.length * 2))

  return {
    compliance,
    actionable,
    confirmedRequirements,
    pendingRequirements,
    missingEvidence,
    blockers,
    warnings,
    suggestions,
    items,
    next: items[0] ?? null,
    metrics: {
      requirementRate,
      requirementDetail: `${confirmedRequirements.length} / ${actionable.length} 条`,
      evidenceRate,
      evidenceDetail: evidenceNeeds.length ? `${evidenceOk} / ${evidenceNeeds.length} 项` : `${facts.length} 条已确认`,
      blockerCount: blockers.length,
      deliveryReady,
      deliveryTotal,
      deliveryDetail: oversized.length ? `${oversized.length} 个超限` : emptyRequiredParts.length ? `${emptyRequiredParts.length} 个未生成` : '规则已配置',
      score,
    },
    counts: {
      requirements: requirements.length,
      facts: facts.length,
      sections: sections.length,
      filledSections,
      parts: parts.length,
    },
  }
}

export function overviewTitle(health: ProjectHealth, emptyProject: boolean) {
  if (emptyProject) return '项目已创建，先导入招标文件'
  if (health.next?.level === '阻断') return health.next.title.length > 28 ? `先处理：${health.next.title.slice(0, 26)}…` : `先处理：${health.next.title}`
  if (health.next) return health.next.title.length > 28 ? health.next.title.slice(0, 26) + '…' : health.next.title
  return '当前没有阻断项，可以继续编写或交付'
}

export function toneForLevel(level: WorkItem['level']) {
  return level === '阻断' ? 'red' : level === '警告' ? 'amber' : 'blue'
}
