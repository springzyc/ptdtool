import { describe, expect, it } from 'vitest'
import { chooseCompressionCandidate } from './compressionTarget'

describe('chooseCompressionCandidate', () => {
  it('优先选择真实落在指定范围且最接近上限的结果', () => {
    const result = chooseCompressionCandidate([
      { sizeMb: 0.42, token: 'too-small' },
      { sizeMb: 0.91, token: 'best' },
      { sizeMb: 1.12, token: 'too-large' },
      { sizeMb: 0.76, token: 'valid' },
    ], 0.7, 1)
    expect(result?.token).toBe('best')
    expect(result?.withinTarget).toBe(true)
  })

  it('没有命中范围时不会把低于最小值误报为命中', () => {
    const result = chooseCompressionCandidate([
      { sizeMb: 0.25, token: 'small' },
      { sizeMb: 1.2, token: 'large' },
    ], 0.7, 1)
    expect(result?.withinTarget).toBe(false)
    expect(result?.token).toBe('small')
  })
})
