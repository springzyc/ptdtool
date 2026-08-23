export type StyleFontId = 'song' | 'hei' | 'kai' | 'fang'
export type StyleRole = 'h1' | 'h2' | 'h3' | 'h4' | 'body'
export type StyleAlign = 'left' | 'center' | 'justify'

export type StyleRule = {
  font: StyleFontId
  sizePt: number
  bold: boolean
  align: StyleAlign
}

export type StyleTemplate = {
  id: string
  name: string
  source: 'recommended' | 'imported' | 'custom'
  sourceFile?: string
  rules: Record<StyleRole, StyleRule>
}

export const STYLE_FONTS: { id: StyleFontId; label: string; css: string; word: string }[] = [
  { id: 'song', label: '宋体', css: '"Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif', word: 'SimSun' },
  { id: 'hei', label: '黑体', css: '"Heiti SC", "STHeiti", "SimHei", "PingFang SC", sans-serif', word: 'SimHei' },
  { id: 'kai', label: '楷体', css: '"Kaiti SC", "STKaiti", "KaiTi", serif', word: 'KaiTi' },
  { id: 'fang', label: '仿宋', css: '"STFangsong", "FangSong", serif', word: 'FangSong' },
]

export const STYLE_SIZES: { label: string; pt: number }[] = [
  { label: '小二 18', pt: 18 },
  { label: '三号 16', pt: 16 },
  { label: '小三 15', pt: 15 },
  { label: '四号 14', pt: 14 },
  { label: '小四 12', pt: 12 },
  { label: '五号 10.5', pt: 10.5 },
]

export const STYLE_ROLES: { id: StyleRole; label: string }[] = [
  { id: 'h1', label: '一级标题' },
  { id: 'h2', label: '二级标题' },
  { id: 'h3', label: '三级标题' },
  { id: 'h4', label: '四级标题' },
  { id: 'body', label: '正文' },
]

export const recommendedStyleTemplate: StyleTemplate = {
  id: 'recommended-gov-bid',
  name: '政府采购常用格式',
  source: 'recommended',
  rules: {
    h1: { font: 'hei', sizePt: 16, bold: true, align: 'center' },
    h2: { font: 'hei', sizePt: 15, bold: true, align: 'left' },
    h3: { font: 'kai', sizePt: 14, bold: true, align: 'left' },
    h4: { font: 'song', sizePt: 12, bold: true, align: 'left' },
    body: { font: 'song', sizePt: 16, bold: false, align: 'justify' },
  },
}

export function defaultStyleTemplate() {
  return cloneTemplate(recommendedStyleTemplate)
}

export function normalizeStyleTemplate(template?: StyleTemplate | null): StyleTemplate {
  const base = defaultStyleTemplate()
  if (!template?.rules) return base
  return {
    ...base,
    ...template,
    rules: {
      h1: { ...base.rules.h1, ...template.rules.h1 },
      h2: { ...base.rules.h2, ...template.rules.h2 },
      h3: { ...base.rules.h3, ...template.rules.h3 },
      h4: { ...base.rules.h4, ...template.rules.h4 },
      body: { ...base.rules.body, ...template.rules.body },
    },
  }
}

export function cloneTemplate(template: StyleTemplate): StyleTemplate {
  return JSON.parse(JSON.stringify(template)) as StyleTemplate
}

export function fontCss(id: StyleFontId) {
  return STYLE_FONTS.find((item) => item.id === id)?.css ?? STYLE_FONTS[0].css
}

export function fontWord(id: StyleFontId) {
  return STYLE_FONTS.find((item) => item.id === id)?.word ?? 'SimSun'
}

export function sizeLabel(pt: number) {
  return STYLE_SIZES.find((item) => item.pt === pt)?.label ?? `${pt} 磅`
}

export function styleTemplateToCssVars(template: StyleTemplate) {
  const vars: Record<string, string> = {}
  STYLE_ROLES.forEach(({ id }) => {
    const rule = template.rules[id]
    vars[`--st-${id}-font`] = fontCss(rule.font)
    vars[`--st-${id}-size`] = `${rule.sizePt}pt`
    vars[`--st-${id}-weight`] = rule.bold ? '700' : '400'
    vars[`--st-${id}-align`] = rule.align
  })
  return vars
}

export function headingRole(level: number): Exclude<StyleRole, 'body'> {
  if (level <= 1) return 'h1'
  if (level === 2) return 'h2'
  if (level === 3) return 'h3'
  return 'h4'
}

