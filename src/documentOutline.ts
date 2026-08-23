import type { AdoptedReference, BidSection, EditorDocument, ReferenceOutlineItem } from './types'

export const defaultBidOutline: BidSection[] = [
  { id: '1', number: '1', title: '投标函', level: 1 },
  { id: '2', number: '2', title: '资格证明', level: 1 },
  { id: '3', number: '3', title: '商务响应', level: 1 },
  { id: '4', number: '4', title: '项目团队', level: 1 },
  { id: '5', number: '5', title: '技术方案', level: 1 },
  { id: '5.1', number: '5.1', title: '总体思路', level: 2 },
  { id: '5.2', number: '5.2', title: '实施计划', level: 2 },
  { id: '5.3', number: '5.3', title: '运维服务方案', level: 2 },
  { id: '6', number: '6', title: '服务承诺', level: 1 },
]

export const defaultSectionDrafts: Record<string, string> = {
  '5.2': '项目实施分为启动准备、现状调研、平台接管、稳定运行四个阶段。项目组将在合同签订后 3 个工作日内完成启动会与工作计划确认，并建立覆盖需求、问题、变更和服务质量的全过程管理机制。',
}

export const TOC_SECTION_ID = 'toc'

export function isTocSection(section?: BidSection | null) {
  return section?.id === TOC_SECTION_ID || section?.role === 'toc' || section?.title === '目录'
}

export function bodyOutline(outline: BidSection[]) {
  return outline.filter((section) => !isTocSection(section))
}

export function buildTocHtml(outline: BidSection[]) {
  const rows = bodyOutline(outline).map((section) => (
    `<div class="toc-row level-${section.level}"><span class="toc-label">${escapeHtml(section.number ? `${section.number}  ${section.title}` : section.title)}</span><span class="toc-leader"></span></div>`
  )).join('')
  return `<div class="toc-page"><p class="toc-kicker">投标文件</p><h1>目 录</h1>${rows || '<p class="toc-empty">还没有章节。添加章节后，这里会自动生成目录。</p>'}</div>`
}

export function hasDocumentToc(document: EditorDocument) {
  return document.outline.some((section) => isTocSection(section))
}

export function refreshDocumentToc(document: EditorDocument): EditorDocument {
  if (!hasDocumentToc(document)) {
    const drafts = { ...document.drafts }
    delete drafts[TOC_SECTION_ID]
    return { ...document, outline: bodyOutline(document.outline), drafts }
  }
  const body = bodyOutline(document.outline)
  const toc: BidSection = { id: TOC_SECTION_ID, number: '', title: '目录', level: 1, role: 'toc' }
  return {
    ...document,
    outline: [toc, ...body],
    drafts: { ...document.drafts, [TOC_SECTION_ID]: buildTocHtml([toc, ...body]) },
  }
}

export function insertDocumentToc(document: EditorDocument): EditorDocument {
  return refreshDocumentToc({
    ...document,
    outline: [{ id: TOC_SECTION_ID, number: '', title: '目录', level: 1, role: 'toc' }, ...bodyOutline(document.outline)],
  })
}

export function removeDocumentToc(document: EditorDocument): EditorDocument {
  const drafts = { ...document.drafts }
  delete drafts[TOC_SECTION_ID]
  return { ...document, outline: bodyOutline(document.outline), drafts }
}

/** @deprecated use refreshDocumentToc / insertDocumentToc */
export function syncDocumentToc(document: EditorDocument): EditorDocument {
  return refreshDocumentToc(document)
}

export function createDefaultEditorDocument(): EditorDocument {
  return {
    outline: defaultBidOutline.map((section) => ({ ...section })),
    drafts: { ...defaultSectionDrafts },
    confirmedContentIds: [],
  }
}

export function outlineFromReference(sections: ReferenceOutlineItem[]): BidSection[] {
  return renumberOutline(sections.map((section) => ({
    id: String(section.id),
    number: section.number || String(section.id),
    title: section.title,
    level: Math.min(3, Math.max(1, section.level || 1)),
    source: section.source,
  })))
}

export function documentFromReference(reference: AdoptedReference): EditorDocument {
  const outline = outlineFromReference(reference.sections)
  const drafts = Object.fromEntries(outline.map((section) => {
    const sectionTitle = section.title.replace(/\s/g, '')
    const candidate = reference.contents.find((item) => {
      const candidateTitle = item.title.replace(/\s/g, '')
      return sectionTitle.includes(candidateTitle) || candidateTitle.includes(sectionTitle)
    })
    return [section.id, candidate?.preview ?? '']
  }))
  return { outline, drafts, confirmedContentIds: [] }
}

export function normalizeEditorDocument(document?: EditorDocument | null, adopted?: AdoptedReference | null): EditorDocument {
  if (document?.outline?.length) {
    return refreshDocumentToc({
      outline: renumberOutline(document.outline.map((section) => ({
        ...section,
        id: String(section.id),
        title: section.title?.trim() || '未命名章节',
        level: Math.min(4, Math.max(1, Number(section.level) || 1)),
      }))),
      drafts: document.drafts ?? {},
      confirmedContentIds: document.confirmedContentIds ?? [],
      styleTemplate: document.styleTemplate,
      variables: document.variables,
    })
  }
  if (adopted?.sections.length) return documentFromReference(adopted)
  return createDefaultEditorDocument()
}

