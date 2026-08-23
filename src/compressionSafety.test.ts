import { describe, expect, it } from 'vitest'
import { classifyCompressionResult, detectPageRiskReasons, hasPdfSignatureMarker } from './compressionSafety'

describe('classifyCompressionResult', () => {
  it('源文件未超过上限时不为凑最小值而破坏文件', () => {
    const result = classifyCompressionResult({
      originalSizeMb: 0.4,
      sizeMb: 0.4,
      minSizeMb: 0.7,
      maxSizeMb: 1,
      quality: 1,
      scale: 1,
      strategy: '保留原文件',
      riskPages: [],
    })
    expect(result.status).toBe('无需压缩')
    expect(result.withinTarget).toBe(true)
  })

  it('清晰度参数充足且没有风险页时标记为安全命中', () => {
    const result = classifyCompressionResult({
      originalSizeMb: 3,
      sizeMb: 0.9,
      minSizeMb: 0.7,
      maxSizeMb: 1,
      quality: 0.84,
      scale: 1.7,
      strategy: '高质量图像重建',
      riskPages: [],
    })
    expect(result.status).toBe('安全命中')
    expect(result.requiresConfirmation).toBe(true)
  })

  it('印章或证件风险页即使体积达标也要求人工复核', () => {
    const result = classifyCompressionResult({
      originalSizeMb: 3,
      sizeMb: 0.88,
      minSizeMb: 0.7,
      maxSizeMb: 1,
      quality: 0.84,
      scale: 1.7,
      strategy: '高质量图像重建',
      riskPages: [{ pageNumber: 2, reasons: ['包含印章或签字关键词'] }],
    })
    expect(result.status).toBe('需复核')
    expect(result.warnings.join('')).toContain('第 2 页')
  })

  it('超过上限或参数过激时不允许作为安全结果', () => {
    expect(classifyCompressionResult({
      originalSizeMb: 4,
      sizeMb: 1.2,
      minSizeMb: 0.7,
      maxSizeMb: 1,
      quality: 0.8,
      scale: 1.6,
      strategy: '图像重建',
      riskPages: [],
    }).status).toBe('无法安全达到')

    expect(classifyCompressionResult({
      originalSizeMb: 4,
      sizeMb: 0.9,
      minSizeMb: 0.7,
      maxSizeMb: 1,
      quality: 0.32,
      scale: 0.9,
      strategy: '极限压缩',
      riskPages: [],
    }).status).toBe('无法安全达到')
  })
})

describe('detectPageRiskReasons', () => {
  it('识别签章证件、小字和无文本扫描页', () => {
    expect(detectPageRiskReasons('法定代表人签章 营业执照', [10, 12])).toContain('包含印章、签字、证件或二维码内容')
    expect(detectPageRiskReasons('技术参数说明', [6.5, 10])).toContain('包含小于 8pt 的细字')
    expect(detectPageRiskReasons('', [])).toContain('扫描页或缺少可验证文本层')
  })
})

describe('hasPdfSignatureMarker', () => {
  it('能够识别位于大文件中部的 PDF 签名对象', () => {
    const prefix = new Uint8Array(1_100_000)
    const marker = new TextEncoder().encode('/Type /Sig /ByteRange [0 20 40 60]')
    const bytes = new Uint8Array(prefix.length + marker.length + 16)
    bytes.set(prefix)
    bytes.set(marker, prefix.length)
    expect(hasPdfSignatureMarker(bytes)).toBe(true)
    expect(hasPdfSignatureMarker(new TextEncoder().encode('%PDF-1.7 plain document'))).toBe(false)
  })
})
