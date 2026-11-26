import { MAX_COLUMNS, MAX_ROWS, address, parseReference } from './references'
import { MAX_HEIGHT, MAX_WIDTH, MIN_HEIGHT, MIN_WIDTH, type CellStyle, type Workbook } from './workbook'

export const STORAGE_KEY = 'ledger.workbook.v1'
export const THEME_KEY = 'ledger.theme'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function integral(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}
function settings(value: unknown, count: number, min: number, max: number): boolean {
  return record(value) && Object.entries(value).every(([key, size]) => String(Number(key)) === key &&
    integral(Number(key), 0, count - 1) && integral(size, min, max))
}
function style(value: unknown): value is CellStyle {
  if (!record(value)) return false
  const { bold, italic, underline, size, color, fill, align, format, decimals, border } = value
  return [bold, italic, underline].every(flag => flag === undefined || typeof flag === 'boolean') &&
    (size === undefined || integral(size, 8, 48)) &&
    [color, fill].every(hex => hex === undefined || typeof hex === 'string' && /^#[\da-f]{6}$/i.test(hex)) &&
    (align === undefined || ['left', 'right', 'center'].includes(String(align))) &&
    (format === undefined || ['general', 'number', 'currency', 'percent', 'text'].includes(String(format))) &&
    (decimals === undefined || integral(decimals, 0, 10)) &&
    (border === undefined || Array.isArray(border) && border.every(side => ['top', 'right', 'bottom', 'left'].includes(String(side))))
}

export function decodeWorkbook(text: string): Workbook {
  const data: unknown = JSON.parse(text)
  if (!record(data) || data.version !== 1 || !record(data.workbook)) throw new Error('Invalid workbook storage format.')
  const workbook = data.workbook
  if (typeof workbook.title !== 'string' || typeof workbook.activeId !== 'string' || !Array.isArray(workbook.sheets) || !workbook.sheets.length) {
    throw new Error('Invalid workbook metadata.')
  }
  const ids = new Set<string>()
  for (const sheet of workbook.sheets as unknown[]) {
    if (!record(sheet) || typeof sheet.id !== 'string' || ids.has(sheet.id) || typeof sheet.name !== 'string' ||
      !integral(sheet.rows, 1, MAX_ROWS) || !integral(sheet.columns, 1, MAX_COLUMNS) || !record(sheet.cells) ||
      !settings(sheet.widths, sheet.columns, MIN_WIDTH, MAX_WIDTH) || !settings(sheet.heights, sheet.rows, MIN_HEIGHT, MAX_HEIGHT)) {
      throw new Error('Invalid worksheet metadata.')
    }
    const { rows, columns } = sheet
    if (!Object.entries(sheet.cells).every(([key, cell]) => {
      const ref = parseReference(key)
      return ref && address(ref) === key && ref.row < rows && ref.col < columns && record(cell) &&
        typeof cell.raw === 'string' && (cell.style === undefined || style(cell.style))
    })) throw new Error('Invalid worksheet cell.')
    ids.add(sheet.id)
  }
  if (!ids.has(workbook.activeId)) throw new Error('Invalid active worksheet.')
  return workbook as unknown as Workbook
}

export function encodeWorkbook(workbook: Workbook): string {
  return JSON.stringify({ version: 1, workbook })
}
