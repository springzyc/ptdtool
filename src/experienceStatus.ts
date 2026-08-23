import { estimateTextLength } from './wordContent'

export type BackupStatus = {
  state: 'missing' | 'overdue' | 'recent'
  overdue: boolean
  daysAgo?: number
  label: string
  detail: string
}

export function getBackupStatus(lastBackupAt?: string, now = Date.now(), overdueDays = 7): BackupStatus {
  if (!lastBackupAt) return { state: 'missing', overdue: true, label: '从未备份', detail: '建议现在导出项目 ZIP 备份' }
  const timestamp = new Date(lastBackupAt).getTime()
  if (!Number.isFinite(timestamp)) return { state: 'missing', overdue: true, label: '从未备份', detail: '备份时间无效，请重新导出项目备份' }
  const daysAgo = Math.max(0, Math.floor((now - timestamp) / 86_400_000))
  if (daysAgo >= overdueDays) return { state: 'overdue', overdue: true, daysAgo, label: `${daysAgo} 天未备份`, detail: '项目已有一段时间没有外部备份' }
  return {
    state: 'recent',
    overdue: false,
    daysAgo,
    label: daysAgo === 0 ? '今天已备份' : `${daysAgo} 天前已备份`,
    detail: new Date(timestamp).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
  }
}

export type ChapterProgress = {
  characters: number
  target: number
  percentage: number
  state: 'empty' | 'writing' | 'complete'
}

export function getChapterProgress(html: string | undefined, target = 1200): ChapterProgress {
  const characters = estimateTextLength(html)
  const safeTarget = Math.max(1, target)
  return {
    characters,
    target: safeTarget,
    percentage: Math.min(100, Math.round(characters / safeTarget * 100)),
    state: characters === 0 ? 'empty' : characters >= safeTarget ? 'complete' : 'writing',
  }
}
