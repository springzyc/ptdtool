import { useRef } from 'react'
import { RefreshCw, Type, Upload, X } from 'lucide-react'
import type { StyleFontId, StyleRole, StyleRule, StyleTemplate } from './styleTemplate'
import {
  STYLE_FONTS,
  STYLE_ROLES,
  STYLE_SIZES,
  cloneTemplate,
  defaultStyleTemplate,
  extractStyleTemplateFromDocx,
  recommendedStyleTemplate,
} from './styleTemplate'

type StyleTemplatePanelProps = {
  template: StyleTemplate
  onChange: (template: StyleTemplate) => void
  onClose: () => void
  notify: (message: string) => void
}

export function StyleTemplatePanel({ template, onChange, onClose, notify }: StyleTemplatePanelProps) {
  const wordInputRef = useRef<HTMLInputElement>(null)
  const updateRule = (role: StyleRole, patch: Partial<StyleRule>) => {
    onChange({
      ...template,
      source: template.source === 'recommended' ? 'custom' : template.source,
      name: template.source === 'recommended' ? '自定义格式' : template.name,
      rules: { ...template.rules, [role]: { ...template.rules[role], ...patch } },
    })
  }

  const importFromWord = async (file: File) => {
    try {
      notify(`正在从“${file.name}”读取字体字号…`)
      onChange(await extractStyleTemplateFromDocx(file))
      notify(`已套用“${file.name}”里识别到的标题和正文字体`)
    } catch (error) {
      notify(error instanceof Error ? error.message : '未能从这份 Word 提取格式')
    }
  }

  return (
    <aside className="style-panel" role="dialog" aria-label="字体字号">
      <div className="panel-tabs">
        <button className="active"><Type size={14} />格式</button>
        <button className="icon-button side-close" onClick={onClose} aria-label="关闭格式设置"><X size={16} /></button>
      </div>
      <div className="style-panel-body">
        <p className="style-lead">只设标题和正文的字体、字号。改完立即作用到编写和预览，导出时也会用这套格式。</p>
        <div className="style-sources">
          <button className="secondary-button" onClick={() => { onChange(cloneTemplate(recommendedStyleTemplate)); notify('已套用政府采购常用格式：黑体标题 + 宋体三号正文') }}>
            <RefreshCw size={14} />推荐格式
          </button>
          <button className="secondary-button" onClick={() => wordInputRef.current?.click()}><Upload size={14} />从标书提取</button>
          <input
            ref={wordInputRef}
            className="visually-hidden"
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importFromWord(file) }}
          />
        </div>
        <p className="style-current">当前：{template.name}{template.sourceFile ? ` · ${template.sourceFile}` : ''}</p>
        <div className="style-table">
          <div className="style-head"><span>样式</span><span>字体</span><span>字号</span><span>加粗</span></div>
          {STYLE_ROLES.map((role) => {
            const rule = template.rules[role.id]
            return (
              <div key={role.id} className="style-row">
                <strong>{role.label}</strong>
                <select value={rule.font} aria-label={`${role.label}字体`} onChange={(event) => updateRule(role.id, { font: event.target.value as StyleFontId })}>
                  {STYLE_FONTS.map((font) => <option key={font.id} value={font.id}>{font.label}</option>)}
                </select>
                <select value={String(rule.sizePt)} aria-label={`${role.label}字号`} onChange={(event) => updateRule(role.id, { sizePt: Number(event.target.value) })}>
                  {STYLE_SIZES.map((size) => <option key={size.pt} value={size.pt}>{size.label}</option>)}
                </select>
                <label className="style-bold">
                  <input type="checkbox" checked={rule.bold} onChange={(event) => updateRule(role.id, { bold: event.target.checked })} />
                  粗
                </label>
              </div>
            )
          })}
        </div>
        <div className="style-preview-card" style={{ fontFamily: STYLE_FONTS.find((item) => item.id === template.rules.body.font)?.css }}>
          <div className="style-sample h1" style={sampleStyle(template, 'h1')}>一、一级标题示例</div>
          <div className="style-sample h2" style={sampleStyle(template, 'h2')}>（一）二级标题示例</div>
          <div className="style-sample h3" style={sampleStyle(template, 'h3')}>1. 三级标题示例</div>
          <div className="style-sample h4" style={sampleStyle(template, 'h4')}>（1）四级标题示例</div>
          <p className="style-sample body" style={sampleStyle(template, 'body')}>正文示例：投标人应按照招标文件要求编制响应文件，字体和字号与导出 Word/PDF 保持一致。</p>
        </div>
        <button className="secondary-button" onClick={() => { onChange(defaultStyleTemplate()); notify('已恢复推荐格式') }}>恢复推荐格式</button>
      </div>
    </aside>
  )
}

function sampleStyle(template: StyleTemplate, role: StyleRole) {
  const rule = template.rules[role]
  return {
    fontFamily: STYLE_FONTS.find((item) => item.id === rule.font)?.css,
    fontSize: `${Math.max(12, rule.sizePt)}px`,
    fontWeight: rule.bold ? 700 : 400,
    textAlign: rule.align,
  } as const
}
