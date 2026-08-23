import { degrees, PDFDocument } from 'pdf-lib'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type PdfPageState = {
  id: string
  originalIndex: number
  rotation: 0 | 90 | 180 | 270
  deleted: boolean
  thumbnail: string
  textPreview: string
  searchable: boolean
  blank: boolean
}

export type PdfAssemblyPlan = {
  pages: Array<Pick<PdfPageState, 'originalIndex' | 'rotation' | 'deleted'>>
  assignments: Record<number, number[]>
}

export async function inspectPdfPages(pdfBytes: Uint8Array, onProgress?: (progress: number, detail: string) => void, signal?: AbortSignal): Promise<PdfPageState[]> {
  if (pdfBytes.byteLength > 250 * 1024 * 1024) throw new Error('PDF 超过浏览器页面工作区安全上限 250 MB，请先拆分或压缩。')
  if (signal?.aborted) throw new DOMException('任务已取消', 'AbortError')
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
  const source = await pdfjs.getDocument({ data: pdfBytes.slice() }).promise
  if (source.numPages > 1500) throw new Error(`PDF 有 ${source.numPages} 页，超过页面工作区上限 1500 页，请拆分后处理。`)
  const pages: PdfPageState[] = []
  for (let index = 1; index <= source.numPages; index += 1) {
    if (signal?.aborted) throw new DOMException('任务已取消', 'AbortError')
    onProgress?.((index - 1) / source.numPages, `正在生成第 ${index}/${source.numPages} 页缩略图`)
    const page = await source.getPage(index)
    const content = await page.getTextContent()
    const text = content.items.map((item) => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ').trim()
    const viewport = page.getViewport({ scale: 0.34 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('无法创建 PDF 缩略图画布。')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: context, viewport }).promise
    if (signal?.aborted) throw new DOMException('任务已取消', 'AbortError')
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let sampled = 0
    let nonWhite = 0
    const step = Math.max(4, Math.floor(Math.min(canvas.width, canvas.height) / 90))
    for (let y = 0; y < canvas.height; y += step) {
      for (let x = 0; x < canvas.width; x += step) {
        const offset = (y * canvas.width + x) * 4
        sampled += 1
        if (pixels[offset] < 242 || pixels[offset + 1] < 242 || pixels[offset + 2] < 242) nonWhite += 1
      }
    }
    const blank = text.length === 0 && nonWhite / Math.max(1, sampled) < 0.0015
    pages.push({
      id: `pdf-page-${index}-${crypto.randomUUID()}`,
      originalIndex: index - 1,
      rotation: 0,
      deleted: false,
      thumbnail: canvas.toDataURL('image/jpeg', 0.74),
      textPreview: text.slice(0, 80),
      searchable: text.length > 0,
      blank,
    })
  }
  onProgress?.(1, 'PDF 页面工作区已就绪')
  return pages
}

export async function arrangePdf(pdfBytes: Uint8Array, plan?: PdfAssemblyPlan) {
  if (!plan?.pages.length) return { bytes: pdfBytes, originalPageOrder: Array.from({ length: (await PDFDocument.load(pdfBytes)).getPageCount() }, (_, index) => index) }
  const source = await PDFDocument.load(pdfBytes)
  const activePages = plan.pages.filter((page) => !page.deleted && page.originalIndex >= 0 && page.originalIndex < source.getPageCount())
  if (!activePages.length) throw new Error('至少需要保留一个 PDF 页面。')
  const output = await PDFDocument.create()
  const copied = await output.copyPages(source, activePages.map((page) => page.originalIndex))
  copied.forEach((page, index) => {
    const originalAngle = page.getRotation().angle
    page.setRotation(degrees((originalAngle + activePages[index].rotation) % 360))
    output.addPage(page)
  })
  output.setTitle(source.getTitle() ?? 'BidGen 投标文件')
  output.setProducer('BidGen PDF workspace')
  return { bytes: await output.save({ useObjectStreams: true }), originalPageOrder: activePages.map((page) => page.originalIndex) }
}
