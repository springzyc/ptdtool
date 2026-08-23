import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { analyzeReferenceBid } from './referenceParser'
import { recognizeImage, type OcrProgress, type OcrRegion } from './ocrEngine'
import { extractSpreadsheetText } from './spreadsheetIntelligence'
import type { DeliveryPart, EnterpriseFact, ReferenceAnalysis, Requirement } from './types'

export type { EnterpriseFact }

export type DocumentProgress = {
  phase: '读取文件' | '解析文本' | 'OCR' | '结构化'
  progress: number
  detail: string
}

export type ExtractedDocument = {
  fileName: string
  text: string
  pageTexts: string[]
  sourceLabels?: string[]
  pageCount: number
  usedOcr: boolean
  warnings: string[]
}

const notifyProgress = (callback: ((progress: DocumentProgress) => void) | undefined, phase: DocumentProgress['phase'], progress: number, detail: string) => callback?.({ phase, progress, detail })

async function renderPdfPage(page: any, scale = 1.7) {
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('浏览器无法创建 PDF 页面画布。')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: context, viewport }).promise
  return canvas
}

function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('任务已取消', 'AbortError')
}

function assertSafeInput(file: File) {
  const lowerName = file.name.toLowerCase()
  const limit = lowerName.endsWith('.ofd') ? 300 : lowerName.endsWith('.pdf') ? 250 : 80
  if (file.size > limit * 1024 * 1024) throw new Error(`${file.name} 超过浏览器安全处理上限 ${limit} MB，请先拆分或压缩。`)
}

async function extractPdf(file: File, onProgress?: (progress: DocumentProgress) => void, signal?: AbortSignal): Promise<ExtractedDocument> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  if (pdf.numPages > 1500) throw new Error(`这份 PDF 有 ${pdf.numPages} 页，超过浏览器安全处理上限 1500 页，请拆分后导入。`)
  const pageTexts: string[] = []
  let usedOcr = false
  for (let index = 1; index <= pdf.numPages; index += 1) {
    assertNotAborted(signal)
    const page = await pdf.getPage(index)
    const content = await page.getTextContent()
    let text = content.items.map((item) => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ').trim()
    notifyProgress(onProgress, '解析文本', index / pdf.numPages * 0.55, `正在读取第 ${index}/${pdf.numPages} 页`)
    if (text.replace(/\s/g, '').length < 24) {
      usedOcr = true
      const canvas = await renderPdfPage(page)
      const result = await recognizeImage(canvas, (ocr: OcrProgress) => {
        notifyProgress(onProgress, 'OCR', 0.55 + ((index - 1 + ocr.progress) / pdf.numPages) * 0.4, `正在识别扫描页 ${index}/${pdf.numPages}`)
      })
      assertNotAborted(signal)
      text = result.text
    }
    pageTexts.push(text)
  }
  return {
    fileName: file.name,
    text: pageTexts.join('\n'),
    pageTexts,
    pageCount: pdf.numPages,
    usedOcr,
    warnings: usedOcr ? ['检测到扫描页面，已执行本地 OCR；低清图片需要人工复核。'] : [],
  }
}

async function extractDocx(file: File): Promise<ExtractedDocument> {
  const mammoth = await import('mammoth')
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
  return {
    fileName: file.name,
    text: result.value.trim(),
    pageTexts: [result.value.trim()],
    pageCount: 1,
    usedOcr: false,
    warnings: result.messages.filter((message) => message.type === 'warning').map((message) => message.message),
  }
}

async function extractSpreadsheet(file: File): Promise<ExtractedDocument> {
  const result = await extractSpreadsheetText(file)
  return { fileName: file.name, text: result.pageTexts.join('\n'), pageTexts: result.pageTexts, pageCount: result.pageTexts.length, usedOcr: false, warnings: result.warnings }
}

async function extractOfdDocument(file: File, onProgress?: (progress: DocumentProgress) => void, signal?: AbortSignal): Promise<ExtractedDocument> {
  const { extractOfd } = await import('./ofdIntelligence')
  const result = await extractOfd(file, (progress, detail) => {
    notifyProgress(onProgress, progress < 0.12 ? '读取文件' : progress < 0.93 ? '解析文本' : '结构化', progress, detail)
  }, signal)
  return { fileName: file.name, ...result }
}

