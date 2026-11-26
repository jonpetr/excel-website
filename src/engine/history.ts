import type { Workbook } from './workbook'

const LIMIT = 50
export interface History { past: Workbook[]; current: Workbook; future: Workbook[] }
export type HistoryAction =
  | { type: 'change'; workbook: Workbook; track?: boolean }
  | { type: 'undo' }
  | { type: 'redo' }

export function historyReducer(state: History, action: HistoryAction): History {
  if (action.type === 'change') {
    if (action.workbook === state.current) return state
    return action.track === false ? { ...state, current: action.workbook } :
      { past: [...state.past.slice(-(LIMIT - 1)), state.current], current: action.workbook, future: [] }
  }
  if (action.type === 'undo') {
    const previous = state.past.at(-1)
    return previous ? { past: state.past.slice(0, -1), current: previous, future: [state.current, ...state.future] } : state
  }
  const next = state.future[0]
  return next ? { past: [...state.past, state.current], current: next, future: state.future.slice(1) } : state
}
