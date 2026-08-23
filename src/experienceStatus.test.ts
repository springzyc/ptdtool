import { describe, expect, it } from 'vitest'
import { getBackupStatus, getChapterProgress } from './experienceStatus'

describe('getBackupStatus', () => {
  const now = new Date('2026-08-23T12:00:00+08:00').getTime()

  it('从未备份时给出主动提醒', () => {
    expect(getBackupStatus(undefined, now)).toMatchObject({ state: 'missing', overdue: true, label: '从未备份' })
  })

  it('超过七天未备份时标记为超期', () => {
    expect(getBackupStatus('2026-08-14T12:00:00+08:00', now)).toMatchObject({ state: 'overdue', overdue: true, daysAgo: 9 })
  })

  it('近期完成备份时显示安全状态', () => {
    expect(getBackupStatus('2026-08-22T12:00:00+08:00', now)).toMatchObject({ state: 'recent', overdue: false, daysAgo: 1 })
  })
})

describe('getChapterProgress', () => {
  it('按正文字符数返回空白、编写中和达标状态', () => {
    expect(getChapterProgress('', 100)).toMatchObject({ characters: 0, state: 'empty', percentage: 0 })
    expect(getChapterProgress('<p>这是十个字的正文内容</p>', 100)).toMatchObject({ state: 'writing' })
    expect(getChapterProgress(`<p>${'标'.repeat(120)}</p>`, 100)).toMatchObject({ characters: 120, state: 'complete', percentage: 100 })
  })
})
