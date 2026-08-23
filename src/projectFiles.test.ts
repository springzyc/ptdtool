// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { File as NodeFile } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { loadProjectFile, replaceProjectFiles, storeProjectFile } from './projectFiles'

describe('项目原文件存储', () => {
  it('保存后可以按项目恢复原文件内容', async () => {
    const source = new NodeFile(['招标原文'], '招标文件.txt', { type: 'text/plain' }) as unknown as File
    const meta = await storeProjectFile('project-a', 'tender', source)
    const restored = await loadProjectFile('project-a', meta)
    expect(restored?.name).toBe('招标文件.txt')
    expect(await restored?.text()).toBe('招标原文')
  })

  it('替换同类原文件后只保留新引用', async () => {
    const oldMeta = await storeProjectFile('project-b', 'source-pdf', new NodeFile(['old'], '旧.pdf', { type: 'application/pdf' }) as unknown as File)
    const next = await replaceProjectFiles('project-b', [oldMeta], 'source-pdf', [new NodeFile(['new'], '新.pdf', { type: 'application/pdf' }) as unknown as File])
    expect(next).toHaveLength(1)
    expect(next[0].name).toBe('新.pdf')
    expect(await loadProjectFile('project-b', oldMeta)).toBeNull()
  })
})
