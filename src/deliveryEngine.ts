import JSZip from 'jszip'
import fontkit from '@pdf-lib/fontkit'
import notoSansScUrl from '@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff?url'
import { PDFDocument } from 'pdf-lib'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { arrangePdf, type PdfAssemblyPlan } from './pdfWorkspace'
import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import type { DeliveryPart } from './types'
import { fontCss, fontWord, headingRole, normalizeStyleTemplate, type StyleTemplate } from './styleTemplate'
import { chooseCompressionCandidate } from './compressionTarget'
import { classifyCompressionResult, detectPageRiskReasons, hasPdfSignatureMarker, type CompressionRiskPage, type CompressionStatus } from './compressionSafety'
import { parseRichBlocks, richBlockPlainText, type RichRun } from './richDocument'

export type ExportSection = {
  title: string
  body: string
  role?: 'toc'
  level?: number
  number?: string
}

export type GeneratedPart = {
  part: DeliveryPart
  bytes: Uint8Array
  pageStart: number
  pageEnd: number
  pageNumbers: number[]
  fileName: string
}

export type DeliveryArtifacts = {
  docx: Blob
  pdf: Uint8Array
  parts: GeneratedPart[]
  manifest: Record<string, unknown>
  zip: Blob
}

export type CompressionAttemptReport = {
  strategy: string
  sizeMb: number
  quality: number
  scale: number
}

export type CompressionResult = {
  bytes: Uint8Array
  originalSizeMb: number
  sizeMb: number
  minSizeMb: number
  maxSizeMb: number
  withinTarget: boolean
  quality: number
  scale: number
  strategy: string
  status: CompressionStatus
  riskPages: CompressionRiskPage[]
  attempts: CompressionAttemptReport[]
  warnings: string[]
  requiresConfirmation: boolean
}

const PDF_WIDTH = 595.28
const PDF_HEIGHT = 841.89
const CANVAS_WIDTH = 1240
const CANVAS_HEIGHT = 1754

const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, '_')
const bytesToMb = (bytes: Uint8Array) => Math.round(bytes.byteLength / 1024 / 1024 * 100) / 100

async function embedSearchFont(pdf: PDFDocument) {
  pdf.registerFontkit(fontkit)
  const bytes = await fetch(notoSansScUrl).then((response) => {
    if (!response.ok) throw new Error('中文 PDF 字体加载失败。')
    return response.arrayBuffer()
  })
  // Keep the embedded font subset small. The hidden layer below deliberately
  // skips visual wrapping, which is the expensive part for long bid text.
  return pdf.embedFont(bytes, { subset: true })
}

function drawSearchableText(page: ReturnType<PDFDocument['addPage']>, font: Awaited<ReturnType<typeof embedSearchFont>>, text: string) {
  const normalized = text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 8000)
  if (!normalized) return
  // The text is deliberately invisible; wrapping/layout only burns CPU and is
  // unnecessary for search and copy support.
  page.drawText(normalized, { x: 1, y: PDF_HEIGHT - 2, size: 1, font, opacity: 0 })
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Uint8Array>((resolve, reject) => canvas.toBlob(async (blob) => {
    if (!blob) reject(new Error('PDF 页面图像生成失败。'))
    else resolve(new Uint8Array(await blob.arrayBuffer()))
  }, 'image/jpeg', quality))
}

function splitText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = []
  let line = ''
  Array.from(text).forEach((character) => {
    const next = line + character
    if (context.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = character
    } else line = next
  })
  if (line) lines.push(line)
  return lines
}

function imageTypeFromSource(source: string): 'jpg' | 'png' | 'gif' | 'bmp' | null {
  const mime = /^data:image\/(png|jpe?g|gif|bmp)/i.exec(source)?.[1]?.toLowerCase()
    ?? /\.(png|jpe?g|gif|bmp)(?:$|[?#])/i.exec(source)?.[1]?.toLowerCase()
  if (!mime) return null
  return mime === 'jpeg' ? 'jpg' : mime as 'jpg' | 'png' | 'gif' | 'bmp'
}

async function loadDocumentImage(source: string) {
  const type = imageTypeFromSource(source)
  if (!type) return null
  const response = await fetch(source)
  if (!response.ok) return null
  const data = new Uint8Array(await response.arrayBuffer())
  const dimensions = await new Promise<{ width: number; height: number }>((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth || 800, height: image.naturalHeight || 500 })
    image.onerror = () => resolve({ width: 800, height: 500 })
    image.src = source
  })
  return { type, data, ...dimensions }
}

function loadCanvasImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('正文图片无法读取。'))
    image.src = source
  })
}

