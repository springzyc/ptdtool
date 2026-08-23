// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { parseRichBlocks } from './richDocument'

describe('parseRichBlocks', () => {
  it('保留加粗、列表、表格和图片结构', () => {
    const blocks = parseRichBlocks('<p>普通<strong>重点</strong></p><ul><li>第一项</li></ul><table><tr><th>名称</th><th>数量</th></tr><tr><td>项目</td><td>2</td></tr></table><p><img src="data:image/png;base64,AA==" alt="证书"></p>')
    expect(blocks[0]).toMatchObject({ type: 'paragraph', runs: [{ text: '普通' }, { text: '重点', bold: true }] })
    expect(blocks[1]).toMatchObject({ type: 'paragraph', list: 'bullet' })
    expect(blocks[2]).toMatchObject({ type: 'table' })
    if (blocks[2].type !== 'table') throw new Error('第三个块应为表格')
    expect(blocks[2].rows[0]).toEqual([
      { text: '名称', header: true, colSpan: 1, rowSpan: 1 },
      { text: '数量', header: true, colSpan: 1, rowSpan: 1 },
    ])
    expect(blocks[3]).toMatchObject({ type: 'image', alt: '证书' })
  })

  it('保留有序列表的实际序号', () => {
    const blocks = parseRichBlocks('<ol><li>第一步</li><li>第二步</li></ol>')
    expect(blocks).toMatchObject([
      { type: 'paragraph', list: 'number', listIndex: 1 },
      { type: 'paragraph', list: 'number', listIndex: 2 },
    ])
  })

  it('保留章内标题层级供 DOCX 导出使用', () => {
    const blocks = parseRichBlocks('<h2>服务方案</h2><h3>响应流程</h3><p>正文</p>')
    expect(blocks).toMatchObject([
      { type: 'paragraph', heading: 2, runs: [{ text: '服务方案' }] },
      { type: 'paragraph', heading: 3, runs: [{ text: '响应流程' }] },
      { type: 'paragraph', runs: [{ text: '正文' }] },
    ])
  })
})
