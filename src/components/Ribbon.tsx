import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDownAZ, ArrowUpZA, Bold, ChevronDown, Clipboard, Columns3, Copy, DollarSign, Download, FilePlus2,
  Filter, Grid2X2, Italic, Minus, PaintBucket, Percent, Plus, Redo2, Rows3, Scissors, Sigma, Square, Underline, Undo2, Upload, X,
} from 'lucide-react'
import type { Alignment, CellStyle, NumberFormat } from '../engine/workbook'

export type Command =
  | 'undo' | 'redo' | 'copy' | 'cut' | 'paste' | 'new' | 'import' | 'export' | 'sheet' | 'templates'
  | 'rowInsert' | 'rowDelete' | 'columnInsert' | 'columnDelete' | 'clear' | 'sortUp' | 'sortDown'
  | 'filter' | 'clearFilter' | 'gridlines' | 'theme' | 'zoomIn' | 'zoomOut' | 'zoomReset' | 'shortcuts'

interface RibbonProps {
  style: CellStyle
  canUndo: boolean
  canRedo: boolean
  filtered: boolean
  gridlines: boolean
  dark: boolean
  onCommand(command: Command): void
  onFormat(patch: Partial<CellStyle>): void
  onBorder(type: 'all' | 'outside' | 'bottom' | 'none'): void
  onFunction(name: string): void
}