function docxHeadingId(level: number) {
  return level === 4 ? HeadingLevel.HEADING_4 : level === 3 ? HeadingLevel.HEADING_3 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_1
}

function richRunsToDocx(runs: RichRun[], size: number, font: string, defaultBold = false) {
  return runs.flatMap((run) => run.text.split('\n').map((text, index) => new TextRun({
    text,
    break: index ? 1 : undefined,
    bold: run.bold || defaultBold,
    italics: run.italic,
    underline: run.underline ? {} : undefined,
    size,
    font,
  })))
}

async function richHtmlToDocxChildren(value: string, style: StyleTemplate) {
  const children: Array<Paragraph | Table> = []
  const bodyRule = style.rules.body
  const size = Math.round(bodyRule.sizePt * 2)
  const font = fontWord(bodyRule.font)
  for (const block of parseRichBlocks(value)) {
    if (block.type === 'paragraph') {
      const blockRule = block.heading ? style.rules[headingRole(block.heading)] : bodyRule
      const blockSize = Math.round(blockRule.sizePt * 2)
      const blockFont = fontWord(blockRule.font)
      children.push(new Paragraph({
        heading: block.heading ? docxHeadingId(block.heading) : undefined,
        alignment: blockRule.align === 'center' ? AlignmentType.CENTER : blockRule.align === 'justify' ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
        spacing: { after: 160, line: 320 },
        indent: block.quote ? { left: 420 } : undefined,
        bullet: block.list === 'bullet' ? { level: 0 } : undefined,
        children: [
          ...(block.list === 'number' ? [new TextRun({ text: `${block.listIndex ?? 1}. `, size: blockSize, font: blockFont })] : []),
          ...richRunsToDocx(block.runs, blockSize, blockFont, blockRule.bold),
        ],
      }))
      continue
    }
    if (block.type === 'table') {
      children.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: block.rows.map((row) => new TableRow({
          children: row.map((cell) => new TableCell({
            columnSpan: cell.colSpan,
            rowSpan: cell.rowSpan,
            children: [new Paragraph({ children: [new TextRun({ text: cell.text, bold: cell.header, size, font })] })],
          })),
        })),
      }))
      continue
    }
    const image = await loadDocumentImage(block.src)
    if (!image) {
      children.push(new Paragraph({ children: [new TextRun({ text: `[图片无法导出：${block.alt}]`, color: 'C0392B', size, font })] }))
      continue
    }
    const width = Math.min(520, image.width)
    const height = Math.max(1, Math.round(image.height * width / image.width))
    children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new ImageRun({ type: image.type, data: image.data, transformation: { width, height }, altText: { title: block.alt, description: block.alt, name: block.alt } })] }))
  }
  return children
}

function createPageCanvas() {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_WIDTH
  canvas.height = CANVAS_HEIGHT
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('浏览器无法创建文档画布。')
  context.fillStyle = '#fffdf8'
  context.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  context.fillStyle = '#102538'
  return { canvas, context }
}

function drawPageFooter(context: CanvasRenderingContext2D, pageNumber: number) {
  context.strokeStyle = '#d8dee5'
  context.lineWidth = 1
  context.beginPath()
  context.moveTo(120, CANVAS_HEIGHT - 105)
  context.lineTo(CANVAS_WIDTH - 120, CANVAS_HEIGHT - 105)
  context.stroke()
  context.font = '24px "Songti SC", "Noto Serif CJK SC", serif'
  context.fillStyle = '#657585'
  context.textAlign = 'center'
  context.fillText(`- ${pageNumber} -`, CANVAS_WIDTH / 2, CANVAS_HEIGHT - 58)
  context.textAlign = 'left'
}

function canvasType(template: StyleTemplate, role: 'h1' | 'h2' | 'h3' | 'h4' | 'body', scale = 2.05) {
  const rule = normalizeStyleTemplate(template).rules[role]
  return `${rule.bold ? 700 : 400} ${Math.round(rule.sizePt * scale)}px ${fontCss(rule.font)}`
}

