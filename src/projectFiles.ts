import type { ProjectFileKind, ProjectFileMeta } from './types'

const DB_NAME = 'bidgen.files.v1'
const STORE_NAME = 'files'

type StoredProjectFile = {
  key: string
  projectId: string
  meta: ProjectFileMeta
  blob: Blob
}

export type EmbeddedProjectFile = {
  projectId: string
  meta: ProjectFileMeta
  data: string
}

export type ArchivedProjectFile = {
  projectId: string
  meta: ProjectFileMeta
  blob: Blob
}

export type StorageCapacity = {
  used: number
  quota?: number
  projectFiles: number
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('当前浏览器不支持项目文件存储，请更换最新版浏览器。'))
      return
    }
    const request = window.indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: 'key' })
        store.createIndex('projectId', 'projectId', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('无法打开项目文件存储。'))
  })
}

function runRequest<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  return openDatabase().then((database) => new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    const request = action(transaction.objectStore(STORE_NAME))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('项目文件存储失败。'))
    transaction.oncomplete = () => database.close()
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('项目文件存储事务失败。'))
    }
  }))
}

const fileKey = (projectId: string, id: string) => `${projectId}:${id}`

async function readStoredProjectFiles(projectId?: string) {
  const database = await openDatabase()
  return new Promise<StoredProjectFile[]>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const request = projectId ? store.index('projectId').getAll(projectId) : store.getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('读取项目文件失败。'))
    transaction.oncomplete = () => database.close()
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('读取项目文件事务失败。'))
    }
  })
}

export async function storeProjectFile(projectId: string, kind: ProjectFileKind, file: File): Promise<ProjectFileMeta> {
  const meta: ProjectFileMeta = {
    id: crypto.randomUUID(),
    kind,
    name: file.name,
    type: file.type || 'application/octet-stream',
    size: file.size,
    addedAt: new Date().toISOString(),
  }
  const stored: StoredProjectFile = { key: fileKey(projectId, meta.id), projectId, meta, blob: file }
  try {
    await runRequest('readwrite', (store) => store.put(stored))
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new Error(`浏览器空间不足，无法保存“${file.name}”。请导出备份并清理旧项目后重试。`)
    }
    throw error
  }
  return meta
}

export async function loadProjectFile(projectId: string, meta: ProjectFileMeta): Promise<File | null> {
  const stored = await runRequest<StoredProjectFile | undefined>('readonly', (store) => store.get(fileKey(projectId, meta.id)))
  return stored ? new File([await stored.blob.arrayBuffer()], stored.meta.name, { type: stored.meta.type, lastModified: new Date(stored.meta.addedAt).getTime() }) : null
}

export async function removeProjectFile(projectId: string, id: string) {
  await runRequest('readwrite', (store) => store.delete(fileKey(projectId, id)))
}

export async function removeAllProjectFiles(projectId: string) {
  const files = await readStoredProjectFiles(projectId)
  await Promise.all(files.map((item) => runRequest('readwrite', (store) => store.delete(item.key))))
}

export async function replaceProjectFiles(projectId: string, current: ProjectFileMeta[], kind: ProjectFileKind, files: File[]) {
  const replaced = current.filter((item) => item.kind === kind)
  const metas: ProjectFileMeta[] = []
  for (const file of files) metas.push(await storeProjectFile(projectId, kind, file))
  await Promise.all(replaced.map((item) => removeProjectFile(projectId, item.id)))
  return [...current.filter((item) => item.kind !== kind), ...metas]
}

function bytesToBase64(bytes: Uint8Array) {
  const chunkSize = 0x8000
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + chunkSize)))
  }
  return btoa(binary)
}

function base64ToBytes(value: string) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export async function exportProjectFiles(projectId: string): Promise<EmbeddedProjectFile[]> {
  const stored = await readStoredProjectFiles(projectId)
  const result: EmbeddedProjectFile[] = []
  for (const item of stored) {
    result.push({ projectId, meta: item.meta, data: bytesToBase64(new Uint8Array(await item.blob.arrayBuffer())) })
  }
  return result
}

export async function exportProjectFileBlobs(projectId: string): Promise<ArchivedProjectFile[]> {
  return (await readStoredProjectFiles(projectId)).map((item) => ({ projectId, meta: item.meta, blob: item.blob }))
}

export async function importProjectFiles(files: EmbeddedProjectFile[]) {
  for (const item of files) {
    const blob = new Blob([base64ToBytes(item.data)], { type: item.meta.type })
    const stored: StoredProjectFile = { key: fileKey(item.projectId, item.meta.id), projectId: item.projectId, meta: item.meta, blob }
    await runRequest('readwrite', (store) => store.put(stored))
  }
}

export async function importProjectFileBlobs(files: ArchivedProjectFile[]) {
  for (const item of files) {
    const stored: StoredProjectFile = { key: fileKey(item.projectId, item.meta.id), projectId: item.projectId, meta: item.meta, blob: item.blob }
    await runRequest('readwrite', (store) => store.put(stored))
  }
}

export async function estimateProjectStorage(): Promise<StorageCapacity> {
  const files = await readStoredProjectFiles()
  const projectFiles = files.reduce((sum, item) => sum + item.blob.size, 0)
  const estimate = await navigator.storage?.estimate?.()
  return {
    used: estimate?.usage ?? projectFiles,
    quota: estimate?.quota,
    projectFiles,
  }
}
