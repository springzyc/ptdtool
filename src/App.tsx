import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ArchiveRestore,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleHelp,
  ClipboardPaste,
  CloudUpload,
  CornerDownRight,
  Download,
  FileArchive,
  FileCheck2,
  FileClock,
  FileDown,
  FileSearch,
  FileText,
  FileType,
  FileUp,
  FolderOpen,
  ImagePlus,
  LayoutDashboard,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  ListTree,
  LoaderCircle,
  Lock,
  Maximize2,
  Menu,
  Minimize2,
  PackageCheck,
  PanelLeftClose,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  ScanText,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Type,
  Upload,
  UserRound,
  WandSparkles,
  X,
  type LucideIcon,
} from 'lucide-react'
import { initialParts, initialRequirements } from './data'
import { buildRequirementSupplement, type RequirementSupplement } from './contentSupplement'
import type { DocumentProgress } from './documentIntelligence'
import type { CompressionResult, DeliveryArtifacts, ExportSection } from './deliveryEngine'
import type { PdfAssemblyPlan, PdfPageState } from './pdfWorkspace'
import type { ScreenshotSegment, StitchOverlap } from './screenshotWorkspace'
import { findNextRequirementId } from './usability'
import { getChapterProgress } from './experienceStatus'
import { matchRequirementToSection, suggestRequirementMappings } from './requirementMatcher'
import { buildProjectHealth, evidenceSummary, overviewTitle, syncRequirementEvidence, toneForLevel, type WorkItem } from './projectHealth'
import { applySavedPagePlan, normalizeDeliveryWorkspace } from './deliveryWorkspace'
import { evaluateDeliveryGate } from './deliveryGuard'
import { applyVariablesToDrafts, deriveVariables, emptyVariables, normalizeVariables, variablesBlockHtml } from './documentVariables'
import type { AdoptedReference, BidSection, DeliveryPart, DeliveryWorkspace, EditorDocument, EnterpriseFact, ProjectFileKind, ProjectFileMeta, ProjectMaterials, ProjectVariables, ReferenceAnalysis, ReferenceRequirementMapping, Requirement, ToastState, ViewId } from './types'
import {
  bodyContainsFact,
  confirmedFacts,
  factsRelevantToSection,
  factsToHtml,
  mergeEnterpriseFacts,
  normalizeProjectMaterials,
  pendingFacts,
  unusedFactsForBody,
} from './projectMaterials'
import {
  createProject,
  deleteProject,
  emptyProjectParts,
  initializeProjectStore,
  listProjects,
  loadProject,
  saveProject,
  type ProjectSettings,
  type ProjectSnapshot,
  type ProjectSummary,
} from './projectStore'
import {
  addOutlineSection,
  bodyOutline,
  canIndentSection,
  deleteOutlineSection,
  documentFromReference,
  findContentForTitle,
  hasDocumentToc,
  indentOutlineSection,
  insertDocumentToc,
  isTocSection,
  moveOutlineSubtree,
  normalizeEditorDocument,
  outlineBreadcrumb,
  outdentOutlineSection,
  refreshDocumentToc,
  removeDocumentToc,
  renameOutlineSection,
} from './documentOutline'
import {
  backupFileName,
  buildProjectBackup,
  buildWorkspaceBackup,
  hydrateProjectSnapshot,
  importParsedBackup,
  parseBackupFile,
} from './projectBackup'
import { estimateProjectStorage, loadProjectFile, removeAllProjectFiles, replaceProjectFiles, storeProjectFile, type StorageCapacity } from './projectFiles'
import { BidDocumentPreview } from './BidDocumentPreview'
import { TenderSourceDialog } from './TenderSourceDialog'
import { StyleTemplatePanel } from './StyleTemplatePanel'
import { Modal } from './Modal'
import { ProjectDialog, type ProjectFormValues } from './ProjectDialog'
import { headingRole, normalizeStyleTemplate, styleTemplateToCssVars } from './styleTemplate'
import { RichChapterEditor, type EditorFindResult, type RichChapterEditorHandle } from './RichChapterEditor'
import {
  applyWordPayload,
  combinedPayloadHtml,
  describeWordPayload,
  draftHasContent,
  draftToHtml,
  estimateTextLength,
  htmlToPlainText,
  importDocxFile,
  joinHtml,
  payloadFromHtml,
  splitOversizedSections,
  splitHtmlByHeadings,
  type WordApplyMode,
  type WordPayload,
} from './wordContent'

const navItems: { id: ViewId; label: string; step: string; icon: LucideIcon }[] = [
  { id: 'overview', label: '项目总览', step: '01', icon: LayoutDashboard },
  { id: 'requirements', label: '确认要求', step: '02', icon: FileSearch },
  { id: 'assets', label: '项目资料', step: '03', icon: FolderOpen },
  { id: 'editor', label: '编写标书', step: '04', icon: FileText },
  { id: 'review', label: '检查问题', step: '05', icon: ShieldCheck },
  { id: 'delivery', label: '交付文件', step: '06', icon: PackageCheck },
]

const viewMeta: Record<ViewId, { eyebrow: string; title: string; hint: string }> = {
  overview: { eyebrow: '项目总览', title: '按当前项目状态继续下一步', hint: '数字来自本项目的要求、资料和正文' },
  requirements: { eyebrow: '要求确认', title: '确认招标文件中的关键要求', hint: '先处理废标项和资格项，确认后再用于成稿' },
  assets: { eyebrow: '资料与参考标书', title: '补齐事实材料，或从已有标书提取结构', hint: '确认后的企业事实可在编写页插入正文；参考标书只带结构和可复用段落' },
  editor: { eyebrow: '标书编辑', title: '城市数据中台运维服务项目', hint: '结构化内容已自动保存 · 可按块修改和恢复' },
  review: { eyebrow: '导出前检查', title: '还有 2 个阻断问题需要处理', hint: '确定性问题会阻断导出，内容建议由你决定' },
  delivery: { eyebrow: 'PDF 切片交付', title: '生成地方投标工具需要的文件', hint: '先确认规则，再处理超出大小限制的部件' },
}

function downloadLocalBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function prepareEditorImage(file: File) {
  if (!/^image\/(?:png|jpe?g|gif|webp)$/i.test(file.type)) throw new Error('请选择 PNG、JPG、GIF 或 WebP 图片。')
  if (file.size > 12 * 1024 * 1024) throw new Error('图片超过 12 MB，请先压缩或裁剪后再插入。')
  const source = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('图片无法读取，请更换文件。'))
      element.src = source
    })
    const maxDimension = 1800
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('浏览器无法处理这张图片。')
    context.fillStyle = '#fffdf8'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const preservePng = file.type === 'image/png' && file.size <= 900_000
    let quality = 0.88
    let dataUrl = canvas.toDataURL(preservePng ? 'image/png' : 'image/jpeg', quality)
    while (dataUrl.length > 1_200_000 && quality > 0.58 && !preservePng) {
      quality -= 0.08
      dataUrl = canvas.toDataURL('image/jpeg', quality)
    }
    if (dataUrl.length > 1_800_000) throw new Error('处理后的图片仍然较大，请裁剪后再插入。')
    return dataUrl
  } finally {
    URL.revokeObjectURL(source)
  }
}

function formatSavedAt(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '刚刚' : date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function deadlineLabel(value: string) {
  const deadline = new Date(value).getTime()
  const difference = deadline - Date.now()
  if (!value || Number.isNaN(deadline)) return { label: '截止时间', value: '未设置' }
  if (difference <= 0) return { label: '项目状态', value: '已截止' }
  const days = Math.floor(difference / 86_400_000)
  const hours = Math.floor(difference % 86_400_000 / 3_600_000)
  return { label: '距截止', value: `${days} 天 ${String(hours).padStart(2, '0')} 小时` }
}

function projectDataSignature(requirements: Requirement[], requirementsRevision: string, parts: DeliveryPart[], adoptedReference: AdoptedReference | null, document: EditorDocument, materials: ProjectMaterials, deliveryWorkspace: DeliveryWorkspace, files: ProjectFileMeta[]) {
  return JSON.stringify({ requirements, requirementsRevision, parts, adoptedReference, document, materials, deliveryWorkspace, files })
}

function App() {
  const [initialProject] = useState(() => hydrateProjectSnapshot(initializeProjectStore(initialRequirements, initialParts)))
  const [view, setView] = useState<ViewId>('overview')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [projectSettings, setProjectSettings] = useState<ProjectSettings>(initialProject.settings)
  const [requirements, setRequirements] = useState<Requirement[]>(initialProject.requirements)
  const [requirementsRevision, setRequirementsRevision] = useState(initialProject.requirementsRevision ?? `legacy-${initialProject.settings.createdAt}`)
  const [parts, setParts] = useState<DeliveryPart[]>(initialProject.parts)
  const [projectDirty, setProjectDirty] = useState(false)
  const [projectMenuOpen, setProjectMenuOpen] = useState(false)
  const [projectDialog, setProjectDialog] = useState<'new' | 'open' | 'settings' | null>(null)
  const [projectList, setProjectList] = useState<ProjectSummary[]>(() => listProjects())
  const [storageCapacity, setStorageCapacity] = useState<StorageCapacity | null>(null)
  const [toast, setToast] = useState<ToastState>(null)
  const toastTimerRef = useRef<number | null>(null)
  const restoreInputRef = useRef<HTMLInputElement>(null)
  const [adoptedReference, setAdoptedReference] = useState<AdoptedReference | null>(initialProject.adoptedReference)
  const [editorDocument, setEditorDocument] = useState<EditorDocument>(() => normalizeEditorDocument(initialProject.document, initialProject.adoptedReference))
  const [editorFullscreen, setEditorFullscreen] = useState(false)
  const [materials, setMaterials] = useState<ProjectMaterials>(() => normalizeProjectMaterials(initialProject.materials))
  const [deliveryWorkspace, setDeliveryWorkspace] = useState<DeliveryWorkspace>(() => normalizeDeliveryWorkspace(initialProject.deliveryWorkspace))
  const [projectFiles, setProjectFiles] = useState<ProjectFileMeta[]>(() => initialProject.files ?? [])
  const [helpOpen, setHelpOpen] = useState(false)
  const [stageFocus, setStageFocus] = useState<{ requirementId?: number; sectionId?: string } | null>(null)
  const savedProjectDataRef = useRef(projectDataSignature(initialProject.requirements, initialProject.requirementsRevision ?? `legacy-${initialProject.settings.createdAt}`, initialProject.parts, initialProject.adoptedReference, normalizeEditorDocument(initialProject.document, initialProject.adoptedReference), normalizeProjectMaterials(initialProject.materials), normalizeDeliveryWorkspace(initialProject.deliveryWorkspace), initialProject.files ?? []))
  const helpButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setProjectDirty(projectDataSignature(requirements, requirementsRevision, parts, adoptedReference, editorDocument, materials, deliveryWorkspace, projectFiles) !== savedProjectDataRef.current)
    }, 240)
    return () => window.clearTimeout(timer)
  }, [requirements, requirementsRevision, parts, adoptedReference, editorDocument, materials, deliveryWorkspace, projectFiles])

  useEffect(() => () => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
  }, [])

  useEffect(() => {
    if (!adoptedReference || (adoptedReference.requirementMappings && adoptedReference.requirementsRevision === requirementsRevision)) return
    setAdoptedReference({
      ...adoptedReference,
      requirementMappings: suggestRequirementMappings(adoptedReference.sections, requirements),
      requirementsRevision,
    })
  }, [adoptedReference, requirements, requirementsRevision])

  const notify = (message: string, action?: string, onAction?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast({ message, action, onAction })
    toastTimerRef.current = window.setTimeout(() => setToast(null), action ? 15000 : 3600)
  }

  const refreshProjectList = () => setProjectList(listProjects())

  const currentSnapshot = (): ProjectSnapshot => ({ settings: projectSettings, requirements, requirementsRevision, parts, adoptedReference, document: editorDocument, materials, deliveryWorkspace, files: projectFiles })

  const saveCurrentProject = (settings = projectSettings, message = '项目已保存到当前浏览器') => {
    try {
      const saved = saveProject({ settings, requirements, requirementsRevision, parts, adoptedReference, document: editorDocument, materials, deliveryWorkspace, files: projectFiles })
      savedProjectDataRef.current = projectDataSignature(requirements, requirementsRevision, parts, adoptedReference, editorDocument, materials, deliveryWorkspace, projectFiles)
      setProjectSettings(saved.settings)
      setProjectDirty(false)
      refreshProjectList()
      if (message) notify(message)
      return saved
    } catch (error) {
      notify(error instanceof Error ? `保存失败：${error.message}` : '保存失败，请立即导出项目备份。')
      return null
    }
  }

  const openProject = (snapshot: ProjectSnapshot, message?: string, skipCurrentSave = false) => {
    const hydrated = hydrateProjectSnapshot(snapshot)
    const document = normalizeEditorDocument(hydrated.document, hydrated.adoptedReference)
    if (!skipCurrentSave && projectDirty && hydrated.settings.id !== projectSettings.id && !saveCurrentProject(projectSettings, '')) return
    const nextMaterials = normalizeProjectMaterials(hydrated.materials)
    const nextWorkspace = normalizeDeliveryWorkspace(hydrated.deliveryWorkspace)
    const nextRequirementsRevision = hydrated.requirementsRevision ?? `legacy-${hydrated.settings.createdAt}`
    savedProjectDataRef.current = projectDataSignature(hydrated.requirements, nextRequirementsRevision, hydrated.parts, hydrated.adoptedReference, document, nextMaterials, nextWorkspace, hydrated.files ?? [])
    setProjectSettings(hydrated.settings)
    setRequirements(hydrated.requirements)
    setRequirementsRevision(nextRequirementsRevision)
    setParts(hydrated.parts)
    setAdoptedReference(hydrated.adoptedReference)
    setEditorDocument(refreshDocumentToc(document))
    setMaterials(nextMaterials)
    setDeliveryWorkspace(nextWorkspace)
    setProjectFiles(hydrated.files ?? [])
    setProjectDirty(false)
    setProjectDialog(null)
    setProjectMenuOpen(false)
    setEditorFullscreen(false)
    setStageFocus(null)
    setView('overview')
    setMobileNavOpen(false)
    notify(message ?? `已打开“${hydrated.settings.name}”`)
  }

  const exportCurrentBackup = async () => {
    const lastBackupAt = new Date().toISOString()
    const snapshot = saveCurrentProject({ ...projectSettings, lastBackupAt }, projectDirty ? '已先保存再导出备份' : '')
    if (!snapshot) return
    downloadLocalBlob(await buildProjectBackup(snapshot), backupFileName(snapshot.settings.name))
    notify('当前项目备份已下载，可在其他浏览器导入恢复')
    setProjectMenuOpen(false)
  }

  const exportWorkspaceBackup = async () => {
    const lastBackupAt = new Date().toISOString()
    if (!saveCurrentProject({ ...projectSettings, lastBackupAt }, projectDirty ? '已先保存再导出全部项目' : '')) return
    const backup = await buildWorkspaceBackup(projectSettings.id)
    downloadLocalBlob(backup.blob, backupFileName(`全部项目${backup.projectCount}个`))
    notify(`已导出 ${backup.projectCount} 个本地项目备份`)
    setProjectMenuOpen(false)
  }

  const restoreBackupFile = async (file: File) => {
    try {
      const parsed = await parseBackupFile(file)
      if (parsed.type === 'workspace' && parsed.file.projects.length > 1) {
        const confirmed = window.confirm(`这份备份包含 ${parsed.file.projects.length} 个项目。同 ID 的本地项目会被覆盖，是否继续恢复？`)
        if (!confirmed) return
      }
      if (projectDirty && !saveCurrentProject(projectSettings, '')) return
      const result = await importParsedBackup(parsed)
      refreshProjectList()
      const focus = result.imported.find((item) => item.settings.id === projectSettings.id) ?? result.imported[0]
      if (focus) openProject(focus, result.type === 'workspace'
        ? `已恢复 ${result.imported.length} 个项目${result.replacedIds.length ? `，覆盖 ${result.replacedIds.length} 个已有项目` : ''}`
        : `已恢复项目“${focus.settings.name}”`)
    } catch (error) {
      notify(error instanceof Error ? error.message : '备份恢复失败')
    }
  }

  const adoptReferenceIntoEditor = (reference: AdoptedReference) => {
    const stamped = { ...reference, requirementsRevision }
    setAdoptedReference(stamped)
    setEditorDocument(documentFromReference(stamped))
  }

  const replaceImportedRequirements = (nextRequirements: Requirement[]) => {
    const revision = crypto.randomUUID()
    setRequirements(nextRequirements)
    setRequirementsRevision(revision)
    setAdoptedReference((current) => current ? { ...current, requirementMappings: undefined, requirementsRevision: revision } : null)
  }

  const startProject = (values: Pick<ProjectSettings, 'name' | 'code' | 'packageName' | 'purchaser' | 'owner' | 'deadline'>) => {
    try {
      const created = createProject(values, [], emptyProjectParts(initialParts))
      refreshProjectList()
      openProject(created)
    } catch (error) {
      notify(error instanceof Error ? `项目创建失败：${error.message}` : '项目创建失败，请检查浏览器存储权限。')
    }
  }

  const updateProjectSettings = (values: Pick<ProjectSettings, 'name' | 'code' | 'packageName' | 'purchaser' | 'owner' | 'deadline'>) => {
    const saved = saveCurrentProject({ ...projectSettings, ...values }, '项目设置已保存')
    if (!saved) return
    setProjectSettings(saved.settings)
    setProjectDialog(null)
  }

  const removeProject = async (id: string) => {
    const target = projectList.find((project) => project.id === id)
    if (!target || !window.confirm(`永久删除项目“${target.name}”及其全部原文件？此操作无法撤销，建议先导出备份。`)) return
    try {
      await removeAllProjectFiles(id)
      deleteProject(id)
      const remaining = listProjects()
      setProjectList(remaining)
      if (id === projectSettings.id) {
        const next = remaining.length ? loadProject(remaining[0].id) : createProject({ name: '新建投标项目', code: '', packageName: '', purchaser: '', owner: '', deadline: '' }, [], emptyProjectParts(initialParts))
        if (next) openProject(next, `已删除“${target.name}”`, true)
      } else {
        notify(`已删除“${target.name}”及其项目文件`)
      }
      setStorageCapacity(await estimateProjectStorage())
    } catch (error) {
      notify(error instanceof Error ? `删除失败：${error.message}` : '项目删除失败')
    }
  }

  useEffect(() => {
    if (!projectDialog) return
    void estimateProjectStorage().then(setStorageCapacity).catch(() => setStorageCapacity(null))
  }, [projectDialog, projectList.length])

  useEffect(() => {
    const handleSave = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveCurrentProject()
      }
      if (event.key === 'Escape') {
        if (editorFullscreen) setEditorFullscreen(false)
        setHelpOpen(false)
        setProjectDialog(null)
        setProjectMenuOpen(false)
        setMobileNavOpen(false)
      }
    }
    window.addEventListener('keydown', handleSave)
    return () => window.removeEventListener('keydown', handleSave)
  })

  useEffect(() => {
    if (!projectDirty) return
    const timer = window.setTimeout(() => {
      saveCurrentProject(projectSettings, '')
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [projectDirty, projectSettings, requirements, requirementsRevision, parts, adoptedReference, editorDocument, materials, deliveryWorkspace, projectFiles])

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!projectDirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [projectDirty])

  const persistFiles = async (kind: ProjectFileKind, files: File[], replace = false) => {
    if (!files.length) return [] as ProjectFileMeta[]
    const added = replace
      ? (await replaceProjectFiles(projectSettings.id, projectFiles, kind, files)).filter((item) => item.kind === kind)
      : await Promise.all(files.map((file) => storeProjectFile(projectSettings.id, kind, file)))
    const next = replace ? [...projectFiles.filter((item) => item.kind !== kind), ...added] : [...projectFiles, ...added]
    setProjectFiles(next)
    return added
  }

  useEffect(() => {
    if (!editorFullscreen) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
      return
    }
    const root = window.document.documentElement
    if (!window.document.fullscreenElement) void root.requestFullscreen?.().catch(() => undefined)
    return () => {
      if (window.document.fullscreenElement) void window.document.exitFullscreen().catch(() => undefined)
    }
  }, [editorFullscreen])

  const goTo = (next: ViewId) => {
    setView(next)
    setMobileNavOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const pendingRequirements = requirements.filter((item) => item.status !== '已确认' && item.status !== '不适用').length
  const requirementCount = requirements.filter((item) => item.status !== '不适用').length
  const readiness = requirementCount ? Math.round(((requirementCount - pendingRequirements) / requirementCount) * 100) : 0
  const health = useMemo(
    () => buildProjectHealth(requirements, materials, editorDocument, parts, adoptedReference),
    [requirements, materials, editorDocument, parts, adoptedReference],
  )

  const openWorkItem = (item: WorkItem) => {
    setStageFocus({ requirementId: item.requirementId, sectionId: item.sectionId })
    goTo(item.goTo)
  }

  const applyMaterials = (next: ProjectMaterials) => {
    const synced = syncRequirementEvidence(requirements, next)
    setMaterials(next)
    setRequirements(synced)
    try {
      const saved = saveProject({ settings: projectSettings, requirements: synced, requirementsRevision, parts, adoptedReference, document: editorDocument, materials: next, deliveryWorkspace, files: projectFiles })
      savedProjectDataRef.current = projectDataSignature(synced, requirementsRevision, parts, adoptedReference, editorDocument, next, deliveryWorkspace, projectFiles)
      setProjectSettings(saved.settings)
      setProjectDirty(false)
      refreshProjectList()
    } catch (error) {
      setProjectDirty(true)
      notify(error instanceof Error ? `资料已保留在当前页面，但保存失败：${error.message}` : '资料保存失败，请立即导出备份。')
    }
  }
  const exportSections: ExportSection[] = editorDocument.outline.map((section) => ({
    title: isTocSection(section) ? '目录' : `${section.number} ${section.title}`.trim(),
    body: editorDocument.drafts[section.id] ?? '',
    role: section.role,
    level: section.level,
    number: section.number,
  }))

  return (
    <div className={`app-shell ${view === 'editor' ? 'is-editor-view' : ''} ${editorFullscreen && view === 'editor' ? 'is-editor-fullscreen' : ''}`}>
      <input ref={restoreInputRef} className="visually-hidden" type="file" accept=".zip,.bidgen.zip,.json,.bidgen.json,application/zip,application/json" aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void restoreBackupFile(file) }} />
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <Sidebar view={view} compact={view === 'editor'} goTo={goTo} open={mobileNavOpen} close={() => setMobileNavOpen(false)} openSettings={() => setProjectDialog('settings')} pending={pendingRequirements} total={requirementCount} readiness={readiness} />

      <div className="app-main">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNavOpen(true)} aria-label="打开导航">
            <Menu size={21} />
          </button>
          <div className="project-switcher-wrap">
            <button className={`project-switcher ${projectMenuOpen ? 'open' : ''}`} onClick={() => setProjectMenuOpen((open) => !open)} aria-expanded={projectMenuOpen} aria-haspopup="menu" aria-controls="project-menu">
              <span className="project-dot" />
              <div>
                <strong>{projectSettings.name}</strong>
                <span>{projectSettings.code || '未填写项目编号'} · {projectSettings.packageName || '未填写包号'}</span>
              </div>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            {projectMenuOpen && <div id="project-menu" className="project-menu" role="menu">{[
              { icon: <Plus size={16} />, title: '新建项目', detail: '从空白项目开始', action: () => { setProjectDialog('new'); setProjectMenuOpen(false) } },
              { icon: <FolderOpen size={16} />, title: '打开项目', detail: `${projectList.length} 个本地项目`, action: () => { refreshProjectList(); setProjectDialog('open'); setProjectMenuOpen(false) } },
              { icon: <Save size={16} />, title: '保存项目', detail: projectDirty ? '保存当前修改' : '当前没有未保存修改', action: () => { saveCurrentProject(); setProjectMenuOpen(false) } },
              { icon: <Settings2 size={16} />, title: '项目设置', detail: '名称、编号与截止时间', action: () => { setProjectDialog('settings'); setProjectMenuOpen(false) } },
              { icon: <FileDown size={16} />, title: '导出当前备份', detail: '下载本项目 ZIP 与全部原文件', action: exportCurrentBackup },
              { icon: <ArchiveRestore size={16} />, title: '导出全部项目', detail: '换浏览器或换电脑时用', action: exportWorkspaceBackup },
              { icon: <FileUp size={16} />, title: '从备份恢复', detail: '导入 .bidgen.zip（兼容旧 JSON）', action: () => { setProjectMenuOpen(false); restoreInputRef.current?.click() } },
            ].map((item) => <button role="menuitem" key={item.title} onClick={item.action}>{item.icon}<span><strong>{item.title}</strong><small>{item.detail}</small></span></button>)}</div>}
          </div>
          <div className="topbar-actions">
            <button className={`project-save ${projectDirty ? 'dirty' : ''}`} onClick={() => saveCurrentProject()}><Save size={15} />{projectDirty ? '保存修改' : '已保存'}</button>
            <span className="deadline"><span>{deadlineLabel(projectSettings.deadline).label}</span><strong>{deadlineLabel(projectSettings.deadline).value}</strong></span>
            <button ref={helpButtonRef} className="icon-button help-button" aria-label="打开使用帮助" onClick={() => setHelpOpen(true)}><CircleHelp size={19} /></button>
            <button className="avatar-button" aria-label="本地模式" onClick={() => notify('当前是浏览器本地模式，没有云端账户。换电脑前请导出备份。')}><UserRound size={18} /></button>
          </div>
        </header>

        <main key={projectSettings.id} id="main-content" className={`content view-${view}`}>
          {view !== 'editor' && <PageHeading meta={{ ...viewMeta[view], title: view === 'overview' ? overviewTitle(health, !requirementCount) : viewMeta[view].title, hint: projectDirty ? '有未保存修改 · Ctrl/⌘+S 保存' : `已保存 · ${formatSavedAt(projectSettings.updatedAt)}` }} />}
          {view === 'overview' && <Overview health={health} total={requirementCount} goTo={goTo} onOpen={openWorkItem} savedAt={projectSettings.updatedAt} />}
          {view === 'requirements' && (
            <RequirementsPage
              requirements={requirements}
              setRequirements={setRequirements}
              onRequirementsImported={replaceImportedRequirements}
              notify={notify}
              goTo={goTo}
              materials={materials}
              projectId={projectSettings.id}
              projectFiles={projectFiles}
              persistFiles={persistFiles}
              focusRequirementId={stageFocus?.requirementId}
            />
          )}
          {view === 'assets' && <AssetsPage notify={notify} goTo={goTo} requirements={requirements} onAdoptReference={adoptReferenceIntoEditor} materials={materials} onMaterialsChange={applyMaterials} persistFiles={persistFiles} />}
          {view === 'editor' && <EditorPage projectName={projectSettings.name} document={editorDocument} onDocumentChange={(document) => setEditorDocument(refreshDocumentToc(document))} fullscreen={editorFullscreen} onToggleFullscreen={() => setEditorFullscreen((value) => !value)} notify={notify} goTo={goTo} requirements={requirements} adoptedReference={adoptedReference} updateAdoptedReference={setAdoptedReference} clearAdoptedReference={() => setAdoptedReference(null)} materials={materials} focusSectionId={stageFocus?.sectionId} />}
          {view === 'review' && <ReviewPage health={health} onOpen={openWorkItem} />}
          {view === 'delivery' && <DeliveryPage projectId={projectSettings.id} projectFiles={projectFiles} persistFiles={persistFiles} projectName={projectSettings.name} requirements={requirements} parts={parts} setParts={setParts} notify={notify} exportSections={exportSections} styleTemplate={editorDocument.styleTemplate} workspace={deliveryWorkspace} onWorkspaceChange={setDeliveryWorkspace} goTo={setView} complianceBlockers={health.compliance.findings.filter((finding) => finding.level === '阻断').map((finding) => finding.title)} />}
        </main>
      </div>

      {toast && (() => {
        const isError = /失败|错误|损坏|超过|阻止|无法|缺少/.test(toast.message)
        return <div className={`toast ${isError ? 'is-error' : ''}`} role={isError ? 'alert' : 'status'}>
          {isError ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <span>{toast.message}</span>
          {toast.action && <button onClick={() => { if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current); toast.onAction?.(); setToast(null) }}>{toast.action}</button>}
        </div>
      })()}
      {projectDialog && <ProjectDialog mode={projectDialog} current={projectSettings} projects={projectList} storage={storageCapacity} close={() => setProjectDialog(null)} create={startProject} open={(id) => { const snapshot = loadProject(id); if (snapshot) openProject(snapshot); else notify('项目数据不存在或已经损坏') }} remove={(id) => void removeProject(id)} saveSettings={updateProjectSettings} exportBackup={() => void exportCurrentBackup()} />}
      {helpOpen && (
        <Modal className="help-dialog" labelledBy="help-title" onClose={() => setHelpOpen(false)}>
            <header>
              <div><span className="section-kicker">本地工作台</span><h2 id="help-title">怎么走完这五步</h2></div>
              <button className="icon-button" onClick={() => setHelpOpen(false)} aria-label="关闭帮助"><X size={19} /></button>
            </header>
            <div className="help-body">
              <ol>
                <li><strong>确认要求</strong>：导入招标文件，核对废标项和资格项，原文来自识别结果。</li>
                <li><strong>项目资料</strong>：上传证照和业绩，逐条确认后才能写入标书。</li>
                <li><strong>编写标书</strong>：改目录、插入已确认资料，或按当前要求检查缺项。</li>
                <li><strong>检查问题</strong>：只显示本项目真实缺口，点过去处理。</li>
                <li><strong>交付文件</strong>：按地方工具规则生成 DOCX、PDF 切片和 ZIP。</li>
              </ol>
              <p>项目保存在当前浏览器。Ctrl/⌘+S 保存；换电脑前请导出备份。帮助和账户都不连接服务器。</p>
            </div>
        </Modal>
      )}
    </div>
  )
}