export async function generateBidPdf(projectName: string, sections: ExportSection[], styleTemplate?: StyleTemplate) {
  const style = normalizeStyleTemplate(styleTemplate)
  const pageCanvases: HTMLCanvasElement[] = []
  const pageSearchTexts: string[] = []
  const cover = createPageCanvas()
  cover.context.textAlign = 'center'
  cover.context.fillStyle = '#c0392b'
  cover.context.font = '700 28px "PingFang SC", sans-serif'
  cover.context.fillText('投 标 文 件', CANVAS_WIDTH / 2, 470)
  cover.context.fillStyle = '#102538'
  cover.context.font = '700 58px "Songti SC", "Noto Serif CJK SC", serif'
  splitText(cover.context, projectName, 920).forEach((line, index) => cover.context.fillText(line, CANVAS_WIDTH / 2, 610 + index * 78))
  cover.context.font = '28px "Songti SC", serif'
  cover.context.fillStyle = '#58697a'
  cover.context.fillText('签章前文件 · 由 BidGen 生成', CANVAS_WIDTH / 2, 1080)
  cover.context.fillText(new Date().toLocaleDateString('zh-CN'), CANVAS_WIDTH / 2, 1140)
  cover.context.textAlign = 'left'
  pageCanvases.push(cover.canvas)
  pageSearchTexts.push(`投标文件 ${projectName} 签章前文件 由 BidGen 生成 ${new Date().toLocaleDateString('zh-CN')}`)

  const bodySections = sections.filter((section) => section.role !== 'toc')
  if (sections.some((section) => section.role === 'toc')) {
    let tocPage = createPageCanvas()
    const startTocPage = () => {
      tocPage.context.fillStyle = '#c0392b'
      tocPage.context.font = '700 26px "PingFang SC", sans-serif'
      tocPage.context.fillText('目 录', 120, 150)
      tocPage.context.fillStyle = '#102538'
      tocPage.context.font = '700 36px "Songti SC", "Noto Serif CJK SC", serif'
      tocPage.context.fillText(projectName, 120, 208)
    }
    startTocPage()
    let tocY = 280
    const tocSearch = ['目录', projectName]
    bodySections.forEach((section) => {
      if (tocY > CANVAS_HEIGHT - 160) {
        drawPageFooter(tocPage.context, pageCanvases.length + 1)
        pageCanvases.push(tocPage.canvas)
        pageSearchTexts.push(tocSearch.join('\n'))
        tocPage = createPageCanvas()
        startTocPage()
        tocY = 270
      }
      const indent = Math.max(0, ((section.level ?? 1) - 1) * 36)
      tocPage.context.fillStyle = '#1c2d3c'
      tocPage.context.font = `${section.level === 1 ? 700 : 400} 28px "Songti SC", "Noto Serif CJK SC", serif`
      tocPage.context.fillText(section.title, 120 + indent, tocY)
      tocY += section.level === 1 ? 48 : 40
      tocSearch.push(section.title)
    })
    drawPageFooter(tocPage.context, pageCanvases.length + 1)
    pageCanvases.push(tocPage.canvas)
    pageSearchTexts.push(tocSearch.join('\n'))
  }

  let current = createPageCanvas()
  let y = 170
  let hasContent = false
  let currentSearchText: string[] = []
  const commitPage = () => {
    if (!hasContent) return
    drawPageFooter(current.context, pageCanvases.length + 1)
    pageCanvases.push(current.canvas)
    pageSearchTexts.push(currentSearchText.join('\n'))
    current = createPageCanvas()
    y = 170
    hasContent = false
    currentSearchText = []
  }

  const pageBottom = CANVAS_HEIGHT - 155
  const bodyRule = style.rules.body
  const bodySize = Math.round(bodyRule.sizePt * 2.05)
  const lineHeight = Math.max(42, Math.round(bodySize * 1.85))
  const ensureSpace = (height: number) => {
    if (y + height > pageBottom && hasContent) commitPage()
  }
  const drawRichRuns = (runs: RichRun[], prefix = '', indent = 0) => {
    let x = 120 + indent
    const maxX = CANVAS_WIDTH - 120
    const normalizedRuns = prefix ? [{ text: prefix, bold: false }, ...runs] : runs
    ensureSpace(lineHeight)
    for (const run of normalizedRuns) {
      current.context.font = `${run.italic ? 'italic ' : ''}${run.bold ? 700 : bodyRule.bold ? 700 : 400} ${bodySize}px ${fontCss(bodyRule.font)}`
      for (const character of Array.from(run.text)) {
        if (character === '\n') {
          x = 120 + indent
          y += lineHeight
          ensureSpace(lineHeight)
          continue
        }
        const width = current.context.measureText(character).width
        if (x + width > maxX && x > 120 + indent) {
          x = 120 + indent
          y += lineHeight
          ensureSpace(lineHeight)
          current.context.font = `${run.italic ? 'italic ' : ''}${run.bold ? 700 : bodyRule.bold ? 700 : 400} ${bodySize}px ${fontCss(bodyRule.font)}`
        }
        current.context.fillText(character, x, y)
        if (run.underline) {
          current.context.beginPath()
          current.context.moveTo(x, y + 4)
          current.context.lineTo(x + width, y + 4)
          current.context.strokeStyle = '#1c2d3c'
          current.context.stroke()
        }
        x += width
        hasContent = true
      }
    }
    y += lineHeight + 18
  }

  for (const section of bodySections) {
    if (hasContent) commitPage()
    const heading = headingRole(section.level ?? 1)
    current.context.fillStyle = '#102538'
    current.context.textAlign = style.rules[heading].align === 'center' ? 'center' : 'left'
    current.context.font = canvasType(style, heading)
    const titleX = style.rules[heading].align === 'center' ? CANVAS_WIDTH / 2 : 120
    splitText(current.context, section.title, 1000).forEach((line) => {
      current.context.fillText(line, titleX, y)
      y += Math.round(style.rules[heading].sizePt * 2.4)
    })
    current.context.textAlign = 'left'
    y += 22
    current.context.fillStyle = '#1c2d3c'
    currentSearchText.push(section.title)
    const blocks = parseRichBlocks(section.body)
    if (!blocks.length) drawRichRuns([{ text: '待补充：本章节尚未完成内容确认。' }])
    for (const block of blocks) {
      currentSearchText.push(richBlockPlainText(block))
      if (block.type === 'paragraph') {
        if (block.heading) {
          const blockRole = headingRole(block.heading)
          const blockRule = style.rules[blockRole]
          const blockLineHeight = Math.max(44, Math.round(blockRule.sizePt * 2.6))
          current.context.fillStyle = '#102538'
          current.context.font = canvasType(style, blockRole)
          current.context.textAlign = blockRule.align === 'center' ? 'center' : 'left'
          const headingX = blockRule.align === 'center' ? CANVAS_WIDTH / 2 : 120
          const headingText = block.runs.map((run) => run.text).join('')
          const headingLines = splitText(current.context, headingText, 1000)
          ensureSpace(Math.max(1, headingLines.length) * blockLineHeight + 24)
          headingLines.forEach((line) => {
            current.context.fillText(line, headingX, y)
            y += blockLineHeight
          })
          y += 20
          current.context.textAlign = 'left'
          current.context.fillStyle = '#1c2d3c'
          hasContent = true
          continue
        }
        drawRichRuns(block.runs, block.list === 'bullet' ? '• ' : block.list === 'number' ? `${block.listIndex ?? 1}. ` : '', block.quote ? 36 : 0)
        continue
      }
      if (block.type === 'table') {
        const columns = Math.max(1, ...block.rows.map((row) => row.reduce((sum, cell) => sum + cell.colSpan, 0)))
        const columnWidth = 1000 / columns
        current.context.font = `${Math.max(24, bodySize - 4)}px ${fontCss(bodyRule.font)}`
        const tableRows = block.rows.map((row) => {
          const lineCounts = row.map((cell) => splitText(current.context, cell.text, Math.max(48, columnWidth * cell.colSpan - 20)).length || 1)
          const rowHeight = Math.max(56, Math.max(...lineCounts) * 34 + 18)
          return { row, rowHeight }
        })
        // Never leave a table header stranded at the foot of a page. At least
        // the header and first data row move together to the next page.
        if (tableRows.length > 1 && tableRows[0].row.some((cell) => cell.header)) {
          ensureSpace(tableRows[0].rowHeight + tableRows[1].rowHeight + 8)
        }
        for (const { row, rowHeight } of tableRows) {
          ensureSpace(rowHeight + 8)
          let cellX = 120
          row.forEach((cell) => {
            const width = columnWidth * cell.colSpan
            if (cell.header) {
              current.context.fillStyle = '#eef1f3'
              current.context.fillRect(cellX, y - 26, width, rowHeight)
            }
            current.context.strokeStyle = '#9aa7b3'
            current.context.strokeRect(cellX, y - 26, width, rowHeight)
            current.context.fillStyle = '#1c2d3c'
            current.context.font = `${cell.header ? 700 : 400} ${Math.max(24, bodySize - 4)}px ${fontCss(bodyRule.font)}`
            splitText(current.context, cell.text, Math.max(48, width - 20)).forEach((line, lineIndex) => current.context.fillText(line, cellX + 10, y + lineIndex * 34))
            cellX += width
          })
          y += rowHeight
          hasContent = true
        }
        y += 22
        continue
      }
      try {
        const image = await loadCanvasImage(block.src)
        const width = Math.min(1000, image.naturalWidth || 1000)
        const height = Math.min(900, Math.max(80, Math.round((image.naturalHeight || 600) * width / (image.naturalWidth || 1000))))
        ensureSpace(height + 26)
        current.context.drawImage(image, 120, y - 20, width, height)
        y += height + 26
        hasContent = true
      } catch {
        drawRichRuns([{ text: `[图片无法导出：${block.alt}]` }])
      }
    }
    y += 26
    hasContent = true
  }
  commitPage()

  const pdf = await PDFDocument.create()
  const searchFont = await embedSearchFont(pdf)
  for (let index = 0; index < pageCanvases.length; index += 1) {
    const canvas = pageCanvases[index]
    const image = await pdf.embedJpg(await canvasToJpeg(canvas, 0.9))
    const page = pdf.addPage([PDF_WIDTH, PDF_HEIGHT])
    page.drawImage(image, { x: 0, y: 0, width: PDF_WIDTH, height: PDF_HEIGHT })
    drawSearchableText(page, searchFont, pageSearchTexts[index] ?? '')
  }
  pdf.setTitle(projectName)
  pdf.setSubject('签章前投标文件')
  pdf.setProducer('BidGen')
  return pdf.save({ useObjectStreams: true })
}

