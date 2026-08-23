import type { ReferenceOutlineItem, ReferenceRequirementMapping, Requirement } from './types'

type Concept = {
  label: string
  keywords: string[]
  weight: number
}

const concepts: Concept[] = [
  { label: '签字盖章与授权', keywords: ['投标函', '授权', '法定代表人', '签字', '签章', '盖章', '公章'], weight: 84 },
  { label: '同类项目业绩', keywords: ['同类项目', '项目业绩', '业绩', '合同', '案例'], weight: 88 },
  { label: '实施与技术方案', keywords: ['实施方案', '实施计划', '技术方案', '进度安排', '总体思路', '服务思路', '质量保障', '运维方案', '应急预案'], weight: 78 },
  { label: '团队与人员配置', keywords: ['项目团队', '服务团队', '人员配置', '项目经理', '组织架构', '高级职称'], weight: 86 },
  { label: '资格与资质', keywords: ['资格', '资质', '证明文件', '资格审查'], weight: 62 },
  { label: '文件格式与上传', keywords: ['PDF', '上传', '文件大小', '格式要求', '压缩', 'MB'], weight: 90 },
  { label: '服务保障', keywords: ['服务保障', '服务承诺', '响应机制', '服务质量', '持续改进'], weight: 62 },
]

const normalize = (value: string) => value.replace(/[\s，。、“”‘’：:；;（）()【】\[\]·—_-]/g, '').toLowerCase()

function includesKeyword(text: string, keyword: string) {
  return normalize(text).includes(normalize(keyword))
}

function scoreRequirement(section: ReferenceOutlineItem, requirement: Requirement) {
  const sectionText = `${section.title}`
  const requirementText = `${requirement.type} ${requirement.title} ${requirement.mapping}`
  let score = 0
  const matchedConcepts: string[] = []

  concepts.forEach((concept) => {
    const sectionMatches = concept.keywords.filter((keyword) => includesKeyword(sectionText, keyword))
    const requirementMatches = concept.keywords.filter((keyword) => includesKeyword(requirementText, keyword))
    if (!sectionMatches.length || !requirementMatches.length) return
    score += concept.weight + Math.min(8, (sectionMatches.length + requirementMatches.length - 2) * 2)
    matchedConcepts.push(concept.label)
  })

  const normalizedSection = normalize(section.title)
  const normalizedMapping = normalize(requirement.mapping)
  if (normalizedMapping && (normalizedMapping.includes(normalizedSection) || normalizedSection.includes(normalizedMapping))) {
    score += 24
  }

  return {
    score: Math.min(98, score),
    reason: matchedConcepts.length
      ? `章节与要求均涉及${matchedConcepts.slice(0, 2).join('、')}`
      : '',
  }
}

export function matchRequirementToSection(title: string, requirements: Requirement[]) {
  const actionable = requirements.filter((item) => item.status !== '不适用')
  if (!actionable.length) return undefined
  const ranked = actionable
    .map((requirement) => ({
      requirement,
      score: scoreRequirement({ id: 0, number: '', title, source: '', level: 1, children: 0 }, requirement).score
        + (/投标函|授权/.test(title) && /签字|盖章|授权/.test(requirement.title) ? 20 : 0)
        + (/业绩|资格|证明/.test(title) && /业绩|合同|资格/.test(requirement.title) ? 16 : 0)
        + (/团队|人员/.test(title) && /团队|人员|项目经理/.test(requirement.title) ? 16 : 0),
    }))
    .sort((left, right) => right.score - left.score)
  return ranked[0] && ranked[0].score >= 20 ? ranked[0].requirement : undefined
}

export function suggestRequirementMappings(sections: ReferenceOutlineItem[], requirements: Requirement[]): ReferenceRequirementMapping[] {
  return sections.flatMap((section) => {
    const candidates = requirements
      .map((requirement) => ({ requirement, ...scoreRequirement(section, requirement) }))
      .filter((candidate) => candidate.score >= 55)
      .sort((a, b) => b.score - a.score)
    const best = candidates[0]
    if (!best) return []
    return [{
      sectionId: section.id,
      requirementId: best.requirement.id,
      confidence: best.score,
      reason: best.reason,
      status: '建议' as const,
      method: '自动' as const,
    }]
  })
}
