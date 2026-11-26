export const MAX_ROWS = 10_000
export const MAX_COLUMNS = 256

export interface Point { row: number; col: number }
export interface Reference extends Point { fixedRow: boolean; fixedCol: boolean }
export interface Area { top: number; left: number; bottom: number; right: number }

export function columnLabel(col: number): string {
  let label = ''
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label
  }
  return label
}

export function inBounds({ row, col }: Point): boolean {
  return Number.isInteger(row) && row >= 0 && row < MAX_ROWS &&
    Number.isInteger(col) && col >= 0 && col < MAX_COLUMNS
}

export function parseReference(text: string): Reference | undefined {
  const match = /^(\$?)([A-Z]{1,3})(\$?)([1-9]\d*)$/i.exec(text)
  if (!match?.[2] || !match[4]) return
  const col = [...match[2].toUpperCase()].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1
  const ref = { col, row: Number(match[4]) - 1, fixedCol: Boolean(match[1]), fixedRow: Boolean(match[3]) }
  return inBounds(ref) ? ref : undefined
}

export function address({ row, col }: Point): string {
  return columnLabel(col) + (row + 1)
}

export function referenceText(point: Reference): string {
  return inBounds(point)
    ? `${point.fixedCol ? '$' : ''}${columnLabel(point.col)}${point.fixedRow ? '$' : ''}${point.row + 1}`
    : '#REF!'
}

export function areaBetween(a: Point, b: Point): Area {
  return { top: Math.min(a.row, b.row), left: Math.min(a.col, b.col),
    bottom: Math.max(a.row, b.row), right: Math.max(a.col, b.col) }
}

export function contains(area: Area, { row, col }: Point): boolean {
  return row >= area.top && row <= area.bottom && col >= area.left && col <= area.right
}

export function isSingle(area: Area): boolean {
  return area.top === area.bottom && area.left === area.right
}