export async function generateBidDocx(projectName: string, sections: ExportSection[], styleTemplate?: StyleTemplate) {
  const style = normalizeStyleTemplate(styleTemplate)
  const half = (pt: number) => Math.round(pt * 2)
  const children: Array<Paragraph | Table> = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 2200, after: 240 }, children: [new TextRun({ text: '投 标 文 件', bold: true, size: 34, color: 'C0392B', font: 'SimHei' })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 420 }, children: [new TextRun({ text: projectName, bold: true, size: 50, color: '102538', font: 'SimSun' })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 900 }, children: [new TextRun({ text: '签章前文件 · 由 BidGen 生成', size: 22, color: '657585', font: 'SimSun' })], pageBreakBefore: false }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120 }, children: [new TextRun({ text: new Date().toLocaleDateString('zh-CN'), size: 22, color: '657585', font: 'SimSun' })] }),
  ]
  if (sections.some((section) => section.role === 'toc')) {
    children.push(new Paragraph({ alignment: AlignmentType.CENTER, heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun({ text: '目 录', bold: true, size: 36, font: 'SimHei', color: 'C0392B' })] }))
    sections.filter((section) => section.role !== 'toc').forEach((section) => {
      children.push(new Paragraph({
        indent: { left: Math.max(0, ((section.level ?? 1) - 1) * 360) },
        spacing: { after: 80, line: 360 },
        children: [new TextRun({ text: section.title, size: section.level === 1 ? 24 : 22, bold: section.level === 1, font: 'SimSun' })],
      }))
    })
  }
  for (const section of sections.filter((section) => section.role !== 'toc')) {
    const role = headingRole(section.level ?? 1)
    const headingRule = style.rules[role]
    children.push(new Paragraph({
      heading: docxHeadingId(section.level ?? 1),
      pageBreakBefore: section.level === 1,
      alignment: headingRule.align === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT,
      children: [new TextRun({ text: section.title, bold: headingRule.bold, size: half(headingRule.sizePt), font: fontWord(headingRule.font) })],
    }))
    const bodyRule = style.rules.body
    const richChildren = await richHtmlToDocxChildren(section.body, style)
    if (richChildren.length) children.push(...richChildren)
    else children.push(new Paragraph({
        alignment: bodyRule.align === 'center' ? AlignmentType.CENTER : AlignmentType.JUSTIFIED,
        spacing: { after: 160, line: 320 },
        children: [new TextRun({ text: '待补充：本章节尚未完成内容确认。', size: half(bodyRule.sizePt), bold: bodyRule.bold, font: fontWord(bodyRule.font) })],
      }))
  }
  const document = new Document({
    styles: {
      default: { document: { run: { font: fontWord(style.rules.body.font), size: half(style.rules.body.sizePt), color: '1C2D3C' }, paragraph: { spacing: { after: 160, line: 320 } } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: fontWord(style.rules.h1.font), size: half(style.rules.h1.sizePt), bold: style.rules.h1.bold }, paragraph: { spacing: { before: 360, after: 200 }, keepNext: true, keepLines: true, outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: fontWord(style.rules.h2.font), size: half(style.rules.h2.sizePt), bold: style.rules.h2.bold }, paragraph: { spacing: { before: 280, after: 160 }, keepNext: true, keepLines: true, outlineLevel: 1 } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: fontWord(style.rules.h3.font), size: half(style.rules.h3.sizePt), bold: style.rules.h3.bold }, paragraph: { spacing: { before: 220, after: 120 }, keepNext: true, keepLines: true, outlineLevel: 2 } },
        { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: fontWord(style.rules.h4.font), size: half(style.rules.h4.sizePt), bold: style.rules.h4.bold }, paragraph: { spacing: { before: 180, after: 100 }, keepNext: true, keepLines: true, outlineLevel: 3 } },
      ],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440, header: 708, footer: 708 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: projectName, size: 18, color: '657585', font: 'SimSun' })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '657585', font: 'SimSun' })] })] }) },
      children,
    }],
  })
  return Packer.toBlob(document)
}

