import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ClipboardEvent, type MouseEvent } from 'react'
import { Calculation } from '../engine/calculation'
import { FormulaError } from '../engine/parser'
import { address, columnLabel, contains, type Area, type Point } from '../engine/references'
import { DEFAULT_HEIGHT, DEFAULT_WIDTH, MAX_HEIGHT, MAX_WIDTH, MIN_HEIGHT, MIN_WIDTH, displayValue, type CellStyle, type Sheet } from '../engine/workbook'

const GUTTER = 46
const HEADER = 29
const palette: Record<string, string> = {
  '#153f2d': 'var(--sheet-title)', '#24352d': 'var(--sheet-strong)', '#52635b': 'var(--sheet-muted)',
  '#526a5b': 'var(--metric-label)', '#175738': 'var(--sheet-green-strong)', '#20744c': 'var(--sheet-green)',
  '#a9433e': 'var(--sheet-red)', '#247451': 'var(--table-header)', '#f6f8f7': 'var(--table-stripe)',
  '#f0f6f2': 'var(--metric-fill)', '#e3f2e8': 'var(--metric-highlight)', '#eaf4ee': 'var(--total-fill)',
}

interface Editing { point: Point; value: string }
interface GridProps {
  sheet: Sheet
  calculation: Calculation
  selected: Area
  active: Point
  hiddenRows: ReadonlySet<number>
  gridlines: boolean
  zoom: number
  cutting?: Area
  editing?: Editing
  onStartEdit(point: Point): void
  onEdit(value: string): void
  onFinishEdit(move?: Point): void
  onCancelEdit(): void
  onSelect(point: Point, extend?: boolean): void
  onHeader(axis: 'row' | 'col' | 'all', index: number, extend?: boolean): void
  onResize(axis: 'row' | 'col', index: number, value: number): void
  onKeyboard(event: KeyboardEvent<HTMLDivElement>): void
  onClipboard(event: ClipboardEvent<HTMLDivElement>, operation: 'copy' | 'cut' | 'paste'): void
  onContext(event: MouseEvent<HTMLElement>, point: Point, axis?: 'row' | 'col'): void
}

function layout(indices: number[], sizes: Record<number, number>, fallback: number, zoom: number, override?: { index: number; value: number }) {
  const coordinates = [0]
  indices.forEach((index, i) => {
    const dimension = override?.index === index ? override.value : (sizes[index] ?? fallback)
    coordinates.push(coordinates[i]! + Math.round(dimension * zoom))
  })
  return coordinates
}

function findIndex(points: number[], position: number): number {
  let left = 0
  let right = points.length - 1
  while (left < right) {
    const middle = Math.ceil((left + right) / 2)
    if (points[middle]! <= position) left = middle
    else right = middle - 1
  }
  return Math.max(0, Math.min(points.length - 2, left))
}

function cellCss(style: CellStyle | undefined, numeric: boolean, zoom: number): CSSProperties {
  return {
    color: style?.color ? palette[style.color] ?? style.color : undefined,
    backgroundColor: style?.fill ? palette[style.fill] ?? style.fill : undefined,
    fontWeight: style?.bold ? 650 : undefined,
    fontStyle: style?.italic ? 'italic' : undefined,
    textDecoration: style?.underline ? 'underline' : undefined,
    fontSize: (style?.size ?? 13) * zoom,
    textAlign: style?.align ?? (numeric ? 'right' : 'left'),
    ...Object.fromEntries((style?.border ?? []).map(side => [`border-${side}`, '1px solid var(--custom-border)'])),
  }
}