export function nextSectionId(outline: BidSection[]) {
  const maxId = outline.reduce((max, section) => {
    const numeric = Number(section.id)
    return Number.isInteger(numeric) && numeric > max ? numeric : max
  }, 0)
  return String(maxId + 1)
}

export function renumberOutline(outline: BidSection[], options?: { force?: boolean }): BidSection[] {
  const counters = [0, 0, 0, 0]
  return outline.map((section) => {
    if (isTocSection(section)) return { ...section, id: TOC_SECTION_ID, title: '目录', number: '', level: 1, role: 'toc' as const }
    const level = Math.min(4, Math.max(1, section.level))
    counters[level - 1] += 1
    for (let index = level; index < counters.length; index += 1) counters[index] = 0
    for (let index = 0; index < level - 1; index += 1) {
      if (counters[index] === 0) counters[index] = 1
    }
    const generated = counters.slice(0, level).join('.')
    return { ...section, level, number: !options?.force && section.number ? section.number : generated }
  })
}

export function subtreeRange(outline: BidSection[], index: number) {
  const level = outline[index]?.level ?? 1
  let end = index + 1
  while (end < outline.length && outline[end].level > level) end += 1
  return { start: index, end }
}

export function moveOutlineSubtree(outline: BidSection[], index: number, direction: -1 | 1) {
  if (index < 0 || index >= outline.length || isTocSection(outline[index])) return outline
  const { start, end } = subtreeRange(outline, index)
  const block = outline.slice(start, end)
  if (direction < 0) {
    if (start <= (isTocSection(outline[0]) ? 1 : 0)) return outline
    let previous = start - 1
    while (previous > 0 && outline[previous].level > outline[start].level) previous -= 1
    if (isTocSection(outline[previous])) return outline
    return renumberOutline([...outline.slice(0, previous), ...block, ...outline.slice(previous, start), ...outline.slice(end)], { force: true })
  }
  if (end >= outline.length) return outline
  const next = subtreeRange(outline, end)
  return renumberOutline([...outline.slice(0, start), ...outline.slice(end, next.end), ...block, ...outline.slice(next.end)], { force: true })
}

export function canIndentSection(outline: BidSection[], index: number) {
  if (index <= 0 || isTocSection(outline[index])) return false
  const current = outline[index]
  const previous = outline[index - 1]
  return Boolean(current && previous && !isTocSection(previous) && current.level < 4 && previous.level >= current.level)
}

export function indentOutlineSection(outline: BidSection[], index: number) {
  if (!canIndentSection(outline, index)) return outline
  const { start, end } = subtreeRange(outline, index)
  return renumberOutline(outline.map((section, currentIndex) => (
    currentIndex >= start && currentIndex < end && section.level < 4
      ? { ...section, level: section.level + 1 }
      : section
  )), { force: true })
}

export function outdentOutlineSection(outline: BidSection[], index: number) {
  const current = outline[index]
  if (!current || isTocSection(current) || current.level <= 1) return outline
  const { start, end } = subtreeRange(outline, index)
  return renumberOutline(outline.map((section, currentIndex) => (
    currentIndex >= start && currentIndex < end && section.level > 1
      ? { ...section, level: section.level - 1 }
      : section
  )), { force: true })
}

export function addOutlineSection(outline: BidSection[], index: number, mode: 'sibling' | 'child') {
  const safeIndex = isTocSection(outline[index]) ? Math.min(outline.length - 1, index + 1) : index
  const current = outline[safeIndex] && !isTocSection(outline[safeIndex]) ? outline[safeIndex] : outline.find((section) => !isTocSection(section))
  const level = mode === 'child' ? Math.min(3, (current?.level ?? 1) + 1) : current?.level ?? 1
  const insertAt = current ? subtreeRange(outline, Math.max(0, outline.indexOf(current))).end : outline.length
  const next: BidSection = { id: nextSectionId(outline), number: '', title: mode === 'child' ? '新建子章节' : '新建章节', level }
  return renumberOutline([...outline.slice(0, insertAt), next, ...outline.slice(insertAt)], { force: true })
}

export function deleteOutlineSection(outline: BidSection[], index: number) {
  if (outline.length <= 1 || isTocSection(outline[index])) return outline
  const { start, end } = subtreeRange(outline, index)
  const remaining = [...outline.slice(0, start), ...outline.slice(end)]
  return remaining.length ? renumberOutline(remaining, { force: true }) : outline
}

export function renameOutlineSection(outline: BidSection[], index: number, title: string) {
  const nextTitle = title.trim() || '未命名章节'
  return outline.map((section, currentIndex) => currentIndex === index ? { ...section, title: nextTitle } : section)
}

export function outlineBreadcrumb(outline: BidSection[], sectionId: string) {
  const index = outline.findIndex((section) => section.id === sectionId)
  if (index < 0) return ''
  const path = [outline[index]]
  let level = outline[index].level
  for (let cursor = index - 1; cursor >= 0 && level > 1; cursor -= 1) {
    if (outline[cursor].level < level) {
      path.unshift(outline[cursor])
      level = outline[cursor].level
    }
  }
  return path.map((section) => `${section.number} ${section.title}`).join(' / ')
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function findContentForTitle(title: string, adopted?: AdoptedReference | null) {
  const sectionTitle = title.replace(/\s/g, '')
  return adopted?.contents.find((candidate) => {
    const candidateTitle = candidate.title.replace(/\s/g, '')
    return sectionTitle.includes(candidateTitle) || candidateTitle.includes(sectionTitle)
  })
}