export async function slicePdfByParts(pdfBytes: Uint8Array, parts: DeliveryPart[], pageAssignments?: Record<number, number[]>, originalPageOrder?: number[]) {
  const source = await PDFDocument.load(pdfBytes)
  const totalPages = source.getPageCount()
  const hasExplicitAssignments = Boolean(pageAssignments)
  const usableParts = parts.filter((part) => part.required || part.status !== 'empty' || (pageAssignments?.[part.id]?.length ?? 0) > 0)
  const result: GeneratedPart[] = []
  if (!totalPages) throw new Error('整册 PDF 没有可切片页面。')
  let cursor = 0
  usableParts.forEach((part, index) => {
    const assignedOriginalPages = pageAssignments?.[part.id] ?? []
    const configuredIndices = assignedOriginalPages.map((originalIndex) => originalPageOrder?.indexOf(originalIndex) ?? originalIndex).filter((pageIndex) => pageIndex >= 0 && pageIndex < totalPages)
    if (configuredIndices.length) {
      const pageNumbers = Array.from(new Set(configuredIndices)).sort((a, b) => a - b).map((pageIndex) => pageIndex + 1)
      result.push({ part, bytes: new Uint8Array(), pageStart: Math.min(...pageNumbers), pageEnd: Math.max(...pageNumbers), pageNumbers, fileName: `${String(index + 1).padStart(2, '0')}_${safeFileName(part.name)}.pdf` })
      return
    }
    if (hasExplicitAssignments) return
    if (totalPages < usableParts.length) {
      const pageIndex = Math.min(index, totalPages - 1)
      result.push({ part, bytes: new Uint8Array(), pageStart: pageIndex + 1, pageEnd: pageIndex + 1, pageNumbers: [pageIndex + 1], fileName: `${String(index + 1).padStart(2, '0')}_${safeFileName(part.name)}.pdf` })
      return
    }
    const remainingPages = totalPages - cursor
    const remainingParts = usableParts.length - index
    const count = Math.max(1, Math.floor(remainingPages / remainingParts))
    const end = index === usableParts.length - 1 ? totalPages : Math.min(totalPages, cursor + count)
    const indices = Array.from({ length: Math.max(0, end - cursor) }, (_, pageIndex) => cursor + pageIndex)
    if (!indices.length) return
    result.push({ part, bytes: new Uint8Array(), pageStart: cursor + 1, pageEnd: end, pageNumbers: indices.map((pageIndex) => pageIndex + 1), fileName: `${String(index + 1).padStart(2, '0')}_${safeFileName(part.name)}.pdf` })
    cursor = end
  })
  for (const item of result) {
    const output = await PDFDocument.create()
    const copied = await output.copyPages(source, item.pageNumbers.map((pageNumber) => pageNumber - 1))
    copied.forEach((page) => output.addPage(page))
    item.bytes = await output.save({ useObjectStreams: true })
  }
  return result
}

