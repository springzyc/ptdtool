export type TextMatchOffset = { start: number; end: number }

export function findTextMatchOffsets(text: string, query: string, matchCase = false): TextMatchOffset[] {
  if (!query) return []
  const source = matchCase ? text : text.toLocaleLowerCase()
  const target = matchCase ? query : query.toLocaleLowerCase()
  const matches: TextMatchOffset[] = []
  let cursor = 0
  while (cursor <= source.length - target.length) {
    const start = source.indexOf(target, cursor)
    if (start < 0) break
    matches.push({ start, end: start + target.length })
    cursor = start + Math.max(1, target.length)
  }
  return matches
}

type DomPosition = { node: Text; offset: number }

function textNodesIn(root: Node) {
  const nodes: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node) {
    nodes.push(node as Text)
    node = walker.nextNode()
  }
  return nodes
}

function positionAt(nodes: Text[], absoluteOffset: number, boundary: 'start' | 'end' = 'start'): DomPosition | null {
  let cursor = 0
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]
    const length = node.data.length
    const nodeEnd = cursor + length
    if (absoluteOffset < nodeEnd || (absoluteOffset === nodeEnd && (boundary === 'end' || index === nodes.length - 1))) {
      return { node, offset: Math.max(0, absoluteOffset - cursor) }
    }
    cursor += length
  }
  const last = nodes[nodes.length - 1]
  return last ? { node: last, offset: last.data.length } : null
}

export function replaceAllRichText(html: string, query: string, replacement: string, matchCase = false) {
  if (!query) return { html, count: 0 }
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const nodes = textNodesIn(parsed.body)
  const matches = findTextMatchOffsets(nodes.map((node) => node.data).join(''), query, matchCase)
  const ranges = matches.map((match) => ({
    start: positionAt(nodes, match.start, 'start'),
    end: positionAt(nodes, match.end, 'end'),
  }))
  ranges.reverse().forEach(({ start, end }) => {
    if (!start || !end || !start.node.isConnected || !end.node.isConnected) return
    const range = parsed.createRange()
    range.setStart(start.node, Math.min(start.offset, start.node.data.length))
    range.setEnd(end.node, Math.min(end.offset, end.node.data.length))
    range.deleteContents()
    range.insertNode(parsed.createTextNode(replacement))
  })
  return { html: parsed.body.innerHTML, count: matches.length }
}

export function textNodesWithOffsets(root: Node) {
  const nodes = textNodesIn(root)
  return {
    text: nodes.map((node) => node.data).join(''),
    positionAt: (offset: number, boundary: 'start' | 'end' = 'start') => positionAt(nodes, offset, boundary),
  }
}
