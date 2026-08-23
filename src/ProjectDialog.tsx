import { AlertTriangle, ChevronRight, FileDown, FolderOpen, Plus, Save, Search, ShieldCheck, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Modal } from './Modal'
import type { StorageCapacity } from './projectFiles'
import type { ProjectSettings, ProjectSummary } from './projectStore'
import { getBackupStatus } from './experienceStatus'

export type ProjectFormValues = Pick<ProjectSettings, 'name' | 'code' | 'packageName' | 'purchaser' | 'owner' | 'deadline'>

function formatSavedAt(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '刚刚' : date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function formatBytes(value?: number) {
  if (value === undefined) return '未知'
  if (value < 1024 * 1024) return `${Math.max(0, Math.round(value / 1024))} KB`
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
  return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`
}

export function ProjectDialog({ mode, current, projects, storage, close, create, open, remove, saveSettings, exportBackup }: {
  mode: 'new' | 'open' | 'settings'
  current: ProjectSettings
  projects: ProjectSummary[]
  storage: StorageCapacity | null
  close: () => void
  create: (values: ProjectFormValues) => void
  open: (id: string) => void
  remove: (id: string) => void
  saveSettings: (values: ProjectFormValues) => void
  exportBackup: () => void
}) {
  const [values, setValues] = useState<ProjectFormValues>(() => mode === 'settings' ? current : {
    name: '',
    code: '',
    packageName: '第 1 包',
    purchaser: '',
    owner: '投标项目组',
    deadline: '',
  })
  const [searchText, setSearchText] = useState('')
  const visibleProjects = projects.filter((project) => `${project.name} ${project.code} ${project.purchaser}`.toLowerCase().includes(searchText.toLowerCase()))
  const backupStatus = getBackupStatus(current.lastBackupAt)
  const update = (field: keyof ProjectFormValues, value: string) => setValues((currentValues) => ({ ...currentValues, [field]: value }))

  return <Modal labelledBy="project-dialog-title" onClose={close}>
    <header><div><span className="section-kicker">{mode === 'new' ? '开始一个新投标' : mode === 'open' ? '本地项目' : '当前项目'}</span><h2 id="project-dialog-title">{mode === 'new' ? '新建项目' : mode === 'open' ? '打开项目' : '项目设置'}</h2></div><button className="icon-button" onClick={close} aria-label="关闭"><X size={19} /></button></header>
    {mode === 'open' ? <div className="project-open-body">
      <label className="project-search"><Search size={16} /><input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="搜索项目名称、编号或采购人" autoFocus /></label>
      <div className="project-list">{visibleProjects.length ? visibleProjects.map((project) => <div key={project.id} className={`project-list-row ${project.id === current.id ? 'current' : ''}`}><button className="project-open-button" onClick={() => open(project.id)}><span className="project-list-mark"><FolderOpen size={18} /></span><span><strong>{project.name}</strong><small>{project.code || '未填写编号'} · {project.packageName || '未填写包号'}{project.purchaser ? ` · ${project.purchaser}` : ''}</small></span><span className="project-list-time">{project.id === current.id && <em>当前</em>}<small>{formatSavedAt(project.updatedAt)}</small></span><ChevronRight size={17} /></button><button className="project-delete-button" onClick={() => remove(project.id)} aria-label={`删除项目 ${project.name}`} title="删除项目"><Trash2 size={16} /></button></div>) : <div className="project-list-empty"><FolderOpen size={28} /><strong>没有找到项目</strong><span>可以清除搜索条件，导入备份，或新建一个项目。</span></div>}</div>
      <div className="project-storage-note"><ShieldCheck size={17} /><div><strong>浏览器已用 {formatBytes(storage?.used)} / {formatBytes(storage?.quota)}</strong><span>其中项目原文件约 {formatBytes(storage?.projectFiles)}；删除旧项目会同步释放其原文件。</span></div></div>
    </div> : <form className="project-form" onSubmit={(event) => { event.preventDefault(); if (!values.name.trim()) return; mode === 'new' ? create({ ...values, name: values.name.trim() }) : saveSettings({ ...values, name: values.name.trim() }) }}>
      <label className="project-name-field"><span>项目名称 <b>必填</b></span><input required autoFocus value={values.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：城市数据中台运维服务项目" /></label>
      <div className="project-form-grid"><label><span>项目编号</span><input value={values.code} onChange={(event) => update('code', event.target.value)} placeholder="例如：GDZC-2026-0815" /></label><label><span>标包</span><input value={values.packageName} onChange={(event) => update('packageName', event.target.value)} placeholder="例如：第 1 包" /></label><label className="wide"><span>采购人</span><input value={values.purchaser} onChange={(event) => update('purchaser', event.target.value)} placeholder="采购单位名称" /></label><label><span>项目负责人</span><input value={values.owner} onChange={(event) => update('owner', event.target.value)} placeholder="负责人或项目组" /></label><label><span>投标截止时间</span><input type="datetime-local" value={values.deadline} onChange={(event) => update('deadline', event.target.value)} /></label></div>
      {mode === 'settings' && <div className={`project-backup-status state-${backupStatus.state}`}>{backupStatus.overdue ? <AlertTriangle size={18} /> : <ShieldCheck size={18} />}<div><strong>{backupStatus.label}</strong><span>{backupStatus.detail}。ZIP 备份包含项目数据和全部原文件。</span></div><button type="button" className="secondary-button" onClick={exportBackup}><FileDown size={15} />立即备份</button></div>}
      <div className="project-storage-note"><ShieldCheck size={17} /><div><strong>保存在当前浏览器 · 已用 {formatBytes(storage?.used)} / {formatBytes(storage?.quota)}</strong><span>项目不会上传服务器；原文件占用约 {formatBytes(storage?.projectFiles)}。换电脑或清理站点数据前，请导出 ZIP 备份。</span></div></div>
      <footer><button type="button" className="secondary-button" onClick={close}>取消</button><button className="primary-button" type="submit" disabled={!values.name.trim()}>{mode === 'new' ? <><Plus size={16} />创建并打开</> : <><Save size={16} />保存设置</>}</button></footer>
    </form>}
  </Modal>
}