async function analyzePdfCompressionRisks(pdfBytes: Uint8Array): Promise<{ riskPages: CompressionRiskPage[]; searchableTextByPage: Map<number, string> }> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const loadingTask = pdfjs.getDocument({ data: pdfBytes.slice() })
  const source = await loadingTask.promise
  const riskPages: CompressionRiskPage[] = []
  const searchableTextByPage = new Map<number, string>()
  try {
    for (let index = 1; index <= source.numPages; index += 1) {
      const page = await source.getPage(index)
      const textContent = await page.getTextContent()
      const text = textContent.items.map((item) => 'str' in item ? item.str : '').join(' ').trim()
      if (text) searchableTextByPage.set(index, text)
      const fontSizes = textContent.items.flatMap((item) => 'str' in item && item.str.trim().length >= 4 && 'transform' in item && Array.isArray(item.transform)
        ? [Math.hypot(Number(item.transform[2]) || 0, Number(item.transform[3]) || 0)]
        : [])
      const reasons = detectPageRiskReasons(text, fontSizes)
      if (reasons.length) riskPages.push({ pageNumber: index, reasons })
    }
  } finally {
    await loadingTask.destroy()
  }
  return { riskPages, searchableTextByPage }
}

async function rebuildPdfAsImages(pdfBytes: Uint8Array, scale: number, quality: number, riskPageNumbers: Set<number>, searchableTextByPage: Map<number, string>) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const loadingTask = pdfjs.getDocument({ data: pdfBytes.slice() })
  const source = await loadingTask.promise
  const output = await PDFDocument.create()
  const searchFont = await embedSearchFont(output)
  try {
    for (let index = 1; index <= source.numPages; index += 1) {
      const page = await source.getPage(index)
      const protectedPage = riskPageNumbers.has(index)
      const pageScale = protectedPage ? Math.max(scale, 1.7) : scale
      const pageQuality = protectedPage ? Math.max(quality, 0.84) : quality
      const viewport = page.getViewport({ scale: pageScale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) throw new Error('无法创建 PDF 压缩画布。')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvas, canvasContext: context, viewport }).promise
      let searchableText = searchableTextByPage.get(index) ?? ''
      if (!searchableText) {
        const { recognizeImage } = await import('./ocrEngine')
        searchableText = (await recognizeImage(canvas)).text
        if (searchableText) searchableTextByPage.set(index, searchableText)
      }
      const image = await output.embedJpg(await canvasToJpeg(canvas, pageQuality))
      const outputPage = output.addPage([PDF_WIDTH, PDF_HEIGHT])
      outputPage.drawImage(image, { x: 0, y: 0, width: PDF_WIDTH, height: PDF_HEIGHT })
      drawSearchableText(outputPage, searchFont, searchableText)
    }
    return await output.save({ useObjectStreams: true })
  } finally {
    await loadingTask.destroy()
  }
}

