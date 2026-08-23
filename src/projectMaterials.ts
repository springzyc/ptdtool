import type { EnterpriseFact, EnterpriseFactType, ProjectMaterials } from './types'

const factTypes: EnterpriseFactType[] = ['企业名称', '统一社会信用代码', '人员', '证书编号', '业绩项目', '金额', '日期']

const sectionFactMap: Array<{ test: RegExp; types: EnterpriseFactType[] }> = [
  { test: /业绩|合同|同类项目|类似项目|中标/, types: ['业绩项目', '金额', '日期'] },
  { test: /团队|人员|项目经理|组织机构|人力资源/, types: ['人员', '证书编号'] },
  { test: /资格|证明|营业执照|投标人|企业基本情况/, types: ['企业名称', '统一社会信用代码', '证书编号', '业绩项目', '金额', '日期'] },
  { test: /投标函|授权|签署|法定代表人/, types: ['企业名称', '人员'] },
]

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function normalize(value: string) {
  return value.replace(/\s/g, '').toLowerCase()
}

export function emptyProjectMaterials(): ProjectMaterials {
  return { files: [], facts: [] }
}

export function normalizeProjectMaterials(materials?: ProjectMaterials | null): ProjectMaterials {
  const files = Array.isArray(materials?.files)
    ? materials.files.filter((file) => file && typeof file.id === 'string' && typeof file.name === 'string')
    : []
  const facts = Array.isArray(materials?.facts)
    ? materials.facts.filter((fact): fact is EnterpriseFact => (
      Boolean(fact)
      && typeof fact.id === 'string'
      && factTypes.includes(fact.type)
      && typeof fact.value === 'string'
      && fact.value.trim().length > 0
    )).map((fact) => ({
      ...fact,
      source: fact.source || '未注明来源',
      confidence: Number.isFinite(fact.confidence) ? fact.confidence : 0,
      status: fact.status === '已确认' ? '已确认' as const : '待确认' as const,
    }))
    : []
  return { files, facts }
}

export function mergeEnterpriseFacts(current: EnterpriseFact[], incoming: EnterpriseFact[]) {
  const merged = [...current]
  incoming.forEach((fact) => {
    if (!merged.some((item) => item.type === fact.type && item.value === fact.value)) merged.push(fact)
  })
  return merged
}

export function confirmedFacts(materials: ProjectMaterials) {
  return materials.facts.filter((fact) => fact.status === '已确认')
}

export function pendingFacts(materials: ProjectMaterials) {
  return materials.facts.filter((fact) => fact.status !== '已确认')
}

export function factsRelevantToSection(title: string, facts: EnterpriseFact[]) {
  const confirmed = facts.filter((fact) => fact.status === '已确认')
  const match = sectionFactMap.find((item) => item.test.test(title))
  if (!match) return confirmed
  const relevant = confirmed.filter((fact) => match.types.includes(fact.type))
  return relevant.length ? relevant : confirmed
}

export function bodyContainsFact(body: string, fact: EnterpriseFact) {
  const text = normalize(body.replace(/<[^>]+>/g, ' '))
  return text.includes(normalize(fact.value))
}

export function unusedFactsForBody(body: string, facts: EnterpriseFact[]) {
  return facts.filter((fact) => !bodyContainsFact(body, fact))
}

export function factsToHtml(facts: EnterpriseFact[]) {
  if (!facts.length) return ''
  return facts
    .map((fact) => `<p><strong>${escapeHtml(fact.type)}</strong>：${escapeHtml(fact.value)}（来源：${escapeHtml(fact.source)}）</p>`)
    .join('')
}
