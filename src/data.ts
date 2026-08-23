import type { DeliveryPart, ReferenceAnalysis, Requirement } from './types'

export const initialRequirements: Requirement[] = [
  { id: 1, title: '投标文件须由法定代表人或授权代表签字并加盖公章', type: '废标项', source: '招标文件第 12 页 · 3.2.1', risk: '高', status: '待确认', mapping: '封面、投标函、授权委托书', excerpt: '投标文件须由法定代表人或其授权代表签字，并加盖投标人公章，否则作无效投标处理。' },
  { id: 2, title: '近三年具有不少于 3 个同类数据平台运维服务业绩', type: '资格项', source: '招标文件第 18 页 · 资格审查表', risk: '高', status: '缺资料', mapping: '2.3 同类项目业绩', excerpt: '投标人近三年须具有不少于 3 个同类数据平台运维服务业绩，并提供合同或中标通知书。' },
  { id: 3, title: '实施方案完整、重点突出，最高得 10 分', type: '评分项', source: '招标文件第 32 页 · 评分办法', risk: '中', status: '待确认', mapping: '5.2 项目实施计划', excerpt: '实施方案应完整、重点突出，包括组织机制、实施步骤、进度安排和风险控制，最高得 10 分。' },
  { id: 4, title: '服务团队不少于 8 人，项目经理须具备高级职称', type: '评分项', source: '招标文件第 34 页 · 人员配置', risk: '中', status: '已确认', mapping: '4.1 项目组织架构', excerpt: '服务团队不少于 8 人，项目经理须具备高级职称并提供相应证明。' },
  { id: 5, title: '技术文件 PDF 单独上传且不超过 50 MB', type: '格式要求', source: '投标工具上传页面截图 2', risk: '低', status: '已确认', mapping: '技术文件.pdf', excerpt: '技术文件须以 PDF 单独上传，且单个文件不超过 50 MB。' },
]

export const initialParts: DeliveryPart[] = [
  { id: 1, name: '资格证明文件', required: true, maxSize: 50, size: 18.4, format: 'PDF', materials: '资格章节、营业执照、业绩附件', status: 'ready', confidence: 99, source: '截图 1' },
  { id: 2, name: '商务响应文件', required: true, maxSize: 50, size: 31.2, format: 'PDF', materials: '投标函、商务偏离表、服务承诺', status: 'ready', confidence: 97, source: '截图 1' },
  { id: 3, name: '技术文件', required: true, maxSize: 50, size: 78.6, format: 'PDF', materials: '技术方案、实施计划、项目团队', status: 'warning', confidence: 96, source: '截图 2' },
  { id: 4, name: '报价文件', required: true, maxSize: 20, size: 6.8, format: 'PDF', materials: '开标一览表、报价明细表', status: 'ready', confidence: 91, source: '截图 2' },
  { id: 5, name: '其他附件', required: false, maxSize: 100, size: 0, format: 'PDF', materials: '补充材料', status: 'empty', confidence: 72, source: '截图 3（文字裁切）' },
]

export const demoReferenceAnalysis: ReferenceAnalysis = {
  fileName: '某市数据平台运维项目_投标文件.pdf',
  fileType: 'PDF',
  pageCount: 92,
  paragraphCount: 286,
  tableCount: 11,
  outline: [
    { id: 1, number: '01', title: '投标函与法定代表人授权', source: '第 1–8 页', level: 1, children: 3 },
    { id: 2, number: '02', title: '资格证明文件', source: '第 9–24 页', level: 1, children: 6 },
    { id: 3, number: '03', title: '商务响应', source: '第 25–35 页', level: 1, children: 4 },
    { id: 4, number: '04', title: '项目团队与业绩', source: '第 36–48 页', level: 1, children: 5 },
    { id: 5, number: '05', title: '技术实施方案', source: '第 49–83 页', level: 1, children: 8 },
    { id: 6, number: '06', title: '服务保障与应急预案', source: '第 84–92 页', level: 1, children: 4 },
  ],
  candidates: [
    { id: 1, title: '数据平台运维服务方法论', source: '第 52–58 页', type: '方案段落', risk: '低', note: '通用方法，未发现旧项目专有事实', preview: '围绕监控、巡检、事件、问题和持续优化建立闭环运维机制。' },
    { id: 2, title: '服务质量保障与响应机制', source: '第 75–81 页', type: '方案段落', risk: '低', note: '可复用，服务时限将匹配本次要求', preview: '通过服务目录、响应时限和质量复盘保障服务水平。' },
    { id: 3, title: '项目组织与人员配置', source: '第 37–42 页', type: '表格 + 段落', risk: '高', note: '包含 8 名旧项目人员，默认不采用', preview: '项目经理及各专业工程师组成实施与运维团队。' },
    { id: 4, title: '同类项目业绩案例', source: '第 43–48 页', type: '表格', risk: '高', note: '金额、客户和日期必须重新匹配证据', preview: '列示历史客户、合同金额、服务周期及验收情况。' },
  ],
  legacyFacts: Array.from({ length: 38 }, (_, index) => ({
    id: index + 1,
    type: index < 8 ? '人员' : index < 11 ? '金额' : index < 14 ? '日期' : index < 17 ? '项目名称' : index < 19 ? '采购人' : '承诺',
    value: `演示旧项目事实 ${index + 1}`,
    source: `第 ${Math.min(92, index + 2)} 页`,
  })),
  warnings: [],
}
