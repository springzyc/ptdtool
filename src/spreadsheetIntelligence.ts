import JSZip from 'jszip'

function clean(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function csvRows(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"'
        index += 1
      } else quoted = !quoted
    } else if (char === ',' && !quoted) {
      row.push(clean(cell))
      cell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(clean(cell))
      if (row.some(Boolean)) rows.push(row)
      row = []
      cell = ''
    } else cell += char
  }
  row.push(clean(cell))
  if (row.some(Boolean)) rows.push(row)
  return rows
}

function rowsToText(rows: string[][], sheetName: string) {
  const headers = rows[0] ?? []
  const records = rows.slice(1).map((row, rowIndex) => [
    `记录 ${rowIndex + 1}`,
    ...row.map((value, columnIndex) => value && headers[columnIndex] ? `${headers[columnIndex]}：${value}` : value).filter(Boolean),
  ].join('\n'))
  return [`工作表：${sheetName}`, ...(records.length ? records : rows.map((row) => row.filter(Boolean).join(' | ')))].join('\n')
}

function parseXml(value: string, label: string) {
  const document = new DOMParser().parseFromString(value, 'application/xml')
  if (document.querySelector('parsererror')) throw new Error(`${label} XML 已损坏，无法安全读取。`)
  return document
}

function sharedStrings(document: Document | null) {
  if (!document) return []
  return Array.from(document.getElementsByTagName('si')).map((item) => (
    Array.from(item.getElementsByTagName('t')).map((text) => text.textContent ?? '').join('')
  ))
}

function columnIndex(reference: string) {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? 'A'
  return Array.from(letters).reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1
}

function worksheetRows(document: Document, strings: string[]) {
  return Array.from(document.getElementsByTagName('row')).map((row) => {
    const values: string[] = []
    Array.from(row.getElementsByTagName('c')).forEach((cell) => {
      const index = columnIndex(cell.getAttribute('r') ?? 'A1')
      const type = cell.getAttribute('t')
      const raw = type === 'inlineStr'
        ? Array.from(cell.getElementsByTagName('t')).map((item) => item.textContent ?? '').join('')
        : cell.getElementsByTagName('v')[0]?.textContent ?? ''
      values[index] = clean(type === 's' ? strings[Number(raw)] ?? '' : type === 'b' ? raw === '1' ? '是' : '否' : raw)
    })
    return values
  }).filter((row) => row.some(Boolean))
}

export async function extractSpreadsheetText(file: File) {
  const lowerName = file.name.toLowerCase()
  if (lowerName.endsWith('.xls')) throw new Error('旧版 XLS 使用不安全的二进制格式解析器，已停止直接读取。请用 Excel/WPS 另存为 XLSX 或 CSV 后上传。')
  if (lowerName.endsWith('.csv')) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '')
    return { pageTexts: [rowsToText(csvRows(text), 'CSV')], warnings: [] as string[] }
  }
  if (!lowerName.endsWith('.xlsx')) throw new Error('表格文件需要是 XLSX 或 CSV。')

  const zip = await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()), { checkCRC32: true })
  const workbookEntry = zip.file('xl/workbook.xml')
  const relsEntry = zip.file('xl/_rels/workbook.xml.rels')
  if (!workbookEntry || !relsEntry) throw new Error('XLSX 缺少工作簿结构，文件可能已损坏。')
  const workbook = parseXml(await workbookEntry.async('text'), '工作簿')
  const relationships = parseXml(await relsEntry.async('text'), '工作簿关系')
  const relationshipTargets = new Map(Array.from(relationships.getElementsByTagName('Relationship')).map((item) => [item.getAttribute('Id') ?? '', item.getAttribute('Target') ?? '']))
  const sharedEntry = zip.file('xl/sharedStrings.xml')
  const strings = sharedStrings(sharedEntry ? parseXml(await sharedEntry.async('text'), '共享文本') : null)
  const sheets = Array.from(workbook.getElementsByTagName('sheet')).slice(0, 200)
  const pageTexts: string[] = []
  for (const sheet of sheets) {
    const name = clean(sheet.getAttribute('name') ?? '') || `工作表 ${pageTexts.length + 1}`
    const relationshipId = sheet.getAttribute('r:id') ?? sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? ''
    const target = relationshipTargets.get(relationshipId)
    if (!target) continue
    const normalizedTarget = target.replace(/^\/?xl\//, '').replace(/^\//, '')
    const entry = zip.file(`xl/${normalizedTarget}`)
    if (!entry) continue
    const rows = worksheetRows(parseXml(await entry.async('text'), name), strings).slice(0, 10_000)
    pageTexts.push(rowsToText(rows, name))
  }
  if (!pageTexts.length) throw new Error('XLSX 中没有可读取的工作表内容。')
  return { pageTexts, warnings: sheets.length >= 200 ? ['工作表超过 200 个，仅读取前 200 个。'] : [] }
}