export function Grid(props: GridProps) {
  const { sheet, calculation, selected, active, hiddenRows, gridlines, zoom: percent, editing } = props
  const zoom = percent / 100
  const frame = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ x: 0, y: 0, width: 1440, height: 700 })
  const [resizing, setResizing] = useState<{ axis: 'row' | 'col'; index: number; value: number }>()
  const drag = useRef<{ last: string; kind: 'cell' | 'row' | 'col' } | undefined>(undefined)
  const currentResize = useRef<{ axis: 'row' | 'col'; index: number; start: number; base: number; value: number } | undefined>(undefined)
  const rows = useMemo(() => Array.from({ length: sheet.rows }, (_, i) => i).filter(row => !hiddenRows.has(row)), [sheet.rows, hiddenRows])
  const cols = useMemo(() => Array.from({ length: sheet.columns }, (_, i) => i), [sheet.columns])
  const x = useMemo(() => layout(cols, sheet.widths, DEFAULT_WIDTH, zoom, resizing?.axis === 'col' ? resizing : undefined), [cols, sheet.widths, zoom, resizing])
  const y = useMemo(() => layout(rows, sheet.heights, DEFAULT_HEIGHT, zoom, resizing?.axis === 'row' ? resizing : undefined), [rows, sheet.heights, zoom, resizing])
  const w = x.at(-1)!
  const h = y.at(-1)!
  const colStart = Math.max(0, findIndex(x, viewport.x) - 1)
  const colEnd = Math.min(cols.length, findIndex(x, viewport.x + viewport.width - GUTTER) + 3)
  const rowStart = Math.max(0, findIndex(y, viewport.y) - 3)
  const rowEnd = Math.min(rows.length, findIndex(y, viewport.y + viewport.height - HEADER) + 5)
  const visibleCols = cols.slice(colStart, colEnd)
  const visibleRows = rows.slice(rowStart, rowEnd)

  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    const measure = () => setViewport({ x: element.scrollLeft, y: element.scrollTop, width: element.clientWidth, height: element.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    element.addEventListener('scroll', measure, { passive: true })
    measure()
    return () => { observer.disconnect(); element.removeEventListener('scroll', measure) }
  }, [])

  useLayoutEffect(() => {
    const element = frame.current
    if (element) { element.scrollLeft = 0; element.scrollTop = 0 }
  }, [sheet.id])

  useLayoutEffect(() => {
    const element = frame.current
    if (!element || drag.current || currentResize.current) return
    const row = rows.indexOf(active.row)
    const col = active.col
    const left = x[col]
    const right = x[col + 1]
    if (left !== undefined && right !== undefined) {
      if (left < element.scrollLeft) element.scrollLeft = left
      else if (right + GUTTER > element.scrollLeft + element.clientWidth) element.scrollLeft = right + GUTTER - element.clientWidth
    }
    if (row >= 0) {
      if (y[row]! < element.scrollTop) element.scrollTop = y[row]!
      else if (y[row + 1]! + HEADER > element.scrollTop + element.clientHeight) element.scrollTop = y[row + 1]! + HEADER - element.clientHeight
    }
  }, [active.row, active.col, rows, x, y])

  useEffect(() => {
    function release(event: globalThis.PointerEvent) {
      const resize = currentResize.current
      drag.current = undefined
      if (!resize) return
      currentResize.current = undefined
      setResizing(undefined)
      if (event.type !== 'pointercancel' && resize.value !== resize.base) props.onResize(resize.axis, resize.index, resize.value)
    }
    function move(event: globalThis.PointerEvent) {
      const resize = currentResize.current
      if (resize) {
        const coordinate = resize.axis === 'col' ? event.clientX : event.clientY
        const min = resize.axis === 'col' ? MIN_WIDTH : MIN_HEIGHT
        const max = resize.axis === 'col' ? MAX_WIDTH : MAX_HEIGHT
        resize.value = Math.min(max, Math.max(min, resize.base + Math.round((coordinate - resize.start) / zoom)))
        setResizing({ axis: resize.axis, index: resize.index, value: resize.value })
        return
      }
      const element = frame.current
      const state = drag.current
      if (!element || !state || !rows.length) return
      const rect = element.getBoundingClientRect()
      const left = event.clientX - rect.left
      const top = event.clientY - rect.top
      if (left > element.clientWidth) element.scrollLeft += Math.min(70, left - element.clientWidth)
      if (left < 0) element.scrollLeft -= Math.min(70, -left)
      if (top > element.clientHeight) element.scrollTop += Math.min(70, top - element.clientHeight)
      if (top < 0) element.scrollTop -= Math.min(70, -top)
      const col = findIndex(x, element.scrollLeft + Math.max(0, left - GUTTER))
      const row = rows[findIndex(y, element.scrollTop + Math.max(0, top - HEADER))]!
      const key = state.kind === 'row' ? String(row) : state.kind === 'col' ? String(col) : address({ row, col })
      if (state.last === key) return
      state.last = key
      if (state.kind === 'cell') props.onSelect({ row, col }, true)
      else props.onHeader(state.kind, state.kind === 'row' ? row : col, true)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [props.onHeader, props.onResize, props.onSelect, rows, x, y, zoom])

  function startCell(event: PointerEvent, point: Point) {
    if (event.button !== 0) return
    event.preventDefault()
    if (editing && (point.row !== editing.point.row || point.col !== editing.point.col)) props.onFinishEdit()
    frame.current?.focus({ preventScroll: true })
    props.onSelect(point, event.shiftKey)
    drag.current = { last: address(point), kind: 'cell' }
  }

  function startHeader(event: PointerEvent, axis: 'row' | 'col' | 'all', index: number) {
    if (event.button !== 0) return
    event.preventDefault()
    if (editing) props.onFinishEdit()
    frame.current?.focus({ preventScroll: true })
    props.onHeader(axis, index, event.shiftKey)
    if (axis !== 'all') drag.current = { last: String(index), kind: axis }
  }

  function startResize(event: PointerEvent, axis: 'row' | 'col', index: number) {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const base = axis === 'col' ? sheet.widths[index] ?? DEFAULT_WIDTH : sheet.heights[index] ?? DEFAULT_HEIGHT
    currentResize.current = { axis, index, start: axis === 'col' ? event.clientX : event.clientY, base, value: base }
  }

  return (
    <div className="grid-frame" role="grid" aria-label={sheet.name} aria-rowcount={sheet.rows + 1} aria-colcount={sheet.columns + 1}
      aria-activedescendant={`cell-${address(active)}`} tabIndex={0} ref={frame} onKeyDown={props.onKeyboard}
      onCopy={event => props.onClipboard(event, 'copy')} onCut={event => props.onClipboard(event, 'cut')}
      onPaste={event => props.onClipboard(event, 'paste')}>
      <div className={`grid-canvas${gridlines ? '' : ' no-gridlines'}${resizing ? ' is-resizing' : ''}`}
        style={{ width: w + GUTTER, height: h + HEADER }}>
        <div className="column-headers" role="row" style={{ height: HEADER, width: w + GUTTER }}>
          <div className="grid-corner" role="columnheader" aria-label="Select all cells" onPointerDown={e => startHeader(e, 'all', 0)}>
            <span />
          </div>
          {visibleCols.map(col => (
            <div className={`column-header${col >= selected.left && col <= selected.right ? ' chosen' : ''}`}
              key={col} role="columnheader" aria-colindex={col + 2}
              style={{ left: x[col]! + GUTTER, width: x[col + 1]! - x[col]! }}
              onPointerDown={e => startHeader(e, 'col', col)}
              onContextMenu={e => props.onContext(e, { row: active.row, col }, 'col')}>
              {columnLabel(col)}
              <div className="resize-handle column-resize" onPointerDown={e => startResize(e, 'col', col)}
                onDoubleClick={e => { e.stopPropagation(); props.onResize('col', col, DEFAULT_WIDTH) }} />
            </div>
          ))}
        </div>
        {visibleRows.map((row, i) => {
          const slot = rowStart + i
          const isSelectedRow = row >= selected.top && row <= selected.bottom
          return (
            <div role="row" aria-rowindex={row + 2} className="grid-row" key={row}
              style={{ top: y[slot]! + HEADER, width: w + GUTTER, height: y[slot + 1]! - y[slot]! }}>
              <div role="rowheader" className={`row-header${isSelectedRow ? ' chosen' : ''}`}
                onPointerDown={e => startHeader(e, 'row', row)} onContextMenu={e => props.onContext(e, { row, col: active.col }, 'row')}>
                {row + 1}
                <div className="resize-handle row-resize" onPointerDown={e => startResize(e, 'row', row)}
                  onDoubleClick={e => { e.stopPropagation(); props.onResize('row', row, DEFAULT_HEIGHT) }} />
              </div>
              {visibleCols.map(col => {
                const point = { row, col }
                const key = address(point)
                const cell = sheet.cells[key]
                const value = cell?.raw ? calculation.get(key) : null
                const text = displayValue(value, cell?.style, cell?.raw)
                const isSelected = isSelectedRow && contains(selected, point)
                const isCut = props.cutting && contains(props.cutting, point)
                const isActive = row === active.row && col === active.col
                const isEditing = editing?.point.row === row && editing.point.col === col
                const width = x[col + 1]! - x[col]!
                const numeric = typeof value === 'number' && cell?.style?.format !== 'text'
                let spill = width
                if (text && !numeric && (!cell?.style?.align || cell.style.align === 'left') && text.length * (cell?.style?.size ?? 13) * zoom * 0.62 > width - 12) {
                  for (let next = col + 1; next < sheet.columns; next++) {
                    const neighbor = sheet.cells[address({ row, col: next })]
                    if (neighbor?.raw || neighbor?.style?.fill || neighbor?.style?.border?.length) break
                    spill = x[next + 1]! - x[col]!
                    if (spill >= text.length * (cell?.style?.size ?? 13) * zoom) break
                  }
                }
                return (
                  <div id={`cell-${key}`} role="gridcell" aria-colindex={col + 2} aria-selected={isSelected}
                    key={col} title={value instanceof FormulaError ? value.message : text || undefined}
                    className={`cell${isSelected ? ' selected' : ''}${isActive ? ' active-cell' : ''}${isCut ? ' cut-cell' : ''}${value instanceof FormulaError ? ' cell-error' : ''}${isEditing ? ' editing' : ''}`}
                    style={{ ...cellCss(cell?.style, numeric, zoom), left: x[col]! + GUTTER, width }}
                    onPointerDown={event => { if (!isEditing) startCell(event, point) }}
                    onDoubleClick={() => { if (!isEditing) props.onStartEdit(point) }}
                    onContextMenu={event => props.onContext(event, point)}>
                    {isEditing ? (
                      <input autoFocus className="cell-editor" onFocus={event => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)} aria-label={`Edit ${key}`} value={editing.value}
                        style={{ width: Math.min(500 * zoom, Math.max(width, (editing.value.length + 4) * 8 * zoom)) }}
                        onChange={event => props.onEdit(event.target.value)}
                        onKeyDown={event => {
                          event.stopPropagation()
                          if (event.key === 'Escape') { event.preventDefault(); props.onCancelEdit(); frame.current?.focus() }
                          if (event.key === 'Enter' || event.key === 'Tab') {
                            event.preventDefault()
                            const step = event.shiftKey ? -1 : 1
                            props.onFinishEdit({ row: event.key === 'Enter' ? step : 0, col: event.key === 'Tab' ? step : 0 })
                            frame.current?.focus({ preventScroll: true })
                          }
                        }} onBlur={() => { if (editing) props.onFinishEdit() }} />
                    ) : text && <span className={`cell-text${spill > width ? ' spill' : ''}`} style={{ width: spill }}>{text}</span>}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