function Sidebar({ view, compact, goTo, open, close, openSettings, pending, total, readiness }: { view: ViewId; compact?: boolean; goTo: (view: ViewId) => void; open: boolean; close: () => void; openSettings: () => void; pending: number; total: number; readiness: number }) {
  return (
    <>
      {open && <button className="sidebar-scrim" onClick={close} aria-label="关闭导航" />}
      <aside className={`sidebar ${open ? 'is-open' : ''} ${compact ? 'is-compact' : ''}`} aria-label="项目阶段导航">
        <div className="brand">
          <span className="brand-mark">标</span>
          <div><strong>BidGen</strong><span>智能标书工作台</span></div>
          <button className="icon-button sidebar-close" onClick={close} aria-label="关闭导航"><PanelLeftClose size={19} /></button>
        </div>

        <div className="demo-label"><span />本地项目模式</div>

        <nav className="stage-nav">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = view === item.id
            return (
              <button key={item.id} className={active ? 'active' : ''} title={item.label} onClick={() => goTo(item.id)} aria-current={active ? 'page' : undefined}>
                <span className="stage-index">{item.step}</span>
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === 'requirements' && pending > 0 && <i>{pending}</i>}
              </button>
            )
          })}
        </nav>

        <div className="sidebar-summary">
          <span className="summary-label">准备度</span>
          <strong>{readiness}%</strong>
          <div className="mini-progress"><span style={{ width: `${readiness}%` }} /></div>
          <p>{total ? pending ? `还需确认 ${pending} 条要求` : '关键要求已经全部确认' : '导入招标文件后自动计算'}</p>
        </div>
        <button className="sidebar-settings" onClick={openSettings}><Settings2 size={17} />项目设置</button>
      </aside>
    </>
  )
}

function PageHeading({ meta }: { meta: { eyebrow: string; title: string; hint: string } }) {
  return (
    <div className="page-heading">
      <div><span className="eyebrow">{meta.eyebrow}</span><h1>{meta.title}</h1></div>
      <p><Save size={14} />{meta.hint}</p>
    </div>
  )
}

function Overview({ health, total, goTo, onOpen, savedAt }: { health: ReturnType<typeof buildProjectHealth>; total: number; goTo: (view: ViewId) => void; onOpen: (item: WorkItem) => void; savedAt: string }) {
  if (!total) return (
    <div className="overview-empty page-enter">
      <section className="next-action empty-project-action">
        <div className="next-action-copy">
          <span className="section-kicker">第一步 · 自动解析</span>
          <h2>上传招标文件，自动生成工作清单</h2>
          <p>系统会识别目录、废标项、资格条件、评分点和交付规则，并保留原文定位。你只需确认识别结果，不必从空白页面开始整理。</p>
          <button className="primary-button" onClick={() => goTo('requirements')}><Upload size={17} />导入招标文件</button>
        </div>
        <ol className="project-start-steps" aria-label="项目开始步骤">
          <li><span>01</span><div><strong>上传或扫描</strong><small>支持 PDF、DOCX 和图片 OCR</small></div></li>
          <li><span>02</span><div><strong>确认关键要求</strong><small>逐条对照招标文件原文</small></div></li>
          <li><span>03</span><div><strong>自动生成初稿</strong><small>企业资料和响应章节自动映射</small></div></li>
        </ol>
      </section>
      <div className="empty-project-shortcuts">
        <button onClick={() => goTo('assets')}><FolderOpen size={20} /><span><strong>先整理企业资料</strong><small>上传证照、业绩和人员材料</small></span><ArrowRight size={17} /></button>
        <button onClick={() => goTo('assets')}><FileSearch size={20} /><span><strong>从已有标书提取</strong><small>复用结构，事实重新核验</small></span><ArrowRight size={17} /></button>
        <button onClick={() => goTo('delivery')}><PackageCheck size={20} /><span><strong>查看交付工具</strong><small>PDF 切片、压缩与打包</small></span><ArrowRight size={17} /></button>
      </div>
    </div>
  )
  const next = health.next
  return (
    <div className="overview-grid page-enter">
      <section className="next-action">
        <div className="next-action-copy">
          <span className="section-kicker">{next ? `${next.level} · 现在最重要` : '现在最重要'}</span>
          <h2>{next ? next.title : '没有阻断项，可以继续编写或交付'}</h2>
          <p>{next ? next.meta : `已确认 ${health.metrics.requirementDetail} 要求，正文 ${health.counts.filledSections}/${health.counts.sections} 章有内容。`}</p>
          <button className="primary-button" onClick={() => next ? onOpen(next) : goTo('editor')}>{next ? next.action : '继续编写标书'} <ArrowRight size={17} /></button>
        </div>
        <div className="source-fragment" aria-label="当前项目缺口">
          <span>本项目状态</span>
          <p>{health.blockers.length ? `${health.blockers.length} 个阻断、${health.warnings.length} 个警告需要处理。` : health.items.length ? '没有阻断，还有一些建议可以完善。' : '关键要求和资料缺口已经处理完。'}</p>
          <div><AlertTriangle size={16} /><strong>{health.blockers.length ? '需先处理阻断' : '可继续推进'}</strong><em>数据来自当前项目</em></div>
        </div>
      </section>

      <section className="readiness-section">
        <div className="section-heading-row"><div><span className="section-kicker">项目准备度</span><h2>按本项目真实进度计算</h2></div><button className="text-button" onClick={() => goTo('review')}>查看全部问题 <ArrowRight size={15} /></button></div>
        <div className="metric-row">
          <Metric value={`${health.metrics.requirementRate}%`} label="要求已确认" detail={health.metrics.requirementDetail} tone="ink" />
          <Metric value={`${health.metrics.evidenceRate}%`} label="事实有证据" detail={health.metrics.evidenceDetail} tone="sand" />
          <Metric value={`${health.metrics.blockerCount}`} label="阻断问题" detail={health.metrics.blockerCount ? '需在导出前处理' : '当前没有阻断'} tone="red" />
          <Metric value={`${health.metrics.deliveryReady}/${health.metrics.deliveryTotal || 0}`} label="交付部件" detail={health.metrics.deliveryDetail} tone="green" />
        </div>
      </section>

      <section className="work-queue">
        <div className="section-heading-row"><div><span className="section-kicker">接下来</span><h2>按风险排序的工作清单</h2></div></div>
        <div className="queue-list">
          {health.items.slice(0, 4).map((item, index) => (
            <QueueItem key={item.id} index={String(index + 1).padStart(2, '0')} tone={toneForLevel(item.level)} title={item.title} meta={item.meta} action={item.action} onClick={() => onOpen(item)} />
          ))}
          {!health.items.length && <div className="queue-empty">没有待办。可以去编写标书或生成交付文件。</div>}
        </div>
      </section>

      <aside className="activity-rail">
        <span className="section-kicker">项目进展</span>
        <h2>当前存档摘要</h2>
        <div className="timeline">
          <TimelineItem time={formatSavedAt(savedAt)} title="项目已保存在本机浏览器" detail={`${health.counts.requirements} 条要求 · ${health.counts.facts} 条已确认资料`} />
          <TimelineItem time={`${health.counts.filledSections}/${health.counts.sections}`} title="正文章节完成情况" detail={health.counts.filledSections ? '未写完的章节会出现在检查页' : '还没有写入章节正文'} />
          <TimelineItem time={`${health.metrics.deliveryReady}/${health.metrics.deliveryTotal || 0}`} title="交付部件" detail={health.metrics.deliveryDetail} />
        </div>
      </aside>
    </div>
  )
}

function Metric({ value, label, detail, tone }: { value: string; label: string; detail: string; tone: string }) {
  return <div className={`metric metric-${tone}`}><strong>{value}</strong><div><span>{label}</span><small>{detail}</small></div></div>
}

function QueueItem({ index, tone, title, meta, action, onClick }: { index: string; tone: string; title: string; meta: string; action: string; onClick: () => void }) {
  return <button className="queue-item" onClick={onClick}><span className={`queue-index ${tone}`}>{index}</span><div><strong>{title}</strong><small>{meta}</small></div><span className="queue-action">{action}<ChevronRight size={16} /></span></button>
}

function TimelineItem({ time, title, detail }: { time: string; title: string; detail: string }) {
  return <div className="timeline-item"><time>{time}</time><span /><div><strong>{title}</strong><small>{detail}</small></div></div>
}

function RequirementsPage({ requirements, setRequirements, onRequirementsImported, notify, goTo, materials, focusRequirementId, projectId, projectFiles, persistFiles }: {
  requirements: Requirement[]
  setRequirements: (items: Requirement[]) => void
  onRequirementsImported: (items: Requirement[]) => void
  notify: (message: string, action?: string, onAction?: () => void) => void
  goTo: (view: ViewId) => void
  materials: ProjectMaterials
  focusRequirementId?: number
  projectId: string
  projectFiles: ProjectFileMeta[]
  persistFiles: (kind: ProjectFileKind, files: File[], replace?: boolean) => Promise<ProjectFileMeta[]>
}) {
  const [filter, setFilter] = useState<'全部' | Requirement['type']>('全部')
  const [searchText, setSearchText] = useState('')
  const [selected, setSelected] = useState<number | null>(() => focusRequirementId ?? requirements[0]?.id ?? null)
  const [tenderProgress, setTenderProgress] = useState<DocumentProgress | null>(null)
  const [tenderFileName, setTenderFileName] = useState(() => projectFiles.find((item) => item.kind === 'tender')?.name ?? '')
  const [tenderSummary, setTenderSummary] = useState<{ format: string; pageCount: number; usedOcr: boolean } | null>(null)
  const [tenderWarnings, setTenderWarnings] = useState<string[]>([])
  const [sourceOpen, setSourceOpen] = useState(false)
  const tenderInputRef = useRef<HTMLInputElement>(null)
  const tenderAbortRef = useRef<AbortController | null>(null)
  const selectedRowRef = useRef<HTMLButtonElement>(null)
  const selectedItem = requirements.find((item) => item.id === selected) ?? requirements[0]
  const visible = requirements.filter((item) => {
    if (filter !== '全部' && item.type !== filter) return false
    if (!searchText.trim()) return true
    const haystack = `${item.title} ${item.excerpt ?? ''} ${item.source} ${item.mapping}`.toLowerCase()
    return haystack.includes(searchText.trim().toLowerCase())
  })

  useEffect(() => {
    if (focusRequirementId && requirements.some((item) => item.id === focusRequirementId)) {
      setSelected(focusRequirementId)
      window.setTimeout(() => selectedRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 40)
    }
  }, [focusRequirementId, requirements])

  const importTender = async (file: File) => {
    tenderAbortRef.current?.abort()
    const controller = new AbortController()
    tenderAbortRef.current = controller
    setTenderFileName(file.name)
    setTenderProgress({ phase: '读取文件', progress: 0, detail: '准备解析招标文件' })
    try {
      const { analyzeTenderDocument } = await import('./documentIntelligence')
      const result = await analyzeTenderDocument(file, setTenderProgress, controller.signal)
      await persistFiles('tender', [file], true)
      setTenderWarnings(result.document.warnings)
      setTenderSummary({ format: file.name.toLowerCase().endsWith('.ofd') ? 'OFD' : file.name.split('.').pop()?.toUpperCase() || '文件', pageCount: result.document.pageCount, usedOcr: result.document.usedOcr })
      if (result.requirements.length) {
        onRequirementsImported(result.requirements)
        setSelected(result.requirements[0].id)
        notify(`真实解析完成：${result.document.pageCount} 页，识别 ${result.requirements.length} 条要求${result.document.usedOcr ? '，其中包含 OCR 页面' : ''}`)
      } else notify('文件解析完成，但没有找到可靠要求。请检查文件清晰度或手动补充。')
    } catch (error) {
      notify(error instanceof DOMException && error.name === 'AbortError' ? '招标文件解析已取消' : error instanceof Error ? error.message : '招标文件解析失败。')
    } finally {
      if (tenderAbortRef.current === controller) tenderAbortRef.current = null
      setTenderProgress(null)
    }
  }

  const patchRequirement = (id: number, patch: Partial<Requirement>, message: string) => {
    const previousRequirements = requirements
    setRequirements(requirements.map((item) => item.id === id ? { ...item, ...patch } : item))
    notify(message, '撤销', () => setRequirements(previousRequirements))
  }

  const confirm = (id: number) => {
    const current = requirements.find((item) => item.id === id)
    if (!current) return
    const previousRequirements = requirements
    const nextId = findNextRequirementId(requirements, id)
    const next = requirements.find((item) => item.id === nextId)
    setRequirements(requirements.map((item) => item.id === id ? { ...item, status: '已确认' } : item))
    if (next) setSelected(next.id)
    const evidenceNote = current.status === '缺资料' ? '；这条仍需去项目资料补证明' : ''
    notify(next ? `已确认并打开下一条${evidenceNote}` : `全部要求已处理${evidenceNote}`, '撤销', () => {
      setRequirements(previousRequirements)
      setSelected(id)
    })
  }

  return (
    <div className="requirements-layout page-enter">
      <section className="requirements-main">
        <div className="tender-import-strip" onDragOver={(event) => { event.preventDefault(); event.currentTarget.classList.add('drop-ready') }} onDragLeave={(event) => event.currentTarget.classList.remove('drop-ready')} onDrop={(event) => { event.preventDefault(); event.currentTarget.classList.remove('drop-ready'); const file = event.dataTransfer.files[0]; if (file) void importTender(file) }}>
          <input ref={tenderInputRef} className="visually-hidden" type="file" accept=".docx,.pdf,.ofd,application/ofd,image/*" aria-hidden="true" tabIndex={-1} onChange={(event) => event.target.files?.[0] && importTender(event.target.files[0])} />
          <div><FileSearch size={19} /><span><strong>{tenderFileName || '导入招标文件并自动提取要求'}</strong><small>{tenderProgress ? `${tenderProgress.phase} · ${tenderProgress.detail}` : tenderFileName ? tenderSummary ? ` · ${tenderSummary.format} · ${tenderSummary.pageCount} 页 · ${requirements.length} 条要求${tenderSummary.usedOcr ? ' · 含 OCR' : ''}` : `原文件已保存在项目 · ${requirements.length} 条要求` : '支持 DOCX、PDF、OFD 和图片；扫描页自动 OCR，OFD 签章仅检测不验签'}</small></span></div>
          {tenderProgress ? <div className="task-progress-actions" role="status" aria-live="polite"><div className="inline-task-progress" role="progressbar" aria-label={tenderProgress.phase} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(tenderProgress.progress * 100)}><span style={{ width: `${Math.round(tenderProgress.progress * 100)}%` }} /></div><button className="text-button danger-text" onClick={async () => { tenderAbortRef.current?.abort(); const { cancelOcr } = await import('./ocrEngine'); await cancelOcr() }}>取消</button></div> : <button className="secondary-button" onClick={() => tenderInputRef.current?.click()}><Upload size={15} />{tenderFileName ? '更换文件' : '选择或拖入文件'}</button>}
        </div>
        {tenderWarnings.length > 0 && <div className="tender-warning"><AlertTriangle size={15} />{tenderWarnings.join(' ')}</div>}
        <div className="toolbar">
          <div className="filter-group" role="tablist" aria-label="要求类型筛选">
            {(['全部', '废标项', '资格项', '评分项', '一般要求', '格式要求'] as const).map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}
          </div>
          <label className="requirement-search"><Search size={16} /><input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="搜索标题、原文或来源" /></label>
        </div>

        <div className="requirement-list">
          {visible.map((item) => (
            <button key={item.id} ref={selected === item.id ? selectedRowRef : undefined} className={`requirement-row ${selected === item.id ? 'selected' : ''}`} onClick={() => setSelected(item.id)}>
              <span className={`risk-mark risk-${item.risk}`}>{item.risk}</span>
              <div className="requirement-copy">
                <div><span className={`type-pill type-${item.type}`}>{item.type}</span><span className={`status-text ${item.status === '已确认' ? 'confirmed' : ''}`}>{item.status === '已确认' && <Check size={13} />}{item.status}</span></div>
                <strong>{item.title}</strong>
                <small>{item.source}</small>
              </div>
              <ChevronRight size={18} />
            </button>
          ))}
          {!visible.length && <div className="requirements-empty"><FileSearch size={28} /><strong>{searchText ? '没有匹配的要求' : '还没有招标要求'}</strong><span>{searchText ? '换个关键词，或清空搜索后再看全部要求。' : '选择上方的招标文件后，系统会自动提取资格项、评分项和废标项。'}</span>{searchText ? <button className="secondary-button" onClick={() => setSearchText('')}>清除搜索</button> : <button className="primary-button" onClick={() => tenderInputRef.current?.click()}><Upload size={16} />导入招标文件</button>}</div>}
        </div>
      </section>

      {selectedItem ? <aside className="requirement-detail">
        <div className="detail-top"><span className={`type-pill type-${selectedItem.type}`}>{selectedItem.type}</span><span className={`status-text ${selectedItem.status === '已确认' ? 'confirmed' : ''}`}>{selectedItem.status}</span></div>
        <h2>{selectedItem.title}</h2>
        <div className="original-quote"><span>原文依据</span><p>“{selectedItem.excerpt || selectedItem.title}”</p><button onClick={() => setSourceOpen(true)}><FileSearch size={15} />打开原文件 · {selectedItem.source}</button></div>
        <dl className="mapping-list">
          <div><dt>对应位置</dt><dd>{selectedItem.mapping}</dd></div>
          <div><dt>当前证据</dt><dd>{selectedItem.status === '缺资料' ? <span className="missing">{evidenceSummary(selectedItem, materials)}</span> : evidenceSummary(selectedItem, materials)}</dd></div>
          <div><dt>风险级别</dt><dd>{selectedItem.risk}风险</dd></div>
          <div><dt>分类</dt><dd><select aria-label="修改分类" value={selectedItem.type} onChange={(event) => patchRequirement(selectedItem.id, { type: event.target.value as Requirement['type'] }, `已改为${event.target.value}`)}><option>废标项</option><option>资格项</option><option>评分项</option><option>一般要求</option><option>格式要求</option></select></dd></div>
        </dl>
        <div className="detail-actions">
          {selectedItem.status !== '已确认' && selectedItem.status !== '不适用' ? <button className="primary-button wide" onClick={() => confirm(selectedItem.id)}><Check size={17} />确认并看下一条</button> : selectedItem.status === '已确认' ? <button className="success-button wide" onClick={() => patchRequirement(selectedItem.id, { status: '待确认' }, '已取消确认')}><CheckCircle2 size={17} />要求已确认 · 点此撤销</button> : <button className="secondary-button wide" onClick={() => patchRequirement(selectedItem.id, { status: '待确认' }, '已恢复为待确认')}>已标为不适用 · 点此恢复</button>}
          <div>
            {selectedItem.status !== '不适用' && <button className="text-button" onClick={() => patchRequirement(selectedItem.id, { status: '不适用' }, '已标记为不适用，不再计入准备度')}>标记不适用</button>}
            {selectedItem.status === '缺资料' && <button className="secondary-button" onClick={() => goTo('assets')}>去补项目资料</button>}
          </div>
        </div>
        <button className="next-section" onClick={() => goTo('assets')}>完成后去补项目资料 <ArrowRight size={16} /></button>
      </aside> : <aside className="requirement-detail requirement-detail-empty"><FileSearch size={34} /><h2>等待导入招标文件</h2><p>识别完成后，选择左侧任一要求即可查看原文、风险和响应位置。</p></aside>}
      {sourceOpen && selectedItem && <TenderSourceDialog projectId={projectId} source={projectFiles.find((item) => item.kind === 'tender')} requirement={selectedItem} close={() => setSourceOpen(false)} />}
    </div>
  )
}

