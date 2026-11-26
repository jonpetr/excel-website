import { useRef, useState, type FormEvent } from 'react'
import { FunctionSquare } from 'lucide-react'
import type { FormulaError } from '../engine/parser'

interface FormulaBarProps {
  selection: string
  input: string
  error?: FormulaError
  onGoTo(value: string): void
  onCommit(value: string): void
  onFocusGrid(): void
}

function AddressInput({ selection, onGoTo }: Pick<FormulaBarProps, 'selection' | 'onGoTo'>) {
  const [name, setName] = useState<string>()
  function submit(event: FormEvent) {
    event.preventDefault()
    if (name !== undefined) onGoTo(name)
    setName(undefined)
  }
  return (
    <form className="name-box" onSubmit={submit}>
      <input aria-label="Cell address or range" value={name ?? selection} spellCheck={false}
        onFocus={event => event.currentTarget.select()} onChange={event => setName(event.target.value)}
        onBlur={() => setName(undefined)} onKeyDown={event => { if (event.key === 'Escape') { setName(undefined); event.currentTarget.blur() } }} />
    </form>
  )
}

function FormulaInput({ input, error, onCommit, onFocusGrid }: Omit<FormulaBarProps, 'selection' | 'onGoTo'>) {
  const [draft, setDraft] = useState<string>()
  const draftRef = useRef<string | undefined>(undefined)
  return (
    <input className="formula-entry" aria-label="Formula bar" placeholder="Enter a value or formula" spellCheck={false}
      title={error?.message} aria-invalid={Boolean(error)} value={draft ?? input}
      onChange={event => {
        draftRef.current = event.target.value
        setDraft(draftRef.current)
      }}
      onBlur={() => {
        if (draftRef.current !== undefined) onCommit(draftRef.current)
        draftRef.current = undefined
        setDraft(undefined)
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault()
          // Blurring commits once through the same path as clicking into the grid.
          onFocusGrid()
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          draftRef.current = undefined
          setDraft(undefined)
          onFocusGrid()
        }
      }} />
  )
}

export function FormulaBar(props: FormulaBarProps) {
  return (
    <div className="formula-bar">
      <AddressInput selection={props.selection} onGoTo={props.onGoTo} />
      <span className="formula-icon" aria-hidden="true"><FunctionSquare size={17} strokeWidth={1.65} /></span>
      <FormulaInput {...props} />
      {props.error && <span className="formula-error" role="status" title={props.error.message}>{props.error.code}</span>}
    </div>
  )
}
