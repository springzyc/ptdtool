// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { buildComplianceReview } from './complianceReview'
import type { DeliveryPart, EditorDocument, ProjectMaterials, Requirement } from './types'

const requirement = (patch: Partial<Requirement> = {}): Requirement => ({
  id: 1,
  title: '项目团队应配备项目经理并提供人员证书',
  type: '评分项',
  source: '第 12 页',
  risk: '中',
  status: '已确认',
  mapping: '项目团队',
  excerpt: '项目团队应配备项目经理并提供人员证书',
  ...patch,
})

const document = (drafts: Record<string, string>): EditorDocument => ({
  outline: [{ id: 'team', number: '3.2', title: '项目团队与人员配置', level: 2 }],
  drafts,
  confirmedContentIds: [],
})

const materials: ProjectMaterials = { files: [], facts: [] }
const parts: DeliveryPart[] = []

describe('响应矩阵与合规检查', () => {
  it('把要求映射到正文章节并报告正文覆盖状态', () => {
    const review = buildComplianceReview(
      [requirement()],
      document({ team: '<p>本项目由项目经理负责，配置实施、运维和质量保障人员，并附人员证书。</p>' }),
      materials,
      parts,
    )
    expect(review.rows[0].section?.id).toBe('team')
    expect(review.rows[0].coverage).toBe('已覆盖')
    expect(review.counts.covered).toBe(1)
  })

  it('显示要求所需证据和交付配置是否已经满足', () => {
    const review = buildComplianceReview(
      [requirement({ title: '项目团队人员证书须放入资格证明文件 PDF', mapping: '项目团队' })],
      document({ team: '<p>项目团队人员证书统一编入资格证明文件。</p>' }),
      { files: [], facts: [{ id: 'person', type: '人员', value: '张三', source: '人员证书.pdf', confidence: 98, status: '已确认' }, { id: 'cert', type: '证书编号', value: 'CERT-001', source: '人员证书.pdf', confidence: 97, status: '已确认' }] },
      [{ id: 1, name: '资格证明文件', required: true, maxSize: 50, size: 4, format: 'PDF', materials: '人员证书', status: 'ready', confirmed: true }],
    )
    expect(review.rows[0].evidence).toBe('已满足')
    expect(review.rows[0].delivery).toBe('已就绪')
    expect(review.rows[0].status).toBe('通过')
  })

  it('阻止未替换占位符、冲突企业名称和已过期证书日期', () => {
    const review = buildComplianceReview(
      [requirement({ title: '投标人须提供有效资质证书', type: '资格项', risk: '高', mapping: '资格证明' })],
      { outline: [{ id: 'qualification', number: '2', title: '资格证明', level: 1 }], drafts: { qualification: '<p>投标人：待填写</p><p>证书有效期至：2020-01-01</p>' }, confirmedContentIds: [] },
      { files: [], facts: [{ id: 'a', type: '企业名称', value: '甲公司', source: '营业执照A', confidence: 99, status: '已确认' }, { id: 'b', type: '企业名称', value: '乙公司', source: '营业执照B', confidence: 99, status: '已确认' }, { id: 'cert', type: '证书编号', value: 'CERT-001', source: '资质证书', confidence: 99, status: '已确认' }] },
      parts,
    )
    const titles = review.findings.map((finding) => finding.title).join(' ')
    expect(titles).toContain('未替换内容')
    expect(titles).toContain('企业名称存在冲突')
    expect(titles).toContain('证书或资质日期已过期')
    expect(review.counts.blocked).toBeGreaterThan(0)
  })

  it('把已确认但没有正文响应或交付配置的要求列为可定位问题', () => {
    const review = buildComplianceReview(
      [requirement({ title: '资格证明文件须为 PDF 且不超过 50 MB', type: '格式要求', risk: '高', mapping: '资格证明' })],
      document({}),
      materials,
      parts,
    )
    expect(review.findings.some((finding) => finding.id.startsWith('coverage-') && finding.goTo === 'editor')).toBe(true)
    expect(review.findings.some((finding) => finding.id.startsWith('delivery-') && finding.goTo === 'delivery')).toBe(true)
  })
})
