import { bodyOutline } from './documentOutline'
import { confirmedFacts } from './projectMaterials'
import type { BidSection, DeliveryPart, EditorDocument, ProjectMaterials, Requirement, ViewId } from './types'
import { draftHasContent, htmlToPlainText } from './wordContent'

export type ResponseCoverage = '已覆盖' | '部分覆盖' | '未覆盖'
export type EvidenceCoverage = '已满足' | '缺少证据' | '不要求'
export type DeliveryCoverage = '已就绪' | '已配置' | '待确认' | '未配置' | '不涉及'

export type ResponseMatrixRow = {
  requirement: Requirement
  section?: BidSection
  coverage: ResponseCoverage
  evidence: EvidenceCoverage
  evidenceDetail: string
  delivery: DeliveryCoverage
  deliveryDetail: string
  status: '通过' | '需处理' | '阻断'
  actionView: ViewId
}

export type ComplianceFinding = {
  id: string
  level: '阻断' | '警告' | '建议'
  title: string
  detail: string
  goTo: ViewId
  requirementId?: number
  sectionId?: string
}

export type ComplianceReview = {
  rows: ResponseMatrixRow[]
  findings: ComplianceFinding[]
  counts: { total: number; covered: number; partial: number; missing: number; blocked: number }
}

const normalize = (value: string) => value.replace(/[\s，。、“”‘’：:；;（）()【】\[\]·—_-]/g, '').toLowerCase()

const conceptKeywords: RegExp[] = [
  /签字|签章|盖章|公章|授权|法定代表人/,
  /业绩|同类项目|合同|案例/,
  /技术|实施|运维|质量|服务|应急|进度/,
  /团队|人员|项目经理|组织架构|证书/,
  /资格|资质|营业执照|信用代码|证明/,
  /报价|价格|金额|费用/,
  /PDF|上传|文件|大小|MB|压缩|加密/,
]

function matchScore(requirement: Requirement, section: BidSection) {
  const requirementText = `${requirement.title} ${requirement.mapping} ${requirement.excerpt ?? ''}`
  const sectionText = section.title
  let score = 0
  const mapping = normalize(requirement.mapping)
  const title = normalize(section.title)
  if (mapping && (mapping.includes(title) || title.includes(mapping))) score += 100
  conceptKeywords.forEach((pattern) => {
    pattern.lastIndex = 0
    const requirementMatches = pattern.test(requirementText)
    pattern.lastIndex = 0
    if (requirementMatches && pattern.test(sectionText)) score += 30
  })
  return score
}

function findSection(requirement: Requirement, sections: BidSection[]) {
  const ranked = sections.map((section) => ({ section, score: matchScore(requirement, section) })).sort((left, right) => right.score - left.score)
  return ranked[0]?.score >= 30 ? ranked[0].section : undefined
}

function coverageFor(requirement: Requirement, section: BidSection | undefined, document: EditorDocument): ResponseCoverage {
  if (!section) return '未覆盖'
  const html = document.drafts[section.id] ?? ''
  if (!draftHasContent(html)) return '未覆盖'
  const text = htmlToPlainText(html)
  const requirementText = `${requirement.title} ${requirement.mapping} ${requirement.excerpt ?? ''}`
  const matchedConcepts = conceptKeywords.filter((pattern) => {
    pattern.lastIndex = 0
    const needed = pattern.test(requirementText)
    pattern.lastIndex = 0
    return needed && pattern.test(text)
  }).length
  return matchedConcepts > 0 || normalize(text).includes(normalize(requirement.mapping)) ? '已覆盖' : '部分覆盖'
}

