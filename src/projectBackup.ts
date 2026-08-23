import JSZip from 'jszip'
import { normalizeEditorDocument } from './documentOutline'
import { normalizeDeliveryWorkspace } from './deliveryWorkspace'
import { normalizeRequirements, syncRequirementEvidence } from './projectHealth'
import { normalizeProjectMaterials } from './projectMaterials'
import { sanitizeWordHtml } from './wordContent'
import {
  exportProjectFileBlobs,
  importProjectFileBlobs,
  importProjectFiles,
  removeAllProjectFiles,
  type ArchivedProjectFile,
  type EmbeddedProjectFile,
} from './projectFiles'
import {
  deleteProject,
  listProjects,
  loadProject,
  saveProject,
  type ProjectSnapshot,
} from './projectStore'

export const PROJECT_BACKUP_KIND = 'bidgen.project.backup'
export const WORKSPACE_BACKUP_KIND = 'bidgen.workspace.backup'
export const BACKUP_VERSION = 2

export type ProjectBackupFile = {
  kind: typeof PROJECT_BACKUP_KIND
  version: number
  exportedAt: string
  project: ProjectSnapshot
  embeddedFiles: EmbeddedProjectFile[]
}

export type WorkspaceBackupFile = {
  kind: typeof WORKSPACE_BACKUP_KIND
  version: number
  exportedAt: string
  activeId: string | null
  projects: ProjectSnapshot[]
  embeddedFiles: EmbeddedProjectFile[]
}

export type ParsedBackup =
  | { type: 'project'; file: ProjectBackupFile; archivedFiles?: ArchivedProjectFile[] }
  | { type: 'workspace'; file: WorkspaceBackupFile; archivedFiles?: ArchivedProjectFile[] }

export type ImportBackupResult = {
  type: 'project' | 'workspace'
  imported: ProjectSnapshot[]
  replacedIds: string[]
}

const LEGACY_EDITOR_PREFIX = 'bidgen.referenceEditor.'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readLegacyEditorState(projectId: string, adoptedAt?: string | null) {
  if (typeof window === 'undefined') return null
  const keys = [
    `${LEGACY_EDITOR_PREFIX}${projectId}.${adoptedAt ?? 'default'}`,
    ...Object.keys(window.localStorage).filter((key) => key.startsWith(`${LEGACY_EDITOR_PREFIX}${projectId}.`)),
  ]
  for (const key of keys) {
    try {
      const stored = window.localStorage.getItem(key)
      if (!stored) continue
      const parsed = JSON.parse(stored) as { drafts?: Record<string, string>; confirmed?: number[] }
      if (parsed?.drafts || parsed?.confirmed) return parsed
    } catch {
      // skip malformed legacy keys
    }
  }
  return null
}

export function hydrateProjectSnapshot(snapshot: ProjectSnapshot): ProjectSnapshot {
  const legacy = readLegacyEditorState(snapshot.settings.id, snapshot.adoptedReference?.adoptedAt)
  const document = normalizeEditorDocument(snapshot.document, snapshot.adoptedReference)
  document.drafts = Object.fromEntries(Object.entries(document.drafts).map(([id, html]) => [id, sanitizeWordHtml(html)]))
  if (legacy?.drafts && !Object.keys(snapshot.document?.drafts ?? {}).length) {
    document.drafts = { ...document.drafts, ...Object.fromEntries(Object.entries(legacy.drafts).map(([id, html]) => [id, sanitizeWordHtml(html)])) }
  }
  if (legacy?.confirmed?.length && !document.confirmedContentIds.length) {
    document.confirmedContentIds = legacy.confirmed
  }
  const materials = normalizeProjectMaterials(snapshot.materials)
  return {
    ...snapshot,
    document,
    materials,
    requirements: syncRequirementEvidence(normalizeRequirements(snapshot.requirements), materials),
    deliveryWorkspace: normalizeDeliveryWorkspace(snapshot.deliveryWorkspace),
    files: Array.isArray(snapshot.files) ? snapshot.files : [],
    requirementsRevision: snapshot.requirementsRevision ?? `legacy-${snapshot.settings.createdAt}`,
  }
}

