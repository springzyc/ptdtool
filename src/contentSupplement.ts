import type { EnterpriseFact, Requirement } from './types'

export type CoveragePoint = {
  label: string
  keywords: string[]
  proposal: string
  status: '已覆盖' | '待补充'
}

export type RequirementSupplement = {
  requirement: Requirement
  sectionTitle: string
  points: CoveragePoint[]
  proposal: string
  safetyNote: string
  target: '正文' | '交付设置'
}

type PointBlueprint = Omit<CoveragePoint, 'status'>
type SupplementKind = 'seal' | 'performance' | 'method' | 'team' | 'service' | 'security' | 'training' | 'format' | 'unknown'

const requirementBlueprints: Record<SupplementKind, { points: PointBlueprint[]; safetyNote: string; target?: RequirementSupplement['target'] }> = {
  seal: {
    points: [
      { label: '签署主体', keywords: ['法定代表人', '授权代表', '签署人'], proposal: '本文件由[待确认：法定代表人或授权代表]签署。' },
      { label: '签字与盖章范围', keywords: ['签字', '盖章', '公章'], proposal: '封面、投标函及授权委托书按招标文件要求完成签字并加盖投标人公章。' },
      { label: '授权证明', keywords: ['授权委托书', '授权证明'], proposal: '由授权代表签署时，随附有效的法定代表人授权委托书。' },
    ],
    safetyNote: '签署人身份和印章状态必须人工确认，系统不会代填姓名或声称已经盖章。',
  },
  performance: {
    points: [
      { label: '同类业绩数量', keywords: ['业绩', '同类项目'], proposal: '待补充：请从已审核企业资料中关联满足本项目数量和时间要求的同类业绩。' },
      { label: '合同或中标证明', keywords: ['合同', '中标通知书'], proposal: '待补充：为每项业绩关联合同关键页或中标通知书，并核对客户、日期与服务范围。' },
      { label: '时间范围核验', keywords: ['近三年', '服务周期'], proposal: '待核验：全部业绩日期均应落在招标文件规定的近三年范围内。' },
    ],
    safetyNote: '业绩、客户、金额和日期只能来自已确认材料；缺少证据时仅生成待补项。',
  },
  method: {
    points: [
      { label: '组织机制', keywords: ['责任人', '组织机制', '职责', '服务台'], proposal: '建立由项目经理统筹、服务台统一受理、专业组分级处置的组织机制，明确各环节责任人与升级路径。' },
      { label: '实施步骤', keywords: ['实施步骤', '阶段', '启动', '接管'], proposal: '实施工作按照启动准备、现状调研、平台接管和稳定运行四个阶段推进，每阶段形成可核验的交付成果。' },
      { label: '进度安排', keywords: ['进度', '时限', '工作日', '计划'], proposal: '以工作计划明确里程碑、责任人和完成时限，并通过周度跟踪及时处理进度偏差。' },
      { label: '风险控制', keywords: ['风险', '预警', '风险登记册'], proposal: '同时建立风险登记册，对人员变动、重大故障、数据安全和进度偏差设置责任人、预警阈值与处置时限，每周复盘并形成闭环记录。' },
      { label: '质量保障', keywords: ['质量', '复盘', '持续改进', '服务报告'], proposal: '通过过程检查、服务质量复盘和月度报告持续跟踪指标，针对偏差制定并验证改进措施。' },
    ],
    safetyNote: '建议只补充方法和机制，不写入未经证据确认的人员、日期、金额或服务承诺。',
  },
  team: {
    points: [
      { label: '团队规模', keywords: ['团队', '人员', '不少于'], proposal: '待补充：请从已审核团队名册中确认满足招标数量要求的服务人员。' },
      { label: '项目经理', keywords: ['项目经理'], proposal: '项目经理负责项目统筹、沟通协调、质量控制和重大事项升级。' },
      { label: '高级职称证明', keywords: ['高级职称', '职称证书'], proposal: '待补充：请关联项目经理高级职称证书及符合招标要求的证明材料。' },
    ],
    safetyNote: '人员姓名、数量和职称只能引用已确认名册与证书；当前建议不会虚构人员信息。',
  },
  service: {
    points: [
      { label: '服务范围', keywords: ['服务范围', '服务内容', '工作内容'], proposal: '按招标文件逐项建立服务范围清单，并为每项工作明确负责人、输入、输出和验收依据。' },
      { label: '响应机制', keywords: ['响应', '故障', '处置', '时限'], proposal: '建立统一受理、分级响应、处置跟踪和结果确认机制；具体时限以招标文件确认值为准。' },
      { label: '服务记录', keywords: ['记录', '报告', '台账'], proposal: '对服务请求、处理过程、结果和遗留事项形成可追溯记录，并按要求汇总服务报告。' },
    ],
    safetyNote: '服务时限、频次和承诺值必须来自招标原文或已确认项目设置，系统不自动扩大承诺。',
  },
  security: {
    points: [
      { label: '安全责任', keywords: ['安全责任', '保密', '数据安全'], proposal: '建立覆盖人员、账号、数据和操作的安全责任体系，关键操作保留审计记录。' },
      { label: '风险处置', keywords: ['应急', '事件', '漏洞', '风险'], proposal: '对安全事件设置发现、报告、隔离、处置和复盘流程，具体响应时限以招标要求为准。' },
    ],
    safetyNote: '资质等级、认证状态和安全能力只能引用已确认材料，不能由方案文字推定。',
  },
  training: {
    points: [
      { label: '培训对象与内容', keywords: ['培训对象', '培训内容', '课程'], proposal: '根据使用角色配置培训内容，覆盖操作流程、常见问题和应急处理。' },
      { label: '培训交付物', keywords: ['培训材料', '签到', '考核'], proposal: '培训过程形成课件、签到记录、问题清单和效果确认材料。' },
    ],
    safetyNote: '培训次数、人数和日期应由项目计划确认后填写。',
  },
  format: {
    points: [
      { label: '技术文件单独上传', keywords: ['技术文件', '单独上传'], proposal: '' },
      { label: 'PDF 格式', keywords: ['PDF'], proposal: '' },
      { label: '不超过 50 MB', keywords: ['50MB', '50 MB'], proposal: '' },
    ],
    safetyNote: '这是交付规则，不应写入标书正文；请在交付文件中检查切片格式和压缩结果。',
    target: '交付设置',
  },
  unknown: {
    points: [{ label: '人工拆解本条要求', keywords: [], proposal: '' }],
    safetyNote: '系统没有足够证据生成可靠内容。请先把本条要求拆成响应要点、量化指标和证明材料，再写入正文。',
  },
}

