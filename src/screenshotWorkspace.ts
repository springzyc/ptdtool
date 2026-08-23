import type { DeliveryPart } from './types'

export type ScreenshotSegment = {
  fileName: string
  y: number
  height: number
}

export type StitchOverlap = {
  afterIndex: number
  pixels: number
  score: number
  skipped: boolean
}

export type StitchedScreenshot = {
  canvas: HTMLCanvasElement
  previewUrl: string
  segments: ScreenshotSegment[]
  overlaps: StitchOverlap[]
  removedPixels: number
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(file)
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`${file.name} 无法读取。`))
    }
    image.src = url
  })
}

type GrayImage = {
  data: Float32Array
  width: number
  height: number
  scale: number
}

function downsampleGray(image: HTMLImageElement, targetWidth: number): GrayImage {
  const scale = targetWidth / image.naturalWidth
  const width = Math.max(24, targetWidth)
  const height = Math.max(8, Math.round(image.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('浏览器无法分析截图重叠。')
  context.drawImage(image, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height).data
  const data = new Float32Array(width * height)
  for (let index = 0, pixel = 0; index < pixels.length; index += 4, pixel += 1) {
    data[pixel] = pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114
  }
  return { data, width, height, scale }
}

function bandMae(previous: GrayImage, previousY: number, next: GrayImage, nextY: number, rows: number) {
  const width = Math.min(previous.width, next.width)
  let total = 0
  let count = 0
  const stride = rows > 40 ? 2 : 1
  for (let row = 0; row < rows; row += stride) {
    const previousOffset = (previousY + row) * previous.width
    const nextOffset = (nextY + row) * next.width
    for (let x = 0; x < width; x += 1) {
      total += Math.abs(previous.data[previousOffset + x] - next.data[nextOffset + x])
      count += 1
    }
  }
  return count ? total / count : 255
}

function findProbeAlignment(previous: GrayImage, next: GrayImage, probeY: number, probeHeight: number) {
  const searchMax = Math.max(probeHeight, Math.floor(next.height * 0.8))
  const coarseStep = Math.max(1, Math.floor(next.height / 240))
  let bestY = -1
  let bestScore = Infinity
  for (let y = 0; y <= searchMax - probeHeight; y += coarseStep) {
    const score = bandMae(previous, probeY, next, y, probeHeight)
    if (score < bestScore) {
      bestScore = score
      bestY = y
    }
  }
  const refineStart = Math.max(0, bestY - coarseStep * 3)
  const refineEnd = Math.min(searchMax - probeHeight, bestY + coarseStep * 3)
  for (let y = refineStart; y <= refineEnd; y += 1) {
    const score = bandMae(previous, probeY, next, y, probeHeight)
    if (score < bestScore) {
      bestScore = score
      bestY = y
    }
  }
  return { y: bestY, score: bestScore, overlap: Math.min(next.height - 4, previous.height - probeY + bestY) }
}

export function estimateScrollOverlap(previous: GrayImage, next: GrayImage) {
  const probeHeight = Math.max(16, Math.min(48, Math.floor(previous.height * 0.14)))
  const probeA = Math.max(0, previous.height - probeHeight - Math.max(4, Math.floor(previous.height * 0.03)))
  const probeB = Math.max(0, previous.height - probeHeight - Math.max(12, Math.floor(previous.height * 0.16)))
  const first = findProbeAlignment(previous, next, probeA, probeHeight)
  const second = findProbeAlignment(previous, next, probeB, probeHeight)
  const agreed = first.y >= 0 && second.y >= 0 && Math.abs((first.y - probeA) - (second.y - probeB)) <= 3
  const chosen = agreed
    ? (first.score <= second.score ? first : second)
    : [first, second].sort((a, b) => a.score - b.score)[0]
  if (chosen.y < 0 || chosen.score > 20) return { overlap: 0, score: chosen.score }
  if (!agreed && chosen.score > 8) return { overlap: 0, score: chosen.score }
  const overlap = chosen.overlap
  if (overlap < Math.max(10, Math.floor(Math.min(previous.height, next.height) * 0.05))) {
    return { overlap: 0, score: chosen.score }
  }
  return { overlap, score: chosen.score }
}

export async function stitchScreenshots(files: File[]): Promise<StitchedScreenshot> {
  if (!files.length) throw new Error('请至少选择一张工具截图。')
  const images = await Promise.all(files.map(loadImage))
  const targetWidth = Math.min(1800, Math.max(...images.map((image) => image.naturalWidth)))
  const heights = images.map((image) => Math.round(image.naturalHeight * targetWidth / image.naturalWidth))
  const analysisWidth = 160
  const grayImages = images.map((image) => downsampleGray(image, analysisWidth))
  const cropTops = [0]
  const overlaps: StitchOverlap[] = []
  for (let index = 1; index < images.length; index += 1) {
    const estimate = estimateScrollOverlap(grayImages[index - 1], grayImages[index])
    const overlapPx = Math.min(heights[index] - 4, Math.round(estimate.overlap / grayImages[index].scale))
    const skipped = overlapPx >= heights[index] - 8
    cropTops.push(skipped ? heights[index] : Math.max(0, overlapPx))
    overlaps.push({ afterIndex: index - 1, pixels: overlapPx, score: estimate.score, skipped })
  }
  const visibleHeights = heights.map((height, index) => Math.max(0, height - cropTops[index]))
  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = Math.max(1, visibleHeights.reduce((sum, height) => sum + height, 0))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('浏览器无法创建截图拼接画布。')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  const segments: ScreenshotSegment[] = []
  let y = 0
  images.forEach((image, index) => {
    const visibleHeight = visibleHeights[index]
    if (visibleHeight <= 0) return
    const sourceHeight = image.naturalHeight * (visibleHeight / heights[index])
    const sourceY = image.naturalHeight * (cropTops[index] / heights[index])
    context.drawImage(image, 0, sourceY, image.naturalWidth, sourceHeight, 0, y, targetWidth, visibleHeight)
    segments.push({ fileName: files[index].name, y, height: visibleHeight })
    y += visibleHeight
  })
  if (!segments.length) {
    context.drawImage(images[0], 0, 0, targetWidth, heights[0])
    segments.push({ fileName: files[0].name, y: 0, height: heights[0] })
  }
  return {
    canvas,
    previewUrl: canvas.toDataURL('image/jpeg', 0.92),
    segments,
    overlaps,
    removedPixels: overlaps.reduce((sum, item) => sum + item.pixels, 0),
  }
}

function normalizedPartName(name: string) {
  return name.replace(/\s+/g, '').replace('技术响应文件', '技术文件').replace('商务响应文件', '商务文件').replace('资格证明材料', '资格证明文件')
}

export function mergeDeliveryRules(parts: DeliveryPart[]) {
  const merged: DeliveryPart[] = []
  parts.forEach((part) => {
    const key = normalizedPartName(part.name)
    const existingIndex = merged.findIndex((item) => normalizedPartName(item.name) === key)
    if (existingIndex < 0) {
      merged.push({ ...part, id: merged.length + 1, conflicts: [] })
      return
    }
    const existing = merged[existingIndex]
    const conflicts = [...(existing.conflicts ?? [])]
    if (existing.required !== part.required) conflicts.push(`必传状态冲突：${existing.required ? '必传' : '选传'} / ${part.required ? '必传' : '选传'}`)
    if (existing.maxSize !== part.maxSize) conflicts.push(`大小限制冲突：${existing.maxSize} MB / ${part.maxSize} MB`)
    if (existing.format !== part.format) conflicts.push(`格式冲突：${existing.format} / ${part.format}`)
    const preferred = (part.confidence ?? 0) > (existing.confidence ?? 0) ? part : existing
    merged[existingIndex] = {
      ...preferred,
      id: existing.id,
      source: [existing.source, part.source].filter(Boolean).join('；'),
      confidence: Math.min(existing.confidence ?? 100, part.confidence ?? 100, conflicts.length ? 78 : 100),
      conflicts: Array.from(new Set(conflicts)),
    }
  })
  return merged
}

export function evidenceSourceFile(part: DeliveryPart, segments: ScreenshotSegment[]) {
  if (!part.evidence) return part.source ?? '截图拼接'
  const centerY = part.evidence.y + part.evidence.height / 2
  return segments.find((segment) => centerY >= segment.y && centerY <= segment.y + segment.height)?.fileName ?? part.evidence.fileName
}
