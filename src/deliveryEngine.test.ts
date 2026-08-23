// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { generateBidDocx } from './deliveryEngine'

describe('generateBidDocx', () => {
  it('导出的 DOCX 保留正文表格和加粗文本', async () => {
    const blob = await generateBidDocx('导出保真测试', [{
      title: '技术方案',
      body: '<p>普通<strong>重点</strong></p><table><tr><th>名称</th><th>数量</th></tr><tr><td>服务</td><td>2</td></tr></table>',
      level: 1,
    }])
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const xml = await zip.file('word/document.xml')!.async('text')
    expect(xml).toContain('<w:tbl>')
    expect(xml).toContain('<w:b/>')
    expect(xml).toContain('重点')
  })

  it('导出的 DOCX 保留章内小标题层级', async () => {
    const blob = await generateBidDocx('章内标题测试', [{
      title: '技术方案',
      body: '<h2>服务理解</h2><p>正文内容</p><h3>实施范围</h3>',
      level: 1,
    }])
    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    const xml = await zip.file('word/document.xml')!.async('text')
    expect(xml).toContain('<w:pStyle w:val="Heading2"/>')
    expect(xml).toContain('<w:pStyle w:val="Heading3"/>')
    expect(xml).toContain('服务理解')
    expect(xml).toContain('实施范围')
  })
})
