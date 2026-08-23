import { confirmedFacts } from './projectMaterials'
import type { ProjectMaterials, ProjectVariables } from './types'

export type { ProjectVariables }

export const emptyVariables = (): ProjectVariables => ({
  company: '',
  creditCode: '',
  legalPerson: '',
  manager: '',
})

export function normalizeVariables(value?: ProjectVariables | null): ProjectVariables {
  return {
    company: value?.company?.trim() ?? '',
    creditCode: value?.creditCode?.trim() ?? '',
    legalPerson: value?.legalPerson?.trim() ?? '',
    manager: value?.manager?.trim() ?? '',
  }
}

export function deriveVariables(materials: ProjectMaterials, current?: ProjectVariables | null): ProjectVariables {
  const facts = confirmedFacts(materials)
  const people = [...new Set(facts.filter((fact) => fact.type === '人员').map((fact) => fact.value))]
  const derived = {
    company: facts.find((fact) => fact.type === '企业名称')?.value ?? '',
    creditCode: facts.find((fact) => fact.type === '统一社会信用代码')?.value ?? '',
    legalPerson: people[0] ?? '',
    manager: people[1] || people[0] || '',
  }
  const held = normalizeVariables(current)
  return {
    company: held.company || derived.company,
    creditCode: held.creditCode || derived.creditCode,
    legalPerson: held.legalPerson || derived.legalPerson,
    manager: held.manager || derived.manager,
  }
}

const tokenMap: Array<{ token: RegExp; key: keyof ProjectVariables }> = [
  { token: /\{\{\s*企业名称\s*\}\}|\{\{\s*公司\s*\}\}/g, key: 'company' },
  { token: /\{\{\s*信用代码\s*\}\}|\{\{\s*统一社会信用代码\s*\}\}/g, key: 'creditCode' },
  { token: /\{\{\s*法定代表人\s*\}\}|\[待确认：法定代表人或授权代表\]|\[待确认签署人\]/g, key: 'legalPerson' },
  { token: /\{\{\s*项目经理\s*\}\}/g, key: 'manager' },
]

function replacePlain(text: string, from: string, to: string) {
  if (!from || from === to || from.length < 2) return { text, count: 0 }
  const pieces = text.split(from)
  return { text: pieces.join(to), count: Math.max(0, pieces.length - 1) }
}

export function replaceInHtml(html: string, from: string, to: string) {
  if (!from || from === to || from.length < 2) return { html, count: 0 }
  let count = 0
  const next = html.replace(/(<[^>]+>)|([^<]+)/g, (chunk, tag: string | undefined, text: string | undefined) => {
    if (tag || text === undefined) return chunk
    const replaced = replacePlain(text, from, to)
    count += replaced.count
    return replaced.text
  })
  return { html: next, count }
}

export function applyVariablesToDrafts(
  drafts: Record<string, string>,
  previous: ProjectVariables,
  next: ProjectVariables,
) {
  const replacements: Array<{ from: string; to: string }> = []
  const keys: Array<keyof ProjectVariables> = ['company', 'creditCode', 'legalPerson', 'manager']
  keys.forEach((key) => {
    if (previous[key] && next[key] && previous[key] !== next[key]) replacements.push({ from: previous[key], to: next[key] })
  })
  let count = 0
  const updated: Record<string, string> = {}
  Object.entries(drafts).forEach(([id, body]) => {
    let html = body ?? ''
    replacements.forEach((item) => {
      const result = replaceInHtml(html, item.from, item.to)
      html = result.html
      count += result.count
    })
    tokenMap.forEach(({ token, key }) => {
      if (!next[key]) return
      const before = html
      html = html.replace(token, next[key])
      if (html !== before) count += 1
    })
    updated[id] = html
  })
  return { drafts: updated, count }
}

export function variablesBlockHtml(variables: ProjectVariables) {
  const rows = [
    variables.company && `<p><strong>企业名称</strong>：${escapeHtml(variables.company)}</p>`,
    variables.creditCode && `<p><strong>统一社会信用代码</strong>：${escapeHtml(variables.creditCode)}</p>`,
    variables.legalPerson && `<p><strong>法定代表人</strong>：${escapeHtml(variables.legalPerson)}</p>`,
    variables.manager && `<p><strong>项目经理</strong>：${escapeHtml(variables.manager)}</p>`,
  ].filter(Boolean)
  return rows.join('')
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
