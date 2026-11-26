import { Calculation, asText, literalValue } from './calculation'
import { FormulaError } from './parser'
import {
  address, contains, inBounds, isSingle, MAX_COLUMNS, MAX_ROWS, parseReference, referenceText,
  type Area, type Point, type Reference,
} from './references'

export type NumberFormat = 'general' | 'number' | 'currency' | 'percent' | 'text'
export type Alignment = 'left' | 'center' | 'right'
export interface CellStyle {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  size?: number
  color?: string
  fill?: string
  align?: Alignment
  format?: NumberFormat
  decimals?: number
  border?: ('top' | 'right' | 'bottom' | 'left')[]
}
export interface Cell { raw: string; style?: CellStyle }
export interface Sheet {
  id: string
  name: string
  cells: Record<string, Cell>
  widths: Record<number, number>
  heights: Record<number, number>
  rows: number
  columns: number
}
export interface Workbook { title: string; sheets: Sheet[]; activeId: string }

export const DEFAULT_ROWS = 200
export const DEFAULT_COLUMNS = 26
export const DEFAULT_WIDTH = 101
export const DEFAULT_HEIGHT = 28
export const MAX_EDIT_CELLS = 250_000
export const MIN_WIDTH = 48
export const MAX_WIDTH = 600
export const MIN_HEIGHT = 20
export const MAX_HEIGHT = 200

export function createSheet(name: string): Sheet {
  return { id: crypto.randomUUID(), name, cells: {}, widths: {}, heights: {}, rows: DEFAULT_ROWS, columns: DEFAULT_COLUMNS }
}

export function uniqueSheetName(workbook: Workbook, name: string, excluding?: string): string {
  const clean = name.trim().slice(0, 60) || 'Sheet'
  const names = new Set(workbook.sheets.filter(sheet => sheet.id !== excluding).map(sheet => sheet.name.toLowerCase()))
  let result = clean
  let index = 2
  while (names.has(result.toLowerCase())) {
    const suffix = ` (${index++})`
    result = clean.slice(0, 60 - suffix.length) + suffix
  }
  return result
}

export function updateSheet(workbook: Workbook, sheet: Sheet): Workbook {
  return { ...workbook, sheets: workbook.sheets.map(item => item.id === sheet.id ? sheet : item) }
}

export function putCell(cells: Sheet['cells'], key: string, cell: Cell): void {
  if (cell.raw || (cell.style && Object.keys(cell.style).length)) cells[key] = cell
  else delete cells[key]
}

function sizeOf(area: Area): number {
  return (area.bottom - area.top + 1) * (area.right - area.left + 1)
}

export function writeCell(sheet: Sheet, point: Point, raw: string): Sheet {
  if (!inBounds(point) || point.row >= sheet.rows || point.col >= sheet.columns) return sheet
  const key = address(point)
  if ((sheet.cells[key]?.raw ?? '') === raw) return sheet
  const cells = { ...sheet.cells }
  putCell(cells, key, { raw, style: cells[key]?.style })
  return { ...sheet, cells }
}

export function clearArea(sheet: Sheet, area: Area): Sheet {
  const cells = { ...sheet.cells }
  let changed = false
  for (const [key, cell] of Object.entries(cells)) {
    if (cell.raw && contains(area, parseReference(key)!)) {
      putCell(cells, key, { ...cell, raw: '' })
      changed = true
    }
  }
  return changed ? { ...sheet, cells } : sheet
}

export function formatArea(sheet: Sheet, area: Area, update: (style: CellStyle, point: Point) => CellStyle): Sheet {
  if (sizeOf(area) > MAX_EDIT_CELLS) throw new Error('Select up to 250,000 cells for one formatting operation.')
  const cells = { ...sheet.cells }
  for (let row = area.top; row <= area.bottom; row++) {
    for (let col = area.left; col <= area.right; col++) {
      const key = address({ row, col })
      const existing = cells[key]
      putCell(cells, key, { raw: existing?.raw ?? '', style: update(existing?.style ?? {}, { row, col }) })
    }
  }
  return { ...sheet, cells }
}

type Axis = 'row' | 'col'
type StructuralChange = { axis: Axis; index: number; insert: boolean }

function rewriteReferences(raw: string, transform: (a: Reference, b?: Reference) => string): string {
  if (!raw.startsWith('=')) return raw
  const tokens = /"(?:[^"]|"")*"|(?<![\w$.])(\$?[a-z]{1,3}\$?[1-9]\d*)(?:\s*:\s*(\$?[a-z]{1,3}\$?[1-9]\d*))?(?![\w$]|\s*\()/gi
  return raw.replace(tokens, (token: string, first?: string, second?: string) => {
    const a = first ? parseReference(first) : undefined
    const b = second ? parseReference(second) : undefined
    if (!a || (second && !b)) return token
    const replacement = transform(a, b)
    return replacement === (b ? `${referenceText(a)}:${referenceText(b)}` : referenceText(a)) ? token : replacement
  })
}

