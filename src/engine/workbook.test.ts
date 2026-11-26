import { describe, expect, it } from 'vitest'
import { Calculation } from './calculation'
import { parseDelimited, stringifyDelimited } from './csv'
import { historyReducer, type History } from './history'
import { decodeWorkbook, encodeWorkbook } from './storage'
import { initialWorkbook, templates } from './templates'
import {
  changeStructure, createSheet, csvCell, displayValue, moveCells, pasteCells, readArea, sortArea, writeCell,
} from './workbook'

describe('worksheet data operations', () => {
  it('preserves references across inserts, shrinks deleted ranges, and reports a deleted scalar reference', () => {
    const original = pasteCells(createSheet('Test'), { row: 0, col: 0 }, [
      [{ raw: '10' }, { raw: '=A1' }, { raw: '=SUM($A$1:A3)' }],
      [{ raw: '20' }], [{ raw: '30' }],
    ])
    const inserted = changeStructure(original, { axis: 'row', index: 1, insert: true })
    expect(inserted.cells.C1?.raw).toBe('=SUM($A$1:A4)')
    expect(new Calculation(inserted.cells).get('C1')).toBe(60)
    const deleted = changeStructure(inserted, { axis: 'col', index: 0, insert: false })
    expect(deleted.cells.A1?.raw).toBe('=#REF!')
    expect(deleted.cells.B1?.raw).toBe('=SUM(#REF!)')
    const deletedEndpoint = changeStructure(original, { axis: 'row', index: 2, insert: false })
    expect(deletedEndpoint.cells.C1?.raw).toBe('=SUM($A$1:A2)')
    expect(new Calculation(deletedEndpoint.cells).get('C1')).toBe(30)
  })

  it('moves cells to an overlapping destination and keeps formulas pointing to the moved data', () => {
    const original = pasteCells(createSheet('Test'), { row: 0, col: 0 }, [
      [{ raw: '10', style: { bold: true } }, { raw: '=A1+5' }, { raw: '=A1*2' }],
    ])
    const area = { top: 0, bottom: 0, left: 0, right: 1 }
    const moved = moveCells(original, area, { row: 0, col: 1 }, readArea(original, area))
    expect(moved.cells.A1).toBeUndefined()
    expect(moved.cells.B1?.style?.bold).toBe(true)
    expect(moved.cells.C1?.raw).toBe('=B1+5')
    expect(new Calculation(moved.cells).get('C1')).toBe(15)
  })

  it('sorts whole records, keeps the header, and adjusts each row’s relative formulas', () => {
    const original = pasteCells(createSheet('Test'), { row: 0, col: 0 }, [
      [{ raw: 'Score' }, { raw: 'Double' }], [{ raw: '9' }, { raw: '=A2*2' }], [{ raw: '2' }, { raw: '=A3*2' }],
    ])
    const sorted = sortArea(original, new Calculation(original.cells), { top: 0, left: 0, bottom: 2, right: 1 }, 0, false, true)
    expect(sorted.cells.A1?.raw).toBe('Score')
    expect(sorted.cells.A2?.raw).toBe('2')
    expect(sorted.cells.B2?.raw).toBe('=A2*2')
    expect(new Calculation(sorted.cells).get('B3')).toBe(18)
  })

  it('restores immutable snapshots for undo and clears redo after a new mutation', () => {
    const initial = initialWorkbook()
    const changed = { ...initial, title: 'Changed' }
    const state: History = { current: initial, past: [], future: [] }
    const edited = historyReducer(state, { type: 'change', workbook: changed })
    const undone = historyReducer(edited, { type: 'undo' })
    expect(undone.current).toBe(initial)
    expect(historyReducer(undone, { type: 'redo' }).current).toBe(changed)
    expect(historyReducer(undone, { type: 'change', workbook: { ...initial, title: 'Different' } }).future).toEqual([])
  })

  it('restores data, formatting, sheet sizes and active worksheet from versioned storage', () => {
    const before = initialWorkbook()
    expect(decodeWorkbook(encodeWorkbook(before))).toEqual(before)
    expect(() => decodeWorkbook('{"version":1,"workbook":{"sheets":[]}}')).toThrow()
    const original = before.sheets[0]!
    expect(writeCell(original, { row: 9999, col: 0 }, 'out')).toBe(original)
    for (const template of templates) {
      const sheet = template.create()
      const engine = new Calculation(sheet.cells)
      for (const [key, cell] of Object.entries(sheet.cells)) {
        if (cell.raw.startsWith('=')) expect(typeof engine.get(key)).toMatch(/number|string/)
      }
    }
  })
})

describe('CSV interoperability and formatting', () => {
  it('round-trips quotes, commas, line breaks, whitespace, Unicode, and empty final fields', () => {
    const values = [['"Report", Q2', 'Éclairage', ' first\r\nsecond ', ''], ['', '', '', ''], ['']]
    expect(parseDelimited('\uFEFF' + stringifyDelimited(values))).toEqual(values)
    expect(parseDelimited('alpha,beta\r\ngamma,\r\n')).toEqual([['alpha', 'beta'], ['gamma', '']])
  })

  it('reports broken quotation and cell limit errors', () => {
    expect(() => parseDelimited('"unfinished')).toThrow(/Row 1, column 1: Unclosed/)
    expect(() => parseDelimited('a,"b"c')).toThrow(/Row 1, column 2/)
    expect(() => parseDelimited(Array(257).fill('x').join(','))).toThrow(/256 columns/)
  })

  it('keeps imported formulas and leading-zero identifiers as text while reading ordinary decimals as numbers', () => {
    const sheet = pasteCells(createSheet('CSV'), { row: 0, col: 0 }, [['=6+6', '0043', '23.40'].map(csvCell)])
    const engine = new Calculation(sheet.cells)
    expect(engine.get('A1')).toBe('=6+6')
    expect(engine.get('B1')).toBe('0043')
    expect(engine.get('C1')).toBe(23.4)
    expect(displayValue(engine.get('C1'), { format: 'currency', decimals: 2 })).toBe('$23.40')
    expect(displayValue(0.125, { format: 'percent', decimals: 1 })).toBe('12.5%')
  })
})
