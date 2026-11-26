import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Boxes, ChartNoAxesCombined, ClipboardList, ReceiptText, X } from 'lucide-react'
import { templates } from '../engine/templates'
import { address, columnLabel, type Area } from '../engine/references'
import type { Sheet } from '../engine/workbook'

export function Dialog({ title, children, onClose, className = '' }: {
  title: string; children: ReactNode; onClose(): void; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current
    node?.showModal()
    return () => node?.close()
  }, [])
  return (
    <dialog className={`dialog ${className}`} ref={ref} aria-label={title}
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="dialog-body">
        <header className="dialog-header"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></header>
        {children}
      </div>
    </dialog>
  )
}

export function TemplateDialog({ onClose, onAdd }: { onClose(): void; onAdd(sheet: Sheet): void }) {
  const icons = [ClipboardList, ChartNoAxesCombined, ReceiptText, Boxes]
  return <Dialog title="Worksheet templates" onClose={onClose} className="templates-dialog">
    <p>Add a ready-to-edit template to this workbook.</p>
    <div className="template-list">
      {templates.map((template, index) => {
        const Icon = icons[index]!
        return <button className="template-option" key={template.title} onClick={() => onAdd(template.create())}>
          <span className="template-icon"><Icon size={19} /></span>
          <span><strong>{template.title}</strong><small>{template.description}</small></span>
        </button>
      })}
    </div>
  </Dialog>
}

export interface DataSettings { area: Area; col: number; header: boolean; query: string }
export function DataDialog({ mode, settings, sheet, onClose, onApply }: {
  mode: 'sortUp' | 'sortDown' | 'filter'; settings: DataSettings; sheet: Sheet
  onClose(): void; onApply(value: DataSettings): void
}) {
  const sort = mode !== 'filter'
  const { area } = settings
  const range = `${address({ row: area.top, col: area.left })}:${address({ row: area.bottom, col: area.right })}`
  return <Dialog title={mode === 'filter' ? 'Filter data' : 'Sort data'} onClose={onClose}>
    <form className="data-form" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      onApply({ area, col: Number(data.get('column')), header: data.has('header'), query: String(data.get('query') ?? '') })
    }}>
      <p className="dialog-range">Range <strong>{range}</strong></p>
      <label>Column
        <select name="column" aria-label="Column" defaultValue={settings.col}>
          {Array.from({ length: area.right - area.left + 1 }, (_, index) => {
            const col = area.left + index
            const letter = columnLabel(col)
            const head = sheet.cells[address({ row: area.top, col })]?.raw
            return <option key={col} value={col}>{head && !head.startsWith('=') ? `${letter} · ${head}` : letter}</option>
          })}
        </select>
      </label>
      <label className="checkbox-label"><input name="header" type="checkbox" defaultChecked={settings.header} /> First row is a header</label>
      {sort ? <p className="dialog-range">{mode === 'sortUp' ? <ArrowDown size={15} /> : <ArrowUp size={15} />}
        {mode === 'sortUp' ? 'Ascending order' : 'Descending order'}</p> :
        <label>Text contains<input name="query" placeholder="Enter a value" defaultValue={settings.query} required /></label>}
      <div className="dialog-actions"><button type="button" className="secondary-action" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary-action">{sort ? 'Sort' : 'Apply filter'}</button></div>
    </form>
  </Dialog>
}

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const shortcuts = [
    ['Move selection', 'Arrow keys'], ['Extend a selection', 'Shift + arrows'], ['Next / previous cell', 'Tab / Shift + Tab'],
    ['Edit the active cell', 'F2 or double-click'], ['Commit / cancel an edit', 'Enter / Escape'],
    ['Clear selected values', 'Delete or Backspace'], ['Copy / cut / paste', 'Ctrl or ⌘ + C / X / V'],
    ['Undo / redo', 'Ctrl or ⌘ + Z / Shift + Z'], ['Select all cells', 'Ctrl or ⌘ + A'],
    ['Bold / italic / underline', 'Ctrl or ⌘ + B / I / U'], ['First / last used cell', 'Ctrl or ⌘ + Home / End'],
  ]
  return <Dialog title="Keyboard shortcuts" onClose={onClose}>
    <dl className="shortcuts">{shortcuts.map(([name, keys]) => <div key={name}><dt>{name}</dt><dd><kbd>{keys}</kbd></dd></div>)}</dl>
  </Dialog>
}
