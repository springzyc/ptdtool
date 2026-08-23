import { draftToHtml } from './wordContent'

export type RichRun = {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
}

export type RichBlock =
  | { type: 'paragraph'; runs: RichRun[]; list?: 'bullet' | 'number'; listIndex?: number; quote?: boolean; heading?: 2 | 3 | 4 }
  | { type: 'table'; rows: Array<Array<{ text: string; header: boolean; colSpan: number; rowSpan: number }>> }
  | { type: 'image'; src: string; alt: string }

function inlineRuns(element: Element, inherited: Omit<RichRun, 'text'> = {}): RichRun[] {
  const runs: RichRun[] = []
  Array.from(element.childNodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent) runs.push({ text: node.textContent, ...inherited })
      return
    }
    if (!(node instanceof Element)) return
    if (node.tagName === 'BR') {
      runs.push({ text: '\n', ...inherited })
      return
    }
    if (node.tagName === 'IMG') return
    const style = {
      ...inherited,
      bold: inherited.bold || node.matches('strong,b'),
      italic: inherited.italic || node.matches('em,i'),
      underline: inherited.underline || node.matches('u'),
    }
    runs.push(...inlineRuns(node, style))
  })
  return runs.filter((run) => run.text)
}

function imagesIn(element: Element) {
  return Array.from(element.querySelectorAll('img')).map((image) => ({
    type: 'image' as const,
    src: image.getAttribute('src') ?? '',
    alt: image.getAttribute('alt') ?? '文档图片',
  })).filter((image) => image.src)
}

export function parseRichBlocks(value?: string): RichBlock[] {
  const html = draftToHtml(value)
  if (!html) return []
  const document = new DOMParser().parseFromString(html, 'text/html')
  const blocks: RichBlock[] = []
  Array.from(document.body.children).forEach((element) => {
    if (element.tagName === 'TABLE') {
      const rows = Array.from(element.querySelectorAll(':scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr, :scope > tr')).map((row) => (
        Array.from(row.children).filter((cell) => /^(TH|TD)$/.test(cell.tagName)).map((cell) => ({
          text: (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
          header: cell.tagName === 'TH',
          colSpan: Math.max(1, Number(cell.getAttribute('colspan') ?? 1)),
          rowSpan: Math.max(1, Number(cell.getAttribute('rowspan') ?? 1)),
        }))
      )).filter((row) => row.length)
      if (rows.length) blocks.push({ type: 'table', rows })
      return
    }
    if (element.matches('ul,ol')) {
      Array.from(element.children).filter((child) => child.tagName === 'LI').forEach((item, index) => {
        blocks.push({ type: 'paragraph', runs: inlineRuns(item), list: element.tagName === 'OL' ? 'number' : 'bullet', listIndex: index + 1 })
        blocks.push(...imagesIn(item))
      })
      return
    }
    const runs = inlineRuns(element)
    const heading = /^H[234]$/.test(element.tagName) ? Number(element.tagName.slice(1)) as 2 | 3 | 4 : undefined
    if (runs.some((run) => run.text.trim())) blocks.push({ type: 'paragraph', runs, quote: element.tagName === 'BLOCKQUOTE', heading })
    blocks.push(...imagesIn(element))
  })
  return blocks
}

export function richBlockPlainText(block: RichBlock) {
  if (block.type === 'image') return block.alt
  if (block.type === 'table') return block.rows.map((row) => row.map((cell) => cell.text).join(' / ')).join('\n')
  return block.runs.map((run) => run.text).join('')
}