function evidenceFor(requirement: Requirement, materials: ProjectMaterials): { status: EvidenceCoverage; detail: string } {
  const text = `${requirement.title} ${requirement.mapping} ${requirement.excerpt ?? ''}`
  const facts = confirmedFacts(materials)
  if (/团队|人员|项目经理|职称|人员证书/.test(text)) {
    const people = facts.filter((fact) => fact.type === '人员')
    const certificates = facts.filter((fact) => fact.type === '证书编号')
    const needsCertificate = /证书|职称|资格/.test(text)
    const ok = people.length > 0 && (!needsCertificate || certificates.length > 0)
    return { status: ok ? '已满足' : '缺少证据', detail: ok ? `${people.length} 名人员${needsCertificate ? ` · ${certificates.length} 项证书` : ''}` : needsCertificate ? '需要已确认人员及证书编号' : '需要已确认人员资料' }
  }
  if (/业绩|同类项目|合同|案例/.test(text)) {
    const projects = facts.filter((fact) => fact.type === '业绩项目')
    return { status: projects.length ? '已满足' : '缺少证据', detail: projects.length ? `${projects.length} 项已确认业绩` : '需要合同、业绩或中标证明' }
  }
  if (/营业执照|信用代码|企业资格|投标人资格|资质证书/.test(text)) {
    const company = facts.some((fact) => fact.type === '企业名称' || fact.type === '统一社会信用代码')
    const certificate = facts.some((fact) => fact.type === '证书编号')
    const needsCertificate = /资质|证书/.test(text)
    const ok = company && (!needsCertificate || certificate)
    return { status: ok ? '已满足' : '缺少证据', detail: ok ? '企业主体与资质资料已确认' : needsCertificate ? '需要企业主体和资质证书' : '需要营业执照或信用代码' }
  }
  return { status: '不要求', detail: '未识别到必须提供的事实证据' }
}

function deliveryFor(requirement: Requirement, parts: DeliveryPart[]): { status: DeliveryCoverage; detail: string } {
  const text = `${requirement.title} ${requirement.mapping} ${requirement.excerpt ?? ''}`
  if (!/PDF|上传|文件大小|MB|切片|部件|压缩|签章|加密|资格证明文件|商务响应文件|技术文件|报价文件/i.test(text)) {
    return { status: '不涉及', detail: '不是交付配置类要求' }
  }
  const matched = parts.filter((part) => {
    const partText = `${part.name} ${part.materials}`
    if (normalize(text).includes(normalize(part.name))) return true
    return conceptKeywords.some((pattern) => {
      pattern.lastIndex = 0
      const requirementMatches = pattern.test(text)
      pattern.lastIndex = 0
      return requirementMatches && pattern.test(partText)
    })
  })
  if (!matched.length) return { status: '未配置', detail: '没有匹配的交付部件' }
  if (matched.some((part) => part.confirmed !== true)) return { status: '待确认', detail: `${matched.length} 个匹配部件中仍有规则未确认` }
  if (matched.some((part) => part.status === 'ready' && part.size > 0 && part.size <= part.maxSize)) return { status: '已就绪', detail: matched.map((part) => part.name).join('、') }
  return { status: '已配置', detail: `${matched.map((part) => part.name).join('、')} · 待生成或分配页面` }
}

const placeholderPattern = /待补充|待填写|待提供|TODO|TBD|XXX+|\{\{[^}]+\}\}|\[\[[^\]]+\]\]|_{4,}/i

function parseDate(value: string) {
  const matched = value.match(/(20\d{2})[年\-/.](\d{1,2})[月\-/.](\d{1,2})日?/)
  if (!matched) return null
  const date = new Date(Number(matched[1]), Number(matched[2]) - 1, Number(matched[3]), 23, 59, 59)
  return Number.isNaN(date.getTime()) ? null : date
}

function documentFindings(document: EditorDocument, materials: ProjectMaterials): ComplianceFinding[] {
  const findings: ComplianceFinding[] = []
  bodyOutline(document.outline).forEach((section) => {
    const text = htmlToPlainText(document.drafts[section.id] ?? '')
    if (placeholderPattern.test(text)) {
      findings.push({ id: `placeholder-${section.id}`, level: '阻断', title: `“${section.title}”存在未替换内容`, detail: '发现待填写、待补充或模板占位符，正式交付前必须替换。', goTo: 'editor', sectionId: section.id })
    }
    const expiry = text.match(/(?:有效期至?|到期日|截止日期)[^\d]{0,8}(20\d{2}[年\-/.]\d{1,2}[月\-/.]\d{1,2}日?)/)
    const expiryDate = expiry ? parseDate(expiry[1]) : null
    if (expiryDate && expiryDate.getTime() < Date.now()) {
      findings.push({ id: `expired-${section.id}`, level: '阻断', title: `“${section.title}”中的证书或资质日期已过期`, detail: `识别到有效期 ${expiry?.[1]}，请核对原证书并更新正文和附件。`, goTo: 'assets', sectionId: section.id })
    }
  })
  const companyNames = [...new Set(confirmedFacts(materials).filter((fact) => fact.type === '企业名称').map((fact) => fact.value.trim()))]
  if (companyNames.length > 1) {
    findings.push({ id: 'company-name-conflict', level: '阻断', title: '企业名称存在冲突', detail: `已确认资料中同时出现：${companyNames.join('、')}。请保留当前投标主体并取消错误候选。`, goTo: 'assets' })
  }
  return findings
}

