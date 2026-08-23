// @vitest-environment jsdom
import JSZip from 'jszip'
import { File as NodeFile } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { extractSpreadsheetText } from './spreadsheetIntelligence'

describe('安全表格解析', () => {
  it('解析 CSV 引号、换行和表头', async () => {
    const file = new NodeFile(['名称,说明\r\n资质证书,"覆盖,全国"\r\n联系人,张三'], '企业资料.csv', { type: 'text/csv' }) as unknown as File
    const result = await extractSpreadsheetText(file)
    expect(result.pageTexts[0]).toContain('名称：资质证书')
    expect(result.pageTexts[0]).toContain('说明：覆盖,全国')
  })

  it('读取最小 XLSX 的共享文本和数值', async () => {
    const zip = new JSZip()
    zip.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="业绩" r:id="rId1"/></sheets></workbook>')
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
    zip.file('xl/sharedStrings.xml', '<?xml version="1.0"?><sst><si><t>项目名称</t></si><si><t>智慧城市</t></si></sst>')
    zip.file('xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>金额</t></is></c></row><row><c r="A2" t="s"><v>1</v></c><c r="B2"><v>120</v></c></row></sheetData></worksheet>')
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    const file = new NodeFile([Buffer.from(bytes)], '企业资料.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) as unknown as File
    const result = await extractSpreadsheetText(file)
    expect(result.pageTexts[0]).toContain('工作表：业绩')
    expect(result.pageTexts[0]).toContain('项目名称：智慧城市')
    expect(result.pageTexts[0]).toContain('金额：120')
  })

  it('拒绝旧版 XLS 二进制解析', async () => {
    const file = new NodeFile(['legacy'], '企业资料.xls') as unknown as File
    await expect(extractSpreadsheetText(file)).rejects.toThrow('另存为 XLSX 或 CSV')
  })
})