function createCompressionResult(candidate: { bytes: Uint8Array; sizeMb: number; quality: number; scale: number; strategy: string }, originalSizeMb: number, minSizeMb: number, maxSizeMb: number, riskPages: CompressionRiskPage[], attempts: CompressionAttemptReport[]): CompressionResult {
  const classification = classifyCompressionResult({ ...candidate, originalSizeMb, minSizeMb, maxSizeMb, riskPages })
  return { ...candidate, originalSizeMb, minSizeMb, maxSizeMb, riskPages, attempts, ...classification }
}

export async function compressPdfToRange(pdfBytes: Uint8Array, maxSizeMb: number, minSizeMb = Math.max(0, maxSizeMb * 0.82), onProgress?: (progress: number, detail: string) => void): Promise<CompressionResult> {
  const originalSize = bytesToMb(pdfBytes)
  if (originalSize <= maxSizeMb) {
    return createCompressionResult({ bytes: pdfBytes, sizeMb: originalSize, quality: 1, scale: 2, strategy: '保留原文件（无需压缩）' }, originalSize, minSizeMb, maxSizeMb, [], [])
  }
  if (hasPdfSignatureMarker(pdfBytes)) {
    throw new Error('检测到 PDF 电子签名。压缩会使签名失效，请使用签章前文件压缩，或在地方工具中重新签章。')
  }
  onProgress?.(0.03, '正在检查印章、证件、扫描页和小字风险')
  const { riskPages, searchableTextByPage } = await analyzePdfCompressionRisks(pdfBytes)
  const riskPageNumbers = new Set(riskPages.map((page) => page.pageNumber))
  const reports: CompressionAttemptReport[] = []
  const candidates: Array<{ bytes: Uint8Array; sizeMb: number; quality: number; scale: number; strategy: string }> = []

  onProgress?.(0.08, '正在尝试无损结构优化')
  const losslessDocument = await PDFDocument.load(pdfBytes)
  const losslessBytes = await losslessDocument.save({ useObjectStreams: true })
  const lossless = { bytes: losslessBytes, sizeMb: bytesToMb(losslessBytes), quality: 1, scale: 2, strategy: '无损结构优化' }
  reports.push({ strategy: lossless.strategy, sizeMb: lossless.sizeMb, quality: lossless.quality, scale: lossless.scale })
  candidates.push(lossless)
  if (lossless.sizeMb >= minSizeMb && lossless.sizeMb <= maxSizeMb) {
    onProgress?.(1, `无损优化已命中 ${minSizeMb}-${maxSizeMb} MB`)
    return createCompressionResult(lossless, originalSize, minSizeMb, maxSizeMb, riskPages, reports)
  }

  const imageAttempts = [
    { scale: 1.85, quality: 0.92, strategy: '高保真图像重建' },
    { scale: 1.7, quality: 0.84, strategy: '高质量图像重建' },
    { scale: 1.58, quality: 0.78, strategy: '均衡图像重建' },
    { scale: 1.45, quality: 0.72, strategy: '标准图像重建' },
    { scale: 1.35, quality: 0.65, strategy: '增强压缩' },
    { scale: 1.25, quality: 0.58, strategy: '增强压缩' },
    { scale: 1.15, quality: 0.5, strategy: '强压缩' },
    { scale: 1.05, quality: 0.44, strategy: '极限压缩' },
    { scale: 0.9, quality: 0.32, strategy: '极限压缩' },
  ]
  for (let index = 0; index < imageAttempts.length; index += 1) {
    const attempt = imageAttempts[index]
    onProgress?.(0.1 + index / imageAttempts.length * 0.86, `第 ${index + 1}/${imageAttempts.length} 轮：${attempt.strategy}`)
    const candidateBytes = await rebuildPdfAsImages(pdfBytes, attempt.scale, attempt.quality, riskPageNumbers, searchableTextByPage)
    const candidate = { bytes: candidateBytes, sizeMb: bytesToMb(candidateBytes), ...attempt }
    const sizeMb = bytesToMb(candidateBytes)
    candidate.sizeMb = sizeMb
    candidates.push(candidate)
    reports.push({ strategy: attempt.strategy, sizeMb, quality: attempt.quality, scale: attempt.scale })
    if (sizeMb >= minSizeMb && sizeMb <= maxSizeMb) {
      onProgress?.(1, `已命中 ${minSizeMb}-${maxSizeMb} MB`)
      return createCompressionResult(candidate, originalSize, minSizeMb, maxSizeMb, riskPages, reports)
    }
    if (sizeMb < minSizeMb) break
  }
  const selected = chooseCompressionCandidate(candidates, minSizeMb, maxSizeMb)
  if (!selected) return createCompressionResult({ bytes: pdfBytes, sizeMb: originalSize, quality: 1, scale: 2, strategy: '保留原文件' }, originalSize, minSizeMb, maxSizeMb, riskPages, reports)
  return createCompressionResult(selected, originalSize, minSizeMb, maxSizeMb, riskPages, reports)
}