const functions = ['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'IF', 'ROUND', 'ABS', 'CONCAT'] as const

export function ToolButton({ label, children, onClick, active, disabled, wide }: {
  label: string; children: ReactNode; onClick(): void; active?: boolean; disabled?: boolean; wide?: boolean
}) {
  return <button className={`tool-button${wide ? ' wide' : ''}${active ? ' pressed' : ''}`} type="button"
    aria-label={label} title={label} aria-pressed={active} disabled={disabled}
    onMouseDown={event => event.preventDefault()} onClick={onClick}>{children}</button>
}

function Divider() { return <span className="toolbar-divider" aria-hidden="true" /> }

type Tab = 'Home' | 'Insert' | 'Data' | 'View'
type Popup = 'File' | 'borders' | 'functions'
const borders = [['all', 'All borders'], ['outside', 'Outside borders'], ['bottom', 'Bottom border'], ['none', 'Clear borders']] as const

export function Ribbon(props: RibbonProps) {
  const [tab, setTab] = useState<Tab>('Home')
  const [popup, setPopup] = useState<Popup>()
  const root = useRef<HTMLDivElement>(null)
  const { style, onCommand, onFormat } = props
  const label = (name: string) => <span>{name}</span>
  const command = (action: Command) => () => { setPopup(undefined); onCommand(action) }
  const toggle = (menu: Popup) => () => setPopup(previous => previous === menu ? undefined : menu)
  const setNumberFormat = (format: NumberFormat) => onFormat({ format, decimals: undefined })
  const setDecimals = (delta: number) => {
    const decimals = style.decimals ?? (style.format === 'currency' ? 2 : 0)
    onFormat({ decimals: Math.min(10, Math.max(0, decimals + delta)) })
  }

  useEffect(() => {
    if (!popup) return
    const dismiss = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-ribbon-popup]')) setPopup(undefined)
    }
    const onEscape = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') setPopup(undefined) }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('keydown', onEscape)
    return () => { window.removeEventListener('pointerdown', dismiss); window.removeEventListener('keydown', onEscape) }
  }, [popup])

  function functionMenu(wide = false) {
    return (
      <div className="ribbon-popup-anchor" data-ribbon-popup>
        <ToolButton label="Insert function" wide={wide} onClick={toggle('functions')} active={popup === 'functions'}>
          <Sigma size={17} />{wide && label('Function')}<ChevronDown size={11} />
        </ToolButton>
        {popup === 'functions' && <div className="dropdown function-menu" aria-label="Insert function">
          {functions.map(name => <button key={name} onClick={() => { setPopup(undefined); props.onFunction(name) }}><code>{name}()</code></button>)}
        </div>}
      </div>
    )
  }

  return (
    <div className="ribbon" ref={root}>
      <nav className="ribbon-tabs" aria-label="Spreadsheet menus">
        <div className="ribbon-popup-anchor" data-ribbon-popup>
          <button className={`ribbon-tab${popup === 'File' ? ' current' : ''}`} aria-expanded={popup === 'File'} onClick={toggle('File')}>File</button>
          {popup === 'File' && <div className="dropdown file-menu" aria-label="File commands">
            <button onClick={command('new')}><FilePlus2 />New workbook</button>
            <button onClick={command('import')}><Upload />Import CSV</button>
            <button onClick={command('export')}><Download />Download CSV</button>
            <div className="menu-divider" />
            <button onClick={command('templates')}><Grid2X2 />Browse templates</button>
            <button onClick={command('shortcuts')}>Keyboard shortcuts</button>
          </div>}
        </div>
        {(['Home', 'Insert', 'Data', 'View'] as const).map(name =>
          <button key={name} className={`ribbon-tab${tab === name ? ' current' : ''}`} aria-pressed={tab === name}
            onClick={() => { setTab(name); setPopup(undefined) }}>{name}</button>
        )}
      </nav>
      <div className="toolbar" role="toolbar" aria-label={`${tab} toolbar`}>
        {tab === 'Home' && <>
          <ToolButton label="Undo" onClick={command('undo')} disabled={!props.canUndo}><Undo2 size={17} /></ToolButton>
          <ToolButton label="Redo" onClick={command('redo')} disabled={!props.canRedo}><Redo2 size={17} /></ToolButton>
          <Divider />
          <ToolButton label="Cut cells" onClick={command('cut')}><Scissors size={15} /></ToolButton>
          <ToolButton label="Copy cells" onClick={command('copy')}><Copy size={15} /></ToolButton>
          <ToolButton label="Paste cells" onClick={command('paste')}><Clipboard size={16} /></ToolButton>
          <Divider />
          <select className="toolbar-select number-format" title="Number format" aria-label="Number format"
            value={style.format ?? 'general'} onChange={event => setNumberFormat(event.target.value as NumberFormat)}>
            <option value="general">General</option><option value="number">Number</option><option value="currency">Currency (USD)</option>
            <option value="percent">Percentage</option><option value="text">Plain text</option>
          </select>
          <ToolButton label="Currency" onClick={() => setNumberFormat('currency')} active={style.format === 'currency'}><DollarSign size={16} /></ToolButton>
          <ToolButton label="Percentage" onClick={() => setNumberFormat('percent')} active={style.format === 'percent'}><Percent size={16} /></ToolButton>
          <ToolButton label="Decrease decimal places" onClick={() => setDecimals(-1)}><span className="decimal-tool">.0<Minus size={9} /></span></ToolButton>
          <ToolButton label="Increase decimal places" onClick={() => setDecimals(1)}><span className="decimal-tool">.0<Plus size={9} /></span></ToolButton>
          <Divider />
          <input aria-label="Font size" title="Font size" className="toolbar-select font-size" type="number"
            min="8" max="48" defaultValue={style.size ?? 13} key={style.size ?? 13}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
            onBlur={event => {
              const size = Math.min(48, Math.max(8, Math.round(event.currentTarget.valueAsNumber || 13)))
              event.currentTarget.value = String(size)
              if (size !== (style.size ?? 13)) onFormat({ size })
            }} />
          <ToolButton label="Bold" onClick={() => onFormat({ bold: !style.bold })} active={Boolean(style.bold)}><Bold size={16} /></ToolButton>
          <ToolButton label="Italic" onClick={() => onFormat({ italic: !style.italic })} active={Boolean(style.italic)}><Italic size={16} /></ToolButton>
          <ToolButton label="Underline" onClick={() => onFormat({ underline: !style.underline })} active={Boolean(style.underline)}><Underline size={16} /></ToolButton>
          <label className="color-tool" title="Text color" style={{ '--swatch': style.color ?? '#26372e' } as React.CSSProperties}>
            <span className="text-color-symbol">A</span><input type="color" value={style.color ?? '#26372e'} aria-label="Text color"
              onChange={event => onFormat({ color: event.target.value })} />
          </label>
          <label className="color-tool" title="Fill color" style={{ '--swatch': style.fill ?? '#d9bd4f' } as React.CSSProperties}>
            <PaintBucket size={14} /><input type="color" value={style.fill ?? '#d9bd4f'} aria-label="Fill color"
              onChange={event => onFormat({ fill: event.target.value })} />
          </label>
          <div className="ribbon-popup-anchor" data-ribbon-popup>
            <ToolButton label="Borders" onClick={toggle('borders')} active={popup === 'borders'}><Square size={15} /><ChevronDown size={10} /></ToolButton>
            {popup === 'borders' && <div className="dropdown" aria-label="Border options">
              {borders.map(([type, name]) => <button key={type} onClick={() => { props.onBorder(type); setPopup(undefined) }}>{name}</button>)}
            </div>}
          </div>
          <Divider />
          {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([align, Icon]) =>
            <ToolButton key={align} label={`Align ${align}`} onClick={() => onFormat({ align: align as Alignment })} active={style.align === align}><Icon size={16} /></ToolButton>)}
          <Divider />
          {functionMenu()}
        </>}
        {tab === 'Insert' && <>
          <ToolButton label="Insert row above" wide onClick={command('rowInsert')}><Rows3 size={16} />{label('Row above')}</ToolButton>
          <ToolButton label="Insert column left" wide onClick={command('columnInsert')}><Columns3 size={16} />{label('Column left')}</ToolButton>
          <ToolButton label="Add worksheet" wide onClick={command('sheet')}><Plus size={17} />{label('Worksheet')}</ToolButton>
          <Divider />
          <ToolButton label="Delete row" wide onClick={command('rowDelete')}><Rows3 size={16} />{label('Delete row')}</ToolButton>
          <ToolButton label="Delete column" wide onClick={command('columnDelete')}><Columns3 size={16} />{label('Delete column')}</ToolButton>
          <Divider />
          {functionMenu(true)}
        </>}
        {tab === 'Data' && <>
          <ToolButton label="Sort ascending" wide onClick={command('sortUp')}><ArrowDownAZ size={17} />{label('Sort ascending')}</ToolButton>
          <ToolButton label="Sort descending" wide onClick={command('sortDown')}><ArrowUpZA size={17} />{label('Sort descending')}</ToolButton>
          <Divider />
          <ToolButton label="Filter data" wide active={props.filtered} onClick={command('filter')}><Filter size={16} />{label('Filter')}</ToolButton>
          <ToolButton label="Clear filter" wide disabled={!props.filtered} onClick={command('clearFilter')}><X size={16} />{label('Clear filter')}</ToolButton>
          <Divider />
          <ToolButton label="Import CSV" wide onClick={command('import')}><Upload size={16} />{label('Import CSV')}</ToolButton>
          <ToolButton label="Download CSV" wide onClick={command('export')}><Download size={16} />{label('Download CSV')}</ToolButton>
        </>}
        {tab === 'View' && <>
          <ToolButton label="Toggle gridlines" wide active={props.gridlines} onClick={command('gridlines')}><Grid2X2 size={16} />{label('Gridlines')}</ToolButton>
          <ToolButton label="Toggle dark mode" wide active={props.dark} onClick={command('theme')}>{label('Dark mode')}</ToolButton>
          <Divider />
          <ToolButton label="Zoom out" wide onClick={command('zoomOut')}><Minus size={16} />{label('Zoom out')}</ToolButton>
          <ToolButton label="Reset zoom" wide onClick={command('zoomReset')}>{label('100%')}</ToolButton>
          <ToolButton label="Zoom in" wide onClick={command('zoomIn')}><Plus size={16} />{label('Zoom in')}</ToolButton>
          <Divider />
          <ToolButton label="Keyboard shortcuts" wide onClick={command('shortcuts')}>{label('Keyboard shortcuts')}</ToolButton>
        </>}
      </div>
    </div>
  )
}