export async function extractDocument(file: File, onProgress?: (progress: DocumentProgress) => void, signal?: AbortSignal): Promise<ExtractedDocument> {
  assertSafeInput(file)
  assertNotAborted(signal)
  notifyProgress(onProgress, '读取文件', 0.02, `正在读取 ${file.name}`)
  const lowerName = file.name.toLowerCase()
  let result: ExtractedDocument
  if (lowerName.endsWith('.pdf')) result = await extractPdf(file, onProgress, signal)
  else if (lowerName.endsWith('.ofd') || file.type === 'application/ofd') result = await extractOfdDocument(file, onProgress, signal)
  else if (lowerName.endsWith('.docx')) result = await extractDocx(file)
  else if (/\.(xlsx|xls|csv)$/.test(lowerName)) result = await extractSpreadsheet(file)
  else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(lowerName)) {
    const ocr = await recognizeImage(file, (progress) => notifyProgress(onProgress, 'OCR', progress.progress * 0.92, '正在识别图片文字'))
    result = { fileName: file.name, text: ocr.text, pageTexts: [ocr.text], pageCount: 1, usedOcr: true, warnings: ocr.confidence < 75 ? [`OCR 平均可信度 ${ocr.confidence}%，请重点复核。`] : [] }
  } else throw new Error('暂不支持该文件类型。请上传 DOCX、PDF、OFD、Excel、CSV 或图片。')
  notifyProgress(onProgress, '结构化', 1, `${file.name} 解析完成`)
  assertNotAborted(signal)
  return result
}

function requirementType(text: string): Requirement['type'] {
  if (/无效|废标|否决|不予受理|否则/.test(text)) return '废标项'
  if (/PDF|MB|上传|文件名|格式|加密|签章|页码/i.test(text)) return '格式要求'
  if (/评分|评审|得\s*\d+(?:\.\d+)?\s*分|每(?:提供|有|增加)[^。；]{0,30}得|最高得|满分|分值/.test(text)) return '评分项'
  if (/资格|资质|业绩|证书|营业执照|法人证书|许可证|身份证明|财务报告|审计报告|资信证明|税收|纳税|社会保障|社保|信用|三甲|医疗机构/.test(text)) return '资格项'
  return '一般要求'
}

function requirementMapping(text: string) {
  if (/签字|盖章|授权|法定代表人/.test(text)) return '封面、投标函、授权委托书'
  if (/业绩|合同/.test(text)) return '同类项目业绩'
  if (/团队|人员|项目经理/.test(text)) return '项目团队与人员配置'
  if (/PDF|MB|上传|格式/i.test(text)) return '交付文件配置'
  if (/方案|实施|服务|质量|应急/.test(text)) return '技术实施方案'
  return '待选择响应章节'
}

export async function analyzeTenderDocument(file: File, onProgress?: (progress: DocumentProgress) => void, signal?: AbortSignal) {
  const document = await extractDocument(file, onProgress, signal)
  const requirements: Requirement[] = []
  document.pageTexts.forEach((pageText, pageIndex) => {
    assertNotAborted(signal)
    const candidates = pageText
      .split(/(?<=[。；;!?！？])|\n+/)
      .map((item) => item.replace(/\s+/g, ' ').trim())
      .filter((item) => item.length >= 10 && item.length <= 500)
      .filter((item) => /须|应当|应|不得|不少于|不超过|最高得|得分|无效|废标|资格|评分|上传|签字|盖章/.test(item))
    candidates.forEach((candidate) => {
      if (requirements.some((item) => item.title === candidate)) return
      const type = requirementType(candidate)
      requirements.push({
        id: requirements.length + 1,
        title: candidate,
        type,
        source: `${file.name} · ${document.sourceLabels?.[pageIndex] ?? `第 ${pageIndex + 1} 页`}`,
        risk: type === '废标项' || type === '资格项' ? '高' : type === '评分项' || type === '一般要求' ? '中' : '低',
        status: '待确认',
        mapping: requirementMapping(candidate),
        excerpt: candidate,
      })
    })
  })
  if (requirements.length > 500) document.warnings.push(`共识别 ${requirements.length} 条候选要求；为保证浏览器流畅，仅载入前 500 条，请按章节拆分文件继续核对。`)
  return { document, requirements: requirements.slice(0, 500) }
}

function uniqueMatches(text: string, pattern: RegExp) {
  return Array.from(new Set(Array.from(text.matchAll(pattern), (match) => match[1] ?? match[0]).map((item) => item.trim())))
}

