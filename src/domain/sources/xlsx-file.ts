import { strToU8, zipSync } from 'fflate'

export type XlsxCell = string | number | { date: string } | null

export type XlsxSheet = { name: string; widths: number[]; rows: XlsxCell[][] }

const DAY_MS = 86_400_000
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)
const MAX_SHEET_NAME = 31
const EMPTY_NAME = 'Lembar'

const STYLE = { normal: 0, header: 1, date: 2 } as const

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006'
const CONTENT = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

const escapeXml = (text: string): string =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const columnName = (index: number): string => {
  let name = ''
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name
  return name
}

export const sheetNames = (names: string[]): string[] => {
  const used = new Set<string>()
  return names.map(raw => {
    const clean = raw.replace(/[[\]:*?/\\]+/g, ' ').trim().replace(/^'+|'+$/g, '').trim() || EMPTY_NAME
    let name = clean.slice(0, MAX_SHEET_NAME).trim()
    for (let copy = 2; used.has(name.toLowerCase()); copy++) {
      const suffix = ` ${copy}`
      name = clean.slice(0, MAX_SHEET_NAME - suffix.length).trim() + suffix
    }
    used.add(name.toLowerCase())
    return name
  })
}

const dateSerial = (date: string): number => (Date.parse(`${date}T00:00:00Z`) - EXCEL_EPOCH) / DAY_MS

const cellXml = (cell: XlsxCell, ref: string, header: boolean): string => {
  if (cell === null || cell === '') return ''
  const style = header ? STYLE.header : typeof cell === 'object' ? STYLE.date : STYLE.normal
  if (typeof cell === 'string') return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`
  return `<c r="${ref}" s="${style}"><v>${typeof cell === 'number' ? cell : dateSerial(cell.date)}</v></c>`
}

const sheetXml = (sheet: XlsxSheet): string => {
  const widths = sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('')
  const rows = sheet.rows.map((row, line) => `<row r="${line + 1}">${row.map((cell, column) => cellXml(cell, `${columnName(column)}${line + 1}`, line === 0)).join('')}</row>`).join('')
  const frozen = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
  return `${XML}<worksheet xmlns="${MAIN}">${frozen}${widths ? `<cols>${widths}</cols>` : ''}<sheetData>${rows}</sheetData></worksheet>`
}

const STYLES = [
  `${XML}<styleSheet xmlns="${MAIN}">`,
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>',
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>',
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>',
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
  '<cellXfs count="3">',
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
].join('')

const contentTypes = (count: number): string => {
  const sheets = Array.from({ length: count }, (_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="${CONTENT}.worksheet+xml"/>`).join('')
  return `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/>${sheets}</Types>`
}

const relationships = (targets: Array<{ type: string; target: string }>): string =>
  `${XML}<Relationships xmlns="${PACKAGE}/relationships">${targets.map(({ type, target }, index) => `<Relationship Id="rId${index + 1}" Type="${RELATIONS}/${type}" Target="${target}"/>`).join('')}</Relationships>`

export const xlsxFile = (sheets: XlsxSheet[]): Uint8Array => {
  const tabs = sheetNames(sheets.map(sheet => sheet.name)).map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
  const worksheets = sheets.map((_, index) => ({ type: 'worksheet', target: `worksheets/sheet${index + 1}.xml` }))
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes(sheets.length)),
    '_rels/.rels': strToU8(relationships([{ type: 'officeDocument', target: 'xl/workbook.xml' }])),
    'xl/workbook.xml': strToU8(`${XML}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets>${tabs.join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(relationships([...worksheets, { type: 'styles', target: 'styles.xml' }])),
    'xl/styles.xml': strToU8(STYLES),
    ...Object.fromEntries(sheets.map((sheet, index) => [`xl/worksheets/sheet${index + 1}.xml`, strToU8(sheetXml(sheet))])),
  })
}