function AssetsPage({ notify, goTo, requirements, onAdoptReference, materials, onMaterialsChange, persistFiles }: {
  notify: (message: string) => void
  goTo: (view: ViewId) => void
  requirements: Requirement[]
  onAdoptReference: (reference: AdoptedReference) => void
  materials: ProjectMaterials
  onMaterialsChange: (materials: ProjectMaterials) => void
  persistFiles: (kind: ProjectFileKind, files: File[], replace?: boolean) => Promise<ProjectFileMeta[]>
}) {
  const [assetMode, setAssetMode] = useState<'materials' | 'reference'>('materials')
  const [referenceStatus, setReferenceStatus] = useState<'idle' | 'processing' | 'done' | 'error'>('idle')
  const [referenceAnalysis, setReferenceAnalysis] = useState<ReferenceAnalysis | null>(null)
  const [legacyOpen, setLegacyOpen] = useState(false)
  const [referenceError, setReferenceError] = useState('')
  const [selectedStructure, setSelectedStructure] = useState<number[]>([])
  const [selectedContent, setSelectedContent] = useState<number[]>([])
  const [extractingFiles, setExtractingFiles] = useState<string[]>([])
  const [assetProgress, setAssetProgress] = useState<DocumentProgress | null>(null)
  const uploaded = materials.files
  const enterpriseFacts = materials.facts
  const confirmedCount = confirmedFacts(materials).length
  const pendingCount = pendingFacts(materials).length
  const highConfidencePendingCount = materials.facts.filter((fact) => fact.status !== '已确认' && fact.confidence >= 90).length
  const performanceCount = confirmedFacts(materials).filter((fact) => fact.type === '业绩项目').length
  const inputRef = useRef<HTMLInputElement>(null)
  const referenceInputRef = useRef<HTMLInputElement>(null)
  const referenceSections = referenceAnalysis?.outline ?? []
  const contentCandidates = referenceAnalysis?.candidates ?? []
  const nestedHeadingCount = referenceSections.some((item) => item.level > 1)
    ? referenceSections.filter((item) => item.level > 1).length
    : referenceSections.reduce((total, item) => total + item.children, 0)
  const legacySummary = useMemo(() => {
    if (!referenceAnalysis) return ''
    const labels = ['项目名称', '采购人', '金额', '日期', '人员', '承诺'] as const
    return labels
      .map((label) => ({ label, count: referenceAnalysis.legacyFacts.filter((fact) => fact.type === label).length }))
      .filter((item) => item.count > 0)
      .map((item) => `${item.count} 项${item.label}`)
      .join('、')
  }, [referenceAnalysis])
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const selectedFiles = Array.from(files)
    const names = selectedFiles.map((file) => file.name)
    const stored = await persistFiles('material', selectedFiles)
    const addedFiles = stored.map((file) => ({ id: file.id, name: file.name, addedAt: file.addedAt }))
    onMaterialsChange({ ...materials, files: [...materials.files, ...addedFiles] })
    setExtractingFiles((current) => [...current, ...names])
    let extractedCount = 0
    const { extractEnterpriseFacts } = await import('./documentIntelligence')
    let nextFacts = materials.facts
    for (const file of selectedFiles) {
      try {
        const result = await extractEnterpriseFacts(file, setAssetProgress)
        extractedCount += result.facts.length
        nextFacts = mergeEnterpriseFacts(nextFacts, result.facts)
        onMaterialsChange({ files: [...materials.files, ...addedFiles], facts: nextFacts })
      } catch (error) {
        notify(`${file.name}：${error instanceof Error ? error.message : '资料提取失败'}`)
      } finally {
        setExtractingFiles((current) => current.filter((name) => name !== file.name))
      }
    }
    setAssetProgress(null)
    notify(`已解析 ${names.length} 份资料，提取 ${extractedCount} 个结构化候选`)
  }

  const analyzeReference = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    if (!/\.(docx|pdf)$/i.test(file.name)) {
      notify('参考标书需要是 DOCX 或 PDF 文件；旧版 DOC 请先另存为 DOCX')
      return
    }
    setAssetMode('reference')
    setReferenceStatus('processing')
    setReferenceError('')
    try {
      const { analyzeReferenceWithOcr } = await import('./documentIntelligence')
      const result = await analyzeReferenceWithOcr(file, setAssetProgress)
      await persistFiles('reference', [file], true)
      setReferenceAnalysis(result)
      setSelectedStructure(result.outline.map((item) => item.id))
      setSelectedContent(result.candidates.filter((item) => item.risk === '低').map((item) => item.id))
      setReferenceStatus('done')
      setAssetProgress(null)
      notify(`本地识别完成：${result.outline.length} 个章节，${result.candidates.length} 个候选内容块`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '文件解析失败，请检查文件是否损坏或受密码保护。'
      setReferenceError(message)
      setReferenceStatus('error')
      setAssetProgress(null)
      notify(message)
    }
  }

  const toggleSelected = (id: number, selected: number[], update: (ids: number[]) => void) => {
    update(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])
  }

  const adoptReference = (contentIds: number[]) => {
    if (!referenceAnalysis) {
      notify('请先上传并识别一份参考标书')
      return
    }
    const adopted: AdoptedReference = {
      fileName: referenceAnalysis.fileName,
      fileType: referenceAnalysis.fileType,
      sections: referenceSections.filter((section) => selectedStructure.includes(section.id)),
      contents: contentCandidates.filter((candidate) => contentIds.includes(candidate.id)),
      legacyFacts: referenceAnalysis.legacyFacts,
      requirementMappings: suggestRequirementMappings(referenceSections.filter((section) => selectedStructure.includes(section.id)), requirements),
      adoptedAt: new Date().toISOString(),
    }
    onAdoptReference(adopted)
    notify(`已写入编辑器：${adopted.sections.length} 个章节、${adopted.contents.length} 个参考内容块`)
    goTo('editor')
  }

  return (
    <div className="assets-page page-enter">
      <div className="asset-mode-switch" role="tablist" aria-label="资料导入方式">
        <button role="tab" aria-selected={assetMode === 'materials'} className={assetMode === 'materials' ? 'active' : ''} onClick={() => setAssetMode('materials')}><FolderOpen size={17} /><span><strong>项目事实资料</strong><small>资质、人员、业绩与附件</small></span></button>
        <button role="tab" aria-selected={assetMode === 'reference'} className={assetMode === 'reference' ? 'active' : ''} onClick={() => setAssetMode('reference')}><FileClock size={17} /><span><strong>已有标书参考</strong><small>识别结构和可复用内容</small></span></button>
      </div>

      {assetMode === 'materials' ? <div className="assets-layout">
        <section className="asset-upload-panel">
          <span className="section-kicker">{performanceCount < 3 ? `还缺 ${Math.max(1, 3 - performanceCount)} 项` : '资料已可写入'}</span>
          <h2>{performanceCount < 3 ? '补充同类项目业绩' : '已确认事实可写入标书'}</h2>
          <p>{performanceCount < 3 ? `招标文件要求近三年不少于 3 个同类业绩。目前已确认 ${performanceCount} 个，确认后的事实会进入编写页。` : `已确认 ${confirmedCount} 条事实。进入编写后可插入对应章节，或按要求检查时自动引用。`}</p>
          <input ref={inputRef} className="visually-hidden" type="file" accept=".docx,.pdf,.ofd,.xlsx,.xls,.csv,image/*" multiple aria-hidden="true" tabIndex={-1} onChange={(event) => addFiles(event.target.files)} />
          <button className="upload-zone" onClick={() => inputRef.current?.click()} onDragOver={(event) => { event.preventDefault(); event.currentTarget.classList.add('drop-ready') }} onDragLeave={(event) => event.currentTarget.classList.remove('drop-ready')} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); event.currentTarget.classList.remove('drop-ready'); void addFiles(event.dataTransfer.files) }}>
            <CloudUpload size={28} />
            <strong>选择或拖入企业资料</strong>
            <span>支持 PDF、OFD、Word、Excel 和图片，可一次拖入多个文件</span>
          </button>
          <div className="privacy-note"><Lock size={15} />资料仅用于当前项目，提取结果确认后才会进入标书</div>
        </section>
        <section className="asset-list-panel">
          <div className="section-heading-row"><div><span className="section-kicker">已上传 {uploaded.length} 份</span><h2>当前项目资料</h2></div><button className="secondary-button" onClick={() => inputRef.current?.click()}><Plus size={16} />继续上传</button></div>
          <div className="asset-list">
            {uploaded.length === 0 && <div className="asset-empty">还没有上传文件。营业执照、合同、名册确认后，会在编写标书时按章节插入。</div>}
            {uploaded.map((file) => {
              const extracting = extractingFiles.includes(file.name)
              const fileFacts = enterpriseFacts.filter((fact) => fact.source === file.name)
              const fileConfirmed = fileFacts.filter((fact) => fact.status === '已确认').length
              return (
                <div className="asset-file" key={file.id}>
                  <span className="file-icon"><FileText size={18} /></span>
                  <div>
                    <strong>{file.name}</strong>
                    <small>{extracting ? assetProgress?.detail ?? '正在提取信息…' : fileFacts.length ? `${fileConfirmed}/${fileFacts.length} 条已确认 · 可写入标书` : '未抽出结构化事实，可换一份更清晰的文件'}</small>
                  </div>
                  {extracting ? <LoaderCircle size={18} className="spin" /> : <CheckCircle2 size={18} className="success-icon" />}
                </div>
              )
            })}
          </div>
          {enterpriseFacts.length > 0 && (
            <div className="fact-candidates">
              <div className="fact-candidate-head">
                <div>
                  <span className="section-kicker">结构化候选</span>
                  <strong>逐项确认后才能写入标书</strong>
                </div>
                <div className="fact-candidate-actions">
                  <small>{confirmedCount}/{enterpriseFacts.length} 已确认</small>
                  {highConfidencePendingCount > 0 && (
                    <button className="text-button" onClick={() => {
                      onMaterialsChange({ ...materials, facts: materials.facts.map((fact) => fact.status !== '已确认' && fact.confidence >= 90 ? { ...fact, status: '已确认' } : fact) })
                      notify(`已确认 ${highConfidencePendingCount} 条高可信候选；低可信内容仍需逐项核对`)
                    }}>确认高可信项（{highConfidencePendingCount}）</button>
                  )}
                </div>
              </div>
              {enterpriseFacts.map((fact) => (
                <div className="fact-candidate" key={fact.id}>
                  <span>{fact.type}</span>
                  <div>
                    <strong>{fact.value}</strong>
                    <small>{fact.source} · {fact.confidence}% 可信度</small>
                  </div>
                  <button
                    className={fact.status === '已确认' ? 'confirmed' : ''}
                    onClick={() => onMaterialsChange({
                      ...materials,
                      facts: materials.facts.map((item) => item.id === fact.id ? { ...item, status: item.status === '已确认' ? '待确认' : '已确认' } : item),
                    })}
                  >
                    {fact.status === '已确认' ? <><Check size={14} />已确认</> : '确认'}
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            className="primary-button align-end"
            onClick={() => {
              if (pendingCount) notify(`已确认 ${confirmedCount} 条事实，还有 ${pendingCount} 条待确认。编写页只能插入已确认项。`)
              else if (confirmedCount) notify(`已带入 ${confirmedCount} 条已确认事实，可在编写页插入或按要求补全`)
              goTo('editor')
            }}
          >
            继续编写标书 <ArrowRight size={17} />
          </button>
        </section>
      </div> : <div className="reference-import">
        <input ref={referenceInputRef} className="visually-hidden" type="file" accept=".docx,.pdf" aria-hidden="true" tabIndex={-1} onChange={(event) => analyzeReference(event.target.files)} />
        {referenceStatus === 'idle' || (!referenceAnalysis && referenceStatus !== 'processing' && referenceStatus !== 'error') ? (
          <section className="reference-idle" onDragOver={(event) => { event.preventDefault(); event.currentTarget.classList.add('drop-ready') }} onDragLeave={(event) => event.currentTarget.classList.remove('drop-ready')} onDrop={(event) => { event.preventDefault(); event.currentTarget.classList.remove('drop-ready'); void analyzeReference(event.dataTransfer.files) }}>
            <FileClock size={28} />
            <strong>上传已有标书，识别目录和可复用段落</strong>
            <span>支持选择或拖入 DOCX、PDF。旧项目人员、金额、客户默认隔离，不会直接写入新标书。</span>
            <button className="primary-button" onClick={() => referenceInputRef.current?.click()}><Upload size={16} />选择或拖入参考标书</button>
          </section>
        ) : <>
        <section className="reference-source-panel">
          <div className="reference-file-head">
            <span className="reference-file-icon"><FileText size={22} /></span>
            <div><span>参考标书</span><strong>{referenceAnalysis?.fileName ?? '正在识别'}</strong><small>{referenceAnalysis ? `${referenceAnalysis.fileType} · ${referenceAnalysis.pageCount ? `${referenceAnalysis.pageCount} 页` : `${referenceAnalysis.paragraphCount} 个段落`} · 浏览器本地识别` : '文件不会上传服务器'}</small></div>
            <button className="secondary-button" onClick={() => referenceInputRef.current?.click()}><Upload size={15} />更换文件</button>
          </div>

          {referenceStatus === 'processing' ? <div className="reference-processing"><LoaderCircle className="spin" size={30} /><strong>正在本地识别目录与内容块…</strong><span>文件不会上传服务器，大文件可能需要 10–30 秒</span><div><i /><i /><i /></div></div> : referenceStatus === 'error' ? <div className="reference-error"><AlertTriangle size={28} /><strong>这份标书暂时无法解析</strong><p>{referenceError}</p><button className="secondary-button" onClick={() => referenceInputRef.current?.click()}>重新选择文件</button></div> : <>
            <div className="reference-stats"><div><strong>{referenceSections.filter((item) => item.level === 1).length}</strong><span>一级章节</span></div><div><strong>{nestedHeadingCount}</strong><span>二三级标题</span></div><div><strong>{referenceAnalysis?.tableCount ?? 0}</strong><span>表格</span></div><div><strong>{contentCandidates.length}</strong><span>内容候选</span></div></div>
            <div className="outline-heading"><div><ListTree size={17} /><span><strong>识别出的标书结构</strong><small>选择要用于新标书的章节</small></span></div><button onClick={() => setSelectedStructure(referenceSections.map((item) => item.id))}>全选</button></div>
            <div className="reference-outline">
              {referenceSections.map((section) => {
                const selected = selectedStructure.includes(section.id)
                return <button key={section.id} role="checkbox" aria-checked={selected} className={selected ? 'selected' : ''} onClick={() => toggleSelected(section.id, selectedStructure, setSelectedStructure)}><span className="outline-check">{selected && <Check size={13} />}</span><em>{section.number}</em><div><strong>{section.title}</strong><small>{section.children} 个子章节 · {section.source}</small></div><ChevronRight size={15} /></button>
              })}
              {!referenceSections.length && <div className="reference-empty"><FileSearch size={22} /><strong>没有识别到可靠章节</strong><span>可以更换带目录或标题样式的文件，或者在编辑器中手动建立目录。</span></div>}
            </div>
          </>}
        </section>

        <section className="reference-result-panel">
          <div className="reference-result-head"><div><span className="section-kicker">内容识别结果</span><h2>选择值得复用的内容</h2></div><span className="source-trace"><FileSearch size={15} />每项保留原文位置</span></div>
          {(referenceAnalysis?.warnings.length ?? 0) > 0 && <div className="parse-warnings"><AlertTriangle size={17} /><div><strong>解析结果需要复核</strong>{referenceAnalysis?.warnings.map((warning) => <span key={warning}>{warning}</span>)}</div></div>}
          <div className={(referenceAnalysis?.legacyFacts.length ?? 0) ? 'legacy-warning' : 'legacy-clear'}>{(referenceAnalysis?.legacyFacts.length ?? 0) ? <AlertTriangle size={19} /> : <CheckCircle2 size={19} />}<div><strong>{(referenceAnalysis?.legacyFacts.length ?? 0) ? `已识别 ${referenceAnalysis?.legacyFacts.length} 个旧项目事实` : '暂未识别到明确旧项目事实'}</strong><span>{(referenceAnalysis?.legacyFacts.length ?? 0) ? `${legacySummary || '项目专有内容'}；这些内容默认不复用。` : '仍建议人工检查人员、金额、日期和承诺后再采用内容。'}</span></div>{(referenceAnalysis?.legacyFacts.length ?? 0) > 0 && <button onClick={() => setLegacyOpen(true)}>查看清单</button>}</div>
          <div className="candidate-list">
            {contentCandidates.map((candidate) => {
              const selected = selectedContent.includes(candidate.id)
              return <button key={candidate.id} role="checkbox" aria-checked={selected} className={`candidate-row ${selected ? 'selected' : ''}`} onClick={() => toggleSelected(candidate.id, selectedContent, setSelectedContent)}><span className="candidate-check">{selected && <Check size={14} />}</span><div><span><strong>{candidate.title}</strong><em className={`candidate-risk risk-${candidate.risk}`}>{candidate.risk}风险</em></span><small>{candidate.type} · {candidate.source}</small><p>{candidate.note}</p></div><ChevronRight size={16} /></button>
            })}
            {!contentCandidates.length && <div className="reference-empty"><FileText size={22} /><strong>没有可推荐的长内容块</strong><span>仍可采用左侧识别出的目录结构。</span></div>}
          </div>
          <div className="reuse-policy"><Lock size={16} /><p><strong>采用时自动保护新项目</strong><span>旧事实转为项目变量或待补项；内容必须重新匹配本次招标要求和当前项目证据。</span></p></div>
          <div className="reference-actions"><button className="secondary-button" disabled={!selectedStructure.length} onClick={() => adoptReference([])}>只采用结构并进入编辑</button><button className="primary-button" disabled={!selectedStructure.length} onClick={() => adoptReference(selectedContent)}>采用所选内容并进入编辑 <ArrowRight size={17} /></button></div>
        </section>
        </>}
        {legacyOpen && referenceAnalysis && (
          <div className="project-dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setLegacyOpen(false)}>
            <section className="project-dialog" role="dialog" aria-modal="true" aria-labelledby="legacy-title">
              <header><div><span className="section-kicker">默认不复用</span><h2 id="legacy-title">旧项目事实清单</h2></div><button className="icon-button" onClick={() => setLegacyOpen(false)} aria-label="关闭清单"><X size={19} /></button></header>
              <div className="legacy-list">
                {referenceAnalysis.legacyFacts.map((fact) => (
                  <div key={fact.id}><span>{fact.type}</span><div><strong>{fact.value}</strong><small>{fact.source}</small></div></div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>}
    </div>
  )
}

function EditorPage({ projectName, document: editorDocument, onDocumentChange, fullscreen, onToggleFullscreen, notify, goTo, requirements, adoptedReference, updateAdoptedReference, clearAdoptedReference, materials, focusSectionId }: {
  projectName: string
  document: EditorDocument
  onDocumentChange: (document: EditorDocument) => void
  fullscreen: boolean
  onToggleFullscreen: () => void
  notify: (message: string, action?: string, onAction?: () => void) => void
  goTo: (view: ViewId) => void
  requirements: Requirement[]
  adoptedReference: AdoptedReference | null
  updateAdoptedReference: (reference: AdoptedReference) => void
  clearAdoptedReference: () => void
  materials: ProjectMaterials
  focusSectionId?: string
}) {
  const outline = editorDocument.outline
  const [activeSection, setActiveSection] = useState(() => {
    const withContent = outline.find((section) => !isTocSection(section) && (findContentForTitle(section.title, adoptedReference) || editorDocument.drafts[section.id]))
    return withContent?.id ?? outline[0]?.id ?? '1'
  })
  const [locked, setLocked] = useState(false)
  const [supplementPreview, setSupplementPreview] = useState<RequirementSupplement | null>(null)
  const [showMappingPicker, setShowMappingPicker] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [outlineOpen, setOutlineOpen] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 901px)').matches)
  const [workspace, setWorkspace] = useState<'write' | 'preview'>('write')
  const [requirementsOpen, setRequirementsOpen] = useState(false)
  const [styleOpen, setStyleOpen] = useState(false)
  const [materialsOpen, setMaterialsOpen] = useState(false)
  const [wordDialog, setWordDialog] = useState<WordPayload | null>(null)
  const [wordBusy, setWordBusy] = useState(false)
  const [wordDropActive, setWordDropActive] = useState(false)
  const [tableMenuOpen, setTableMenuOpen] = useState(false)
  const [tableRows, setTableRows] = useState(4)
  const [tableColumns, setTableColumns] = useState(3)
  const [findOpen, setFindOpen] = useState(false)
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [findResult, setFindResult] = useState<EditorFindResult>({ count: 0, current: 0 })
  const [imageBusy, setImageBusy] = useState(false)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const wordInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const findInputRef = useRef<HTMLInputElement>(null)
  const richEditorRef = useRef<RichChapterEditorHandle>(null)
  const toggleOutline = () => setOutlineOpen((open) => !open)
  const closeOutline = () => setOutlineOpen(false)
  const openOutline = () => setOutlineOpen(true)
  const openPreview = () => setWorkspace('preview')
  const openWrite = (sectionId?: string) => {
    if (sectionId) setActiveSection(sectionId)
    setWorkspace('write')
  }

  useEffect(() => {
    if (!outline.some((section) => section.id === activeSection)) setActiveSection(outline[0]?.id ?? '')
  }, [outline, activeSection])

  useEffect(() => {
    if (focusSectionId && outline.some((section) => section.id === focusSectionId)) {
      setActiveSection(focusSectionId)
      setWorkspace('write')
    }
  }, [focusSectionId, outline])

  useEffect(() => {
    if (renamingId) renameInputRef.current?.focus()
  }, [renamingId])

  useEffect(() => {
    if (fullscreen) setOutlineOpen(false)
  }, [fullscreen])

  useEffect(() => {
    const outlineQuery = window.matchMedia('(min-width: 901px)')
    const onOutline = () => setOutlineOpen(outlineQuery.matches)
    if (!outlineQuery.matches) setOutlineOpen(false)
    outlineQuery.addEventListener('change', onOutline)
    return () => outlineQuery.removeEventListener('change', onOutline)
  }, [])

  useEffect(() => {
    if (!outlineOpen && !requirementsOpen && !styleOpen && !materialsOpen && !wordDialog && !supplementPreview && !showMappingPicker && !findOpen && !tableMenuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (wordDialog) {
        setWordDialog(null)
        return
      }
      if (supplementPreview) setSupplementPreview(null)
      else if (showMappingPicker) setShowMappingPicker(false)
      else if (findOpen) setFindOpen(false)
      else if (tableMenuOpen) setTableMenuOpen(false)
      else if (styleOpen) setStyleOpen(false)
      else if (materialsOpen) setMaterialsOpen(false)
      else if (requirementsOpen) setRequirementsOpen(false)
      else if (outlineOpen) setOutlineOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [outlineOpen, requirementsOpen, styleOpen, materialsOpen, wordDialog, supplementPreview, showMappingPicker, findOpen, tableMenuOpen])

  useEffect(() => {
    if (!findOpen) return
    const frame = window.requestAnimationFrame(() => findInputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [findOpen])

  useEffect(() => {
    if (workspace !== 'write' || isTocSection(outline.find((section) => section.id === activeSection))) return
    const openFind = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'f') return
      event.preventDefault()
      setTableMenuOpen(false)
      setFindOpen(true)
    }
    window.addEventListener('keydown', openFind)
    return () => window.removeEventListener('keydown', openFind)
  }, [workspace, outline, activeSection])

  const activeIndex = outline.findIndex((section) => section.id === activeSection)
  const activeEditorSection = outline[activeIndex] ?? outline[0]
  const activeReferenceContent = activeEditorSection ? findContentForTitle(activeEditorSection.title, adoptedReference) : undefined
  const requirementMappings = adoptedReference?.requirementMappings ?? []
  const activeMapping = requirementMappings.find((mapping) => String(mapping.sectionId) === activeSection)
  const mappedRequirement = requirements.find((requirement) => requirement.id === activeMapping?.requirementId)
  const confirmedMappingCount = requirementMappings.filter((mapping) => mapping.status === '已确认').length
  const body = editorDocument.drafts[activeSection] ?? ''
  const confirmedReferenceContent = editorDocument.confirmedContentIds
  const chapterProgress = getChapterProgress(body)
  const bodySections = bodyOutline(outline)
  const completedChapterCount = bodySections.filter((section) => getChapterProgress(editorDocument.drafts[section.id]).state === 'complete').length
  const viewingToc = isTocSection(activeEditorSection)
  const hasToc = hasDocumentToc(editorDocument)
  const styleTemplate = normalizeStyleTemplate(editorDocument.styleTemplate)
  const setStyleTemplate = (template: typeof styleTemplate) => onDocumentChange({ ...editorDocument, styleTemplate: template })
  const readyFacts = confirmedFacts(materials)
  const waitingFacts = pendingFacts(materials)
  const sectionFacts = activeEditorSection ? factsRelevantToSection(activeEditorSection.title, readyFacts) : readyFacts
  const unusedSectionFacts = unusedFactsForBody(body, sectionFacts)
  const [variableDraft, setVariableDraft] = useState<ProjectVariables>(() => deriveVariables(materials, editorDocument.variables))

  useEffect(() => {
    if (!findOpen) return
    setFindResult(richEditorRef.current?.countMatches(findText) ?? { count: 0, current: 0 })
  }, [findOpen, findText, body])

  const insertMaterialFacts = (facts: EnterpriseFact[], message?: string) => {
    if (viewingToc) {
      notify('目录页不能插入资料')
      return
    }
    if (locked) {
      notify('内容已锁定。解锁后再插入资料')
      return
    }
    const unused = unusedFactsForBody(body, facts)
    if (!unused.length) {
      notify('这些资料已经在本章正文里')
      return
    }
    const previousBody = body
    onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: joinHtml(previousBody, factsToHtml(unused)) } })
    notify(message ?? `已插入 ${unused.length} 条已确认资料`, '撤销插入', () => {
      onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: previousBody } })
    })
  }

  const applyDocumentVariables = () => {
    if (locked) {
      notify('内容已锁定。解锁后再替换全文变量')
      return
    }
    const previous = normalizeVariables(editorDocument.variables)
    const next = normalizeVariables(variableDraft)
    const applied = applyVariablesToDrafts(editorDocument.drafts, previous, next)
    onDocumentChange({ ...editorDocument, drafts: applied.drafts, variables: next })
    notify(applied.count ? `已把企业名/人员写入全文，共替换 ${applied.count} 处` : '变量已保存。正文里还没有可替换的旧名称或 {{企业名称}} 标记', applied.count ? '撤销替换' : undefined, applied.count ? () => onDocumentChange({ ...editorDocument, drafts: editorDocument.drafts, variables: previous }) : undefined)
  }

  const insertVariablesBlock = () => {
    const html = variablesBlockHtml(normalizeVariables(variableDraft))
    if (!html) {
      notify('先填写企业名称或人员，再插入本章')
      return
    }
    if (viewingToc || locked) {
      notify(locked ? '内容已锁定。解锁后再插入' : '目录页不能插入资料')
      return
    }
    const previousBody = body
    onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: joinHtml(previousBody, html) }, variables: normalizeVariables(variableDraft) })
    notify('已把项目变量写入本章', '撤销插入', () => onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: previousBody } }))
  }

  const insertToc = () => {
    const next = insertDocumentToc(editorDocument)
    onDocumentChange(next)
    setActiveSection('toc')
    notify('已在正文最前面插入目录页')
  }

  const updateToc = () => {
    if (!hasToc) {
      notify('还没有目录页，请先插入')
      return
    }
    onDocumentChange(refreshDocumentToc(editorDocument))
    setActiveSection('toc')
    notify('目录已按当前章节更新')
  }

  const deleteToc = () => {
    if (!hasToc) return
    const previousDocument = editorDocument
    const previousSection = activeSection
    const next = removeDocumentToc(editorDocument)
    onDocumentChange(next)
    if (viewingToc) setActiveSection(next.outline[0]?.id ?? '')
    notify('已删除目录页，章节正文不受影响', '撤销删除', () => {
      onDocumentChange(previousDocument)
      setActiveSection(previousSection)
    })
  }

  const updateOutline = (nextOutline: BidSection[], extra?: Partial<EditorDocument>) => {
    onDocumentChange({ ...editorDocument, outline: nextOutline, ...extra })
  }

  const updateBody = (value: string) => {
    onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: value } })
  }

  const insertTable = () => {
    if (locked || viewingToc) return
    const previousBody = body
    richEditorRef.current?.insertTable(tableRows, tableColumns)
    setTableMenuOpen(false)
    notify(`已插入 ${tableRows} 行 × ${tableColumns} 列表格`, '撤销插入', () => {
      onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: previousBody } })
    })
  }

  const insertImageFile = async (file: File) => {
    if (locked || viewingToc) return
    const previousBody = body
    setImageBusy(true)
    try {
      const source = await prepareEditorImage(file)
      richEditorRef.current?.insertImage(source, file.name.replace(/\.[^.]+$/, '') || '正文图片')
      notify(`已插入图片“${file.name}”并自动优化尺寸`, '撤销插入', () => {
        onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: previousBody } })
      })
    } catch (error) {
      notify(error instanceof Error ? error.message : '图片插入失败')
    } finally {
      setImageBusy(false)
    }
  }

  const findInChapter = (direction: 'next' | 'previous' = 'next') => {
    if (!findText) {
      findInputRef.current?.focus()
      return
    }
    setFindResult(richEditorRef.current?.find(findText, direction) ?? { count: 0, current: 0 })
  }

  const replaceCurrentMatch = () => {
    if (!findText) return
    const result = richEditorRef.current?.replaceCurrent(findText, replaceText) ?? { count: 0, current: 0 }
    setFindResult(result)
    if (!result.count && !findResult.count) notify(`本章没有找到“${findText}”`)
  }

  const replaceAllMatches = () => {
    if (!findText) return
    const previousBody = body
    const result = richEditorRef.current?.replaceAll(findText, replaceText) ?? { count: 0, current: 0, replaced: 0 }
    setFindResult(result)
    if (!result.replaced) {
      notify(`本章没有找到“${findText}”`)
      return
    }
    notify(`已在本章替换 ${result.replaced} 处`, '撤销全部替换', () => {
      onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [activeSection]: previousBody } })
    })
  }

  const offerWordPayload = (payload: WordPayload) => {
    if (payload.sections.length > 1) {
      setWordDialog(payload)
      return true
    }
    updateBody(joinHtml(body, combinedPayloadHtml(payload)))
    notify(payload.sourceName === '剪贴板' ? '已从 Word 粘贴到当前章节' : `已导入“${payload.sourceName}”到当前章节`)
    return true
  }

  const applyWord = (mode: WordApplyMode) => {
    if (!wordDialog) return
    const previous = editorDocument
    const result = applyWordPayload(previous, activeSection, wordDialog, mode)
    onDocumentChange(result.document)
    setActiveSection(result.focusId)
    setWordDialog(null)
    const stats = describeWordPayload(wordDialog)
    const labels = { insert: '已插入当前章节', split: `已按标题拆成 ${wordDialog.sections.length} 个章节`, replace: '已用 Word 文档替换整本目录' }
    notify(stats.large ? `${labels[mode]}。大文档按章加载，可先在预览里通读。` : labels[mode], '撤销', () => {
      onDocumentChange(previous)
      setActiveSection(activeSection)
    })
    if (mode !== 'insert') setWorkspace('preview')
  }

  const importWordFile = async (file: File) => {
    if (locked) {
      notify('内容已锁定。解锁后再导入 Word')
      return
    }
    setWordBusy(true)
    notify(`正在解析“${file.name}”…`)
    try {
      offerWordPayload(await importDocxFile(file))
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Word 文档导入失败')
    } finally {
      setWordBusy(false)
    }
  }

  const takeDroppedWord = (event: { preventDefault(): void; dataTransfer?: DataTransfer | null }) => {
    event.preventDefault()
    setWordDropActive(false)
    const file = event.dataTransfer?.files?.[0]
    if (!file) return
    const name = file.name.toLowerCase()
    if (!name.endsWith('.docx') && !name.endsWith('.doc')) {
      notify('请拖入 Word 文件（.docx）。旧版 .doc 请先另存为 DOCX。')
      return
    }
    void importWordFile(file)
  }

  const handleStructuredPaste = (html: string) => {
    const payload = payloadFromHtml(html, '剪贴板')
    if (payload.sections.length > 1) return offerWordPayload(payload)
    return false
  }

  const splitCurrentChapter = () => {
    const pieces = splitOversizedSections(splitHtmlByHeadings(draftToHtml(body)))
    if (pieces.length <= 1) {
      notify('本章没有更多可拆的标题，可以先加小标题再拆')
      return
    }
    const previous = editorDocument
    const result = applyWordPayload(previous, activeSection, { sourceName: '当前章节', html: '', sections: pieces, warnings: [] }, 'split')
    onDocumentChange(result.document)
    setActiveSection(result.focusId)
    notify(`已把本章拆成 ${pieces.length} 节`, '撤销', () => {
      onDocumentChange(previous)
      setActiveSection(activeSection)
    })
  }

  const chapterLong = estimateTextLength(body) >= 8000

  const beginRename = (section: BidSection) => {
    setRenamingId(section.id)
    setRenameValue(section.title)
  }

  const commitRename = () => {
    if (renamingId == null) return
    const index = outline.findIndex((section) => section.id === renamingId)
    if (index >= 0) updateOutline(renameOutlineSection(outline, index, renameValue))
    setRenamingId(null)
  }

  const addSection = (mode: 'sibling' | 'child') => {
    const existing = new Set(outline.map((section) => section.id))
    const next = addOutlineSection(outline, Math.max(0, activeIndex), mode)
    const created = next.find((section) => !existing.has(section.id)) ?? next[next.length - 1]
    updateOutline(next, { drafts: { ...editorDocument.drafts, [created.id]: '' } })
    setActiveSection(created.id)
    beginRename(created)
    notify(mode === 'child' ? '已添加子章节，可直接改标题' : '已添加章节，可直接改标题')
  }

  const removeActiveSection = () => {
    const section = activeEditorSection
    if (!section) return
    if (isTocSection(section)) {
      notify('目录页会随章节自动更新，不能删除')
      return
    }
    if (bodyOutline(outline).length <= 1) {
      notify('至少保留一个正文章节')
      return
    }
    const previousDocument = editorDocument
    const previousSection = activeSection
    const next = deleteOutlineSection(outline, activeIndex)
    const remaining = new Set(next.map((section) => section.id))
    const drafts = Object.fromEntries(Object.entries(editorDocument.drafts).filter(([id]) => remaining.has(id)))
    updateOutline(next, { drafts })
    setActiveSection(next[Math.max(0, activeIndex - 1)]?.id ?? next[0].id)
    notify(`已删除“${section.title}”及其下级章节`, '撤销删除', () => {
      onDocumentChange(previousDocument)
      setActiveSection(previousSection)
    })
  }

  const saveMapping = (mapping: ReferenceRequirementMapping | null) => {
    if (!adoptedReference || !activeEditorSection) return
    const otherMappings = requirementMappings.filter((item) => String(item.sectionId) !== activeSection)
    updateAdoptedReference({
      ...adoptedReference,
      requirementMappings: mapping ? [...otherMappings, mapping] : otherMappings,
    })
  }

  const confirmSuggestedMapping = () => {
    if (!activeMapping) return
    saveMapping({ ...activeMapping, status: '已确认' })
    notify('章节与招标要求的映射已确认')
  }

  const chooseRequirement = (requirement: Requirement) => {
    if (!activeEditorSection) return
    saveMapping({
      sectionId: Number(activeEditorSection.id),
      requirementId: requirement.id,
      confidence: 100,
      reason: '由用户根据本次招标文件手动确认',
      status: '已确认',
      method: '手动',
    })
    setShowMappingPicker(false)
    notify(`已将本章关联到“${requirement.title}”`)
  }

  const openSupplementPreview = () => {
    const requirement = adoptedReference
      ? mappedRequirement
      : matchRequirementToSection(activeEditorSection?.title ?? '', requirements)
    if (adoptedReference && !activeMapping) {
      setShowMappingPicker(true)
      notify('先选择本章响应的招标要求，再检查内容缺项')
      return
    }
    if (!requirement || !activeEditorSection) {
      notify('还没有可检查的招标要求。请先导入招标文件。')
      return
    }
    if (locked) {
      notify('当前内容已锁定。解锁后才能生成修改建议')
      return
    }
    if (activeMapping?.status === '建议') {
      saveMapping({ ...activeMapping, status: '已确认' })
    }
    setSupplementPreview(buildRequirementSupplement(requirement, activeEditorSection.title, htmlToPlainText(body), readyFacts))
  }

  const applySupplement = () => {
    if (!supplementPreview) return
    if (supplementPreview.target === '交付设置') {
      setSupplementPreview(null)
      goTo('delivery')
      notify('已转到交付文件，请检查 PDF 格式和大小限制')
      return
    }
    if (!supplementPreview.proposal) {
      setSupplementPreview(null)
      notify('当前正文已覆盖这条要求的全部检查要点')
      return
    }
    const sectionId = activeSection
    const previousBody = body
    const nextBody = joinHtml(previousBody, supplementPreview.proposal)
    onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [sectionId]: nextBody } })
    const addedCount = supplementPreview.points.filter((point) => point.status === '待补充').length
    setSupplementPreview(null)
    notify(`已补充 ${addedCount} 个要求要点，正文已自动保存`, '撤销补充', () => {
      onDocumentChange({ ...editorDocument, drafts: { ...editorDocument.drafts, [sectionId]: previousBody } })
    })
  }

  const sectionState = (section: BidSection) => {
    if (isTocSection(section)) return 'toc'
    if (findContentForTitle(section.title, adoptedReference)) return 'reference-content'
    if (adoptedReference) return 'reference-structure'
    const progress = getChapterProgress(editorDocument.drafts[section.id])
    if (progress.state === 'complete') return 'done'
    if (progress.state === 'writing') return 'writing'
    if (section.id === activeSection) return 'active'
    return 'draft'
  }

  return (
    <div className={`editor-shell page-enter ${fullscreen ? 'is-fullscreen' : ''} ${!outlineOpen && !fullscreen ? 'nav-collapsed' : ''} ${workspace === 'preview' ? 'is-previewing' : 'is-writing'}`}>
      <input
        id="word-import-input"
        ref={wordInputRef}
        className="visually-hidden"
        type="file"
        accept=".docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importWordFile(file) }}
      />
      <input
        ref={imageInputRef}
        className="visually-hidden"
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void insertImageFile(file) }}
      />
      {fullscreen && (
        <div className="editor-fullscreen-bar">
          <div>
            <span className="section-kicker">全屏编写</span>
            <strong>{projectName}</strong>
          </div>
          <div>
            <button className={`secondary-button ${outlineOpen ? 'is-active' : ''}`} aria-expanded={outlineOpen} aria-controls="bid-outline" onClick={toggleOutline}><ListTree size={15} />目录</button>
            <div className="workspace-switch" role="tablist" aria-label="编写或预览">
              <button className={workspace === 'write' ? 'active' : ''} onClick={() => openWrite()}>编写</button>
              <button className={workspace === 'preview' ? 'active' : ''} onClick={openPreview}>整本预览</button>
            </div>
            <button className="secondary-button" onClick={onToggleFullscreen}><Minimize2 size={15} />退出全屏</button>
          </div>
        </div>
      )}
      <aside id="bid-outline" className={`chapter-tree ${outlineOpen ? 'is-open' : ''}`}>
        <div className="panel-label">
          <span>标书目录</span>
          <div className="chapter-label-actions">
            <button className="text-button" onClick={() => addSection('sibling')}><Plus size={14} />章节</button>
            <button className="icon-button" onClick={closeOutline} aria-label="收起目录"><PanelLeftClose size={17} /></button>
          </div>
        </div>
        <div className="outline-edit-bar" role="toolbar" aria-label="目录编辑">
          <button disabled={viewingToc || activeIndex <= (hasToc ? 1 : 0)} onClick={() => updateOutline(moveOutlineSubtree(outline, activeIndex, -1))} aria-label="上移章节" title="上移"><ChevronUp size={15} /></button>
          <button disabled={viewingToc || activeIndex < 0 || activeIndex >= outline.length - 1} onClick={() => updateOutline(moveOutlineSubtree(outline, activeIndex, 1))} aria-label="下移章节" title="下移"><ChevronDown size={15} /></button>
          <button disabled={viewingToc || !canIndentSection(outline, activeIndex)} onClick={() => updateOutline(indentOutlineSection(outline, activeIndex))} aria-label="降为子章节" title="降为子章节"><ChevronRight size={15} /></button>
          <button disabled={viewingToc || !activeEditorSection || activeEditorSection.level <= 1} onClick={() => updateOutline(outdentOutlineSection(outline, activeIndex))} aria-label="升为上级章节" title="升为上级章节"><ChevronLeft size={15} /></button>
          <button disabled={viewingToc || !activeEditorSection} onClick={() => activeEditorSection && beginRename(activeEditorSection)} aria-label="重命名章节" title="重命名"><Pencil size={14} /></button>
          <button disabled={!activeEditorSection || viewingToc || activeEditorSection.level >= 4} onClick={() => addSection('child')} aria-label="添加子章节" title="添加子章节"><CornerDownRight size={15} /></button>
          <button className="danger-text" disabled={viewingToc || bodyOutline(outline).length <= 1} onClick={removeActiveSection} aria-label="删除章节" title="删除章节"><Trash2 size={14} /></button>
        </div>
        <div className="toc-action-bar" role="toolbar" aria-label="目录页">
          <button disabled={hasToc} onClick={insertToc} title="在正文最前面插入目录页">插入目录</button>
          <button disabled={!hasToc} onClick={updateToc} title="按当前章节树更新目录页">更新</button>
          <button className="danger-text" disabled={!hasToc} onClick={deleteToc} title="从标书中删除目录页">删除</button>
        </div>
        <div className="chapter-list" role="tree" aria-label="标书导航结构">
          {outline.map((section) => {
            const state = sectionState(section)
            const selected = activeSection === section.id
            return (
              <div key={section.id} className={`chapter-row ${selected ? 'active' : ''} chapter-${state} reference-level-${Math.min(3, section.level)}`} role="treeitem" aria-selected={selected}>
                <button className="chapter-select" onClick={() => { setActiveSection(section.id); if (!fullscreen && window.matchMedia('(max-width: 900px)').matches) closeOutline() }}>
                  <span>{state === 'toc' ? '目' : state === 'done' ? <Check size={13} /> : state === 'writing' ? '写' : state === 'reference-content' ? '参' : state === 'reference-structure' ? '构' : '•'}</span>
                  <div>
                    <small>{section.number}</small>
                    {renamingId === section.id ? (
                      <input
                        ref={renameInputRef}
                        value={renameValue}
                        aria-label="章节标题"
                        onChange={(event) => setRenameValue(event.target.value)}
                        onClick={(event) => event.stopPropagation()}
                        onBlur={commitRename}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') { event.preventDefault(); commitRename() }
                          if (event.key === 'Escape') setRenamingId(null)
                        }}
                      />
                    ) : section.title}
                  </div>
                </button>
                {selected && <button className="chapter-rename" onClick={() => beginRename(section)} aria-label={`重命名 ${section.title}`}><Pencil size={12} /></button>}
              </div>
            )
          })}
        </div>
        <div className="chapter-footer">
          <span>达到建议字数</span>
          <strong>{completedChapterCount}/{bodySections.length}</strong>
          <div className="mini-progress"><span style={{ width: `${bodySections.length ? completedChapterCount / bodySections.length * 100 : 0}%` }} /></div>
        </div>
      </aside>
      {outlineOpen && <button className="outline-scrim" onClick={closeOutline} aria-label="关闭目录" />}

      <section
        className={`document-canvas ${wordDropActive ? 'is-word-drop' : ''}`}
        onDragEnter={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setWordDropActive(true) } }}
        onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
        onDragLeave={(event) => { if (event.currentTarget === event.target) setWordDropActive(false) }}
        onDrop={takeDroppedWord}
      >
        <div className="document-toolbar">
          <div className="toolbar-left">
            {!fullscreen && <button className="tool-button" onClick={openOutline} aria-label="打开目录"><ListTree size={15} /></button>}
            {!fullscreen && (
              <div className="workspace-switch" role="tablist" aria-label="编写或预览">
                <button className={workspace === 'write' ? 'active' : ''} onClick={() => openWrite()}>编写</button>
                <button className={workspace === 'preview' ? 'active' : ''} onClick={openPreview}>整本预览</button>
              </div>
            )}
            {workspace === 'write' && <>
              <span />
              <select
                className="block-style-select"
                aria-label="段落样式"
                disabled={locked || viewingToc}
                defaultValue=""
                onChange={(event) => {
                  const value = event.currentTarget.value
                  if (value) richEditorRef.current?.applyCommand('formatBlock', value)
                  event.currentTarget.value = ''
                }}
              >
                <option value="" disabled>段落样式</option>
                <option value="p">正文</option>
                <option value="h2">二级标题</option>
                <option value="h3">三级标题</option>
                <option value="h4">四级标题</option>
              </select>
              <button className="tool-button" disabled={locked || viewingToc} onClick={() => richEditorRef.current?.applyCommand('bold')} aria-label="加粗"><strong>B</strong></button>
              <button className="tool-button" disabled={locked || viewingToc} onClick={() => richEditorRef.current?.applyCommand('italic')} aria-label="斜体"><em>I</em></button>
              <button className="tool-button" disabled={locked || viewingToc} onClick={() => richEditorRef.current?.applyCommand('insertUnorderedList')} aria-label="项目符号"><List size={14} /></button>
              <button className="tool-button" disabled={locked || viewingToc} onClick={() => richEditorRef.current?.applyCommand('insertOrderedList')} aria-label="编号列表"><ListOrdered size={14} /></button>
              <button className={`tool-button ${tableMenuOpen ? 'is-active' : ''}`} disabled={locked || viewingToc} onClick={() => { setTableMenuOpen((open) => !open); setFindOpen(false) }} aria-label="插入表格" aria-expanded={tableMenuOpen} aria-controls="table-insert-panel"><Table2 size={15} /></button>
              <button className="tool-button" disabled={locked || viewingToc || imageBusy} onClick={() => imageInputRef.current?.click()} aria-label="插入图片"><ImagePlus size={15} />{imageBusy && <LoaderCircle className="spin" size={13} />}</button>
              <button className={`tool-button ${findOpen ? 'is-active' : ''}`} disabled={viewingToc} onClick={() => { setFindOpen((open) => !open); setTableMenuOpen(false) }} aria-label="查找替换" aria-expanded={findOpen} aria-controls="find-replace-bar"><Search size={15} /></button>
              <span />
              <label
                className={`tool-button word-import ${locked || wordBusy ? 'is-disabled' : ''}`}
                htmlFor={locked || wordBusy ? undefined : 'word-import-input'}
                onClick={() => { if (locked) notify('内容已锁定。解锁后再导入 Word') }}
              >
                <FileType size={14} />{wordBusy ? '正在解析…' : '从 Word 导入'}
              </label>
            </>}
          </div>
          <div className="toolbar-right">
            {workspace === 'write' && <button className={`lock-button ${locked ? 'locked' : ''}`} onClick={() => { setLocked(!locked); notify(locked ? '内容块已解锁' : '内容块已锁定，后续生成不会修改') }}><Lock size={15} />{locked ? '已锁定' : '锁定内容'}</button>}
            <button className={`secondary-button ${styleOpen ? 'is-active' : ''}`} onClick={() => { setStyleOpen(true); setRequirementsOpen(false); setMaterialsOpen(false) }}><Type size={15} />格式</button>
            <button className={`secondary-button ${materialsOpen ? 'is-active' : ''}`} onClick={() => { setMaterialsOpen(true); setStyleOpen(false); setRequirementsOpen(false) }}><FolderOpen size={15} />资料{readyFacts.length ? ` ${readyFacts.length}` : ''}</button>
            <button className="secondary-button" onClick={() => { setRequirementsOpen(true); setStyleOpen(false); setMaterialsOpen(false) }}><FileSearch size={15} />要求</button>
            {!fullscreen && <button className="secondary-button" onClick={onToggleFullscreen}><Maximize2 size={15} />全屏</button>}
          </div>
        </div>
        {workspace === 'write' && tableMenuOpen && <div id="table-insert-panel" className="table-insert-panel" role="group" aria-label="设置表格行列">
          <Table2 size={17} />
          <strong>插入表格</strong>
          <label>行数<input type="number" min="2" max="12" value={tableRows} onChange={(event) => setTableRows(Math.min(12, Math.max(2, Number(event.target.value) || 2)))} /></label>
          <span>×</span>
          <label>列数<input type="number" min="2" max="8" value={tableColumns} onChange={(event) => setTableColumns(Math.min(8, Math.max(2, Number(event.target.value) || 2)))} /></label>
          <small>首行作为表头，插入后可直接修改单元格</small>
          <button className="primary-button" onClick={insertTable}>插入 {tableRows} × {tableColumns} 表格</button>
          <button className="icon-button" onClick={() => setTableMenuOpen(false)} aria-label="关闭表格设置"><X size={16} /></button>
        </div>}
        {workspace === 'write' && findOpen && <div id="find-replace-bar" className="find-replace-bar" role="search" aria-label="在当前章节查找替换">
          <Search size={16} />
          <label><span className="visually-hidden">查找内容</span><input ref={findInputRef} value={findText} onChange={(event) => setFindText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); findInChapter(event.shiftKey ? 'previous' : 'next') } }} placeholder="查找本章内容" /></label>
          <span className="find-count" aria-live="polite">{findText ? findResult.count ? `${findResult.current || '–'} / ${findResult.count}` : '0 处' : '输入关键词'}</span>
          <button className="icon-button" disabled={!findResult.count} onClick={() => findInChapter('previous')} aria-label="上一处"><ChevronUp size={16} /></button>
          <button className="icon-button" disabled={!findResult.count} onClick={() => findInChapter('next')} aria-label="下一处"><ChevronDown size={16} /></button>
          <span className="find-divider" />
          <label><span className="visually-hidden">替换为</span><input value={replaceText} onChange={(event) => setReplaceText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); replaceCurrentMatch() } }} placeholder="替换为" /></label>
          <button disabled={locked || !findResult.count} onClick={replaceCurrentMatch}>替换</button>
          <button disabled={locked || !findResult.count} onClick={replaceAllMatches}>全部替换</button>
          <button className="icon-button" onClick={() => { setFindOpen(false); richEditorRef.current?.focus() }} aria-label="关闭查找替换"><X size={16} /></button>
        </div>}
        {workspace === 'preview' ? (
          <BidDocumentPreview projectName={projectName} outline={outline} drafts={editorDocument.drafts} activeSectionId={activeSection} onSelectSection={setActiveSection} onEditSection={(sectionId) => openWrite(sectionId)} styleTemplate={styleTemplate} />
        ) : <>
        {adoptedReference && <div className="reference-adopt-banner"><FileClock size={18} /><div><strong>正在使用参考标书结构</strong><span>{adoptedReference.fileName} · {outline.length} 个章节 · {requirementMappings.length} 个已找到招标要求 · {adoptedReference.legacyFacts.length} 个旧事实已隔离</span></div><button onClick={() => { clearAdoptedReference(); goTo('assets'); notify('已移除参考标书结构，可重新选择。当前目录仍保留，可继续编辑。') }}>重新选择</button></div>}
        <article className={`document-page styled-doc heading-${headingRole(activeEditorSection?.level ?? 1)} ${viewingToc ? 'is-toc' : ''}`} style={styleTemplateToCssVars(styleTemplate)}>
          {viewingToc ? <DocumentTocPage outline={outline} onSelect={setActiveSection} onUpdate={updateToc} onDelete={deleteToc} /> : <>
          <span className="page-number">{activeEditorSection?.source || `${activeEditorSection?.number ?? ''}`}</span>
          <div className="doc-breadcrumb">{outlineBreadcrumb(outline, activeSection) || projectName}</div>
          {activeEditorSection && renamingId === activeEditorSection.id ? (
            <input className="section-title-input" value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onBlur={commitRename} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); commitRename() } }} aria-label="编辑章节标题" />
          ) : (
            <h2 onDoubleClick={() => activeEditorSection && beginRename(activeEditorSection)}>{activeEditorSection ? `${activeEditorSection.number} ${activeEditorSection.title}` : '未选择章节'}</h2>
          )}
          <div className={`coverage-banner ${adoptedReference ? activeMapping?.status === '已确认' ? 'mapping-confirmed' : 'needs-mapping' : ''}`}>
            {adoptedReference ? activeMapping?.status === '已确认' ? <CheckCircle2 size={16} /> : activeMapping ? <Sparkles size={16} /> : <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            <span>{adoptedReference ? activeMapping ? activeMapping.status === '已确认' ? `已匹配：${mappedRequirement?.type ?? '招标要求'}` : `建议匹配：${mappedRequirement?.type ?? '招标要求'} · ${activeMapping.confidence}%` : '未找到可靠匹配，请选择本章响应的要求' : '可直接改目录结构，双击标题即可重命名'}</span>
            <button onClick={() => adoptedReference ? setShowMappingPicker(true) : beginRename(activeEditorSection)}>{adoptedReference ? activeMapping ? '查看或更换' : '选择要求' : '重命名本章'}</button>
          </div>
          {!viewingToc && unusedSectionFacts.length > 0 && <div className="materials-hint"><FolderOpen size={15} /><span>本章可写入 {unusedSectionFacts.length} 条已确认资料{sectionFacts.length !== readyFacts.length ? `（按“${activeEditorSection?.title}”匹配）` : ''}</span><button onClick={() => insertMaterialFacts(unusedSectionFacts, `已把 ${unusedSectionFacts.length} 条资料写入“${activeEditorSection?.title}”`)}>插入本章</button></div>}
          {adoptedReference && !activeReferenceContent && !draftHasContent(body) ? <div className="structure-only-block"><ListTree size={26} /><strong>这里只采用了章节结构</strong><p>没有复制旧标书正文。可先插入已确认项目资料，或按招标要求生成不含旧项目事实的草稿。</p><div className="structure-only-actions">{unusedSectionFacts.length > 0 && <button className="secondary-button" onClick={() => insertMaterialFacts(unusedSectionFacts)}>插入已确认资料</button>}<button className="primary-button" onClick={openSupplementPreview}><WandSparkles size={16} />检查要求并生成草稿</button></div></div> : <div className={`content-block ${locked ? 'is-locked' : ''} ${activeReferenceContent ? 'reference-content-block' : ''}`}>
            <div className="block-meta"><span>{activeReferenceContent ? <FileClock size={14} /> : <Sparkles size={14} />}{activeReferenceContent ? `参考内容 · ${confirmedReferenceContent.includes(activeReferenceContent.id) ? '已确认' : '待确认'}` : '当前章节正文'}</span><small>{activeReferenceContent ? `${adoptedReference?.fileName} · ${activeReferenceContent.source}` : `${chapterProgress.characters.toLocaleString('zh-CN')} 字 · 建议目标 ${chapterProgress.target.toLocaleString('zh-CN')} 字`}</small></div>
            <div className={`chapter-writing-progress state-${chapterProgress.state}`} aria-label={`本章 ${chapterProgress.characters} 字，建议目标 ${chapterProgress.target} 字`}>
              <span>{chapterProgress.state === 'complete' ? '已达建议字数' : chapterProgress.state === 'writing' ? '正在编写' : '尚未编写'}</span>
              <div><i style={{ width: `${chapterProgress.percentage}%` }} /></div>
              <strong>{chapterProgress.percentage}%</strong>
            </div>
            {activeReferenceContent?.risk === '高' && <div className="reference-risk-inline"><AlertTriangle size={15} />该内容含旧项目事实，替换并核对证据后才能确认</div>}
            {chapterLong && <div className="chapter-size-note"><AlertTriangle size={15} /><span>本章较长，建议按小标题拆开后再改，编辑会更顺。</span><button onClick={splitCurrentChapter}>按标题拆开</button></div>}
            <RichChapterEditor ref={richEditorRef} key={activeSection} value={draftToHtml(body)} disabled={locked} ariaLabel={`${activeEditorSection?.title ?? '章节'}正文`} onChange={updateBody} onStructuredPaste={handleStructuredPaste} />
            <div className="block-actions">{activeReferenceContent && !confirmedReferenceContent.includes(activeReferenceContent.id) && <button className="confirm-reference" onClick={() => { const contentId = activeReferenceContent.id; onDocumentChange({ ...editorDocument, confirmedContentIds: [...confirmedReferenceContent, contentId] }); notify('参考内容已确认进入当前项目，可随时撤销', '撤销采用', () => onDocumentChange({ ...editorDocument, confirmedContentIds: confirmedReferenceContent.filter((id) => id !== contentId) })) }}><Check size={15} />确认采用当前内容</button>}{unusedSectionFacts.length > 0 && <button onClick={() => insertMaterialFacts(unusedSectionFacts)}><FolderOpen size={15} />插入已确认资料</button>}<button onClick={openSupplementPreview}><WandSparkles size={15} />{activeMapping?.status === '建议' ? '确认要求并检查缺项' : '按要求检查并补全'}</button><button onClick={() => addSection('sibling')}>在其后添加章节</button></div>
          </div>}
          </>}
        </article>
        </>}
      </section>

      {styleOpen && <button className="side-scrim" onClick={() => setStyleOpen(false)} aria-label="关闭格式设置" />}
      {styleOpen && <StyleTemplatePanel template={styleTemplate} onChange={setStyleTemplate} onClose={() => setStyleOpen(false)} notify={notify} />}
      {materialsOpen && <button className="side-scrim" onClick={() => setMaterialsOpen(false)} aria-label="关闭项目资料" />}
      {materialsOpen && (
        <aside id="bid-materials-panel" className="editor-side is-open is-materials" role="dialog" aria-label="项目资料">
          <div className="panel-tabs">
            <button className="active">资料</button>
            <button className="icon-button side-close" onClick={() => setMaterialsOpen(false)} aria-label="关闭项目资料"><X size={16} /></button>
          </div>
          <div className="evidence-panel materials-panel-body">
            <div className="variable-card">
              <span>项目变量</span>
              <p>改企业名称或人员后写入全文，会替换旧值和 {'{{企业名称}}'} 这类标记。</p>
              <label>企业名称<input value={variableDraft.company} onChange={(event) => setVariableDraft((current) => ({ ...current, company: event.target.value }))} placeholder="从已确认资料带入" /></label>
              <label>统一社会信用代码<input value={variableDraft.creditCode} onChange={(event) => setVariableDraft((current) => ({ ...current, creditCode: event.target.value }))} /></label>
              <label>法定代表人<input value={variableDraft.legalPerson} onChange={(event) => setVariableDraft((current) => ({ ...current, legalPerson: event.target.value }))} /></label>
              <label>项目经理<input value={variableDraft.manager} onChange={(event) => setVariableDraft((current) => ({ ...current, manager: event.target.value }))} /></label>
              <div className="variable-actions">
                <button className="text-button" onClick={() => setVariableDraft(deriveVariables(materials, emptyVariables()))}>从资料填充</button>
                <button className="secondary-button" onClick={insertVariablesBlock}>插入本章</button>
                <button className="primary-button" onClick={applyDocumentVariables}>写入全文</button>
              </div>
            </div>
            <div className="materials-summary">
              <span>已确认 {readyFacts.length} / {materials.facts.length}</span>
              <p>{readyFacts.length ? '点一条即可写入当前章节；不会改未确认的候选。' : '项目资料里确认过的企业名称、业绩、人员会出现在这里。'}</p>
              {unusedSectionFacts.length > 0 && <button className="primary-button wide" onClick={() => insertMaterialFacts(unusedSectionFacts, `已把 ${unusedSectionFacts.length} 条资料写入“${activeEditorSection?.title}”`)}>插入本章相关 {unusedSectionFacts.length} 条</button>}
            </div>
            <div className="materials-fact-list">
              {readyFacts.map((fact) => {
                const used = bodyContainsFact(body, fact)
                return (
                  <button key={fact.id} className={`materials-fact ${used ? 'is-used' : ''}`} onClick={() => insertMaterialFacts([fact], `已插入${fact.type}“${fact.value}”`)}>
                    <span>{fact.type}</span>
                    <div>
                      <strong>{fact.value}</strong>
                      <small>{fact.source}{used ? ' · 已在本章' : ''}</small>
                    </div>
                    <ChevronRight size={15} />
                  </button>
                )
              })}
              {readyFacts.length === 0 && (
                <div className="materials-empty">
                  <FolderOpen size={22} />
                  <strong>{waitingFacts.length ? '还有资料待确认' : '还没有项目资料'}</strong>
                  <span>{waitingFacts.length ? `${waitingFacts.length} 条候选还在项目资料页，确认后才能插入正文。` : '上传营业执照、合同或名册，并逐条确认。'}</span>
                  <button className="secondary-button" onClick={() => goTo('assets')}>去项目资料</button>
                </div>
              )}
            </div>
            {waitingFacts.length > 0 && readyFacts.length > 0 && (
              <button className="materials-pending" onClick={() => goTo('assets')}>还有 {waitingFacts.length} 条待确认 <ChevronRight size={15} /></button>
            )}
          </div>
        </aside>
      )}
      {requirementsOpen && <button className="side-scrim" onClick={() => setRequirementsOpen(false)} aria-label="关闭要求面板" />}
      {requirementsOpen && <aside id="bid-side-panel" className="editor-side is-open is-requirements" role="dialog" aria-label="章节要求">
        <div className="panel-tabs">
          <button className="active">要求</button>
          <button className="icon-button side-close" onClick={() => setRequirementsOpen(false)} aria-label="关闭要求面板"><X size={16} /></button>
        </div>
        <div className="evidence-panel">
        <div className={`score-card ${adoptedReference ? activeMapping ? 'has-mapping' : 'no-mapping' : ''}`}>
          <span>{adoptedReference ? activeMapping ? `${activeMapping.status}映射 · ${activeMapping.method}` : '当前状态 · 未映射' : '当前章节'}</span>
          <h3>{adoptedReference ? mappedRequirement?.title ?? '本章还没有对应招标要求' : activeEditorSection ? `${activeEditorSection.number} ${activeEditorSection.title}` : '请选择章节'}</h3>
          <p>{adoptedReference ? activeMapping ? `${activeMapping.reason}。来源：${mappedRequirement?.source ?? '待确认'}` : '选择本章要响应的要求后，系统才能检查覆盖情况并按评分点补全。' : '左侧目录就是标书导航。可增删章节、调整层级，全屏后只保留编写区。'}</p>
          {adoptedReference ? <><div className="mapping-card-actions">{activeMapping?.status === '建议' && <button className="confirm-mapping" onClick={confirmSuggestedMapping}><Check size={14} />确认这个建议</button>}<button onClick={() => setShowMappingPicker(true)}><Link2 size={14} />{activeMapping ? '更换要求' : '选择招标要求'}</button></div>{activeMapping && <button className="supplement-entry" onClick={openSupplementPreview}><ListChecks size={14} />检查正文缺项</button>}</> : <button onClick={openSupplementPreview}><FileSearch size={14} />检查评分点覆盖</button>}
        </div>
        <div className="checklist-block"><span>{adoptedReference ? '安全检查' : '目录操作'}</span>{adoptedReference ? <><div><CheckCircle2 size={16} />旧项目事实未写入正文</div><div><CheckCircle2 size={16} />来源位置已保留</div><div className="missing"><AlertTriangle size={16} />{adoptedReference.legacyFacts.length} 个旧事实等待替换</div></> : <><div><CheckCircle2 size={16} />上移 / 下移调整顺序</div><div><CheckCircle2 size={16} />左右键调整层级</div><div><CheckCircle2 size={16} />双击标题重命名</div></>}</div>
        <div className="source-block">
          <span>{adoptedReference ? '参考来源与项目资料' : '已确认项目资料'}</span>
          {adoptedReference && <button onClick={() => goTo('assets')}><FileClock size={16} /><div><strong>{adoptedReference.fileName}</strong><small>{activeReferenceContent?.source ?? activeEditorSection?.source} · 参考内容</small></div><ChevronRight size={16} /></button>}
          {readyFacts.slice(0, 4).map((fact) => (
            <button key={fact.id} onClick={() => insertMaterialFacts([fact], `已插入${fact.type}“${fact.value}”`)}>
              <FileText size={16} />
              <div><strong>{fact.value}</strong><small>{fact.type} · {fact.source}{bodyContainsFact(body, fact) ? ' · 已在本章' : ''}</small></div>
              <ChevronRight size={16} />
            </button>
          ))}
          {readyFacts.length === 0 && (
            <button onClick={() => goTo('assets')}>
              <FolderOpen size={16} />
              <div><strong>{waitingFacts.length ? `${waitingFacts.length} 条资料待确认` : '还没有已确认资料'}</strong><small>回项目资料确认后，可插入当前章节</small></div>
              <ChevronRight size={16} />
            </button>
          )}
          {readyFacts.length > 4 && <button onClick={() => { setMaterialsOpen(true); setRequirementsOpen(false) }}><FolderOpen size={16} /><div><strong>查看全部 {readyFacts.length} 条</strong><small>在资料面板中逐条插入</small></div><ChevronRight size={16} /></button>}
        </div>
        <button className="review-next" onClick={() => goTo('review')}>完成编辑，开始检查 <ArrowRight size={16} /></button>
        </div>
      </aside>}
      {wordDialog && <div className="word-import-scrim" role="presentation" onClick={() => setWordDialog(null)} />}
      {wordDialog && <div className="word-import-dialog" role="dialog" aria-modal="true" aria-labelledby="word-import-title">
        <div className="diff-header"><div><span>Word 内容</span><h2 id="word-import-title">识别到 {wordDialog.sections.length} 个标题，怎么放进当前标书？</h2></div><button className="icon-button" onClick={() => setWordDialog(null)} aria-label="取消导入"><X size={20} /></button></div>
        <p className="word-import-source">
          来源：{wordDialog.sourceName}。
          {describeWordPayload(wordDialog).large
            ? `约 ${describeWordPayload(wordDialog).chapters} 章，建议按标题拆开；预览只加载可见章节，避免一次渲染整本。`
            : '表格、加粗和列表会保留；旧项目事实仍需你核对。'}
        </p>
        {wordDialog.warnings.slice(0, 2).map((warning) => <p key={warning} className="word-import-warning">{warning}</p>)}
        <div className="word-import-choices">
          <button onClick={() => applyWord('insert')}><ClipboardPaste size={18} /><span><strong>插入当前章节</strong><small>整段放进“{activeEditorSection ? `${activeEditorSection.number} ${activeEditorSection.title}` : '当前章'}”，不改目录</small></span></button>
          <button onClick={() => applyWord('split')}><ListTree size={18} /><span><strong>按标题拆成目录</strong><small>生成 {wordDialog.sections.length} 个章节，可继续改标题和顺序</small></span></button>
          <button onClick={() => applyWord('replace')}><FileType size={18} /><span><strong>替换整本标书</strong><small>用这份 Word 的目录覆盖当前结构，现有正文会被替换</small></span></button>
        </div>
        <div className="word-import-preview">
          {wordDialog.sections.slice(0, 6).map((section, index) => <div key={`${section.title}-${index}`}><small>{section.level === 1 ? '章' : '节'}</small><span>{section.title}</span></div>)}
          {wordDialog.sections.length > 6 && <div><span>还有 {wordDialog.sections.length - 6} 个章节…</span></div>}
        </div>
        <div className="diff-footer"><button className="secondary-button" onClick={() => setWordDialog(null)}>先不导入</button></div>
      </div>}

      {supplementPreview && <div className="diff-drawer supplement-drawer" role="dialog" aria-modal="true" aria-labelledby="diff-title">
        <div className="diff-header"><div><span>要求覆盖检查</span><h2 id="diff-title">{supplementPreview.points.some((point) => point.status === '待补充') ? `还缺 ${supplementPreview.points.filter((point) => point.status === '待补充').length} 个要点` : '当前要求已完整覆盖'}</h2></div><button className="icon-button" onClick={() => setSupplementPreview(null)} aria-label="关闭补全预览"><X size={20} /></button></div>
        <div className="supplement-source"><span className={`type-pill type-${supplementPreview.requirement.type}`}>{supplementPreview.requirement.type}</span><div><strong>{supplementPreview.requirement.title}</strong><small>{supplementPreview.requirement.source} · 当前章节：{supplementPreview.sectionTitle}</small></div></div>
        <div className="coverage-point-list" aria-label="要求覆盖要点">
          {supplementPreview.points.map((point) => <div key={point.label} className={point.status === '已覆盖' ? 'covered' : 'missing'}>{point.status === '已覆盖' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}<span><strong>{point.label}</strong><small>{point.status}</small></span></div>)}
        </div>
        <div className="supplement-safety"><ShieldCheck size={17} /><p><strong>事实安全边界</strong><span>{supplementPreview.safetyNote}</span></p></div>
        {supplementPreview.target === '交付设置' ? <div className="supplement-empty"><FileArchive size={24} /><strong>这不是正文内容</strong><p>该要求应在 PDF 切片和压缩环节处理，正文不会被修改。</p></div> : supplementPreview.proposal ? <div className="diff-body"><span>建议新增 · 不覆盖原文</span><p className="added">{supplementPreview.proposal}</p></div> : <div className="supplement-empty"><CheckCircle2 size={24} /><strong>不需要修改正文</strong><p>已识别的全部要求要点都能在当前内容中找到。</p></div>}
        <div className="diff-footer"><button className="secondary-button" onClick={() => setSupplementPreview(null)}>保留当前正文</button><button className="primary-button" onClick={applySupplement}>{supplementPreview.target === '交付设置' ? '去配置交付文件' : supplementPreview.proposal ? `采用这 ${supplementPreview.points.filter((point) => point.status === '待补充').length} 处补充` : '完成检查'}</button></div>
      </div>}
      {showMappingPicker && adoptedReference && activeEditorSection && <div className="mapping-drawer" role="dialog" aria-modal="true" aria-labelledby="mapping-title">
        <div className="diff-header"><div><span>要求映射</span><h2 id="mapping-title">“{activeEditorSection.title}”响应哪条要求？</h2></div><button className="icon-button" onClick={() => setShowMappingPicker(false)} aria-label="关闭要求选择"><X size={20} /></button></div>
        <div className="mapping-summary"><Sparkles size={17} /><p><strong>系统先给建议，你只需确认</strong><span>选择后会用于覆盖检查和内容补全，不会修改招标原文。</span></p></div>
        <div className="mapping-options">
          {requirements.filter((item) => item.status !== '不适用').map((requirement) => {
            const current = requirement.id === activeMapping?.requirementId
            return <button key={requirement.id} className={current ? 'current' : ''} onClick={() => chooseRequirement(requirement)}><span className={`type-pill type-${requirement.type}`}>{requirement.type}</span><div><strong>{requirement.title}</strong><small>{requirement.source} · 当前对应：{requirement.mapping}</small></div>{current ? <span className="mapping-current"><Check size={13} />当前</span> : <ChevronRight size={16} />}</button>
          })}
        </div>
        <div className="mapping-drawer-footer"><button className="text-button" onClick={() => { saveMapping(null); setShowMappingPicker(false); notify('已取消本章的要求关联') }}>本章暂不关联要求</button><span>已确认 {confirmedMappingCount}/{requirementMappings.length} 个自动建议</span></div>
      </div>}
    </div>
  )
}