export function collectWorkspaceSnapshots() {
  return listProjects()
    .map((project) => {
      const snapshot = loadProject(project.id)
      return snapshot ? hydrateProjectSnapshot(snapshot) : null
    })
    .filter((snapshot): snapshot is ProjectSnapshot => Boolean(snapshot))
}

function sanitizeFileName(value: string) {
  return value.replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '').slice(0, 48) || '未命名项目'
}

export function backupFileName(label: string) {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  return `BidGen-${sanitizeFileName(label)}-${stamp}.bidgen.zip`
}

type ArchiveDescriptor = { projectId: string; meta: EmbeddedProjectFile['meta']; path: string }

function blobBytes(blob: Blob) {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer))
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error ?? new Error('无法读取备份文件。'))
    reader.readAsArrayBuffer(blob)
  })
}

async function buildArchive(payload: ProjectBackupFile | WorkspaceBackupFile, files: ArchivedProjectFile[]) {
  const zip = new JSZip()
  const archivedFiles: ArchiveDescriptor[] = []
  for (let index = 0; index < files.length; index += 1) {
    const item = files[index]
    const path = `files/${encodeURIComponent(item.projectId)}/${index}-${encodeURIComponent(item.meta.id)}`
    zip.file(path, await blobBytes(item.blob))
    archivedFiles.push({ projectId: item.projectId, meta: item.meta, path })
  }
  zip.file('manifest.json', JSON.stringify({ ...payload, embeddedFiles: [], archivedFiles }, null, 2))
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, streamFiles: true })
}

export async function buildProjectBackup(snapshot: ProjectSnapshot): Promise<Blob> {
  const payload: ProjectBackupFile = {
    kind: PROJECT_BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    project: hydrateProjectSnapshot(clone(snapshot)),
    embeddedFiles: [],
  }
  return buildArchive(payload, await exportProjectFileBlobs(snapshot.settings.id))
}

export async function buildWorkspaceBackup(activeId: string | null): Promise<{ blob: Blob; projectCount: number }> {
  const projects = collectWorkspaceSnapshots()
  const payload: WorkspaceBackupFile = {
    kind: WORKSPACE_BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    activeId,
    projects,
    embeddedFiles: [],
  }
  const files = (await Promise.all(projects.map((project) => exportProjectFileBlobs(project.settings.id)))).flat()
  return { blob: await buildArchive(payload, files), projectCount: projects.length }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function isProjectSnapshot(value: unknown): value is ProjectSnapshot {
  if (!isRecord(value) || !isRecord(value.settings)) return false
  const settings = value.settings
  return typeof settings.id === 'string' && typeof settings.name === 'string' && Array.isArray(value.requirements) && Array.isArray(value.parts)
}

export function parseBackupJson(raw: string): ParsedBackup {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('备份文件不是有效的 JSON。')
  }
  if (!isRecord(data)) throw new Error('备份文件格式无法识别。')
  if (data.kind === WORKSPACE_BACKUP_KIND) {
    const projects = Array.isArray(data.projects) ? data.projects.filter(isProjectSnapshot) : []
    if (!projects.length) throw new Error('工作区备份里没有可恢复的项目。')
    return {
      type: 'workspace',
      file: {
        kind: WORKSPACE_BACKUP_KIND,
        version: Number(data.version) || BACKUP_VERSION,
        exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
        activeId: typeof data.activeId === 'string' ? data.activeId : null,
        projects: projects.map(hydrateProjectSnapshot),
        embeddedFiles: Array.isArray(data.embeddedFiles) ? data.embeddedFiles as EmbeddedProjectFile[] : [],
      },
    }
  }
  const project = data.kind === PROJECT_BACKUP_KIND ? data.project : data.project ?? data
  if (!isProjectSnapshot(project)) throw new Error('这不是 BidGen 项目备份，或项目数据已损坏。')
  return {
    type: 'project',
    file: {
      kind: PROJECT_BACKUP_KIND,
      version: Number(data.version) || BACKUP_VERSION,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
      project: hydrateProjectSnapshot(project),
      embeddedFiles: Array.isArray(data.embeddedFiles) ? data.embeddedFiles as EmbeddedProjectFile[] : [],
    },
  }
}