function rangeText(a: Reference, b?: Reference): string {
  const first = referenceText(a)
  if (!b) return first
  const second = referenceText(b)
  return first === '#REF!' || second === '#REF!' ? '#REF!' : `${first}:${second}`
}

export function offsetFormula(raw: string, row: number, col: number): string {
  if (!row && !col) return raw
  const offset = (ref: Reference) => ({ ...ref, row: ref.row + (ref.fixedRow ? 0 : row), col: ref.col + (ref.fixedCol ? 0 : col) })
  return rewriteReferences(raw, (a, b) => rangeText(offset(a), b ? offset(b) : undefined))
}

function moveIndex(value: number, { index, insert }: StructuralChange): number {
  if (insert) return value >= index ? value + 1 : value
  return value === index ? -1 : value > index ? value - 1 : value
}

function structuralFormula(raw: string, change: StructuralChange): string {
  const { axis, index, insert } = change
  return rewriteReferences(raw, (a, b) => {
    const first = { ...a, [axis]: moveIndex(a[axis], change) }
    if (!b) return rangeText(first)
    const second = { ...b, [axis]: moveIndex(b[axis], change) }
    if (!insert && a[axis] !== b[axis]) {
      if (a[axis] === index) first[axis] = a[axis] < b[axis] ? index : index - 1
      if (b[axis] === index) second[axis] = b[axis] < a[axis] ? index : index - 1
    }
    return rangeText(first, second)
  })
}

export function changeStructure(sheet: Sheet, change: StructuralChange): Sheet {
  const { axis, index, insert } = change
  const length = axis === 'row' ? 'rows' : 'columns'
  const sizes = axis === 'row' ? 'heights' : 'widths'
  const next = sheet[length] + (insert ? 1 : -1)
  if (index < 0 || index >= sheet[length] || next < 1 || next > (axis === 'row' ? MAX_ROWS : MAX_COLUMNS)) {
    throw new Error('The row or column change would exceed the worksheet limits.')
  }
  const cells: Sheet['cells'] = {}
  for (const [key, cell] of Object.entries(sheet.cells)) {
    const point = parseReference(key)!
    point[axis] = moveIndex(point[axis], change)
    if (inBounds(point)) cells[address(point)] = { ...cell, raw: structuralFormula(cell.raw, change) }
  }
  const measures: Record<number, number> = {}
  for (const [key, value] of Object.entries(sheet[sizes])) {
    const shifted = moveIndex(Number(key), change)
    if (shifted >= 0) measures[shifted] = value
  }
  return { ...sheet, cells, [length]: next, [sizes]: measures }
}

export function resizeSheet(sheet: Sheet, axis: Axis, index: number, value: number): Sheet {
  const key = axis === 'row' ? 'heights' : 'widths'
  const fallback = axis === 'row' ? DEFAULT_HEIGHT : DEFAULT_WIDTH
  if ((sheet[key][index] ?? fallback) === value) return sheet
  const sizes = { ...sheet[key] }
  if (value === fallback) delete sizes[index]
  else sizes[index] = value
  return { ...sheet, [key]: sizes }
}

export type ClipboardCells = (Cell | undefined)[][]

export function readArea(sheet: Sheet, area: Area): ClipboardCells {
  if (sizeOf(area) > MAX_EDIT_CELLS) throw new Error('Select up to 250,000 cells to copy or cut.')
  return Array.from({ length: area.bottom - area.top + 1 }, (_, row) =>
    Array.from({ length: area.right - area.left + 1 }, (_, col) => sheet.cells[address({ row: area.top + row, col: area.left + col })]))
}

export function pasteCells(sheet: Sheet, point: Point, data: ClipboardCells, origin?: Point, preserveStyle = false, adjustFormula = true): Sheet {
  const width = data.reduce((max, row) => Math.max(max, row.length), 0)
  if (!data.length || !width) return sheet
  if (data.length * width > MAX_EDIT_CELLS || point.row + data.length > MAX_ROWS || point.col + width > MAX_COLUMNS) {
    throw new Error('Pasted data exceeds the worksheet limits.')
  }
  const cells = { ...sheet.cells }
  data.forEach((items, row) => {
    for (let col = 0; col < items.length; col++) {
      const key = address({ row: point.row + row, col: point.col + col })
      const item = items[col]
      const raw = item?.raw ?? ''
      const style = preserveStyle ? cells[key]?.style : item?.style
      putCell(cells, key, {
        raw: origin && adjustFormula ? offsetFormula(raw, point.row - origin.row, point.col - origin.col) : raw,
        style,
      })
    }
  })
  return { ...sheet, cells, rows: Math.max(sheet.rows, point.row + data.length), columns: Math.max(sheet.columns, point.col + width) }
}

