import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { Check, ChevronDown, HardDrive, Download, Ellipsis, Filter, Grid2X2, LayoutTemplate, List, Minus, Moon, Plus, Sun, X } from 'lucide-react'
import { Calculation, asText } from './engine/calculation'
import { parseDelimited, stringifyDelimited } from './engine/csv'
import { historyReducer, type History, type HistoryAction } from './engine/history'
import { FormulaError } from './engine/parser'
import { address, areaBetween, columnLabel, contains, isSingle, parseReference, type Area, type Point } from './engine/references'
import { decodeWorkbook, encodeWorkbook, STORAGE_KEY, THEME_KEY } from './engine/storage'
import { initialWorkbook } from './engine/templates'
import {
  changeStructure, clearArea, createSheet, csvCell, dataArea, displayValue, formatArea, moveCells, pasteCells, readArea, resizeSheet,
  sortArea, uniqueSheetName, updateSheet, usedArea, writeCell, type CellStyle, type ClipboardCells, type Sheet, type Workbook,
} from './engine/workbook'
import { Grid } from './components/Grid'
import { FormulaBar } from './components/FormulaBar'
import { Ribbon, type Command } from './components/Ribbon'
import { DataDialog, Dialog, ShortcutsDialog, TemplateDialog, type DataSettings } from './components/Dialogs'

const firstCell = { row: 0, col: 0 }
const defaultPoint = { row: 9, col: 5 }
type Selection = { anchor: Point; focus: Point; axis?: 'row' | 'col' | 'all' }
type Edit = { point: Point; value: string; sheetId: string }
type ClipboardSnapshot = { cells: ClipboardCells; text: string; area: Area; sheet: Sheet; cut: boolean }
type Modal =
  | { kind: 'templates' | 'shortcuts' | 'new' }
  | { kind: 'sheetRename' | 'sheetDelete'; id: string }
  | { kind: 'data'; mode: 'sortUp' | 'sortDown' | 'filter'; settings: DataSettings }
type Context = { x: number; y: number; point: Point; axis?: 'row' | 'col' }

function loadInitial() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) return { workbook: decodeWorkbook(saved), point: firstCell, error: '' }
  } catch {
    return { workbook: initialWorkbook(), point: defaultPoint, error: 'The saved workbook could not be opened. The example workbook is available.' }
  }
  return { workbook: initialWorkbook(), point: defaultPoint, error: '' }
}

function getTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'dark' } catch { return false }
}

function getSheet(workbook: Workbook) {
  return workbook.sheets.find(sheet => sheet.id === workbook.activeId) ?? workbook.sheets[0]!
}

function clamp(point: Point, sheet: Sheet): Point {
  return { row: Math.max(0, Math.min(sheet.rows - 1, point.row)), col: Math.max(0, Math.min(sheet.columns - 1, point.col)) }
}

function selectedArea(selection: Selection, sheet: Sheet): Area {
  const area = areaBetween(clamp(selection.anchor, sheet), clamp(selection.focus, sheet))
  if (selection.axis === 'col' || selection.axis === 'all') { area.top = 0; area.bottom = sheet.rows - 1 }
  if (selection.axis === 'row' || selection.axis === 'all') { area.left = 0; area.right = sheet.columns - 1 }
  return area
}

function selectedText(area: Area) {
  const from = address({ row: area.top, col: area.left })
  return isSingle(area) ? from : `${from}:${address({ row: area.bottom, col: area.right })}`
}