function DocumentTocPage({ outline, onSelect, onUpdate, onDelete }: { outline: BidSection[]; onSelect: (sectionId: string) => void; onUpdate: () => void; onDelete: () => void }) {
  return (
    <div className="toc-page">
      <p className="toc-kicker">投标文件</p>
      <h1>目 录</h1>
      <p className="toc-note">与左侧章节树对应，导出时放在正文最前面。改过章节后点「更新」即可刷新。</p>
      <div className="toc-page-actions">
        <button className="secondary-button" onClick={onUpdate}><RefreshCw size={14} />更新目录</button>
        <button className="secondary-button" onClick={onDelete}><Trash2 size={14} />删除目录</button>
      </div>
      <div className="toc-list">
        {bodyOutline(outline).map((section) => (
          <button key={section.id} className={`toc-row level-${section.level}`} onClick={() => onSelect(section.id)}>
            <span>{section.number ? `${section.number}  ${section.title}` : section.title}</span>
            <i />
          </button>
        ))}
      </div>
    </div>
  )
}

function ReviewPage({ health, onOpen }: { health: ReturnType<typeof buildProjectHealth>; onOpen: (item: WorkItem) => void }) {
  const [mode, setMode] = useState<'issues' | 'matrix'>('issues')
  const matrix = health.compliance
  return (
    <div className="review-layout page-enter">
      <section className="review-list">
        <div className="review-summary">
          <div className="review-score"><strong>{health.metrics.score}</strong><span>响应准备度</span></div>
          <div>
            <h2>{health.blockers.length} 个阻断 · {health.warnings.length} 个警告 · {health.suggestions.length} 条建议</h2>
            <p>准备度由未确认要求、资料证据、空章节和交付超限共同计算，不是演示数字。</p>
          </div>
        </div>
        <div className="review-mode-tabs" role="tablist" aria-label="检查结果视图"><button role="tab" aria-selected={mode === 'issues'} className={mode === 'issues' ? 'active' : ''} onClick={() => setMode('issues')}><AlertTriangle size={15} />问题清单 <span>{health.items.length}</span></button><button role="tab" aria-selected={mode === 'matrix'} className={mode === 'matrix' ? 'active' : ''} onClick={() => setMode('matrix')}><ListChecks size={15} />响应矩阵 <span>{matrix.counts.covered}/{matrix.counts.total}</span></button></div>
        {mode === 'issues' ? <>
          {health.items.map((issue) => (
            <div className="issue-row" key={issue.id}>
              <span className={`issue-level level-${issue.level}`}>{issue.level}</span>
              <div><strong>{issue.title}</strong><small>{issue.meta}</small></div>
              <button onClick={() => onOpen(issue)}>{issue.action}<ArrowRight size={15} /></button>
            </div>
          ))}
          {!health.items.length && <div className="empty-success"><CheckCircle2 size={28} /><strong>没有待处理问题</strong><p>可以进入交付环节生成文件。</p></div>}
        </> : <div className="response-matrix">
          <div className="matrix-head"><span>招标要求</span><span>正文章节</span><span>资料证据</span><span>交付状态</span><span>结论</span></div>
          {matrix.rows.map((row) => <div className="matrix-row" key={row.requirement.id}>
            <div className="matrix-requirement"><span className={`matrix-risk risk-${row.requirement.risk}`}>{row.requirement.risk}</span><strong>{row.requirement.title}</strong><small>{row.requirement.type} · {row.requirement.source}</small></div>
            <div><span className="mobile-field-label">正文章节</span><strong>{row.section ? `${row.section.number} ${row.section.title}`.trim() : '未匹配章节'}</strong><small className={`matrix-state state-${row.coverage}`}>{row.coverage}</small></div>
            <div><span className="mobile-field-label">资料证据</span><strong>{row.evidence}</strong><small>{row.evidenceDetail}</small></div>
            <div><span className="mobile-field-label">交付状态</span><strong>{row.delivery}</strong><small>{row.deliveryDetail}</small></div>
            <div className="matrix-result"><span className={`matrix-result-pill result-${row.status}`}>{row.status}</span><button onClick={() => onOpen({ id: `matrix-${row.requirement.id}`, level: row.status === '阻断' ? '阻断' : row.status === '需处理' ? '警告' : '建议', title: row.requirement.title, meta: row.section?.title ?? row.evidenceDetail, action: '去处理', goTo: row.actionView, requirementId: row.requirement.id, sectionId: row.section?.id })}>{row.status === '通过' ? '查看' : '去处理'}<ArrowRight size={14} /></button></div>
          </div>)}
          {!matrix.rows.length && <div className="empty-success"><ListChecks size={28} /><strong>尚无可检查要求</strong><p>导入招标文件后自动生成响应矩阵。</p></div>}
        </div>}
      </section>
      <aside className="review-aside">
        <span className="section-kicker">检查范围</span>
        <h2>系统检查了什么</h2>
        {[
          `${health.counts.requirements} 条招标要求`,
          `${health.counts.facts} 条已确认事实`,
          `${health.counts.filledSections}/${health.counts.sections} 个章节有正文`,
          `${health.counts.parts} 个交付部件`,
          `${matrix.counts.covered}/${matrix.counts.total} 条要求正文已覆盖`,
        ].map((item) => <div key={item}><Check size={15} />{item}</div>)}
        <button className="primary-button wide" onClick={() => onOpen({ id: 'to-delivery', level: '建议', title: '进入交付', meta: '', action: '去交付', goTo: 'delivery' })}>进入交付文件 <ArrowRight size={17} /></button>
      </aside>
    </div>
  )
}

