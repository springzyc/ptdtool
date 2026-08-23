export type CompressionCandidate = {
  sizeMb: number
}

export function chooseCompressionCandidate<T extends CompressionCandidate>(candidates: T[], minSizeMb: number, maxSizeMb: number): (T & { withinTarget: boolean }) | null {
  if (!candidates.length) return null
  const min = Math.max(0, Math.min(minSizeMb, maxSizeMb))
  const max = Math.max(min, maxSizeMb)
  const inside = candidates
    .filter((candidate) => candidate.sizeMb >= min && candidate.sizeMb <= max)
    .sort((left, right) => right.sizeMb - left.sizeMb)[0]
  if (inside) return { ...inside, withinTarget: true }
  const below = candidates
    .filter((candidate) => candidate.sizeMb <= max)
    .sort((left, right) => right.sizeMb - left.sizeMb)[0]
  if (below) return { ...below, withinTarget: false }
  const smallest = [...candidates].sort((left, right) => left.sizeMb - right.sizeMb)[0]
  return { ...smallest, withinTarget: false }
}