async function checksum(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return Array.from(new Uint8Array(hash)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function packageArtifacts(projectName: string, docx: Blob, pdf: Uint8Array, generatedParts: GeneratedPart[], onProgress?: (progress: number, detail: string) => void): Promise<DeliveryArtifacts> {
  const partEntries = await Promise.all(generatedParts.map(async (part) => ({ name: part.fileName, pageRange: part.pageNumbers.join(','), sizeMb: bytesToMb(part.bytes), sha256: await checksum(part.bytes) })))
  const manifest = {
    project: projectName,
    generatedAt: new Date().toISOString(),
    engine: 'BidGen browser-local delivery engine v1',
    master: { docxSizeMb: Math.round(docx.size / 1024 / 1024 * 100) / 100, pdfSizeMb: bytesToMb(pdf), pdfSha256: await checksum(pdf) },
    parts: partEntries,
  }
  const zip = new JSZip()
  zip.file(`${safeFileName(projectName)}_投标文件.docx`, docx)
  zip.file(`${safeFileName(projectName)}_投标文件.pdf`, pdf)
  generatedParts.forEach((part) => zip.file(`PDF切片/${part.fileName}`, part.bytes))
  zip.file('交付清单.json', JSON.stringify(manifest, null, 2))
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } }, (metadata) => onProgress?.(0.82 + metadata.percent / 100 * 0.18, `正在打包 ${Math.round(metadata.percent)}%`))
  return { docx, pdf, parts: generatedParts, manifest, zip: zipBlob }
}

export async function buildDeliveryArtifacts(projectName: string, sections: ExportSection[], parts: DeliveryPart[], onProgress?: (progress: number, detail: string) => void, sourcePdf?: Uint8Array, assemblyPlan?: PdfAssemblyPlan, styleTemplate?: StyleTemplate): Promise<DeliveryArtifacts> {
  onProgress?.(0.08, '正在生成 DOCX')
  const docx = await generateBidDocx(projectName, sections, styleTemplate)
  onProgress?.(0.28, sourcePdf ? '正在读取已有整册 PDF' : '正在生成整册 PDF')
  const basePdf = sourcePdf ?? await generateBidPdf(projectName, sections, styleTemplate)
  const arranged = await arrangePdf(basePdf, assemblyPlan)
  const pdf = arranged.bytes
  onProgress?.(0.55, '正在按交付部件切片')
  const generatedParts = await slicePdfByParts(pdf, parts, assemblyPlan?.assignments, arranged.originalPageOrder)
  onProgress?.(0.82, '正在生成 ZIP 与校验清单')
  return packageArtifacts(projectName, docx, pdf, generatedParts, onProgress)
}

export async function replaceCompressedPart(projectName: string, artifacts: DeliveryArtifacts, partId: number, bytes: Uint8Array) {
  const parts = artifacts.parts.map((part) => part.part.id === partId ? { ...part, bytes } : part)
  return packageArtifacts(projectName, artifacts.docx, artifacts.pdf, parts)
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function bytesToBlob(bytes: Uint8Array, type: string) {
  return new Blob([bytes as BlobPart], { type })
}