export async function extractStyleTemplateFromDocx(file: File): Promise<StyleTemplate> {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'doc') throw new Error('旧版 DOC 请先另存为 DOCX，再提取格式。')
  if (extension !== 'docx') throw new Error('请选择 Word 文档（.docx）来提取格式。')

  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const stylesXml = await zip.file('word/styles.xml')?.async('string')
  const documentXml = await zip.file('word/document.xml')?.async('string')
  if (!stylesXml && !documentXml) throw new Error('这份 Word 里没有找到可用的样式信息。')

  const styles = parseWordStyles(stylesXml ?? '')
  const sampled = sampleDocumentStyles(documentXml ?? '', styles)
  const rules = { ...recommendedStyleTemplate.rules }
  const warnings: string[] = []

  ;(['h1', 'h2', 'h3', 'h4', 'body'] as StyleRole[]).forEach((role) => {
    const found = sampled[role] ?? styles[role]
    if (found) rules[role] = { ...rules[role], ...found }
    else warnings.push(role)
  })

  return {
    id: `imported-${Date.now()}`,
    name: `来自 ${file.name}`,
    source: 'imported',
    sourceFile: file.name,
    rules,
  }
}

type PartialRule = Partial<StyleRule>

function parseWordStyles(xml: string) {
  const found: Partial<Record<StyleRole, PartialRule>> = {}
  const styleBlocks = xml.match(/<w:style\b[\s\S]*?<\/w:style>/g) ?? []
  styleBlocks.forEach((block) => {
    const name = attribute(block, 'w:name', 'w:val') ?? ''
    const styleId = /w:styleId="([^"]+)"/.exec(block)?.[1] ?? ''
    const role = roleFromStyleName(name, styleId)
    if (!role) return
    found[role] = parseRunAndParagraph(block)
  })
  return found
}

function sampleDocumentStyles(xml: string, fromStyles: Partial<Record<StyleRole, PartialRule>>) {
  const found: Partial<Record<StyleRole, PartialRule>> = {}
  const paragraphs = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? []
  paragraphs.forEach((paragraph) => {
    const styleId = attribute(paragraph, 'w:pStyle', 'w:val') ?? ''
    const outline = Number(attribute(paragraph, 'w:outlineLvl', 'w:val'))
    const role = Number.isFinite(outline) && outline >= 0 && outline <= 3
      ? (['h1', 'h2', 'h3', 'h4'] as StyleRole[])[outline]
      : roleFromStyleName('', styleId)
    if (!role || found[role]) return
    const parsed = parseRunAndParagraph(paragraph)
    const inherited = fromStyles[role] ?? {}
    if (parsed.font || parsed.sizePt || inherited.font) found[role] = { ...inherited, ...parsed }
  })
  return found
}

function parseRunAndParagraph(xml: string): PartialRule {
  const rule: PartialRule = {}
  const eastAsia = attribute(xml, 'w:rFonts', 'w:eastAsia') ?? attribute(xml, 'w:rFonts', 'w:ascii') ?? ''
  const sizeHalf = Number(attribute(xml, 'w:sz', 'w:val') ?? attribute(xml, 'w:szCs', 'w:val'))
  const align = attribute(xml, 'w:jc', 'w:val')
  if (eastAsia) rule.font = mapWordFont(eastAsia)
  if (Number.isFinite(sizeHalf) && sizeHalf > 0) rule.sizePt = nearestSize(sizeHalf / 2)
  if (/<w:b(?:\s[^>]*)?\/>/.test(xml) && !/<w:b\b[^>]*w:val="(?:false|0)"/.test(xml)) rule.bold = true
  if (align === 'center') rule.align = 'center'
  else if (align === 'both' || align === 'distribute') rule.align = 'justify'
  else if (align === 'left') rule.align = 'left'
  return rule
}

function roleFromStyleName(name: string, styleId: string): StyleRole | null {
  const text = `${name} ${styleId}`.toLowerCase()
  if (/heading\s*1|标题\s*1|title 1|\bh1\b/.test(text)) return 'h1'
  if (/heading\s*2|标题\s*2|\bh2\b/.test(text)) return 'h2'
  if (/heading\s*3|标题\s*3|\bh3\b/.test(text)) return 'h3'
  if (/heading\s*4|标题\s*4|\bh4\b/.test(text)) return 'h4'
  if (/^normal$|正文|body text|默认/.test(text.trim()) || styleId === 'a' || styleId === 'Normal') return 'body'
  return null
}

function mapWordFont(name: string): StyleFontId {
  if (/黑|hei|gothic|yahei|pingfang|微软雅黑/i.test(name)) return 'hei'
  if (/楷|kai/i.test(name)) return 'kai'
  if (/仿|fang/i.test(name)) return 'fang'
  return 'song'
}

function nearestSize(pt: number) {
  return STYLE_SIZES.reduce((best, item) => Math.abs(item.pt - pt) < Math.abs(best - pt) ? item.pt : best, STYLE_SIZES[0].pt)
}

function attribute(xml: string, tag: string, attr: string) {
  const block = new RegExp(`<${tag}\\b[^>]*${attr}="([^"]+)"`, 'i').exec(xml)
  return block?.[1]
}