export async function parseBackupFile(file: File): Promise<ParsedBackup> {
  if (!file.name.toLowerCase().endsWith('.zip')) return parseBackupJson(await file.text())
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(await blobBytes(file), { checkCRC32: true })
  } catch {
    throw new Error('备份 ZIP 已损坏或不是有效的 BidGen 备份。')
  }
  const manifestEntry = zip.file('manifest.json')
  if (!manifestEntry) throw new Error('备份 ZIP 缺少 manifest.json。')
  const manifestRaw = await manifestEntry.async('string')
  let manifest: unknown
  try {
    manifest = JSON.parse(manifestRaw)
  } catch {
    throw new Error('备份清单已损坏。')
  }
  if (!isRecord(manifest)) throw new Error('备份清单格式无法识别。')
  const descriptors = Array.isArray(manifest.archivedFiles) ? manifest.archivedFiles : []
  const parsed = parseBackupJson(manifestRaw)
  const projectIds = new Set((parsed.type === 'workspace' ? parsed.file.projects : [parsed.file.project]).map((project) => project.settings.id))
  const archivedFiles: ArchivedProjectFile[] = []
  for (const descriptor of descriptors) {
    if (!isRecord(descriptor) || typeof descriptor.projectId !== 'string' || typeof descriptor.path !== 'string' || !isRecord(descriptor.meta)) throw new Error('备份文件索引已损坏。')
    if (!projectIds.has(descriptor.projectId)) throw new Error('备份包含不属于项目的文件，已拒绝恢复。')
    const entry = zip.file(descriptor.path)
    if (!entry) throw new Error(`备份缺少文件：${descriptor.path}`)
    const meta = descriptor.meta as EmbeddedProjectFile['meta']
    if (typeof meta.id !== 'string' || typeof meta.name !== 'string' || typeof meta.size !== 'number') throw new Error('备份中的文件元数据无效。')
    const blob = await entry.async('blob')
    if (blob.size !== meta.size) throw new Error(`备份文件“${meta.name}”大小校验失败。`)
    archivedFiles.push({ projectId: descriptor.projectId, meta, blob: blob.slice(0, blob.size, meta.type) })
  }
  return { ...parsed, archivedFiles }
}

export async function importParsedBackup(parsed: ParsedBackup): Promise<ImportBackupResult> {
  const incoming = parsed.type === 'workspace' ? parsed.file.projects : [parsed.file.project]
  const existingIds = new Set(listProjects().map((project) => project.id))
  const replacedIds: string[] = []
  const hydratedIncoming = incoming.map(hydrateProjectSnapshot)
  const oldProjects = new Map(hydratedIncoming.map((snapshot) => [snapshot.settings.id, loadProject(snapshot.settings.id)]))
  const oldFiles = (await Promise.all(hydratedIncoming.map((snapshot) => exportProjectFileBlobs(snapshot.settings.id)))).flat()
  const incomingFiles = parsed.archivedFiles ?? []
  const legacyFiles = parsed.file.embeddedFiles ?? []
  const imported: ProjectSnapshot[] = []
  try {
    for (const snapshot of hydratedIncoming) {
      if (existingIds.has(snapshot.settings.id)) replacedIds.push(snapshot.settings.id)
      imported.push(saveProject(snapshot))
      await removeAllProjectFiles(snapshot.settings.id)
    }
    if (incomingFiles.length) await importProjectFileBlobs(incomingFiles)
    else await importProjectFiles(legacyFiles)
    return { type: parsed.type, imported, replacedIds }
  } catch (error) {
    for (const snapshot of hydratedIncoming) await removeAllProjectFiles(snapshot.settings.id)
    for (const [id, old] of oldProjects) {
      if (old) saveProject(old)
      else deleteProject(id)
    }
    await importProjectFileBlobs(oldFiles)
    throw new Error(`恢复未完成，已回滚本地项目：${error instanceof Error ? error.message : '未知错误'}`)
  }
}