export function supplementKindFor(requirement: Requirement): SupplementKind {
  const text = `${requirement.type} ${requirement.title} ${requirement.mapping} ${requirement.excerpt ?? ''}`
  if (requirement.type === '格式要求' || /PDF|MB|上传|文件格式|单独上传/.test(text)) return 'format'
  if (/签字|盖章|公章|授权代表|法定代表人/.test(text)) return 'seal'
  if (/业绩|同类项目|中标通知|合同金额/.test(text)) return 'performance'
  if (/团队|人员配置|项目经理|高级职称|不少于\s*\d+\s*人/.test(text)) return 'team'
  if (/安全|保密|等保|漏洞|数据|应急事件/.test(text)) return 'security'
  if (/培训|课程|授课|考核/.test(text)) return 'training'
  if (/服务范围|服务内容|响应时间|故障|工单|服务报告/.test(text)) return 'service'
  if (/方案|实施|进度|质量|组织|风险|应急|计划/.test(text)) return 'method'
  return 'unknown'
}

const normalize = (value: string) => value.replace(/\s/g, '').toLowerCase()

const ofType = (facts: EnterpriseFact[], types: EnterpriseFact['type'][]) => facts.filter((fact) => types.includes(fact.type))

const unique = (values: string[]) => [...new Set(values.filter(Boolean))]

const cite = (facts: EnterpriseFact[]) => unique(facts.map((fact) => fact.source)).join('、') || '已确认资料'

