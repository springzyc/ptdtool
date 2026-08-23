import { createDefaultEditorDocument, normalizeEditorDocument } from './documentOutline'
import { emptyDeliveryWorkspace } from './deliveryWorkspace'
import { emptyProjectMaterials, normalizeProjectMaterials } from './projectMaterials'
import type { AdoptedReference, DeliveryPart, DeliveryWorkspace, EditorDocument, ProjectFileMeta, ProjectMaterials, Requirement } from './types'

export type ProjectSettings = {
  id: string
  name: string
  code: string
  packageName: string
  purchaser: string
  owner: string
  deadline: string
  createdAt: string
  updatedAt: string
  lastBackupAt?: string
}

export type ProjectSnapshot = {
  settings: ProjectSettings
  requirements: Requirement[]
  parts: DeliveryPart[]
  adoptedReference: AdoptedReference | null
  document?: EditorDocument
  materials?: ProjectMaterials
  deliveryWorkspace?: DeliveryWorkspace
  files?: ProjectFileMeta[]
  requirementsRevision?: string
}

export type ProjectSummary = Pick<ProjectSettings, 'id' | 'name' | 'code' | 'packageName' | 'purchaser' | 'deadline' | 'createdAt' | 'updatedAt'>

const INDEX_KEY = 'bidgen.projects.v1'
const ACTIVE_KEY = 'bidgen.projects.active.v1'
const projectKey = (id: string) => `bidgen.project.v1.${id}`

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function readIndex(): ProjectSummary[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(INDEX_KEY) ?? '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function writeIndex(projects: ProjectSummary[]) {
  window.localStorage.setItem(INDEX_KEY, JSON.stringify(projects))
}

function toSummary(settings: ProjectSettings): ProjectSummary {
  const { id, name, code, packageName, purchaser, deadline, createdAt, updatedAt } = settings
  return { id, name, code, packageName, purchaser, deadline, createdAt, updatedAt }
}

export function listProjects() {
  return readIndex().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function loadProject(id: string): ProjectSnapshot | null {
  try {
    const stored = window.localStorage.getItem(projectKey(id))
    return stored ? JSON.parse(stored) as ProjectSnapshot : null
  } catch {
    return null
  }
}

export function saveProject(snapshot: ProjectSnapshot) {
  const savedAt = new Date().toISOString()
  const saved: ProjectSnapshot = {
    ...clone(snapshot),
    settings: { ...snapshot.settings, updatedAt: savedAt },
  }
  try {
    window.localStorage.setItem(projectKey(saved.settings.id), JSON.stringify(saved))
    const nextIndex = readIndex().filter((project) => project.id !== saved.settings.id)
    nextIndex.push(toSummary(saved.settings))
    writeIndex(nextIndex)
    window.localStorage.setItem(ACTIVE_KEY, saved.settings.id)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new Error('浏览器项目空间不足。原文件已改用大文件存储，但正文仍过大；请导出完整备份后清理旧项目。')
    }
    throw new Error(error instanceof Error ? error.message : '浏览器拒绝保存项目数据。')
  }
  return saved
}

export function deleteProject(id: string) {
  window.localStorage.removeItem(projectKey(id))
  const next = readIndex().filter((project) => project.id !== id)
  writeIndex(next)
  if (window.localStorage.getItem(ACTIVE_KEY) === id) {
    if (next.length) window.localStorage.setItem(ACTIVE_KEY, next[0].id)
    else window.localStorage.removeItem(ACTIVE_KEY)
  }
}

export function createProject(
  values: Pick<ProjectSettings, 'name' | 'code' | 'packageName' | 'purchaser' | 'owner' | 'deadline'>,
  requirements: Requirement[],
  parts: DeliveryPart[],
  document?: EditorDocument,
) {
  const now = new Date().toISOString()
  return saveProject({
    settings: { ...values, id: crypto.randomUUID(), createdAt: now, updatedAt: now },
    requirements: clone(requirements),
    requirementsRevision: crypto.randomUUID(),
    parts: clone(parts),
    adoptedReference: null,
    document: document ? clone(document) : createDefaultEditorDocument(),
    materials: emptyProjectMaterials(),
    deliveryWorkspace: emptyDeliveryWorkspace(),
    files: [],
  })
}

export function initializeProjectStore(requirements: Requirement[], parts: DeliveryPart[]) {
  const activeId = window.localStorage.getItem(ACTIVE_KEY)
  const active = activeId ? loadProject(activeId) : null
  if (active) return active
  const first = listProjects().map((project) => loadProject(project.id)).find(Boolean)
  if (first) {
    window.localStorage.setItem(ACTIVE_KEY, first.settings.id)
    return first
  }
  const values = {
    name: '新建投标项目',
    code: '',
    packageName: '',
    purchaser: '',
    owner: '',
    deadline: '',
  }
  try {
    return createProject(values, [], emptyProjectParts(parts), normalizeEditorDocument(undefined, null))
  } catch {
    const now = new Date().toISOString()
    return {
      settings: { ...values, id: crypto.randomUUID(), createdAt: now, updatedAt: now },
      requirements: [],
      requirementsRevision: crypto.randomUUID(),
      parts: emptyProjectParts(parts),
      adoptedReference: null,
      document: normalizeEditorDocument(undefined, null),
      materials: emptyProjectMaterials(),
      deliveryWorkspace: emptyDeliveryWorkspace(),
      files: [],
    }
  }
}

export function emptyProjectParts(parts: DeliveryPart[]) {
  return clone(parts).map((part) => ({ ...part, size: 0, status: 'empty' as const, source: '默认交付模板', confirmed: false }))
}
