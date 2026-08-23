import type { DeliveryWorkspace } from './types'

export function emptyDeliveryWorkspace(): DeliveryWorkspace {
  return { configMode: 'screenshot', assignments: {}, pagePlan: [], screenshotAnalysis: 'none' }
}

export function normalizeDeliveryWorkspace(value?: DeliveryWorkspace | null): DeliveryWorkspace {
  const rotations = new Set([0, 90, 180, 270])
  const pagePlan = Array.isArray(value?.pagePlan)
    ? value.pagePlan
      .filter((page) => page && Number.isInteger(page.originalIndex) && page.originalIndex >= 0)
      .map((page) => ({
        originalIndex: page.originalIndex,
        rotation: rotations.has(page.rotation) ? page.rotation : 0 as const,
        deleted: Boolean(page.deleted),
      }))
    : []
  const assignments: Record<number, number[]> = {}
  if (value?.assignments && typeof value.assignments === 'object') {
    Object.entries(value.assignments).forEach(([key, pages]) => {
      const id = Number(key)
      if (!Number.isInteger(id) || !Array.isArray(pages)) return
      assignments[id] = pages.filter((item) => Number.isInteger(item) && item >= 0)
    })
  }
  return {
    configMode: value?.configMode === 'manual' ? 'manual' : 'screenshot',
    assignments,
    pagePlan,
    sourcePdfName: value?.sourcePdfName?.trim() || undefined,
    screenshotAnalysis: ['running', 'success', 'failed', 'no-rules'].includes(value?.screenshotAnalysis ?? '') ? value?.screenshotAnalysis : 'none',
    screenshotAnalyzedAt: value?.screenshotAnalyzedAt,
  }
}

export function applySavedPagePlan<T extends { originalIndex: number; rotation: 0 | 90 | 180 | 270; deleted: boolean }>(pages: T[], plan: DeliveryWorkspace['pagePlan']) {
  if (!plan.length) return pages
  const byOriginal = new Map(pages.map((page) => [page.originalIndex, page]))
  const used = new Set<number>()
  const ordered: T[] = []
  plan.forEach((item) => {
    const page = byOriginal.get(item.originalIndex)
    if (!page) return
    used.add(item.originalIndex)
    ordered.push({ ...page, rotation: item.rotation, deleted: item.deleted })
  })
  pages.forEach((page) => {
    if (!used.has(page.originalIndex)) ordered.push(page)
  })
  return ordered
}