export function moveCells(sheet: Sheet, area: Area, point: Point, data: ClipboardCells): Sheet {
  const rows = point.row - area.top
  const cols = point.col - area.left
  if (!rows && !cols) return sheet
  const retained = { ...sheet.cells }
  for (const key of Object.keys(retained)) {
    if (contains(area, parseReference(key)!)) delete retained[key]
  }
  const moved = pasteCells({ ...sheet, cells: retained }, point, data)
  for (const [key, cell] of Object.entries(moved.cells)) {
    const translate = (ref: Reference) => ({ ...ref, row: ref.row + rows, col: ref.col + cols })
    const raw = rewriteReferences(cell.raw, (a, b) => {
      if (b) {
        if (contains(area, a) && contains(area, b)) return rangeText(translate(a), translate(b))
        return rangeText(a, b)
      }
      return rangeText(contains(area, a) ? translate(a) : a)
    })
    if (raw !== cell.raw) moved.cells[key] = { ...cell, raw }
  }
  return moved
}

export function usedArea(sheet: Sheet): Area {
  let bottom = 0
  let right = 0
  for (const [key, cell] of Object.entries(sheet.cells)) {
    if (!cell.raw) continue
    const ref = parseReference(key)!
    bottom = Math.max(bottom, ref.row)
    right = Math.max(right, ref.col)
  }
  return { top: 0, left: 0, bottom, right }
}

export function dataArea(sheet: Sheet, selection: Area): Area {
  if (!isSingle(selection)) return selection
  const occupied = Object.entries(sheet.cells).filter(([, cell]) => cell.raw).map(([key]) => parseReference(key)!)
  const rows = new Map<number, number[]>()
  for (const point of occupied) {
    const columns = rows.get(point.row) ?? []
    columns.push(point.col)
    rows.set(point.row, columns)
  }
  let { top, bottom } = selection
  if (!rows.has(top)) return usedArea(sheet)
  const inside = (row: number) => {
    const columns = rows.get(row)
    return columns && (columns.length > 1 || columns.includes(selection.left))
  }
  while (inside(top - 1)) top--
  while (inside(bottom + 1)) bottom++
  let left = sheet.columns
  let right = 0
  for (const cell of occupied) {
    if (cell.row < top || cell.row > bottom) continue
    left = Math.min(left, cell.col)
    right = Math.max(right, cell.col)
  }
  return { top, bottom, left, right }
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
export function sortArea(sheet: Sheet, calculation: Calculation, area: Area, col: number, descending: boolean, header: boolean): Sheet {
  const top = area.top + Number(header)
  if (top >= area.bottom) return sheet
  const body = { ...area, top }
  const rows = readArea(sheet, body).map((cells, offset) => ({
    cells, row: top + offset, value: calculation.get({ row: top + offset, col }),
  }))
  rows.sort((a, b) => {
    const av = a.value
    const bv = b.value
    const blank = (value: typeof av) => value === null || value === '' || value instanceof FormulaError
    if (blank(av)) return blank(bv) ? 0 : 1
    if (blank(bv)) return -1
    const order = typeof av === 'number' && typeof bv === 'number' ? av - bv : collator.compare(String(av), String(bv))
    return descending ? -order : order
  })
  const cells = { ...sheet.cells }
  rows.forEach((item, index) => item.cells.forEach((cell, offset) => {
    const key = address({ row: top + index, col: area.left + offset })
    if (!cell) delete cells[key]
    else cells[key] = { ...cell, raw: offsetFormula(cell.raw, top + index - item.row, 0) }
  }))
  return { ...sheet, cells }
}

const formatters = new Map<string, Intl.NumberFormat>()
export function displayValue(value: ReturnType<Calculation['get']>, style?: CellStyle, raw = ''): string {
  if (value instanceof FormulaError) return value.code
  if (style?.format === 'text' && !raw.startsWith('=')) return raw.startsWith("'") ? raw.slice(1) : raw
  if (typeof value !== 'number') return asText(value)
  const format = style?.format ?? 'general'
  if (format === 'general' && style?.decimals === undefined) return String(Number(value.toPrecision(12)))
  const digits = style?.decimals ?? (format === 'currency' ? 2 : 0)
  const key = `${format}:${digits}`
  let formatter = formatters.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', {
      style: format === 'currency' ? 'currency' : format === 'percent' ? 'percent' : 'decimal',
      currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits,
    })
    formatters.set(key, formatter)
  }
  return formatter.format(value)
}

export function csvCell(text: string): Cell {
  const literal = literalValue(text)
  const preserve = text.startsWith('=') || text.startsWith("'") || text !== text.trim() ||
    (typeof literal === 'number' && /^[+-]?0\d/.test(text)) || (typeof literal === 'boolean' && asText(literal) !== text)
  return { raw: preserve ? "'" + text : text }
}