export async function extractEnterpriseFacts(file: File, onProgress?: (progress: DocumentProgress) => void, signal?: AbortSignal) {
  const document = await extractDocument(file, onProgress, signal)
  const patterns: Array<{ type: EnterpriseFact['type']; regex: RegExp; confidence: number }> = [
    { type: '统一社会信用代码', regex: /(?:统一社会信用代码|信用代码)[：:\s]*([0-9A-Z]{18})/gi, confidence: 98 },
    { type: '企业名称', regex: /([\u4e00-\u9fa5（）()]{4,40}(?:有限责任公司|股份有限公司|有限公司))/g, confidence: 92 },
    { type: '人员', regex: /(?:法定代表人|项目经理|负责人|姓名)[：:\s]*([\u4e00-\u9fa5·]{2,8})/g, confidence: 84 },
    { type: '证书编号', regex: /(?:证书编号|编号)[：:\s]*([A-Z0-9\-()（）]{5,30})/gi, confidence: 82 },
    { type: '业绩项目', regex: /(?:项目名称|合同名称)[：:\s]*([^\n|，。；]{5,60})/g, confidence: 80 },
    { type: '金额', regex: /(?:合同金额|中标金额|金额)[：:\s]*([￥¥]?[\d,.]+\s*(?:万元|元))/g, confidence: 88 },
    { type: '日期', regex: /((?:20\d{2})[年\-/.](?:1[0-2]|0?[1-9])[月\-/.](?:3[01]|[12]\d|0?[1-9])日?)/g, confidence: 86 },
  ]
  const facts: EnterpriseFact[] = []
  patterns.forEach((pattern) => {
    uniqueMatches(document.text, pattern.regex).forEach((value, index) => facts.push({
      id: `${file.name}-${pattern.type}-${index}-${value}`,
      type: pattern.type,
      value,
      source: file.name,
      confidence: pattern.confidence - (document.usedOcr ? 10 : 0),
      status: '待确认',
    }))
  })
  return { document, facts }
}

export async function analyzeReferenceWithOcr(file: File, onProgress?: (progress: DocumentProgress) => void, signal?: AbortSignal): Promise<ReferenceAnalysis> {
  if (!file.name.toLowerCase().endsWith('.pdf')) return analyzeReferenceBid(file)
  const extracted = await extractDocument(file, onProgress, signal)
  const base = await analyzeReferenceBid(file)
  if (!extracted.usedOcr) return base
  const outline = extracted.pageTexts.flatMap((text, pageIndex) => text.split('\n').filter((line) => /^(?:第?[一二三四五六七八九十\d]+[章节、.]|[一二三四五六七八九十]+、)/.test(line.trim())).slice(0, 12).map((line, index) => ({ id: pageIndex * 100 + index + 1, number: String(index + 1), title: line.trim().slice(0, 60), source: `第 ${pageIndex + 1} 页`, level: 1, children: 0 })))
  return { ...base, outline: outline.length ? outline : base.outline, paragraphCount: extracted.text.split('\n').length, warnings: [...base.warnings, ...extracted.warnings] }
}

export function parseDeliveryRules(text: string, fileName = '工具截图', regions: OcrRegion[] = [], canvasSize?: { width: number; height: number }): DeliveryPart[] {
  const normalizedLines = (regions.length ? regions.map((region) => region.text) : text.split('\n')).map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const namePattern = /(资格[^，。;；]{0,12}(?:文件|材料)|商务[^，。;；]{0,12}文件|技术[^，。;；]{0,12}文件|报价[^，。;；]{0,12}文件|其他[^，。;；]{0,12}(?:附件|文件))/
  const results: DeliveryPart[] = []
  normalizedLines.forEach((line, index) => {
    const name = line.match(namePattern)?.[1]
    if (!name || results.some((part) => part.name === name)) return
    const neighboringLine = normalizedLines[index + 1] ?? normalizedLines[index - 1] ?? ''
    const fallbackContext = `${line} ${neighboringLine}`
    const sizeMatch = line.match(/(?:不超过|≤|小于)?\s*(\d{1,4})\s*(?:MB|M\b)/i)
      ?? neighboringLine.match(/(?:不超过|≤|小于)?\s*(\d{1,4})\s*(?:MB|M\b)/i)
    const required = /选传|非必传/.test(line) ? false : /必传|必须|必需|应上传/.test(line)
    const size = Number(sizeMatch?.[1] ?? 50)
    const region = regions.find((item) => item.text === line) ?? regions[index]
    results.push({
      id: results.length + 1,
      name,
      required,
      maxSize: size,
      size: 0,
      format: /DOCX|WORD/i.test(fallbackContext) ? 'PDF/DOCX' : 'PDF',
      materials: '待根据截图说明确认',
      status: 'empty',
      confidence: sizeMatch ? 90 : 72,
      source: `${fileName} · OCR 第 ${index + 1} 行`,
      confirmed: false,
      evidence: region && canvasSize ? {
        fileName,
        text: region.text,
        x: region.bbox.x0,
        y: region.bbox.y0,
        width: region.bbox.x1 - region.bbox.x0,
        height: region.bbox.y1 - region.bbox.y0,
        canvasWidth: canvasSize.width,
        canvasHeight: canvasSize.height,
      } : undefined,
    })
  })
  return results
}
