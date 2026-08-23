// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { File as NodeFile } from 'node:buffer'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildProjectBackup, parseBackupFile } from './projectBackup'
import { storeProjectFile } from './projectFiles'
import { createProject } from './projectStore'

describe('ZIP 项目备份', () => {
  beforeEach(() => window.localStorage.clear())

  it('把项目清单与原文件打包并可完整校验读取', async () => {
    const project = createProject({ name: '测试项目', code: '', packageName: '', purchaser: '', owner: '', deadline: '' }, [], [])
    const source = new NodeFile(['招标原文'], '招标文件.txt', { type: 'text/plain' }) as unknown as File
    const meta = await storeProjectFile(project.settings.id, 'tender', source)
    project.files = [meta]
    const blob = await buildProjectBackup(project)
    Object.defineProperty(blob, 'name', { value: '测试.bidgen.zip' })
    const parsed = await parseBackupFile(blob as File)
    expect(parsed.type).toBe('project')
    expect(parsed.archivedFiles).toHaveLength(1)
    expect(parsed.archivedFiles?.[0].meta.name).toBe('招标文件.txt')
    expect(await parsed.archivedFiles?.[0].blob.text()).toBe('招标原文')
  })

  it('旧 JSON 备份仍可读取且正文会被净化', async () => {
    const project = createProject({ name: '旧备份', code: '', packageName: '', purchaser: '', owner: '', deadline: '' }, [], [])
    project.document = { ...project.document!, drafts: { section: '<p>安全</p><img src="https://evil.example/a.png"><script>alert(1)</script>' } }
    const file = new NodeFile([JSON.stringify({ project })], '旧项目.bidgen.json', { type: 'application/json' }) as unknown as File
    const parsed = await parseBackupFile(file)
    const restored = parsed.type === 'project' ? parsed.file.project.document?.drafts.section : ''
    expect(restored).toContain('安全')
    expect(restored).not.toContain('evil.example')
    expect(restored).not.toContain('<script')
  })
})