function downloadCsv(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function focusGrid() { document.querySelector<HTMLElement>('.grid-frame')?.focus({ preventScroll: true }) }
const numberText = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

function selectionStats(area: Area, sheet: Sheet, calculation: Calculation, hidden: ReadonlySet<number>) {
  if (isSingle(area)) return undefined
  let count = 0
  let numericCount = 0
  let sum = 0
  for (const [key, cell] of Object.entries(sheet.cells)) {
    if (!cell.raw) continue
    const point = parseReference(key)!
    if (!contains(area, point) || hidden.has(point.row)) continue
    const value = calculation.get(key)
    if (value !== null && value !== '') count++
    if (typeof value === 'number') { numericCount++; sum += value }
  }
  return { count, sum, numericCount }
}

export default function App() {
  const [initial] = useState(loadInitial)
  const [history, setHistory] = useState<History>({ past: [], current: initial.workbook, future: [] })
  const historyRef = useRef(history)
  const workbook = history.current
  const sheet = getSheet(workbook)
  const [selection, setSelection] = useState<Selection>({ anchor: initial.point, focus: initial.point })
  const [editing, setEditing] = useState<Edit>()
  const editRef = useRef<Edit | undefined>(undefined)
  const lastSave = useRef(initial.error ? initial.workbook : undefined)
  const [saved, setSaved] = useState(!initial.error)
  const [dark, setDark] = useState(getTheme)
  const [zoom, setZoom] = useState(100)
  const [gridlines, setGridlines] = useState(true)
  const [filters, setFilters] = useState<Record<string, DataSettings | undefined>>({})
  const [notice, setNotice] = useState(initial.error)
  const [modal, setModal] = useState<Modal>()
  const [context, setContext] = useState<Context>()
  const [sheetMenu, setSheetMenu] = useState<'list' | 'manage'>()
  const [titleEdit, setTitleEdit] = useState(false)
  const [cutSource, setCutSource] = useState<ClipboardSnapshot>()
  const clipboard = useRef<ClipboardSnapshot | undefined>(undefined)
  const fileInput = useRef<HTMLInputElement>(null)
  const calculations = useRef(new Map<string, Calculation>())
  const readCalculation = useCallback((source: Sheet) => {
    const engine = calculations.current.get(source.id) ?? new Calculation()
    if (!calculations.current.has(source.id)) calculations.current.set(source.id, engine)
    engine.update(source.cells)
    return engine
  }, [])
  const calculation = readCalculation(sheet)
  const filter = filters[sheet.id]
  const selected = useMemo(() => selectedArea(selection, sheet), [selection, sheet])
  const active = clamp(selection.anchor, sheet)
  const area = selected
  const activeKey = address(active)
  const cell = sheet.cells[activeKey]
  const result = calculation.get(activeKey)
  const error = result instanceof FormulaError ? result : undefined
  const hiddenRows = useMemo(() => {
    const hidden = new Set<number>()
    if (!filter) return hidden
    const query = filter.query.toLocaleLowerCase()
    for (let row = filter.area.top + Number(filter.header); row <= Math.min(sheet.rows - 1, filter.area.bottom); row++) {
      const key = address({ row, col: filter.col })
      const data = sheet.cells[key]
      const value = displayValue(calculation.get(key), data?.style, data?.raw)
      if (!value.toLocaleLowerCase().includes(query)) hidden.add(row)
    }
    return hidden
  }, [filter, sheet, calculation])
  const stats = useMemo(() => selectionStats(area, sheet, calculation, hiddenRows), [area, sheet, calculation, hiddenRows])

  function dispatch(action: HistoryAction) {
    const next = historyReducer(historyRef.current, action)
    historyRef.current = next
    setHistory(next)
  }

  function commit(next: Workbook, track = true) { dispatch({ type: 'change', workbook: next, track }) }

  function changeSheet(transform: (current: Sheet) => Sheet, id = historyRef.current.current.activeId) {
    const current = historyRef.current.current
    const source = current.sheets.find(item => item.id === id)
    if (!source) return
    const next = transform(source)
    if (source !== next) commit(updateSheet(current, next))
  }

  useEffect(() => {
    if (lastSave.current === workbook) return
    try {
      localStorage.setItem(STORAGE_KEY, encodeWorkbook(workbook))
      lastSave.current = workbook
      setSaved(true)
    } catch {
      setSaved(false)
      setNotice('Local storage is unavailable or full. Download a CSV to keep a copy of your data.')
    }
  }, [workbook])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light') } catch { /* The selected theme remains available during this session. */ }
  }, [dark])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 6500)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!context && !sheetMenu) return
    const dismiss = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-app-menu]')) {
        setContext(undefined)
        setSheetMenu(undefined)
      }
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { setContext(undefined); setSheetMenu(undefined) }
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', escape)
    return () => { window.removeEventListener('pointerdown', dismiss); window.removeEventListener('keydown', escape) }
  }, [context, sheetMenu])

  useEffect(() => {
    const retained = new Set([workbook, ...history.past, ...history.future].flatMap(item => item.sheets.map(sheet => sheet.id)))
    for (const id of calculations.current.keys()) if (!retained.has(id)) calculations.current.delete(id)
  }, [workbook, history.past, history.future])

  function attempt(action: () => void) {
    try { action() } catch (error) { setNotice(error instanceof Error ? error.message : 'The operation could not be completed.') }
  }

  const select = useCallback((point: Point, extend?: boolean) => {
    setSelection(old => extend ? { anchor: old.anchor, focus: point } : { anchor: point, focus: point })
  }, [])

  const selectHeader = useCallback((axis: 'row' | 'col' | 'all', index: number, extend?: boolean) => {
    const point = axis === 'row' ? { row: index, col: 0 } : axis === 'col' ? { row: 0, col: index } : firstCell
    setSelection(old => ({ anchor: extend && old.axis === axis ? old.anchor : point, focus: point, axis }))
  }, [])

  function goTo(value: string) {
    const parts = value.trim().split(':')
    const anchor = parseReference(parts[0]?.trim() ?? '')
    const focus = parts.length === 1 ? anchor : parseReference(parts[1]?.trim() ?? '')
    if (!anchor || !focus || parts.length > 2 || Math.max(anchor.row, focus.row) >= sheet.rows || Math.max(anchor.col, focus.col) >= sheet.columns) {
      setNotice('Enter a cell or range within the worksheet, such as A1 or B2:D5.')
      return
    }
    if (hiddenRows.has(anchor.row) || hiddenRows.has(focus.row)) setFilters(old => ({ ...old, [sheet.id]: undefined }))
    setSelection({ anchor, focus })
    focusGrid()
  }

  function moveFrom(start: Point, step: Point, extend = false) {
    let next = clamp({ row: start.row + step.row, col: start.col + step.col }, sheet)
    if (step.row !== 0) {
      const sign = Math.sign(step.row)
      while (hiddenRows.has(next.row) && next.row + sign >= 0 && next.row + sign < sheet.rows) next = { ...next, row: next.row + sign }
    }
    if (!hiddenRows.has(next.row)) select(next, extend)
  }

  function startEdit(point: Point, value?: string) {
    const edit = { point, value: value ?? sheet.cells[address(point)]?.raw ?? '', sheetId: sheet.id }
    editRef.current = edit
    setEditing(edit)
  }

  function updateEdit(value: string) {
    if (!editRef.current) return
    editRef.current = { ...editRef.current, value }
    setEditing(editRef.current)
  }

  function cancelEdit() {
    editRef.current = undefined
    setEditing(undefined)
  }

  function finishEdit(step?: Point) {
    const edit = editRef.current
    if (!edit) return
    cancelEdit()
    changeSheet(item => writeCell(item, edit.point, edit.value), edit.sheetId)
    if (step) moveFrom(edit.point, step)
  }

  function activate(id: string) {
    finishEdit()
    const current = historyRef.current.current
    if (current.activeId !== id && current.sheets.some(item => item.id === id)) {
      commit({ ...current, activeId: id }, false)
      select(firstCell)
    }
    setSheetMenu(undefined)
    focusGrid()
  }

  function addSheet(item = createSheet('Sheet')) {
    const current = historyRef.current.current
    const newSheet = { ...item, name: uniqueSheetName(current, item.name) }
    commit({ ...current, sheets: [...current.sheets, newSheet], activeId: newSheet.id })
    select(firstCell)
    setModal(undefined)
    focusGrid()
  }

  function editStyle(patch: Partial<CellStyle>) {
    attempt(() => changeSheet(item => formatArea(item, area, style => {
      const next = { ...style, ...patch }
      return Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined && value !== false)) as CellStyle
    })))
  }

  function setBorder(type: 'all' | 'outside' | 'bottom' | 'none') {
    attempt(() => changeSheet(item => formatArea(item, area, (style, { row, col }) => {
      const { border: _, ...rest } = style
      if (type === 'none') return rest
      const border: NonNullable<CellStyle['border']> = []
      if (type === 'all' || type === 'outside' && row === area.top) border.push('top')
      if (type === 'all' || type === 'outside' && col === area.right) border.push('right')
      if (type === 'all' || row === area.bottom) border.push('bottom')
      if (type === 'all' || type === 'outside' && col === area.left) border.push('left')
      return border.length ? { ...rest, border } : rest
    })))
  }

  function plainCellText(source: Sheet, engine: Calculation, point: Point) {
    const key = address(point)
    const cell = source.cells[key]
    if (!cell) return ''
    if (cell.raw.startsWith('=')) {
      const value = engine.get(key)
      return value instanceof FormulaError ? value.code : asText(value)
    }
    return cell.raw.startsWith("'") ? cell.raw.slice(1) : cell.raw
  }

  function copy(cut: boolean): ClipboardSnapshot {
    const cells = readArea(sheet, area)
    const text = stringifyDelimited(cells.map((row, index) =>
      row.map((_, col) => plainCellText(sheet, calculation, { row: index + area.top, col: col + area.left }))), '\t')
    const snapshot = { cells, text, area, sheet, cut }
    clipboard.current = snapshot
    setCutSource(cut ? snapshot : undefined)
    setNotice(cut ? `${selectedText(area)} is ready to move. Select a destination and paste.` : `Copied ${selectedText(area)}.`)
    return snapshot
  }

  function paste(text: string, allowEmpty = false) {
    const snapshot = clipboard.current
    const normalize = (value: string) => value.replaceAll('\r\n', '\n')
    if (snapshot && (allowEmpty || text !== '') && normalize(snapshot.text) === normalize(text)) {
      const current = historyRef.current.current
      const source = current.sheets.find(item => item.id === snapshot.sheet.id)
      const canMove = snapshot.cut && source?.cells === snapshot.sheet.cells
      if (canMove && source?.id === sheet.id) {
        changeSheet(item => moveCells(item, snapshot.area, active, snapshot.cells))
      } else {
        const origin = { row: snapshot.area.top, col: snapshot.area.left }
        const target = pasteCells(sheet, active, snapshot.cells, origin, false, !canMove)
        let next = updateSheet(current, target)
        if (canMove && source) {
          const cells = { ...source.cells }
          for (const key of Object.keys(cells)) if (contains(snapshot.area, parseReference(key)!)) delete cells[key]
          next = updateSheet(next, { ...source, cells })
        }
        commit(next)
      }
      if (snapshot.cut) { clipboard.current = undefined; setCutSource(undefined) }
      const width = snapshot.area.right - snapshot.area.left
      const height = snapshot.area.bottom - snapshot.area.top
      setSelection({ anchor: active, focus: { row: active.row + height, col: active.col + width } })
      setNotice('Cells pasted.')
      return
    }
    if (!text) return
    const records = /[\t\r\n]/.test(text) || (text.startsWith('"') && text.endsWith('"')) ? parseDelimited(text, '\t') : [[text]]
    changeSheet(item => pasteCells(item, active, records.map(row => row.map(raw => ({ raw }))), undefined, true))
    setNotice('Cells pasted.')
  }

  function clipboardEvent(event: ClipboardEvent<HTMLDivElement>, operation: 'copy' | 'cut' | 'paste') {
    if (event.target instanceof HTMLInputElement) return
    event.preventDefault()
    attempt(() => {
      if (operation === 'paste') {
        const types = Array.from(event.clipboardData.types)
        const marker = event.clipboardData.getData('application/x-ledger-cells')
        paste(event.clipboardData.getData('text/plain'), marker === 'range' || types.includes('text/plain'))
      } else {
        const snapshot = copy(operation === 'cut')
        event.clipboardData.setData('text/plain', snapshot.text)
        event.clipboardData.setData('application/x-ledger-cells', 'range')
      }
    })
  }

  function exportSheet() {
    const bounds = usedArea(sheet)
    if ((bounds.bottom + 1) * (bounds.right + 1) > 2_560_000) throw new Error('The worksheet is too large to export.')
    const rows = Array.from({ length: bounds.bottom + 1 }, (_, row) =>
      Array.from({ length: bounds.right + 1 }, (_, col) => plainCellText(sheet, calculation, { row, col })))
    downloadCsv(stringifyDelimited(rows), `${sheet.name.replace(/[^-\p{L}\d ]/gu, '_') || 'worksheet'}.csv`)
    setNotice(`Downloaded ${sheet.name} as CSV.`)
  }

  async function importCsv(file: File) {
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a CSV file smaller than 10 MB.')
      const text = await file.text()
      const rows = parseDelimited(text)
      if (!rows.length) throw new Error('The CSV file is empty.')
      const imported = pasteCells(createSheet(file.name.replace(/\.csv$/i, '')), firstCell, rows.map(row => row.map(csvCell)))
      addSheet(imported)
      setNotice(`Imported ${numberText.format(rows.length)} rows from ${file.name}.`)
    } catch (error) { setNotice(`CSV import failed. ${error instanceof Error ? error.message : 'Could not read the file.'}`) }
  }

  function structure(axis: 'row' | 'col', insert: boolean, point = active) {
    attempt(() => {
      changeSheet(item => changeStructure(item, { index: point[axis], axis, insert }))
      setFilters(old => ({ ...old, [sheet.id]: undefined }))
      select(clamp(point, getSheet(historyRef.current.current)))
    })
  }

  function openData(mode: 'sortUp' | 'sortDown' | 'filter') {
    const data = dataArea(sheet, area)
    setModal({ kind: 'data', mode, settings: mode === 'filter' && filter ? filter :
      { area: data, col: Math.max(data.left, Math.min(data.right, active.col)), header: true, query: '' } })
  }

  function changeZoom(next: number) { setZoom(Math.max(60, Math.min(150, next))) }

  function run(command: Command) {
    finishEdit()
    switch (command) {
      case 'undo': dispatch({ type: 'undo' }); break
      case 'redo': dispatch({ type: 'redo' }); break
      case 'copy': case 'cut': {
        attempt(() => {
          const snapshot = copy(command === 'cut')
          void navigator.clipboard?.writeText(snapshot.text).catch(() => undefined)
        })
        break
      }
      case 'paste': {
        const fallback = () => {
          const snapshot = clipboard.current
          if (snapshot) attempt(() => paste(snapshot.text, true))
          else setNotice('Use Ctrl+V or ⌘+V to paste from your system clipboard.')
        }
        if (navigator.clipboard?.readText) {
          void navigator.clipboard.readText().then(text => {
            if (text) attempt(() => paste(text))
            else fallback()
          }, fallback)
        } else fallback()
        break
      }
      case 'new': setModal({ kind: 'new' }); return
      case 'import': fileInput.current?.click(); return
      case 'export': attempt(exportSheet); break
      case 'sheet': addSheet(); break
      case 'templates': setModal({ kind: 'templates' }); return
      case 'rowInsert': structure('row', true); break
      case 'rowDelete': structure('row', false); break
      case 'columnInsert': structure('col', true); break
      case 'columnDelete': structure('col', false); break
      case 'clear': changeSheet(item => clearArea(item, area)); break
      case 'sortUp': case 'sortDown': case 'filter': openData(command); return
      case 'clearFilter': setFilters(old => ({ ...old, [sheet.id]: undefined })); break
      case 'gridlines': setGridlines(value => !value); break
      case 'theme': setDark(value => !value); break
      case 'zoomIn': changeZoom(zoom + 10); break
      case 'zoomOut': changeZoom(zoom - 10); break
      case 'zoomReset': changeZoom(100); break
      case 'shortcuts': setModal({ kind: 'shortcuts' }); return
    }
    focusGrid()
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target instanceof HTMLInputElement || editing) return
    const key = event.key
    const lower = key.toLowerCase()
    const modifier = event.ctrlKey || event.metaKey
    const current = event.shiftKey ? clamp(selection.focus, sheet) : active
    const steps: Record<string, Point> = {
      ArrowUp: { row: -1, col: 0 }, ArrowDown: { row: 1, col: 0 }, ArrowLeft: { row: 0, col: -1 }, ArrowRight: { row: 0, col: 1 },
      PageUp: { row: -18, col: 0 }, PageDown: { row: 18, col: 0 },
    }
    if (modifier && ['a', 'z', 'y', 'b', 'i', 'u'].includes(lower)) {
      event.preventDefault()
      if (lower === 'a') selectHeader('all', 0)
      if (lower === 'z') run(event.shiftKey ? 'redo' : 'undo')
      if (lower === 'y') run('redo')
      if (lower === 'b') editStyle({ bold: !cell?.style?.bold })
      if (lower === 'i') editStyle({ italic: !cell?.style?.italic })
      if (lower === 'u') editStyle({ underline: !cell?.style?.underline })
    } else if (steps[key]) {
      event.preventDefault()
      moveFrom(current, steps[key], event.shiftKey)
    } else if (['Tab', 'Enter', 'Home', 'End'].includes(key)) {
      event.preventDefault()
      const step = event.shiftKey ? -1 : 1
      if (key === 'Tab') {
        const col = active.col + step
        if (col >= 0 && col < sheet.columns) moveFrom(active, { col: step, row: 0 })
        else moveFrom({ row: active.row, col: col < 0 ? sheet.columns - 1 : 0 }, { row: step, col: 0 })
      }
      if (key === 'Enter') moveFrom(active, { col: 0, row: step })
      if (key === 'Home') select({ row: modifier ? 0 : current.row, col: 0 }, event.shiftKey)
      if (key === 'End') {
        const used = usedArea(sheet)
        select({ row: modifier ? used.bottom : current.row, col: modifier ? used.right : sheet.columns - 1 }, event.shiftKey)
      }
    } else if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault()
      run('clear')
    } else if (key === 'F2') {
      event.preventDefault()
      startEdit(active)
    } else if (key === 'Escape') {
      clipboard.current = undefined
      setCutSource(undefined)
      setContext(undefined)
      setNotice('')
    } else if (!modifier && !event.altKey && !event.nativeEvent.isComposing && Array.from(key).length === 1) {
      event.preventDefault()
      startEdit(active, key)
    }
  }

  function showContext(event: MouseEvent<HTMLElement>, point: Point, axis?: 'row' | 'col') {
    event.preventDefault()
    if (axis) selectHeader(axis, point[axis])
    else if (!contains(area, point)) select(point)
    setContext({ point, axis, x: Math.max(8, Math.min(event.clientX, window.innerWidth - 212)), y: Math.max(8, Math.min(event.clientY, window.innerHeight - 260)) })
  }

  function handleResize(axis: 'row' | 'col', index: number, size: number) {
    changeSheet(item => resizeSheet(item, axis, index, size))
  }

  function addFunction(name: string) {
    const argument = isSingle(area) || name === 'IF' ? '' : selectedText(area)
    const target = argument ? clamp({ row: area.bottom + 1, col: area.left }, sheet) : active
    const safeArgument = argument && target.row > area.bottom ? argument : ''
    select(target)
    startEdit(target, `=${name}(${safeArgument})`)
  }

  function renameWorkbook(input: string) {
    setTitleEdit(false)
    const current = historyRef.current.current
    const title = input.trim().slice(0, 80)
    if (title && title !== current.title) commit({ ...current, title })
  }

  function closeModal() { setModal(undefined); requestAnimationFrame(focusGrid) }

  function applyData(settings: DataSettings) {
    if (modal?.kind !== 'data') return
    if (modal.mode === 'filter') {
      const query = settings.query.trim()
      setFilters(old => ({ ...old, [sheet.id]: query ? { ...settings, query } : undefined }))
      const first = settings.area.top + Number(settings.header)
      if (query && active.row >= first && active.row <= settings.area.bottom) select({ row: settings.area.top, col: settings.col })
    } else {
      const descending = modal.mode === 'sortDown'
      attempt(() => changeSheet(item => sortArea(item, readCalculation(item), settings.area, settings.col, descending, settings.header)))
    }
    closeModal()
  }

  return (
    <main className="app" aria-label="Ledger spreadsheet">
      <header className="app-header">
        <div className="app-identity">
          <img className="brand-icon" src={`${import.meta.env.BASE_URL}ledger.svg`} alt="" width="34" height="34" />
          <span className="brand-name">Ledger</span>
          <span className="identity-divider" />
          {titleEdit ? <input className="workbook-title-input" aria-label="Workbook name" autoFocus defaultValue={workbook.title}
            onFocus={event => event.currentTarget.select()}
            onBlur={event => renameWorkbook(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') event.currentTarget.blur()
              if (event.key === 'Escape') { event.currentTarget.value = workbook.title; event.currentTarget.blur() }
            }} /> : <button className="workbook-title" onClick={() => setTitleEdit(true)} title="Rename workbook">
            <span>{workbook.title}</span><ChevronDown size={13} />
          </button>}
          <span className={`save-state${saved ? '' : ' save-warning'}`} title={saved ? 'Saved in this browser' : 'Changes could not be saved locally'}>
            {saved ? <HardDrive size={15} /> : <X size={15} />}<span>{saved ? 'Saved locally' : 'Unsaved'}</span>
          </span>
        </div>
        <div className="app-actions">
          <button className="templates-button" onClick={() => run('templates')}><LayoutTemplate size={16} /><span>Templates</span></button>
          <button className="icon-button theme-button" title={dark ? 'Light mode' : 'Dark mode'}
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => run('theme')}>{dark ? <Sun size={18} /> : <Moon size={17} />}</button>
        </div>
      </header>
      <Ribbon style={cell?.style ?? {}} canUndo={history.past.length > 0} canRedo={history.future.length > 0}
        filtered={Boolean(filter)} gridlines={gridlines} dark={dark} onCommand={run} onFormat={editStyle} onBorder={setBorder} onFunction={addFunction} />
      <FormulaBar selection={selectedText(area)} input={editing?.value ?? cell?.raw ?? ''} error={error}
        onGoTo={goTo} onCommit={value => changeSheet(item => writeCell(item, active, value), sheet.id)} onFocusGrid={focusGrid} />
      <div className="sheet-surface">
        <Grid sheet={sheet} calculation={calculation} selected={area} active={active} hiddenRows={hiddenRows} gridlines={gridlines} zoom={zoom}
          cutting={cutSource?.sheet.id === sheet.id && cutSource.sheet.cells === sheet.cells ? cutSource.area : undefined}
          editing={editing?.sheetId === sheet.id ? editing : undefined} onStartEdit={startEdit} onEdit={updateEdit} onFinishEdit={finishEdit}
          onCancelEdit={cancelEdit} onSelect={select} onHeader={selectHeader} onResize={handleResize} onKeyboard={keyboard}
          onClipboard={clipboardEvent} onContext={showContext} />
      </div>
      <div className="worksheet-bar">
        <button className="icon-button add-sheet" aria-label="Add worksheet" title="Add worksheet" onClick={() => run('sheet')}><Plus size={19} /></button>
        <div className="sheet-menu-anchor" data-app-menu>
          <button className="icon-button" aria-label="List worksheets" title="List worksheets" aria-expanded={sheetMenu === 'list'}
            onClick={() => setSheetMenu(old => old === 'list' ? undefined : 'list')}><List size={18} /></button>
          {sheetMenu === 'list' && <div className="dropdown sheet-dropdown" aria-label="Worksheets">
            {workbook.sheets.map(item => <button key={item.id} onClick={() => activate(item.id)}>{item.id === sheet.id && <Check size={15} />}{item.name}</button>)}
          </div>}
        </div>
        <span className="sheet-divider" />
        <div className="sheet-tabs" role="tablist" aria-label="Worksheets">
          {workbook.sheets.map(item => <button key={item.id} className={`sheet-tab${item.id === sheet.id ? ' active-tab' : ''}`}
            type="button" role="tab" aria-selected={item.id === sheet.id} onClick={() => activate(item.id)}
            onDoubleClick={() => setModal({ kind: 'sheetRename', id: item.id })}
            onContextMenu={event => { event.preventDefault(); activate(item.id); setSheetMenu('manage') }}>
            {item.id === sheet.id && <Grid2X2 size={14} />}{item.name}
          </button>)}
        </div>
        <div className="sheet-menu-anchor sheet-manage" data-app-menu>
          <button className="icon-button" title="Worksheet actions" aria-label="Worksheet actions" aria-expanded={sheetMenu === 'manage'}
            onClick={() => setSheetMenu(old => old === 'manage' ? undefined : 'manage')}><Ellipsis size={19} /></button>
          {sheetMenu === 'manage' && <div className="dropdown sheet-dropdown" aria-label="Worksheet actions">
            <button onClick={() => { setSheetMenu(undefined); setModal({ kind: 'sheetRename', id: sheet.id }) }}>Rename worksheet</button>
            <button disabled={workbook.sheets.length < 2} onClick={() => { setSheetMenu(undefined); setModal({ kind: 'sheetDelete', id: sheet.id }) }}>Delete worksheet</button>
          </div>}
        </div>
        <div className="worksheet-spacer" />
        <button className="worksheet-download" aria-label="Download worksheet as CSV" title="Download worksheet as CSV" onClick={() => run('export')}><Download size={15} /></button>
      </div>
      <footer className="status-bar">
        <span className="status-ready"><span className="ready-dot" />Ready</span>
        {filter && <button className="filter-status" onClick={() => run('clearFilter')} title="Clear filter">
          <Filter size={12} />{hiddenRows.size} hidden<X size={12} />
        </button>}
        <span className="status-message" role="status" title={notice}>{notice}</span>
        {stats && <span className="selection-stats">Count <strong>{numberText.format(stats.count)}</strong>
          {stats.numericCount > 0 && <> <span>Sum <strong>{numberText.format(stats.sum)}</strong></span> <span>Average <strong>{numberText.format(stats.sum / stats.numericCount)}</strong></span></>}
        </span>}
        <div className="zoom-controls" aria-label="Zoom">
          <button title="Zoom out" aria-label="Zoom out" onClick={() => changeZoom(zoom - 10)} disabled={zoom <= 60}><Minus size={13} /></button>
          <input type="range" aria-label="Grid zoom" min="60" max="150" step="5" value={zoom} onChange={event => changeZoom(Number(event.target.value))} />
          <button title="Zoom in" aria-label="Zoom in" onClick={() => changeZoom(zoom + 10)} disabled={zoom >= 150}><Plus size={13} /></button>
          <button className="zoom-value" title="Reset zoom" onClick={() => changeZoom(100)}>{zoom}%</button>
        </div>
      </footer>
      <input type="file" accept=".csv,text/csv" ref={fileInput} hidden onChange={event => {
        const file = event.target.files?.[0]
        if (file) void importCsv(file)
        event.target.value = ''
      }} />
      {context && <div className="dropdown context-menu" data-app-menu style={{ left: context.x, top: context.y }} aria-label="Cell actions">
        {context.axis !== 'col' && <>
          <button onClick={() => { structure('row', true, context.point); setContext(undefined); focusGrid() }}>Insert row above</button>
          <button onClick={() => { structure('row', false, context.point); setContext(undefined); focusGrid() }}>Delete row {context.point.row + 1}</button>
        </>}
        {context.axis !== 'row' && <>
          <button onClick={() => { structure('col', true, context.point); setContext(undefined); focusGrid() }}>Insert column left</button>
          <button onClick={() => { structure('col', false, context.point); setContext(undefined); focusGrid() }}>Delete column {columnLabel(context.point.col)}</button>
        </>}
        <div className="menu-divider" />
        {(['copy', 'cut', 'paste', 'clear'] as const).map(action =>
          <button key={action} onClick={() => { setContext(undefined); run(action) }}>{({ copy: 'Copy', cut: 'Cut', paste: 'Paste', clear: 'Clear contents' })[action]}</button>)}
      </div>}
      {modal?.kind === 'templates' && <TemplateDialog onClose={closeModal} onAdd={addSheet} />}
      {modal?.kind === 'shortcuts' && <ShortcutsDialog onClose={closeModal} />}
      {modal?.kind === 'data' && <DataDialog mode={modal.mode} settings={modal.settings} sheet={sheet} onClose={closeModal} onApply={applyData} />}
      {modal?.kind === 'new' && <Dialog title="Create a blank workbook?" onClose={closeModal}>
        <p>This replaces the workbook saved in this browser. You can undo the change during this session.</p>
        <div className="dialog-actions"><button className="secondary-action" onClick={closeModal}>Cancel</button>
          <button className="primary-action" onClick={() => {
            const blank = createSheet('Sheet 1')
            commit({ title: 'Untitled workbook', sheets: [blank], activeId: blank.id })
            select(firstCell)
            closeModal()
          }}>Create workbook</button></div>
      </Dialog>}
      {modal?.kind === 'sheetRename' && <Dialog title="Rename worksheet" onClose={closeModal}>
        <form className="data-form" onSubmit={event => {
          event.preventDefault()
          const name = String(new FormData(event.currentTarget).get('name') ?? '')
          const current = historyRef.current.current
          const next = uniqueSheetName(current, name, modal.id)
          changeSheet(item => next === item.name ? item : { ...item, name: next }, modal.id)
          closeModal()
        }}>
          <label>Worksheet name<input name="name" maxLength={60} required autoFocus defaultValue={workbook.sheets.find(item => item.id === modal.id)?.name} /></label>
          <div className="dialog-actions"><button type="button" className="secondary-action" onClick={closeModal}>Cancel</button>
            <button className="primary-action">Rename</button></div>
        </form>
      </Dialog>}
      {modal?.kind === 'sheetDelete' && <Dialog title="Delete worksheet?" onClose={closeModal}>
        <p>Remove “{workbook.sheets.find(item => item.id === modal.id)?.name}” from this workbook.</p>
        <div className="dialog-actions"><button className="secondary-action" onClick={closeModal}>Cancel</button>
          <button className="danger-action" onClick={() => {
            const current = historyRef.current.current
            const index = current.sheets.findIndex(item => item.id === modal.id)
            const sheets = current.sheets.filter(item => item.id !== modal.id)
            if (sheets.length) commit({ ...current, sheets, activeId: current.activeId === modal.id ? sheets[Math.max(0, index - 1)]!.id : current.activeId })
            select(firstCell)
            closeModal()
          }}>Delete worksheet</button></div>
      </Dialog>}
    </main>
  )
}
