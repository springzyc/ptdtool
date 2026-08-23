import { createWorker, type Worker } from 'tesseract.js'

export type OcrProgress = {
  status: string
  progress: number
}

export type OcrRegion = {
  text: string
  confidence: number
  bbox: { x0: number; y0: number; x1: number; y1: number }
}

let workerPromise: Promise<Worker> | null = null
let activeProgress: ((progress: OcrProgress) => void) | undefined

export async function cancelOcr() {
  const active = workerPromise
  workerPromise = null
  activeProgress = undefined
  if (active) {
    try {
      await (await active).terminate()
    } catch {
      // Worker may already have stopped after cancellation.
    }
  }
}

export function normalizeOcrText(text: string) {
  return text
    .replace(/\r/g, '')
    .replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '')
    .replace(/[ \t]+([，。；：！？、])/g, '$1')
    .replace(/([（【])\s+/g, '$1')
    .replace(/\s+([）】])/g, '$1')
    .trim()
}

function getWorker() {
  if (!workerPromise) {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '')
    workerPromise = createWorker('chi_sim', 1, {
      workerPath: `${base}/ocr/worker.min.js`,
      corePath: `${base}/ocr/core`,
      langPath: `${base}/ocr/lang`,
      gzip: true,
      logger: (message) => activeProgress?.({
        status: message.status,
        progress: typeof message.progress === 'number' ? message.progress : 0,
      }),
    })
  }
  return workerPromise
}

export async function recognizeImage(source: File | Blob | HTMLCanvasElement, onProgress?: (progress: OcrProgress) => void) {
  activeProgress = onProgress
  try {
    const worker = await getWorker()
    const result = await worker.recognize(source, {}, { blocks: true })
    const normalizedText = normalizeOcrText(result.data.text)
    const regions: OcrRegion[] = (result.data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines.map((line) => ({
      text: normalizeOcrText(line.text),
      confidence: Math.round(line.confidence),
      bbox: line.bbox,
    })))).filter((region) => region.text)
    return {
      text: normalizedText,
      confidence: Math.round(result.data.confidence),
      regions,
    }
  } finally {
    activeProgress = undefined
  }
}