export function buildComplianceReview(requirements: Requirement[], document: EditorDocument, materials: ProjectMaterials, parts: DeliveryPart[]): ComplianceReview {
  const sections = bodyOutline(document.outline)
  const rows: ResponseMatrixRow[] = requirements.filter((item) => item.status !== '不适用').map((requirement) => {
    const section = findSection(requirement, sections)
    const coverage = coverageFor(requirement, section, document)
    const evidence = evidenceFor(requirement, materials)
    const delivery = deliveryFor(requirement, parts)
    const blocked = coverage === '未覆盖' || evidence.status === '缺少证据' || delivery.status === '未配置' || delivery.status === '待确认'
    return {
      requirement,
      section,
      coverage,
      evidence: evidence.status,
      evidenceDetail: evidence.detail,
      delivery: delivery.status,
      deliveryDetail: delivery.detail,
      status: blocked ? '阻断' : coverage === '部分覆盖' || delivery.status === '已配置' ? '需处理' : '通过',
      actionView: evidence.status === '缺少证据' ? 'assets' : delivery.status === '未配置' || delivery.status === '待确认' || delivery.status === '已配置' ? 'delivery' : coverage === '未覆盖' || coverage === '部分覆盖' ? 'editor' : 'requirements',
    }
  })
  const findings = documentFindings(document, materials)
  rows.filter((row) => row.requirement.status === '已确认').forEach((row) => {
    if (row.coverage === '未覆盖') {
      findings.push({
        id: `coverage-${row.requirement.id}`,
        level: row.requirement.risk === '高' || row.requirement.type === '评分项' ? '阻断' : '警告',
        title: `已确认要求尚无正文响应：${row.requirement.title}`,
        detail: row.section ? `已匹配“${row.section.title}”，但章节正文为空。` : '没有找到对应章节，请建立响应位置或重新映射。',
        goTo: 'editor',
        requirementId: row.requirement.id,
        sectionId: row.section?.id,
      })
    } else if (row.coverage === '部分覆盖') {
      findings.push({ id: `coverage-${row.requirement.id}`, level: '警告', title: `正文可能未完整响应：${row.requirement.title}`, detail: `已匹配“${row.section?.title ?? '未知章节'}”，但没有识别到要求中的关键概念。`, goTo: 'editor', requirementId: row.requirement.id, sectionId: row.section?.id })
    }
    if (row.delivery === '未配置' || row.delivery === '待确认') {
      findings.push({ id: `delivery-${row.requirement.id}`, level: '阻断', title: `交付规则尚未落实：${row.requirement.title}`, detail: row.deliveryDetail, goTo: 'delivery', requirementId: row.requirement.id })
    } else if (row.delivery === '已配置') {
      findings.push({ id: `delivery-${row.requirement.id}`, level: '警告', title: `交付部件尚未生成：${row.requirement.title}`, detail: row.deliveryDetail, goTo: 'delivery', requirementId: row.requirement.id })
    }
  })
  return {
    rows,
    findings,
    counts: {
      total: rows.length,
      covered: rows.filter((row) => row.coverage === '已覆盖').length,
      partial: rows.filter((row) => row.coverage === '部分覆盖').length,
      missing: rows.filter((row) => row.coverage === '未覆盖').length,
      blocked: rows.filter((row) => row.status === '阻断').length + findings.filter((finding) => finding.level === '阻断').length,
    },
  }
}
