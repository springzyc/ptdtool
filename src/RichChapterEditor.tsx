import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { findTextMatchOffsets, replaceAllRichText, textNodesWithOffsets } from './richEditOperations'
import { isWordClipboard, sanitizeWordHtml } from './wordContent'

type RichChapterEditorProps = {
  value: string
  disabled?: boolean
  ariaLabel: string
  onChange: (html: string) => void
  onStructuredPaste?: (html: string) => boolean
}

export type RichChapterEditorHandle = {
  applyCommand: (command: string, value?: string) => void
  insertTable: (rows: number, columns: number) => void
  insertImage: (src: string, alt: string) => void
  countMatches: (query: string) => EditorFindResult
  find: (query: string, direction?: 'next' | 'previous') => EditorFindResult
  replaceCurrent: (query: string, replacement: string) => EditorFindResult
  replaceAll: (query: string, replacement: string) => EditorFindResult & { replaced: number }
  focus: () => void
}

export type EditorFindResult = { count: number; current: number }

export const RichChapterEditor = forwardRef<RichChapterEditorHandle, RichChapterEditorProps>(function RichChapterEditor({ value, disabled, ariaLabel, onChange, onStructuredPaste }, forwardedRef) {
  const ref = useRef<HTMLDivElement>(null)
  const lastEmitted = useRef(value)
  const savedRange = useRef<Range | null>(null)
  const activeFind = useRef({ query: '', index: -1 })

  useEffect(() => {
    const editor = ref.current
    if (!editor) return
    if (value === lastEmitted.current && editor.innerHTML === value) return
    if (document.activeElement === editor && value === lastEmitted.current) return
    const safeValue = sanitizeWordHtml(value || '')
    editor.innerHTML = safeValue
    lastEmitted.current = safeValue
  }, [value])

  const emit = (html: string) => {
    const next = sanitizeWordHtml(html)
    lastEmitted.current = next
    onChange(next)
  }

  const rememberSelection = () => {
    const editor = ref.current
    const selection = window.getSelection()
    if (!editor || !selection?.rangeCount || !editor.contains(selection.anchorNode)) return
    savedRange.current = selection.getRangeAt(0).cloneRange()
  }

  const restoreSelection = () => {
    const editor = ref.current
    if (!editor) return
    editor.focus()
    const selection = window.getSelection()
    if (!selection) return
    let range = savedRange.current
    if (!range || !editor.contains(range.commonAncestorContainer)) {
      range = document.createRange()
      range.selectNodeContents(editor)
      range.collapse(false)
    }
    selection.removeAllRanges()
    selection.addRange(range)
  }

  const selectMatch = (query: string, index: number): EditorFindResult => {
    const editor = ref.current
    if (!editor || !query) return { count: 0, current: 0 }
    const indexer = textNodesWithOffsets(editor)
    const matches = findTextMatchOffsets(indexer.text, query)
    if (!matches.length) {
      activeFind.current = { query, index: -1 }
      return { count: 0, current: 0 }
    }
    const normalizedIndex = ((index % matches.length) + matches.length) % matches.length
    const match = matches[normalizedIndex]
    const start = indexer.positionAt(match.start, 'start')
    const end = indexer.positionAt(match.end, 'end')
    if (!start || !end) return { count: matches.length, current: 0 }
    const range = document.createRange()
    range.setStart(start.node, start.offset)
    range.setEnd(end.node, end.offset)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    savedRange.current = range.cloneRange()
    activeFind.current = { query, index: normalizedIndex }
    start.node.parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    return { count: matches.length, current: normalizedIndex + 1 }
  }

  const insertContent = (html: string) => {
    if (disabled || !ref.current) return
    restoreSelection()
    insertHtmlAtCursor(ref.current, sanitizeWordHtml(html))
    rememberSelection()
    emit(ref.current.innerHTML)
  }

  useImperativeHandle(forwardedRef, () => ({
    applyCommand: (command, commandValue) => {
      if (disabled || !ref.current) return
      restoreSelection()
      document.execCommand(command, false, commandValue)
      rememberSelection()
      emit(ref.current.innerHTML)
    },
    insertTable: (rows, columns) => {
      const safeRows = Math.min(12, Math.max(2, Math.round(rows)))
      const safeColumns = Math.min(8, Math.max(2, Math.round(columns)))
      const header = `<thead><tr>${Array.from({ length: safeColumns }, (_, index) => `<th>列 ${index + 1}</th>`).join('')}</tr></thead>`
      const body = `<tbody>${Array.from({ length: safeRows - 1 }, () => `<tr>${Array.from({ length: safeColumns }, () => '<td>&nbsp;</td>').join('')}</tr>`).join('')}</tbody>`
      insertContent(`<table>${header}${body}</table>`)
    },
    insertImage: (src, alt) => insertContent(`<img src="${escapeHtml(src)}" alt="${escapeHtml(alt || '正文图片')}">`),
    countMatches: (query) => {
      const matches = findTextMatchOffsets(ref.current?.textContent ?? '', query)
      const current = activeFind.current.query === query && activeFind.current.index >= 0 ? activeFind.current.index + 1 : 0
      return { count: matches.length, current: Math.min(current, matches.length) }
    },
    find: (query, direction = 'next') => {
      const sameQuery = activeFind.current.query === query
      const start = sameQuery ? activeFind.current.index : direction === 'previous' ? 0 : -1
      return selectMatch(query, start + (direction === 'previous' ? -1 : 1))
    },
    replaceCurrent: (query, replacement) => {
      if (!query || !ref.current) return { count: 0, current: 0 }
      if (activeFind.current.query !== query || activeFind.current.index < 0) selectMatch(query, 0)
      if (activeFind.current.index < 0) return { count: 0, current: 0 }
      const nextIndex = activeFind.current.index
      restoreSelection()
      document.execCommand('insertText', false, replacement)
      emit(ref.current.innerHTML)
      activeFind.current = { query: '', index: -1 }
      return selectMatch(query, nextIndex)
    },
    replaceAll: (query, replacement) => {
      if (!query || !ref.current) return { count: 0, current: 0, replaced: 0 }
      const result = replaceAllRichText(ref.current.innerHTML, query, replacement)
      const next = sanitizeWordHtml(result.html)
      ref.current.innerHTML = next
      activeFind.current = { query: '', index: -1 }
      savedRange.current = null
      emit(next)
      return { count: findTextMatchOffsets(ref.current.textContent ?? '', query).length, current: 0, replaced: result.count }
    },
    focus: () => ref.current?.focus(),
  }))

  return (
    <div
      ref={ref}
      className="chapter-editor"
      role="textbox"
      aria-multiline="true"
      aria-label={ariaLabel}
      contentEditable={!disabled}
      suppressContentEditableWarning
      data-placeholder="从 Word / WPS 粘贴，或直接在这里写。标题、表格和加粗会保留。"
      onInput={() => {
        rememberSelection()
        if (ref.current) emit(ref.current.innerHTML)
      }}
      onBlur={rememberSelection}
      onKeyUp={rememberSelection}
      onMouseUp={rememberSelection}
      onPaste={(event) => {
        const html = event.clipboardData.getData('text/html')
        const text = event.clipboardData.getData('text/plain')
        if (!html && !text) return
        event.preventDefault()
        if (html && (isWordClipboard(html) || /<h[1-4][\s>]|<table[\s>]/i.test(html))) {
          if (onStructuredPaste?.(html)) return
        }
        const incoming = html ? sanitizeWordHtml(html) : sanitizeWordHtml(`<p>${escapeHtml(text).replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>')}</p>`)
        insertHtmlAtCursor(ref.current, incoming || escapeHtml(text))
        rememberSelection()
        if (ref.current) emit(ref.current.innerHTML)
      }}
    />
  )
})

function insertHtmlAtCursor(editor: HTMLDivElement | null, html: string) {
  if (!editor || !html) return
  const selection = window.getSelection()
  const canInsert = Boolean(selection && selection.rangeCount && editor.contains(selection.anchorNode))
  if (!canInsert) {
    editor.insertAdjacentHTML('beforeend', html)
    return
  }
  const range = selection!.getRangeAt(0)
  range.deleteContents()
  const holder = document.createElement('div')
  holder.innerHTML = html
  const fragment = document.createDocumentFragment()
  while (holder.firstChild) fragment.appendChild(holder.firstChild)
  range.insertNode(fragment)
  range.collapse(false)
  selection!.removeAllRanges()
  selection!.addRange(range)
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
