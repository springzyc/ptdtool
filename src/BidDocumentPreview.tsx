import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Pencil } from 'lucide-react'
import type { BidSection } from './types'
import { isTocSection } from './documentOutline'
import { headingRole, normalizeStyleTemplate, styleTemplateToCssVars, type StyleTemplate } from './styleTemplate'
import { draftHasContent, draftToHtml, estimateTextLength } from './wordContent'

type BidDocumentPreviewProps = {
  projectName: string
  outline: BidSection[]
  drafts: Record<string, string>
  activeSectionId: string
  onSelectSection: (sectionId: string) => void
  onEditSection: (sectionId: string) => void
  styleTemplate?: StyleTemplate
}

export function BidDocumentPreview({ projectName, outline, drafts, activeSectionId, onSelectSection, onEditSection, styleTemplate }: BidDocumentPreviewProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const bodySections = outline.filter((section) => !isTocSection(section))
  const filled = bodySections.filter((section) => draftHasContent(drafts[section.id])).length
  const chars = useMemo(
    () => outline.reduce((sum, section) => sum + estimateTextLength(drafts[section.id]), 0),
    [outline, drafts],
  )

  useEffect(() => {
    const scroller = scrollerRef.current
    const target = scroller?.querySelector<HTMLElement>(`[data-preview-section="${activeSectionId}"]`)
    if (!scroller || !target) return
    const top = target.offsetTop - 36
    scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }, [activeSectionId])

  return (
    <div className="bid-preview is-full">
      <div className="bid-preview-meta">
        <span>整本阅读 · 只加载可见章节</span>
        <strong>{filled}/{bodySections.length} 章已写{chars ? ` · ${chars >= 10000 ? `约 ${(chars / 10000).toFixed(1)} 万字` : chars >= 1000 ? `约 ${Math.round(chars / 1000)} 千字` : `${chars} 字`}` : ''}</strong>
      </div>
      <div className="bid-preview-scroll" ref={scrollerRef}>
        <article className="bid-preview-paper styled-doc" style={styleTemplateToCssVars(normalizeStyleTemplate(styleTemplate))} aria-label="当前标书全文预览">
          <header className="bid-preview-cover">
            <em>投标文件</em>
            <h2>{projectName}</h2>
            <small>点目录或章节可跳转；点“编写此章”回到编辑</small>
          </header>
          {outline.map((section) => (
            isTocSection(section)
              ? (
                <section key={section.id} data-preview-section={section.id} className={`bid-preview-toc ${section.id === activeSectionId ? 'is-current' : ''}`}>
                  <p className="toc-kicker">投标文件</p>
                  <h1>目 录</h1>
                  {bodySections.map((item) => (
                    <button key={item.id} className={`toc-row level-${item.level}`} onClick={() => onSelectSection(item.id)}>
                      <span>{item.number ? `${item.number}  ${item.title}` : item.title}</span>
                      <i />
                    </button>
                  ))}
                </section>
              )
              : (
                <PreviewSection
                  key={section.id}
                  section={section}
                  raw={drafts[section.id] ?? ''}
                  current={section.id === activeSectionId}
                  headingClass={`heading-${headingRole(section.level)}`}
                  scrollerRef={scrollerRef}
                  onSelect={() => onSelectSection(section.id)}
                  onEdit={() => onEditSection(section.id)}
                />
              )
          ))}
        </article>
      </div>
    </div>
  )
}

function PreviewSection({
  section,
  raw,
  current,
  headingClass,
  scrollerRef,
  onSelect,
  onEdit,
}: {
  section: BidSection
  raw: string
  current: boolean
  headingClass: string
  scrollerRef: RefObject<HTMLDivElement | null>
  onSelect: () => void
  onEdit: () => void
}) {
  const ref = useRef<HTMLElement>(null)
  const empty = !draftHasContent(raw)
  const [visible, setVisible] = useState(current)
  const estimated = Math.min(860, Math.max(88, Math.round(estimateTextLength(raw) / 16) * 24))

  useEffect(() => {
    if (current) setVisible(true)
  }, [current])

  useEffect(() => {
    const root = scrollerRef.current
    const node = ref.current
    if (!root || !node || empty) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true)
    }, { root, rootMargin: '1400px 0px', threshold: 0.01 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [empty, scrollerRef])

  return (
    <section
      ref={ref}
      data-preview-section={section.id}
      className={`bid-preview-section level-${section.level} ${current ? 'is-current' : ''} ${empty ? 'is-empty' : ''}`}
      style={!visible && !empty ? { minHeight: estimated } : undefined}
    >
      <div className="bid-preview-heading">
        <button type="button" className={headingClass} onClick={onSelect}>
          <span>{section.number}</span>
          <strong>{section.title}</strong>
        </button>
        {current && (
          <button type="button" className="preview-edit" onClick={onEdit}>
            <Pencil size={13} />编写此章
          </button>
        )}
      </div>
      {empty
        ? <p className="bid-preview-placeholder">待补充</p>
        : visible
          ? <div className="rich-doc" dangerouslySetInnerHTML={{ __html: draftToHtml(raw) }} />
          : <p className="bid-preview-deferred">本章较长，滑到附近后加载全文，避免一次渲染整本。</p>}
    </section>
  )
}
