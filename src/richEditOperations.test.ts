// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { findTextMatchOffsets, replaceAllRichText } from './richEditOperations'

describe('rich editor find and replace', () => {
  it('finds all occurrences case-insensitively by default', () => {
    expect(findTextMatchOffsets('BidGen bidgen BIDGEN', 'bidgen')).toEqual([
      { start: 0, end: 6 },
      { start: 7, end: 13 },
      { start: 14, end: 20 },
    ])
  })

  it('replaces matches while preserving rich document structures', () => {
    const result = replaceAllRichText(
      '<p>旧项目<strong>旧项目</strong></p><table><tr><td>旧项目</td></tr></table><img src="data:image/png;base64,AA" alt="图">',
      '旧项目',
      '新项目',
    )
    expect(result.count).toBe(3)
    expect(result.html).toContain('<strong>新项目</strong>')
    expect(result.html).toContain('<td>新项目</td>')
    expect(result.html).toContain('<img')
    expect(result.html).not.toContain('旧项目')
  })

  it('can replace a match spanning formatted text nodes', () => {
    const result = replaceAllRichText('<p>城市<strong>数据</strong>中台</p>', '城市数据中台', '智慧平台')
    expect(result.count).toBe(1)
    const document = new DOMParser().parseFromString(result.html, 'text/html')
    expect(document.body.textContent).toBe('智慧平台')
  })
})