function DeliveryPage({ projectId, projectFiles, persistFiles, projectName, requirements, parts, setParts, notify, exportSections, styleTemplate, workspace, onWorkspaceChange, goTo, complianceBlockers }: { projectId: string; projectFiles: ProjectFileMeta[]; persistFiles: (kind: ProjectFileKind, files: File[], replace?: boolean) => Promise<ProjectFileMeta[]>; projectName: string; requirements: Requirement[]; parts: DeliveryPart[]; setParts: (items: DeliveryPart[]) => void; notify: (message: string, action?: string, onAction?: () => void) => void; exportSections: ExportSection[]; styleTemplate?: import('./styleTemplate').StyleTemplate; workspace: DeliveryWorkspace; onWorkspaceChange: (workspace: DeliveryWorkspace) => void; goTo: (view: ViewId) => void; complianceBlockers: string[] }) {
  const hasSavedScreenshot = projectFiles.some((item) => item.kind === 'delivery-screenshot')
  const [stage, setStage] = useState<'config' | 'parts' | 'export'>('config')
  const [configMode, setConfigMode] = useState<'screenshot' | 'manual'>(workspace.configMode)
  const [analysis, setAnalysis] = useState<'idle' | 'running' | 'done'>(() => workspace.screenshotAnalysis === 'success' ? 'done' : 'idle')
  const [screenshotAnalysis, setScreenshotAnalysis] = useState<NonNullable<DeliveryWorkspace['screenshotAnalysis']>>(workspace.screenshotAnalysis ?? 'none')
  const [screenshotAnalyzedAt, setScreenshotAnalyzedAt] = useState(workspace.screenshotAnalyzedAt)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewName, setPreviewName] = useState(hasSavedScreenshot ? '已保存的工具截图' : '未上传工具截图')
  const [screenshotSegments, setScreenshotSegments] = useState<ScreenshotSegment[]>([])
  const [stitchOverlaps, setStitchOverlaps] = useState<StitchOverlap[]>([])
  const [selectedPart, setSelectedPart] = useState(3)
  const [compressing, setCompressing] = useState(false)
  const [compressionPreview, setCompressionPreview] = useState<{ partId: number; result: CompressionResult; applied?: boolean } | null>(null)
  const [compressionOriginals, setCompressionOriginals] = useState<Record<number, Uint8Array>>({})
  const [ocrProgress, setOcrProgress] = useState<DocumentProgress | null>(null)
  const [artifacts, setArtifacts] = useState<DeliveryArtifacts | null>(null)
  const [generationProgress, setGenerationProgress] = useState<{ progress: number; detail: string } | null>(null)
  const [cancelableTask, setCancelableTask] = useState(false)
  const [sourcePdf, setSourcePdf] = useState<{ name: string; bytes: Uint8Array } | null>(null)
  const [pdfPages, setPdfPages] = useState<PdfPageState[]>([])
  const [pageAssignments, setPageAssignments] = useState<Record<number, number[]>>(workspace.assignments)
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null)
  const [workspaceDirty, setWorkspaceDirty] = useState(false)
  const [targetMinMb, setTargetMinMb] = useState(0.1)
  const [targetMaxMb, setTargetMaxMb] = useState(1)
  const uploadRef = useRef<HTMLInputElement>(null)
  const sourcePdfRef = useRef<HTMLInputElement>(null)
  const pdfTaskAbortRef = useRef<AbortController | null>(null)
  const screenshotPreviewRef = useRef<HTMLDivElement>(null)
  const hasUploadedScreenshot = Boolean(previewUrl || hasSavedScreenshot)
  const hasRealScreenshot = screenshotAnalysis === 'success' && parts.some((part) => /OCR/.test(part.source ?? ''))
  const activePart = parts.find((part) => part.id === selectedPart) ?? parts[0]
  const activeGeneratedPart = artifacts?.parts.find((item) => item.part.id === selectedPart)
  const activeCompressionPreview = compressionPreview?.partId === selectedPart ? compressionPreview : null
  const compressionTone = activeCompressionPreview?.result.status === '安全命中' ? 'safe'
    : activeCompressionPreview?.result.status === '需复核' ? 'review'
      : activeCompressionPreview?.result.status === '无法安全达到' ? 'unsafe' : 'not-needed'
  const activePdfPage = pdfPages.find((page) => page.id === selectedPageId) ?? pdfPages.find((page) => !page.deleted)
  const activePdfPagePosition = activePdfPage ? pdfPages.findIndex((page) => page.id === activePdfPage.id) : -1
  const confirmedCount = parts.filter((part) => part.confirmed === true).length
  const lowConfidencePart = parts.find((part) => (part.confidence ?? 100) < 85)
  const blankPageCount = pdfPages.filter((page) => page.blank && !page.deleted).length
  const oversizedCount = parts.filter((part) => part.size > part.maxSize).length
  const deliveryGate = useMemo(() => {
    const assignments = Object.keys(pageAssignments).length ? pageAssignments : workspace.assignments
    return evaluateDeliveryGate(requirements, parts, assignments, {
      activePageIndices: pdfPages.length ? pdfPages.filter((page) => !page.deleted).map((page) => page.originalIndex) : undefined,
      hasTenderSource: projectFiles.some((file) => file.kind === 'tender'),
      requireTenderSource: true,
      requireConfirmedParts: true,
      complianceBlockers,
    })
  }, [requirements, parts, pageAssignments, workspace.assignments, pdfPages, projectFiles, complianceBlockers])


  const writeDraggedPage = (event: React.DragEvent, originalIndex: number) => {
    event.dataTransfer.setData('application/x-bidgen-page', String(originalIndex))
    event.dataTransfer.setData('text/plain', `bidgen-page:${originalIndex}`)
    event.dataTransfer.effectAllowed = 'move'
  }

  const readDraggedPage = (event: React.DragEvent) => {
    const customValue = event.dataTransfer.getData('application/x-bidgen-page')
    const plainValue = event.dataTransfer.getData('text/plain').replace(/^bidgen-page:/, '')
    const originalIndex = Number(customValue || plainValue)
    return Number.isInteger(originalIndex) ? originalIndex : null
  }

  const processImages = async (files: File[]) => {
    if (!files.length || files.some((file) => !file.type.startsWith('image/'))) {
      notify('请选择 PNG、JPG 或 WebP 工具界面截图')
      return
    }
    setAnalysis('running')
    setScreenshotAnalysis('running')
    try {
      const [{ stitchScreenshots, mergeDeliveryRules, evidenceSourceFile }, { recognizeImage }, { parseDeliveryRules }] = await Promise.all([
        import('./screenshotWorkspace'),
        import('./ocrEngine'),
        import('./documentIntelligence'),
      ])
      setOcrProgress({ phase: '读取文件', progress: 0.04, detail: `正在拼接 ${files.length} 张截图` })
      const stitched = await stitchScreenshots(files)
      await persistFiles('delivery-screenshot', files, true)
      const stitchedLabel = files.length === 1 ? files[0].name : `${files.length} 张截图纵向拼接`
      setPreviewUrl(stitched.previewUrl)
      setPreviewName(stitchedLabel)
      setScreenshotSegments(stitched.segments)
      setStitchOverlaps(stitched.overlaps)
      const result = await recognizeImage(stitched.canvas, (progress) => setOcrProgress({ phase: 'OCR', progress: progress.progress, detail: progress.status }))
      const parsed = parseDeliveryRules(result.text, stitchedLabel, result.regions, { width: stitched.canvas.width, height: stitched.canvas.height })
      const detected = mergeDeliveryRules(parsed.map((part) => {
        const sourceFile = evidenceSourceFile(part, stitched.segments)
        return { ...part, source: `${sourceFile} · ${part.source}` , evidence: part.evidence ? { ...part.evidence, fileName: sourceFile } : undefined }
      }))
      if (detected.length) {
        const previousAssignments = new Map(parts.map((part) => [part.name.trim(), pageAssignments[part.id] ?? []]))
        const nextParts = detected.map((part) => ({ ...part, confirmed: false }))
        setParts(nextParts)
        setPageAssignments(Object.fromEntries(nextParts.map((part) => [part.id, previousAssignments.get(part.name.trim()) ?? []])))
        setSelectedPart(nextParts[0].id)
      }
      setAnalysis('done')
      setScreenshotAnalysis(detected.length ? 'success' : 'no-rules')
      setScreenshotAnalyzedAt(new Date().toISOString())
      const overlapCount = stitched.overlaps.filter((item) => item.pixels > 0).length
      const skipped = stitched.overlaps.filter((item) => item.skipped).length
      notify(detected.length
        ? `拼接 OCR 完成：${files.length} 张截图${overlapCount ? `，去掉 ${overlapCount} 处滚动重叠` : ''}${skipped ? `，忽略 ${skipped} 张近重复图` : ''}，识别 ${detected.length} 个上传部件`
        : 'OCR 已完成，但未找到可靠部件规则；请切换到手动填写。')
    } catch (error) {
      setAnalysis('idle')
      setScreenshotAnalysis('failed')
      setScreenshotAnalyzedAt(new Date().toISOString())
      notify(error instanceof Error ? error.message : '工具截图 OCR 失败。')
    } finally {
      setOcrProgress(null)
    }
  }

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const files = Array.from(event.clipboardData.files).filter((item) => item.type.startsWith('image/'))
    if (files.length) processImages(files)
  }

  const updatePart = (id: number, patch: Partial<DeliveryPart>) => setParts(parts.map((part) => part.id === id
    ? { ...part, ...patch, confirmed: Object.prototype.hasOwnProperty.call(patch, 'confirmed') ? patch.confirmed : false }
    : part))

  const addPart = () => {
    const id = Math.max(...parts.map((part) => part.id)) + 1
    setParts([...parts, { id, name: '新建交付部件', required: true, maxSize: 50, size: 0, format: 'PDF', materials: '点击填写所需资料', status: 'empty', confidence: 100, source: '手动输入', confirmed: false }])
    notify('已添加部件，请填写名称和规则')
  }

  const choosePartForTitle = (title: string) => {
    const match = (pattern: RegExp) => parts.find((part) => pattern.test(part.name))?.id
    if (/报价|开标|价格/.test(title)) return match(/报价/) ?? parts[0]?.id
    if (/技术|方案|实施|运维|团队|项目组织/.test(title)) return match(/技术/) ?? parts[0]?.id
    if (/资格|资质|业绩|证明/.test(title)) return match(/资格/) ?? parts[0]?.id
    if (/商务|投标函|承诺|响应/.test(title)) return match(/商务/) ?? parts[0]?.id
    return match(/其他|附件/) ?? parts[0]?.id
  }

  const createDefaultAssignments = (pages: PdfPageState[]) => {
    const next: Record<number, number[]> = Object.fromEntries(parts.map((part) => [part.id, []]))
    pages.forEach((page, index) => {
      const section = index > 0 ? exportSections[index - 1] : undefined
      const partId = section ? choosePartForTitle(section.title) : parts[0]?.id
      if (partId) next[partId] = [...(next[partId] ?? []), page.originalIndex]
    })
    return next
  }

  const assignPageToPart = (originalIndex: number, partId?: number) => {
    setPageAssignments((current) => {
      const next = Object.fromEntries(Object.entries(current).map(([id, pageIndices]) => [Number(id), pageIndices.filter((index) => index !== originalIndex)])) as Record<number, number[]>
      if (partId) next[partId] = [...(next[partId] ?? []), originalIndex]
      return next
    })
    setWorkspaceDirty(true)
  }

  const movePage = (sourceIndex: number, targetIndex: number) => {
    if (sourceIndex === targetIndex) return
    setPdfPages((current) => {
      const next = [...current]
      const [moved] = next.splice(sourceIndex, 1)
      next.splice(targetIndex, 0, moved)
      return next
    })
    setWorkspaceDirty(true)
  }

  const updateActivePage = (patch: Partial<PdfPageState>) => {
    if (!activePdfPage) return
    setPdfPages((current) => current.map((page) => page.id === activePdfPage.id ? { ...page, ...patch } : page))
    setWorkspaceDirty(true)
  }

  const loadPdfWorkspace = async (bytes: Uint8Array, resetAssignments = false) => {
    const { inspectPdfPages } = await import('./pdfWorkspace')
    pdfTaskAbortRef.current?.abort()
    const controller = new AbortController()
    pdfTaskAbortRef.current = controller
    setCancelableTask(true)
    try {
      const pages = applySavedPagePlan(
        await inspectPdfPages(bytes, (progress, detail) => setGenerationProgress({ progress: 0.82 + progress * 0.16, detail }), controller.signal),
        resetAssignments ? [] : workspace.pagePlan,
      )
      setPdfPages(pages)
      setSelectedPageId(pages.find((page) => !page.deleted)?.id ?? pages[0]?.id ?? null)
      if (resetAssignments) setPageAssignments(createDefaultAssignments(pages))
      else if (Object.values(workspace.assignments).some((item) => item.length)) setPageAssignments(workspace.assignments)
      else if (!Object.keys(pageAssignments).length) setPageAssignments(createDefaultAssignments(pages))
      return pages
    } finally {
      if (pdfTaskAbortRef.current === controller) pdfTaskAbortRef.current = null
      setCancelableTask(false)
    }
  }

  useEffect(() => {
    let disposed = false
    const restore = async () => {
      const savedPdf = projectFiles.find((item) => item.kind === 'source-pdf')
      if (savedPdf && !sourcePdf) {
        try {
          const file = await loadProjectFile(projectId, savedPdf)
          if (file && !disposed) {
            const bytes = new Uint8Array(await file.arrayBuffer())
            setSourcePdf({ name: file.name, bytes })
            await loadPdfWorkspace(bytes, false)
            setGenerationProgress(null)
          }
        } catch (error) {
          setGenerationProgress(null)
          if (!disposed) notify(error instanceof Error ? error.message : '已保存 PDF 恢复失败')
        }
      }
      const savedScreenshots = projectFiles.filter((item) => item.kind === 'delivery-screenshot')
      if (savedScreenshots.length && !previewUrl) {
        try {
          const files = (await Promise.all(savedScreenshots.map((meta) => loadProjectFile(projectId, meta)))).filter((file): file is File => Boolean(file))
          if (files.length && !disposed) {
            const { stitchScreenshots } = await import('./screenshotWorkspace')
            const stitched = await stitchScreenshots(files)
            setPreviewUrl(stitched.previewUrl)
            setPreviewName(files.length === 1 ? files[0].name : `${files.length} 张已保存截图纵向拼接`)
            setScreenshotSegments(stitched.segments)
            setStitchOverlaps(stitched.overlaps)
          }
        } catch (error) {
          if (!disposed) notify(error instanceof Error ? error.message : '已保存截图恢复失败')
        }
      }
    }
    void restore()
    return () => { disposed = true }
  }, [projectId])

  useEffect(() => {
    const nextWorkspace: DeliveryWorkspace = {
      configMode,
      assignments: pageAssignments,
      pagePlan: pdfPages.length
        ? pdfPages.map((page) => ({ originalIndex: page.originalIndex, rotation: page.rotation, deleted: page.deleted }))
        : workspace.pagePlan,
      sourcePdfName: sourcePdf?.name ?? workspace.sourcePdfName,
      screenshotAnalysis,
      screenshotAnalyzedAt,
    }
    if (JSON.stringify(nextWorkspace) === JSON.stringify(workspace)) return
    onWorkspaceChange(nextWorkspace)
  }, [configMode, pageAssignments, pdfPages, sourcePdf?.name, screenshotAnalysis, screenshotAnalyzedAt])

  const removePart = (id: number) => {
    if (parts.length <= 1) {
      notify('至少保留一个交付部件')
      return
    }
    const target = parts.find((part) => part.id === id)
    if (!target) return
    const previousParts = parts
    const previousAssignments = pageAssignments
    const previousSelectedPart = selectedPart
    setParts(parts.filter((part) => part.id !== id))
    setPageAssignments((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
    if (selectedPart === id) setSelectedPart(parts.find((part) => part.id !== id)?.id ?? 0)
    notify(`已删除“${target.name}”，原分配页面暂时变为未分配`, '撤销删除', () => {
      setParts(previousParts)
      setPageAssignments(previousAssignments)
      setSelectedPart(previousSelectedPart)
    })
  }

  const removeAllBlankPages = () => {
    const previousPages = pdfPages
    const previousDirty = workspaceDirty
    setPdfPages((current) => current.map((page) => page.blank ? { ...page, deleted: true } : page))
    setWorkspaceDirty(true)
    notify(`已标记移除 ${blankPageCount} 个疑似空白页`, '撤销移除', () => {
      setPdfPages(previousPages)
      setWorkspaceDirty(previousDirty)
    })
  }

  const generateFiles = async () => {
    setGenerationProgress({ progress: 0, detail: '准备生成文件' })
    try {
      const { buildDeliveryArtifacts } = await import('./deliveryEngine')
      const generatedPagePlan = !sourcePdf && !pdfPages.length ? Array.from({ length: exportSections.length + 1 }, (_, originalIndex) => ({ originalIndex, rotation: 0 as const, deleted: false })) : []
      const generatedAssignments = generatedPagePlan.length ? createDefaultAssignments(generatedPagePlan.map((page) => ({ ...page, id: `planned-${page.originalIndex}`, thumbnail: '', textPreview: '', searchable: true, blank: false }))) : {}
      const assemblyPlan: PdfAssemblyPlan | undefined = pdfPages.length ? {
        pages: pdfPages.map(({ originalIndex, rotation, deleted }) => ({ originalIndex, rotation, deleted })),
        assignments: pageAssignments,
      } : generatedPagePlan.length ? { pages: generatedPagePlan, assignments: generatedAssignments } : undefined
      const result = await buildDeliveryArtifacts(projectName, exportSections, parts, (progress, detail) => setGenerationProgress({ progress: progress * 0.8, detail }), sourcePdf?.bytes, assemblyPlan, styleTemplate)
      setArtifacts(result)
      setCompressionPreview(null)
      setCompressionOriginals({})
      if (!pdfPages.length) {
        await loadPdfWorkspace(result.pdf, false)
        setPageAssignments(Object.fromEntries(result.parts.map((generated) => [generated.part.id, generated.pageNumbers.map((pageNumber) => pageNumber - 1)])))
      }
      setWorkspaceDirty(false)
      setParts(parts.map((part) => {
        const generated = result.parts.find((item) => item.part.id === part.id)
        if (!generated) return { ...part, size: 0, status: part.required ? 'warning' : 'empty' }
        const size = Math.round(generated.bytes.byteLength / 1024 / 1024 * 100) / 100
        return { ...part, size, status: size <= part.maxSize ? 'ready' : 'warning' }
      }))
      const missingRequired = parts.filter((part) => part.required && !result.parts.some((item) => item.part.id === part.id))
      const currentGate = evaluateDeliveryGate(requirements, parts, assemblyPlan?.assignments ?? {}, {
        activePageIndices: assemblyPlan?.pages.filter((page) => !page.deleted).map((page) => page.originalIndex),
        hasTenderSource: projectFiles.some((file) => file.kind === 'tender'),
        requireTenderSource: true,
        requireConfirmedParts: true,
        complianceBlockers,
      })
      notify(missingRequired.length || !currentGate.canExport ? `预览文件已生成；正式下载前还需处理 ${Math.max(missingRequired.length, currentGate.blockers.length)} 个阻断问题` : `已生成 DOCX、整册 PDF、${result.parts.length} 个 PDF 切片和 ZIP`)
    } catch (error) {
      notify(error instanceof Error ? error.message : '交付文件生成失败。')
    } finally {
      setGenerationProgress(null)
    }
  }

  const compress = async () => {
    const generated = artifacts?.parts.find((item) => item.part.id === selectedPart)
    if (!generated || !artifacts) {
      notify('请先生成整册并完成 PDF 切片。')
      return
    }
    if (targetMinMb > targetMaxMb || targetMaxMb <= 0) {
      notify('目标范围需要满足：最小值小于最大值，且最大值大于 0。')
      return
    }
    setCompressing(true)
    try {
      const { compressPdfToRange } = await import('./deliveryEngine')
      const result = await compressPdfToRange(generated.bytes, targetMaxMb, targetMinMb, (progress, detail) => setGenerationProgress({ progress, detail }))
      setCompressionPreview({ partId: selectedPart, result })
      if (result.status === '无需压缩') notify(`当前文件 ${result.sizeMb} MB，已经低于上限，已保留原文件。`)
      else if (result.status === '安全命中') notify(`已生成 ${result.sizeMb} MB 安全候选，确认前不会替换原切片。`)
      else if (result.status === '需复核') notify(`已生成 ${result.sizeMb} MB 候选，请先检查风险页再确认采用。`)
      else notify('未找到可安全达到目标上限的方案，原切片保持不变。')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'PDF 压缩失败。')
    } finally {
      setGenerationProgress(null)
      setCompressing(false)
    }
  }

  const applyCompression = async () => {
    if (!artifacts || !activeGeneratedPart || !activeCompressionPreview?.result.requiresConfirmation) return
    const { result } = activeCompressionPreview
    if (result.status === '需复核' && !window.confirm(`第 ${result.riskPages.map((page) => page.pageNumber).join('、') || '部分'} 页需要人工复核。确认已查看压缩预览并采用吗？`)) return
    try {
      const { replaceCompressedPart } = await import('./deliveryEngine')
      setGenerationProgress({ progress: 0.75, detail: '正在将确认的压缩版写入交付包' })
      setCompressionOriginals((current) => current[selectedPart] ? current : { ...current, [selectedPart]: activeGeneratedPart.bytes.slice() })
      const repacked = await replaceCompressedPart(projectName, artifacts, selectedPart, result.bytes)
      setArtifacts(repacked)
      setParts(parts.map((part) => part.id === selectedPart ? { ...part, size: result.sizeMb, status: result.withinTarget ? 'ready' : 'warning' } : part))
      setCompressionPreview({ ...activeCompressionPreview, applied: true })
      notify(`已采用压缩版（${result.sizeMb} MB），原切片仍可一键恢复。`)
    } catch (error) {
      notify(error instanceof Error ? error.message : '压缩版写入交付包失败。')
    } finally {
      setGenerationProgress(null)
    }
  }

  const restoreCompressionOriginal = async () => {
    const original = compressionOriginals[selectedPart]
    if (!artifacts || !original) return
    try {
      const { replaceCompressedPart } = await import('./deliveryEngine')
      setGenerationProgress({ progress: 0.75, detail: '正在恢复压缩前原切片' })
      const repacked = await replaceCompressedPart(projectName, artifacts, selectedPart, original)
      const sizeMb = Math.round(original.byteLength / 1024 / 1024 * 100) / 100
      setArtifacts(repacked)
      setParts(parts.map((part) => part.id === selectedPart ? { ...part, size: sizeMb, status: sizeMb <= part.maxSize ? 'ready' : 'warning' } : part))
      setCompressionOriginals((current) => {
        const next = { ...current }
        delete next[selectedPart]
        return next
      })
      setCompressionPreview(null)
      notify(`已恢复原切片（${sizeMb} MB）。`)
    } catch (error) {
      notify(error instanceof Error ? error.message : '原切片恢复失败。')
    } finally {
      setGenerationProgress(null)
    }
  }

  const downloadManifest = () => artifacts && downloadLocalBlob(new Blob([JSON.stringify(artifacts.manifest, null, 2)], { type: 'application/json' }), 'BidGen_交付清单.json')

  const requireReady = (download: () => void) => {
    if (!deliveryGate.canExport) {
      notify(`正式交付已阻止：${deliveryGate.blockers[0]}`)
      return
    }
    download()
  }

  const handleSourcePdf = async (file: File) => {
    try {
      if (file.type && file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) throw new Error('请选择 PDF 文件。')
      if (file.size > 250 * 1024 * 1024) throw new Error('PDF 超过页面工作区安全上限 250 MB，请先拆分或压缩。')
      setGenerationProgress({ progress: 0, detail: '正在载入 PDF 页面' })
      const bytes = new Uint8Array(await file.arrayBuffer())
      await persistFiles('source-pdf', [file], true)
      setSourcePdf({ name: file.name, bytes })
      setArtifacts(null)
      setCompressionPreview(null)
      setCompressionOriginals({})
      await loadPdfWorkspace(bytes, true)
      setWorkspaceDirty(true)
      notify(`已保存并载入 ${file.name}，可排序、旋转、删页和分配部件`)
    } catch (error) {
      notify(error instanceof DOMException && error.name === 'AbortError' ? 'PDF 页面载入已取消' : error instanceof Error ? error.message : 'PDF 页面载入失败')
    } finally {
      setGenerationProgress(null)
    }
  }

  return (
    <div className="delivery-page page-enter">
      <div className="delivery-stepper">
        <button className={stage === 'config' ? 'active' : ''} onClick={() => setStage('config')}><span>1</span><div><strong>确认交付规则</strong><small>{confirmedCount}/{parts.length} 项已人工确认</small></div></button>
        <i />
        <button className={stage === 'parts' ? 'active' : ''} onClick={() => setStage('parts')}><span>2</span><div><strong>检查与压缩</strong><small>{oversizedCount ? `${oversizedCount} 个部件超限` : '未超限'}</small></div></button>
        <i />
        <button className={stage === 'export' ? 'active' : ''} onClick={() => setStage('export')}><span>3</span><div><strong>生成交付包</strong><small>签章前文件</small></div></button>
      </div>

      {stage === 'config' && <section className="config-stage">
        <div className="delivery-choice-note"><CircleHelp size={17} /><span><strong>有地方工具截图就优先上传</strong>，系统自动识别；没有截图也可直接手填。两种方式都能随时修改。</span></div>
        <div className="mode-switch"><button className={configMode === 'screenshot' ? 'active' : ''} onClick={() => setConfigMode('screenshot')}><ImagePlus size={17} />有截图 · 自动识别</button><button className={configMode === 'manual' ? 'active' : ''} onClick={() => setConfigMode('manual')}><ListChecks size={17} />无截图 · 手动填写</button></div>
        {configMode === 'screenshot' ? <div className="screenshot-workbench">
          <div className="screenshot-source">
            <div className="panel-label"><span>工具界面截图</span><small>{screenshotSegments.length ? `${screenshotSegments.length} 张已拼接${stitchOverlaps.some((item) => item.pixels > 0) ? ` · 去重 ${stitchOverlaps.filter((item) => item.pixels > 0).length} 处` : ''}` : '可多选、拖入或粘贴'}</small></div>
            <input className="visually-hidden" ref={uploadRef} type="file" accept="image/*" multiple aria-hidden="true" tabIndex={-1} onChange={(event) => event.target.files?.length && processImages(Array.from(event.target.files))} />
            <div className="screenshot-preview" ref={screenshotPreviewRef} tabIndex={0} aria-label="工具截图上传区，可拖入或粘贴截图" onPaste={handlePaste} onDragOver={(event) => { event.preventDefault(); event.currentTarget.classList.add('drop-ready') }} onDragLeave={(event) => event.currentTarget.classList.remove('drop-ready')} onDrop={(event) => { event.preventDefault(); event.currentTarget.classList.remove('drop-ready'); void processImages(Array.from(event.dataTransfer.files)) }}>
              {previewUrl ? <div className="stitched-canvas"><img src={previewUrl} alt={`已拼接截图：${previewName}`} />{activePart.evidence && <span className="evidence-box" aria-label={`${activePart.name} 的 OCR 证据框`} style={{ left: `${activePart.evidence.x / activePart.evidence.canvasWidth * 100}%`, top: `${activePart.evidence.y / activePart.evidence.canvasHeight * 100}%`, width: `${activePart.evidence.width / activePart.evidence.canvasWidth * 100}%`, height: `${activePart.evidence.height / activePart.evidence.canvasHeight * 100}%` }}><b>{activePart.confidence}%</b></span>}</div> : <MockToolScreenshot />}
              {analysis === 'running' && <div className="analyzing" role="status" aria-live="polite"><LoaderCircle className="spin" size={26} /><strong>{ocrProgress?.phase ?? '正在加载 OCR 引擎'}…</strong><span>{ocrProgress?.detail ?? '首次使用需要加载本地中文模型'} · {Math.round((ocrProgress?.progress ?? 0) * 100)}%</span></div>}
            </div>
            <div className="screenshot-actions"><button className="secondary-button" onClick={() => uploadRef.current?.click()}><Upload size={15} />上传截图并识别</button><button className="secondary-button" onClick={() => screenshotPreviewRef.current?.focus()}><ClipboardPaste size={15} />粘贴截图</button></div>
            <p><ShieldCheck size={14} />{stitchOverlaps.some((item) => item.pixels > 0) ? `已按滚动重叠裁切 ${stitchOverlaps.reduce((sum, item) => sum + item.pixels, 0)} 像素，避免同一行规则被识别两次。` : '连续滚动截图会自动去掉重叠区域；截图只留在当前项目。'}</p>
          </div>
          <div className="recognized-rules">
            <div className="panel-label"><span>{hasRealScreenshot ? '识别出的部件与规则' : '常用部件模板'}</span><small>{hasRealScreenshot ? <><CheckCircle2 size={14} />已识别 {parts.length} 项</> : <>请按地方工具核对</>}</small></div>
            <div className="rule-table-head"><span>部件名称</span><span>要求</span><span>上限</span><span>{hasRealScreenshot ? '可信度' : '状态'}</span></div>
            {parts.map((part) => <button key={part.id} className={`rule-row ${selectedPart === part.id ? 'active' : ''}`} onClick={() => setSelectedPart(part.id)}><span>{String(part.id).padStart(2, '0')} {part.name}</span><span>{part.required ? '必传' : '选传'} · {part.format}</span><span>≤ {part.maxSize} MB</span><span className={part.confirmed ? 'confidence' : 'low-confidence'}>{part.confirmed ? <><Check size={13} />已确认</> : hasRealScreenshot ? <>{part.confidence}%<AlertTriangle size={13} /></> : '待确认'}</span></button>)}
            <div className="recognition-note">{!hasRealScreenshot ? <CircleHelp size={17} /> : lowConfidencePart ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />}<div><strong>{!hasRealScreenshot ? hasUploadedScreenshot ? '截图已保存，但没有可靠识别结果' : '尚未识别真实工具截图' : lowConfidencePart ? `“${lowConfidencePart.name}”需要重点复核` : '截图文字识别完成'}</strong><span>{!hasRealScreenshot ? '当前规则仍是可编辑模板，请重新识别或切换到手动填写，并逐项人工确认。' : lowConfidencePart ? '当前字段缺少完整的格式或大小证据，请补充截图或手动填写。' : '识别结果只是辅助，必传状态和大小限制仍需逐项人工确认。'}</span></div>{(!hasRealScreenshot || lowConfidencePart) && <button onClick={() => uploadRef.current?.click()}>{hasUploadedScreenshot ? '重新识别' : '上传截图'}</button>}</div>
          </div>
          <aside className="rule-evidence">
            <span className="section-kicker">当前字段</span><h2>{activePart.name}</h2><div className="field-stack"><label>部件名称<input value={activePart.name} onChange={(event) => updatePart(activePart.id, { name: event.target.value })} /></label><label>文件大小上限<div className="input-unit"><input type="number" value={activePart.maxSize} onChange={(event) => updatePart(activePart.id, { maxSize: Number(event.target.value) })} /><span>MB</span></div></label><label>所需资料<textarea value={activePart.materials} onChange={(event) => updatePart(activePart.id, { materials: event.target.value })} /></label></div>{activePart.conflicts?.map((conflict) => <div className="rule-conflict" key={conflict}><AlertTriangle size={14} />{conflict}</div>)}<div className="evidence-chip"><FileSearch size={15} /><div><span>{hasRealScreenshot ? '识别证据' : '模板来源'}</span><strong>{hasRealScreenshot ? activePart.evidence?.text ?? activePart.source : '系统内置常用部件模板，请以地方工具为准'}</strong><small>{hasRealScreenshot ? activePart.evidence?.fileName : '尚未绑定真实截图'}</small></div>{previewUrl && <button onClick={() => screenshotPreviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>在拼接图中查看</button>}</div><button className="success-button wide" disabled={activePart.confirmed} onClick={() => { updatePart(activePart.id, { confidence: 100, conflicts: [], confirmed: true }); notify(`已确认“${activePart.name}”的规则`) }}><Check size={16} />{activePart.confirmed ? '这项规则已确认' : '确认名称、必传、格式和上限'}</button><button className="text-button" onClick={() => removePart(activePart.id)}>删除这个部件</button>
          </aside>
        </div> : <ManualConfig parts={parts} updatePart={updatePart} addPart={addPart} removePart={removePart} />}
        <div className="stage-footer"><div>{confirmedCount === parts.length ? <CheckCircle2 size={17} /> : <CircleHelp size={17} />}<span>{confirmedCount === parts.length ? '全部交付规则已人工确认' : `还有 ${parts.length - confirmedCount} 项规则需要确认`}</span></div><button className="primary-button" onClick={() => setStage('parts')}>保存配置，检查 PDF 部件 <ArrowRight size={17} /></button></div>
      </section>}

      {stage === 'parts' && <section className="parts-stage">
        <div className="part-list-panel">
          <div className="panel-label"><span>交付部件</span><small>把章节或页面拖到这里</small></div>
          {parts.map((part) => <button key={part.id} className={`part-row ${selectedPart === part.id ? 'active' : ''}`} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; event.currentTarget.classList.add('drop-ready') }} onDragLeave={(event) => event.currentTarget.classList.remove('drop-ready')} onDrop={(event) => { event.preventDefault(); event.currentTarget.classList.remove('drop-ready'); const originalIndex = readDraggedPage(event); if (originalIndex !== null) { assignPageToPart(originalIndex, part.id); notify(`原第 ${originalIndex + 1} 页已分配到“${part.name}”`) } }} onClick={() => { setSelectedPart(part.id); setTargetMaxMb(Math.max(0.01, part.maxSize)); setTargetMinMb(Math.max(0, Math.round(part.maxSize * 0.82 * 100) / 100)) }}><span className={`part-status status-${part.status}`}>{part.status === 'ready' ? <Check size={14} /> : part.status === 'warning' ? '!' : '•'}</span><div><strong>{String(part.id).padStart(2, '0')} {part.name}</strong><small>{pageAssignments[part.id]?.length ? `${pageAssignments[part.id].length} 页已分配` : part.size ? `${part.size} / ${part.maxSize} MB` : '拖入章节或页面'}</small></div><ChevronRight size={16} /></button>)}
          <div className="assignment-sources"><span>章节与附件</span>{exportSections.map((section, index) => { const page = pdfPages.find((item) => item.originalIndex === index + 1); const assignedPart = parts.find((part) => pageAssignments[part.id]?.includes(index + 1)); return <button key={`${section.title}-${index}`} draggable={Boolean(page)} aria-disabled={!page} className={!page ? 'disabled' : ''} onClick={() => page && setSelectedPageId(page.id)} onDragStart={(event) => page && writeDraggedPage(event, page.originalIndex)}><FileText size={14} /><span><strong>{section.title}</strong><small>{page ? assignedPart?.name ?? '未分配' : '生成 PDF 后可拖拽'}</small></span></button>})}</div>
        </div>
        <div className="page-preview-panel">
          <div className="panel-label"><span>PDF 页面工作区 · {pdfPages.filter((page) => !page.deleted).length} 页</span><button className="text-button" disabled={Boolean(generationProgress)} onClick={generateFiles}>{artifacts ? workspaceDirty ? '应用页面修改并重切片' : '重新生成并切片' : '生成整册并切片'}</button></div>
          <input ref={sourcePdfRef} className="visually-hidden" type="file" accept=".pdf,application/pdf" aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void handleSourcePdf(file) }} />
          <div className="source-pdf-choice" onDragOver={(event) => { event.preventDefault(); event.currentTarget.classList.add('drop-ready') }} onDragLeave={(event) => event.currentTarget.classList.remove('drop-ready')} onDrop={(event) => { event.preventDefault(); event.currentTarget.classList.remove('drop-ready'); const file = event.dataTransfer.files[0]; if (file) void handleSourcePdf(file) }}><FileText size={18} /><div><strong>{sourcePdf?.name ?? '使用编辑器正文生成整册 PDF'}</strong><small>{sourcePdf ? '页面修改会在重新生成时写入整册和切片' : `${exportSections.length} 个章节 · 自动生成可检索 PDF；也可拖入已有 PDF`}</small></div><button className="secondary-button" onClick={() => sourcePdfRef.current?.click()}>{sourcePdf ? '更换 PDF' : '上传或拖入 PDF'}</button></div>
          {generationProgress && <div className="generation-progress" role="status" aria-live="polite"><div><LoaderCircle className="spin" size={18} /><span>{generationProgress.detail}</span><strong>{Math.round(generationProgress.progress * 100)}%</strong>{cancelableTask && <button className="text-button danger-text" onClick={() => pdfTaskAbortRef.current?.abort()}>取消</button>}</div><i role="progressbar" aria-label={generationProgress.detail} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(generationProgress.progress * 100)}><span style={{ width: `${generationProgress.progress * 100}%` }} /></i></div>}
          <div className="page-thumbnails">{pdfPages.length ? pdfPages.map((page, targetIndex) => { const assignedPart = parts.find((part) => pageAssignments[part.id]?.includes(page.originalIndex)); return <button key={page.id} draggable className={`${selectedPageId === page.id ? 'selected' : ''} ${page.deleted ? 'deleted' : ''} ${page.blank ? 'blank' : ''}`} onClick={() => setSelectedPageId(page.id)} onDragStart={(event) => writeDraggedPage(event, page.originalIndex)} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }} onDrop={(event) => { event.preventDefault(); const originalIndex = readDraggedPage(event); const sourceIndex = pdfPages.findIndex((item) => item.originalIndex === originalIndex); if (sourceIndex >= 0) movePage(sourceIndex, targetIndex) }}><img src={page.thumbnail} alt={`PDF 第 ${page.originalIndex + 1} 页缩略图`} style={{ transform: `rotate(${page.rotation}deg)` }} /><span className="page-search-state">{page.blank ? '疑似空白' : page.searchable ? <><ScanText size={11} />可搜索</> : '图片页'}</span><small>原第 {page.originalIndex + 1} 页 · {assignedPart?.name ?? '未分配'}</small></button>}) : <div className="pdf-empty-state"><FileArchive size={26} /><strong>尚未建立页面工作区</strong><span>生成编辑器 PDF，或上传已有整册 PDF 后，可拖拽排序和分配部件。</span></div>}</div>
          {activeGeneratedPart && <div className="assignment-hint"><CheckCircle2 size={16} />已真实切片：整册第 {activeGeneratedPart.pageNumbers.join('、')} 页 · {activeGeneratedPart.fileName}</div>}
        </div>
        <aside className="part-rules-panel">
          <span className="section-kicker">页面工具</span><h2>{activePdfPage ? `原第 ${activePdfPage.originalIndex + 1} 页` : activePart.name}</h2>
          {activePdfPage && <div className="page-tools"><label>分配到切片<select value={parts.find((part) => pageAssignments[part.id]?.includes(activePdfPage.originalIndex))?.id ?? ''} onChange={(event) => assignPageToPart(activePdfPage.originalIndex, Number(event.target.value) || undefined)}><option value="">未分配</option>{parts.map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}</select></label><button className="assign-current" onClick={() => { assignPageToPart(activePdfPage.originalIndex, activePart.id); notify(`原第 ${activePdfPage.originalIndex + 1} 页已分配到“${activePart.name}”`) }}><FileCheck2 size={15} />分配到“{activePart.name}”</button><button disabled={activePdfPagePosition <= 0} onClick={() => movePage(activePdfPagePosition, activePdfPagePosition - 1)}><ArrowLeft size={15} />前移一页</button><button disabled={activePdfPagePosition < 0 || activePdfPagePosition >= pdfPages.length - 1} onClick={() => movePage(activePdfPagePosition, activePdfPagePosition + 1)}>后移一页<ArrowRight size={15} /></button><button onClick={() => updateActivePage({ rotation: ((activePdfPage.rotation + 90) % 360) as PdfPageState['rotation'] })}><RotateCw size={15} />顺时针旋转 90°</button><button className={activePdfPage.deleted ? 'restore' : 'danger'} onClick={() => updateActivePage({ deleted: !activePdfPage.deleted })}>{activePdfPage.deleted ? <><RefreshCw size={15} />恢复页面</> : <><Trash2 size={15} />移除页面</>}</button>{blankPageCount > 0 && <button className="danger" onClick={removeAllBlankPages}><Trash2 size={15} />移除全部空白页（{blankPageCount}）</button>}<div><ScanText size={15} /><span><strong>{activePdfPage.blank ? '疑似空白页' : activePdfPage.searchable ? '已有文本层' : '图片页'}</strong><small>{activePdfPage.searchable ? activePdfPage.textPreview || '可检索文本已验证' : activePdfPage.blank ? '系统按页面像素覆盖率自动判断，请在导出前复核' : '压缩时将自动 OCR 写入文本层'}</small></span></div></div>}
          <span className="section-kicker part-rule-kicker">当前切片</span><h2>{activePart.name}</h2>
          <dl><div><dt>文件名</dt><dd className={activeGeneratedPart ? 'passed' : ''}>{activeGeneratedPart ? <><Check size={14} />通过</> : '待生成'}</dd></div><div><dt>文件格式</dt><dd>{activePart.format}</dd></div><div><dt>实际大小</dt><dd className={activePart.size > activePart.maxSize ? 'failed' : activePart.size ? 'passed' : ''}>{activePart.size || 0} MB</dd></div><div><dt>分配页面</dt><dd>{pageAssignments[activePart.id]?.length ? pageAssignments[activePart.id].map((index) => index + 1).join('、') : '待分配'}</dd></div></dl>
          <div className="compression-range"><div><strong>压缩到指定范围</strong><span>先做无损优化，再逐级压缩；印章、证件、二维码、扫描页和小字会启用质量保护。</span></div><div className="range-inputs"><label>最小值<div className="input-unit"><input type="number" min="0" step="0.01" value={targetMinMb} onChange={(event) => setTargetMinMb(Number(event.target.value))} /><span>MB</span></div></label><i>至</i><label>最大值<div className="input-unit"><input type="number" min="0.01" step="0.01" value={targetMaxMb} onChange={(event) => setTargetMaxMb(Number(event.target.value))} /><span>MB</span></div></label></div><button className="primary-button wide" disabled={compressing || !activeGeneratedPart} onClick={compress}>{compressing ? <><LoaderCircle className="spin" size={17} />正在分析和压缩…</> : <><FileArchive size={17} />生成压缩预览</>}</button>{compressionOriginals[selectedPart] && !activeCompressionPreview && <button className="secondary-button wide compression-restore" onClick={restoreCompressionOriginal}><ArchiveRestore size={16} />恢复压缩前原版</button>}</div>
          {activeCompressionPreview && <div className={`compression-report ${compressionTone}`} role="status" aria-live="polite">
            <header><span>{compressionTone === 'safe' || compressionTone === 'not-needed' ? <ShieldCheck size={18} /> : <AlertTriangle size={18} />}{activeCompressionPreview.result.status}</span><small>{activeCompressionPreview.applied ? '已写入交付包' : '尚未替换原切片'}</small></header>
            <div className="compression-size"><strong>{activeCompressionPreview.result.originalSizeMb} MB</strong><ArrowRight size={15} /><strong>{activeCompressionPreview.result.sizeMb} MB</strong></div>
            <dl><div><dt>采用策略</dt><dd>{activeCompressionPreview.result.strategy}</dd></div><div><dt>图像参数</dt><dd>{activeCompressionPreview.result.strategy.includes('无损') || activeCompressionPreview.result.status === '无需压缩' ? '无损保留' : `${Math.round(activeCompressionPreview.result.scale * 72)} DPI · JPEG ${Math.round(activeCompressionPreview.result.quality * 100)}%`}</dd></div><div><dt>尝试次数</dt><dd>{activeCompressionPreview.result.attempts.length || '无需尝试'}</dd></div></dl>
            {activeCompressionPreview.result.riskPages.length > 0 && <div className="compression-risks"><strong>质量保护页</strong><div>{activeCompressionPreview.result.riskPages.slice(0, 8).map((page) => <span key={page.pageNumber}>第 {page.pageNumber} 页</span>)}{activeCompressionPreview.result.riskPages.length > 8 && <span>另 {activeCompressionPreview.result.riskPages.length - 8} 页</span>}</div></div>}
            {activeCompressionPreview.result.warnings.length > 0 && <ul>{activeCompressionPreview.result.warnings.slice(0, 4).map((warning) => <li key={warning}>{warning}</li>)}</ul>}
            <p>原切片已保留；只有点击“采用压缩版”后，交付包才会改变。</p>
            <div className="compression-actions"><button className="secondary-button" onClick={() => downloadLocalBlob(new Blob([activeCompressionPreview.result.bytes as BlobPart], { type: 'application/pdf' }), `${activePart.name}_压缩预览.pdf`)}><Download size={15} />下载预览检查</button>{!activeCompressionPreview.applied && activeCompressionPreview.result.requiresConfirmation && <button className="primary-button" onClick={applyCompression}><Check size={15} />采用压缩版</button>}{activeCompressionPreview.applied || compressionOriginals[selectedPart] ? <button className="secondary-button" onClick={restoreCompressionOriginal}><ArchiveRestore size={15} />恢复原版</button> : <button className="text-button" onClick={() => setCompressionPreview(null)}>保留原版</button>}</div>
          </div>}
        </aside>
        <div className="stage-footer full"><button className="text-button" onClick={() => setStage('config')}><ArrowLeft size={16} />返回修改规则</button><button className="primary-button" onClick={() => { if (!artifacts) generateFiles(); else setStage('export') }}>{artifacts ? '查看并下载交付包' : '先生成交付文件'} <ArrowRight size={17} /></button></div>
      </section>}

      {stage === 'export' && <section className="export-stage">
        <div className="export-hero">
          <span className="export-mark">{artifacts ? <FileCheck2 size={32} /> : <FileArchive size={32} />}</span><span className="section-kicker">签章前交付文件</span><h2>{artifacts ? '真实交付包已生成' : '生成最终交付包'}</h2>
          <p>{artifacts ? 'DOCX、整册 PDF、PDF 切片、SHA-256 校验清单和 ZIP 均已在浏览器本地生成。' : '系统将根据当前正文和部件配置生成全部文件；敏感内容不会上传服务器。'}</p>
          {!deliveryGate.canExport && <div className="delivery-gate"><AlertTriangle size={20} /><div><strong>正式交付已阻止</strong>{deliveryGate.blockers.slice(0, 4).map((item) => <span key={item}>{item}</span>)}<div className="delivery-gate-actions">{deliveryGate.blockers.some((item) => item.includes('招标文件')) && <button className="secondary-button" onClick={() => goTo('requirements')}>去导入招标文件 <ArrowRight size={15} /></button>}{deliveryGate.blockers.some((item) => item.includes('规则尚未确认')) && <button className="secondary-button" onClick={() => setStage('config')}>去确认规则 <ArrowRight size={15} /></button>}{deliveryGate.blockers.some((item) => /页面|分配/.test(item)) && <button className="secondary-button" onClick={() => setStage('parts')}>去检查页面 <ArrowRight size={15} /></button>}</div></div></div>}
          {generationProgress ? <div className="export-generating"><LoaderCircle className="spin" size={20} /><span>{generationProgress.detail}</span><strong>{Math.round(generationProgress.progress * 100)}%</strong></div> : artifacts ? <div className="export-downloads"><button className="primary-button" disabled={!deliveryGate.canExport} onClick={() => requireReady(() => downloadLocalBlob(artifacts.zip, 'BidGen_投标交付包.zip'))}><Download size={18} />下载全部 ZIP</button><button className="secondary-button" disabled={!deliveryGate.canExport} onClick={() => requireReady(() => downloadLocalBlob(artifacts.docx, `${projectName}_投标文件.docx`))}>下载 DOCX</button><button className="secondary-button" disabled={!deliveryGate.canExport} onClick={() => requireReady(() => downloadLocalBlob(new Blob([artifacts.pdf as BlobPart], { type: 'application/pdf' }), `${projectName}_投标文件.pdf`))}>下载整册 PDF</button></div> : <button className="primary-button" onClick={generateFiles}><FileArchive size={18} />生成预览文件</button>}
        </div>
        <div className="package-list">
          <div><FileArchive size={20} /><span><strong>PDF 切片包</strong><small>{artifacts ? `${artifacts.parts.length} 个真实 PDF 部件` : '等待生成'}</small></span><em>{artifacts ? '已完成' : '未生成'}</em></div>
          <div><ListChecks size={20} /><span><strong>整册 DOCX 与 PDF</strong><small>{artifacts ? `${Math.round(artifacts.docx.size / 1024)} KB DOCX · ${Math.round(artifacts.pdf.byteLength / 1024)} KB PDF` : `${exportSections.length} 个章节`}</small></span><em>{artifacts ? '可下载' : '待生成'}</em></div>
          <div><BookOpenCheck size={20} /><span><strong>交付清单与校验值</strong><small>页面范围、文件大小和 SHA-256</small></span><button className="text-button" disabled={!artifacts} onClick={downloadManifest}>下载 JSON</button></div>
        </div>
        <div className="external-steps"><span className="section-kicker">接下来在地方工具完成</span><h3>导入部件 → 检查合并 → 签章 → CA 加密 → 上传并保存回执</h3><p>BidGen 生成签章前文件，不代替 CA 签章、加密和最终提交。</p></div><button className="text-button" onClick={() => setStage('parts')}><ArrowLeft size={16} />返回检查部件</button>
      </section>}
    </div>
  )
}

