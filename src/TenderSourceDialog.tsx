import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, FileSearch, LoaderCircle, X } from 'lucide-react'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { loadProjectFile } from './projectFiles'
import type { ProjectFileMeta, Requirement } from './types'

type Props = {
  projectId: string
  source?: ProjectFileMeta
  requirement: Requirement
  close: () => void
}

function pageNumberFromSource(value: string) {
  const match = value.match(/第\s*(\d+)\s*页/)
  return Math.max(1, Number(match?.[1] ?? 1))
}

export function TenderSourceDialog({ projectId, source, requirement, close }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'unsupported' | 'missing' | 'error'>('loading')
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [detail, setDetail] = useState('正在读取项目中的原始招标文件')
  const requestedPage = pageNumberFromSource(requirement.source)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  useEffect(() => {
    let disposed = false
    let objectUrl: string | null = null
    const render = async () => {
      if (!source) {
        setStatus('missing')
        setDetail('这个项目没有保存原始招标文件，请重新导入一次。')
        return
      }
      try {
        const file = await loadProjectFile(projectId, source)
        if (!file || disposed) {
          setStatus('missing')
          setDetail('原文件记录存在，但文件内容无法读取，请重新导入。')
          return
        }
        if (file.type.startsWith('image/')) {
          objectUrl = URL.createObjectURL(file)
          setImageUrl(objectUrl)
          setDetail(`${file.name} · 图片原件`)
          setStatus('ready')
          return
        }
        if (!file.name.toLowerCase().endsWith('.pdf')) {
          setDetail(`${file.name} 已保存在项目中；${requirement.source}来自结构化文本，当前格式暂不支持页面渲染。`)
          setStatus('unsupported')
          return
        }
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
        const pageNumber = Math.min(requestedPage, pdf.numPages)
        const page = await pdf.getPage(pageNumber)
        const viewport = page.getViewport({ scale: 1.35 })
        const canvas = canvasRef.current
        if (!canvas || disposed) return
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const context = canvas.getContext('2d', { alpha: false })
        if (!context) throw new Error('无法创建原文预览画布。')
        context.fillStyle = '#fff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        await page.render({ canvas, canvasContext: context, viewport }).promise
        setDetail(`${file.name} · 第 ${pageNumber}/${pdf.numPages} 页`)
        setStatus('ready')
      } catch (error) {
        if (disposed) return
        setStatus('error')
        setDetail(error instanceof Error ? error.message : '原文件预览失败。')
      }
    }
    void render()
    return () => {
      disposed = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [projectId, source, requestedPage, requirement.source])

  return (
    <div className="project-dialog-backdrop source-dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <section className="project-dialog source-dialog" role="dialog" aria-modal="true" aria-labelledby="source-dialog-title">
        <header><div><span className="section-kicker">招标原文证据</span><h2 id="source-dialog-title">{requirement.title}</h2></div><button ref={closeRef} className="icon-button" onClick={close} aria-label="关闭原文"><X size={19} /></button></header>
        <div className="source-dialog-meta"><FileSearch size={16} /><span>{detail}</span></div>
        <div className="source-dialog-page">
          {status === 'loading' && <div className="source-dialog-state"><LoaderCircle className="spin" size={26} />正在定位原始页面…</div>}
          <canvas ref={canvasRef} hidden={status !== 'ready' || Boolean(imageUrl)} />
          {imageUrl && <img src={imageUrl} alt={`招标文件原图：${source?.name ?? ''}`} />}
          {(status === 'missing' || status === 'unsupported' || status === 'error') && <div className="source-dialog-state"><AlertTriangle size={24} />{detail}</div>}
        </div>
        <blockquote><strong>识别出的原文</strong><p>{requirement.excerpt || requirement.title}</p><small>{requirement.source}</small></blockquote>
      </section>
    </div>
  )
}
