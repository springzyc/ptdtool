import type { StyleTemplate } from './styleTemplate'

export type ViewId = 'overview' | 'requirements' | 'assets' | 'editor' | 'review' | 'delivery'

export type Requirement = {
  id: number
  title: string
  type: '废标项' | '资格项' | '评分项' | '格式要求' | '一般要求'
  source: string
  risk: '高' | '中' | '低'
  status: '待确认' | '已确认' | '缺资料' | '不适用'
  mapping: string
  excerpt?: string
}

export type DeliveryPart = {
  id: number
  name: string
  required: boolean
  maxSize: number
  size: number
  format: string
  materials: string
  status: 'ready' | 'warning' | 'empty'
  confidence?: number
  source?: string
  evidence?: DeliveryEvidence
  conflicts?: string[]
  confirmed?: boolean
}

export type DeliveryEvidence = {
  fileName: string
  text: string
  x: number
  y: number
  width: number
  height: number
  canvasWidth: number
  canvasHeight: number
}

export type ToastState = {
  message: string
  action?: string
  onAction?: () => void
} | null

export type ReferenceOutlineItem = {
  id: number
  number: string
  title: string
  source: string
  level: number
  children: number
}

export type ReferenceContentCandidate = {
  id: number
  title: string
  source: string
  type: string
  risk: '高' | '低'
  note: string
  preview: string
}

export type LegacyFact = {
  id: number
  type: '项目名称' | '采购人' | '金额' | '日期' | '人员' | '承诺'
  value: string
  source: string
}

export type ReferenceAnalysis = {
  fileName: string
  fileType: 'DOCX' | 'PDF'
  pageCount?: number
  paragraphCount: number
  tableCount: number
  outline: ReferenceOutlineItem[]
  candidates: ReferenceContentCandidate[]
  legacyFacts: LegacyFact[]
  warnings: string[]
}

export type BidSection = {
  id: string
  number: string
  title: string
  level: number
  source?: string
  role?: 'toc'
}

export type ProjectVariables = {
  company: string
  creditCode: string
  legalPerson: string
  manager: string
}

export type DeliveryPagePlan = {
  originalIndex: number
  rotation: 0 | 90 | 180 | 270
  deleted: boolean
}

export type DeliveryWorkspace = {
  configMode: 'screenshot' | 'manual'
  assignments: Record<number, number[]>
  pagePlan: DeliveryPagePlan[]
  sourcePdfName?: string
  screenshotAnalysis?: 'none' | 'running' | 'success' | 'failed' | 'no-rules'
  screenshotAnalyzedAt?: string
}

export type EditorDocument = {
  outline: BidSection[]
  drafts: Record<string, string>
  confirmedContentIds: number[]
  styleTemplate?: StyleTemplate
  variables?: ProjectVariables
}

export type EnterpriseFactType = '企业名称' | '统一社会信用代码' | '人员' | '证书编号' | '业绩项目' | '金额' | '日期'

export type EnterpriseFact = {
  id: string
  type: EnterpriseFactType
  value: string
  source: string
  confidence: number
  status: '待确认' | '已确认'
}

export type ProjectAssetFile = {
  id: string
  name: string
  addedAt: string
}

export type ProjectFileKind = 'tender' | 'material' | 'reference' | 'delivery-screenshot' | 'source-pdf'

export type ProjectFileMeta = {
  id: string
  kind: ProjectFileKind
  name: string
  type: string
  size: number
  addedAt: string
}

export type ProjectMaterials = {
  files: ProjectAssetFile[]
  facts: EnterpriseFact[]
}

export type AdoptedReference = {
  fileName: string
  fileType: 'DOCX' | 'PDF'
  sections: ReferenceOutlineItem[]
  contents: ReferenceContentCandidate[]
  legacyFacts: LegacyFact[]
  requirementMappings?: ReferenceRequirementMapping[]
  requirementsRevision?: string
  adoptedAt: string
}

export type ReferenceRequirementMapping = {
  sectionId: number
  requirementId: number
  confidence: number
  reason: string
  status: '建议' | '已确认'
  method: '自动' | '手动'
}