function MockToolScreenshot() {
  return <div className="mock-shot"><span className="mock-shot-badge">示例界面 · 非识别结果</span><div className="mock-shot-bar"><span>电子投标文件制作工具</span><i /><i /><i /></div><div className="mock-shot-body"><div className="mock-shot-menu"><span /><span /><span /><span /></div><div className="mock-shot-table"><strong>投标文件组成</strong>{['资格证明文件', '商务响应文件', '技术文件', '报价文件'].map((item, index) => <div key={item} className={index === 2 ? 'detected' : ''}><span>{index + 1}</span><b>{item}</b><em>必传</em><small>PDF · ≤ {index === 3 ? 20 : 50} MB</small><span className="mock-button" aria-hidden="true">选择文件</span></div>)}</div></div></div>
}

function ManualConfig({ parts, updatePart, addPart, removePart }: { parts: DeliveryPart[]; updatePart: (id: number, patch: Partial<DeliveryPart>) => void; addPart: () => void; removePart: (id: number) => void }) {
  return <div className="manual-config"><div className="manual-head"><div><span className="section-kicker">当前项目配置</span><h2>填写工具要求上传的 PDF 部件</h2></div><button className="secondary-button" onClick={addPart}><Plus size={16} />添加部件</button></div><div className="manual-table"><div className="manual-row manual-labels"><span>顺序与名称</span><span>是否必传</span><span>格式</span><span>大小上限</span><span>所需资料</span><span>操作</span></div>{parts.map((part) => <div className="manual-row" key={part.id}><label><span className="mobile-field-label">部件名称</span><input value={part.name} onChange={(event) => updatePart(part.id, { name: event.target.value })} /></label><label className="toggle-label"><span className="mobile-field-label">是否必传</span><button type="button" className={`switch ${part.required ? 'on' : ''}`} onClick={() => updatePart(part.id, { required: !part.required })} aria-pressed={part.required} aria-label={`${part.name}${part.required ? '设为选传' : '设为必传'}`}><span /></button>{part.required ? '必传' : '选传'}</label><label><span className="mobile-field-label">格式</span><select value={part.format} onChange={(event) => updatePart(part.id, { format: event.target.value })}><option>PDF</option><option>PDF/DOCX</option></select></label><label><span className="mobile-field-label">大小上限</span><div className="input-unit"><input type="number" value={part.maxSize} onChange={(event) => updatePart(part.id, { maxSize: Number(event.target.value) })} /><span>MB</span></div></label><label><span className="mobile-field-label">所需资料</span><input value={part.materials} onChange={(event) => updatePart(part.id, { materials: event.target.value })} /></label><div className="manual-actions"><button className="text-button" disabled={part.confirmed} onClick={() => updatePart(part.id, { confirmed: true, conflicts: [] })}><Check size={15} />{part.confirmed ? '已确认' : '确认'}</button><button className="text-button danger-text" onClick={() => removePart(part.id)} aria-label={`删除 ${part.name}`}><Trash2 size={15} />删除</button></div></div>)}</div></div>
}

export default App
