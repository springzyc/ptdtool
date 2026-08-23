import type { Requirement } from './types'

export function findNextRequirementId(requirements: Requirement[], currentId: number) {
  const currentIndex = requirements.findIndex((item) => item.id === currentId)
  if (currentIndex < 0) return null
  const orderedAfterCurrent = [...requirements.slice(currentIndex + 1), ...requirements.slice(0, currentIndex)]
  return orderedAfterCurrent.find((item) => item.id !== currentId && item.status !== '已确认' && item.status !== '不适用')?.id ?? null
}
