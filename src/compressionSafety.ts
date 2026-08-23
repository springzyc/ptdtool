export type CompressionStatus = '无需压缩' | '安全命中' | '需复核' | '无法安全达到'

export type CompressionRiskPage = {
  pageNumber: number
  reasons: string[]
}

export type CompressionClassificationInput = {
  originalSizeMb: number
  sizeMb: number
  minSizeMb: number
  maxSizeMb: number
  quality: number
  scale: number
  strategy: string
  riskPages: CompressionRiskPage[]
}

export type CompressionClassification = {
  status: CompressionStatus
  withinTarget: boolean
  requiresConfirmation: boolean
  warnings: string[]
}

export function detectPageRiskReasons(text: string, fontSizes: number[]): string[] {
  const reasons: string[] = []
  const normalized = text.replace(/\s+/g, '')
  if (!normalized) reasons.push('扫描页或缺少可验证文本层')
  if (/印章|公章|签章|签字|签名|营业执照|身份证|资质证书|许可证|二维码|条形码/.test(normalized)) {
    reasons.push('包含印章、签字、证件或二维码内容')
  }
  if (fontSizes.some((size) => size > 0 && size < 8)) reasons.push('包含小于 8pt 的细字')
  return reasons
}

export function hasPdfSignatureMarker(bytes: Uint8Array): boolean {
  const decoder = new TextDecoder('latin1')
  const chunkSize = 1024 * 1024
  const overlap = 64
  for (let start = 0; start < bytes.length; start += chunkSize - overlap) {
    const chunk = decoder.decode(bytes.subarray(start, Math.min(bytes.length, start + chunkSize)))
    if (/\/Type\s*\/Sig\b|\/ByteRange\s*\[/.test(chunk)) return true
    if (start + chunkSize >= bytes.length) break
  }
  return false
}

export function classifyCompressionResult(input: CompressionClassificationInput): CompressionClassification {
  if (input.originalSizeMb <= input.maxSizeMb) {
    return {
      status: '无需压缩',
      withinTarget: true,
      requiresConfirmation: false,
      warnings: input.originalSizeMb < input.minSizeMb ? ['源文件已低于上限，无需为凑足最小值而放大文件。'] : [],
    }
  }

  const warnings: string[] = []
  if (input.sizeMb > input.maxSizeMb) warnings.push(`压缩后仍为 ${input.sizeMb} MB，超过 ${input.maxSizeMb} MB 上限。`)
  if (input.sizeMb < input.minSizeMb) warnings.push(`压缩结果低于 ${input.minSizeMb} MB，可能存在过度压缩。`)
  if (input.quality < 0.5 || input.scale < 1.15) warnings.push('为达到体积使用了较激进的图像参数，细字、印章或二维码可能失真。')
  const lossless = /无损/.test(input.strategy)
  if (!lossless) input.riskPages.forEach((page) => warnings.push(`第 ${page.pageNumber} 页：${page.reasons.join('、')}，请按原尺寸复核。`))

  if (input.sizeMb > input.maxSizeMb || input.quality < 0.5 || input.scale < 1.15) {
    return { status: '无法安全达到', withinTarget: false, requiresConfirmation: false, warnings }
  }

  const insideRange = input.sizeMb >= input.minSizeMb && input.sizeMb <= input.maxSizeMb
  if (!insideRange || (!lossless && input.riskPages.length > 0) || input.quality < 0.72 || input.scale < 1.45) {
    return { status: '需复核', withinTarget: insideRange, requiresConfirmation: true, warnings }
  }

  return { status: '安全命中', withinTarget: true, requiresConfirmation: true, warnings }
}