function proposalForPoint(kind: SupplementKind, label: string, fallback: string, facts: EnterpriseFact[], requirement: Requirement) {
  const needed = Number((`${requirement.title}${requirement.excerpt ?? ''}`.match(/不少于\s*(\d+)|不少于(\d+)|(\d+)\s*人|(\d+)\s*个同类/) || []).slice(1).find(Boolean)) || 0
  if (kind === 'seal' && label === '签署主体') {
    const people = ofType(facts, ['人员'])
    const companies = ofType(facts, ['企业名称'])
    if (!people.length && !companies.length) return fallback
    return `本文件由${people[0]?.value ?? '法定代表人或授权代表'}代表${companies[0]?.value ?? '投标人'}签署。来源：${cite([...people.slice(0, 1), ...companies.slice(0, 1)])}。`
  }
  if (kind === 'performance' && label.includes('同类业绩')) {
    const projects = ofType(facts, ['业绩项目'])
    if (!projects.length) return fallback
    const amounts = ofType(facts, ['金额'])
    const dates = ofType(facts, ['日期'])
    const lines = projects.map((project, index) => {
      const extras = [amounts[index]?.value, dates[index]?.value].filter(Boolean).join('，')
      return extras ? `${project.value}（${extras}；来源：${project.source}）` : `${project.value}（来源：${project.source}）`
    })
    const min = needed || projects.length
    const shortage = needed
      ? projects.length < min ? `目前已确认 ${projects.length} 项，招标要求不少于 ${min} 项，仍需补充 ${min - projects.length} 项。` : `数量已达到不少于 ${min} 项，请再核验时间范围和同类性。`
      : '招标原文未识别到明确数量，请人工核对数量和时间范围。'
    return `根据已确认项目资料，近三年同类业绩包括：${lines.join('；')}。${shortage}`
  }
  if (kind === 'performance' && label.includes('合同')) {
    const projects = ofType(facts, ['业绩项目'])
    if (!projects.length) return fallback
    return `上述业绩已关联证明材料：${cite(projects)}。请在资格证明附件中核验合同关键页或中标通知书。`
  }
  if (kind === 'performance' && label.includes('时间')) {
    const dates = ofType(facts, ['日期'])
    if (!dates.length) return fallback
    return `已确认日期：${dates.map((item) => `${item.value}（${item.source}）`).join('、')}。请核验是否均落在招标文件规定的近三年范围内。`
  }
  if (kind === 'team' && label === '团队规模') {
    const people = ofType(facts, ['人员'])
    if (!people.length) return fallback
    const names = unique(people.map((item) => item.value))
    const min = needed || names.length
    const shortage = needed
      ? names.length < min ? `目前已确认 ${names.length} 人，招标要求不少于 ${min} 人，仍需从名册补充 ${min - names.length} 人。` : `已确认 ${names.length} 人，满足不少于 ${min} 人的数量要求。`
      : `已确认 ${names.length} 人；招标原文未识别到明确数量，请人工核对。`
    return `已确认服务人员：${names.join('、')}。来源：${cite(people)}。${shortage}`
  }
  if (kind === 'team' && label === '项目经理') {
    const people = ofType(facts, ['人员'])
    if (!people.length) return fallback
    return `项目经理由${people[0].value}担任，负责项目统筹、沟通协调、质量控制和重大事项升级。来源：${people[0].source}。`
  }
  if (kind === 'team' && label === '高级职称证明') {
    const certs = ofType(facts, ['证书编号'])
    if (!certs.length) return fallback
    return `已确认证书编号：${certs.map((item) => `${item.value}（${item.source}）`).join('、')}。请核验是否包含项目经理高级职称及招标要求的其他资格证明。`
  }
  return fallback
}

function extraKeywordsForPoint(kind: SupplementKind, label: string, facts: EnterpriseFact[]) {
  if (kind === 'seal' && label === '签署主体') return ofType(facts, ['人员', '企业名称']).map((fact) => fact.value)
  if (kind === 'performance' && label.includes('同类业绩')) return ofType(facts, ['业绩项目']).map((fact) => fact.value)
  if (kind === 'performance' && label.includes('合同')) return ofType(facts, ['业绩项目']).map((fact) => fact.source)
  if (kind === 'performance' && label.includes('时间')) return ofType(facts, ['日期']).map((fact) => fact.value)
  if (kind === 'team' && (label === '团队规模' || label === '项目经理')) return ofType(facts, ['人员']).map((fact) => fact.value)
  if (kind === 'team' && label === '高级职称证明') return ofType(facts, ['证书编号']).map((fact) => fact.value)
  return [] as string[]
}

export function buildRequirementSupplement(requirement: Requirement, sectionTitle: string, body: string, facts: EnterpriseFact[] = []): RequirementSupplement {
  const kind = supplementKindFor(requirement)
  const blueprint = requirementBlueprints[kind]
  const confirmed = facts.filter((fact) => fact.status === '已确认')
  const normalizedBody = normalize(body.replace(/<[^>]+>/g, ' '))
  const points = blueprint.points.map((point) => {
    const proposal = proposalForPoint(kind, point.label, point.proposal, confirmed, requirement)
    const keywords = [...point.keywords, ...extraKeywordsForPoint(kind, point.label, confirmed)]
    return {
      ...point,
      proposal,
      status: keywords.some((keyword) => keyword && normalizedBody.includes(normalize(keyword))) ? '已覆盖' as const : '待补充' as const,
    }
  })
  const proposal = points
    .filter((point) => point.status === '待补充' && point.proposal)
    .map((point) => point.proposal)
    .join('\n\n')

  return {
    requirement,
    sectionTitle,
    points,
    proposal,
    safetyNote: confirmed.length
      ? `${blueprint.safetyNote} 本次检查已读取 ${confirmed.length} 条已确认项目资料。`
      : blueprint.safetyNote,
    target: blueprint.target ?? '正文',
  }
}
