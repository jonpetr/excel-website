import { describe, expect, it } from 'vitest'
import { Calculation } from './calculation'
import { FormulaError } from './parser'
import { address, areaBetween, columnLabel, parseReference } from './references'
import { offsetFormula } from './workbook'

const source = (raw: Record<string, string>) => Object.fromEntries(
  Object.entries(raw).map(([key, text]) => [key, { raw: text }]),
)

describe('cell references', () => {
  it('converts multi-letter columns and recognizes mixed absolute addresses', () => {
    expect(columnLabel(0)).toBe('A')
    expect(columnLabel(26)).toBe('AA')
    expect(columnLabel(255)).toBe('IV')
    expect(parseReference('$aB$45')).toEqual({ row: 44, col: 27, fixedRow: true, fixedCol: true })
    expect(address({ row: 9999, col: 255 })).toBe('IV10000')
    for (const value of ['A0', 'A01', 'IW1', 'A10001', 'A-2', '3B']) expect(parseReference(value)).toBeUndefined()
    expect(areaBetween({ row: 4, col: 1 }, { row: 2, col: 3 })).toEqual({ top: 2, left: 1, bottom: 4, right: 3 })
  })

  it('translates relative copy references without rewriting text, function names or absolute axes', () => {
    expect(offsetFormula('=SUM(A1 : B2,$A1,A$1,$A$1)&"A1"', 1, 2)).toBe('=SUM(C2:D3,$A2,C$1,$A$1)&"A1"')
    expect(offsetFormula('=A1+1E10+LOG10(100)', -1, 0)).toBe('=#REF!+1E10+LOG10(100)')
  })
})

describe('formula evaluation', () => {
  it.each([
    ['=2+3*4', 14], ['=(2+3)*4', 20], ['=2^3^2', 512], ['=-2^2+2^-2', -3.75],
    ['=50%*200', 100], ['=A1*B1', 242], ['=IF(A1>100,"Approved","Rejected")', 'Approved'],
    ['=ROUND(-1.005,2)', -1.01], ['=ROUND(125,-1)', 130], ['=ABS(-25)', 25],
    ['=IF(TRUE,7,1/0)', 7], ['=IF(FALSE,C1,8)', 8], ['=TRUE<>FALSE', true],
    ['=CONCAT("R""D"," & ",42)', 'R"D & 42'],
    ['=SUM(B1:B6,B1*2)', 16], ['=AVERAGE(B1:B6)', 4], ['=MIN(B1:B6)', 2],
    ['=MAX(B6:B1)', 6], ['=COUNT(B1:B6,0)', 4], ['=CONCAT(B1:B3,"-",A2)', '246-007'],
  ])('evaluates %s', (formula, expected) => {
    const calculation = new Calculation(source({
      A1: '121', A2: "'007", B1: '2', B2: '4', B3: '6', B4: 'x', B5: 'TRUE', C1: formula,
    }))
    expect(calculation.get('c1')).toBe(expected)
  })

  it.each([
    ['=1/0', '#DIV/0!'], ['=SUM(A1', '#ERROR!'], ['=ABS("text")', '#VALUE!'],
    ['=IW1', '#REF!'], ['=#REF!', '#REF!'], ['=UNKNOWN(1)', '#NAME?'],
    ['=10^400', '#NUM!'], ['=AVERAGE(A3:A6)', '#DIV/0!'], ['=ABS()', '#VALUE!'],
    ['=A3:A6', '#VALUE!'],
  ])('reports meaningful errors for %s', (formula, code) => {
    const result = new Calculation(source({ A1: formula })).get('A1')
    expect(result).toBeInstanceOf(FormulaError)
    expect(result).toMatchObject({ code, message: expect.any(String) })
  })
})

describe('dependency tracking', () => {
  it('recalculates transitive references and range dependencies when previously empty cells change', () => {
    const calculation = new Calculation()
    const set = (a: Record<string, string>) => calculation.update(source(a))
    const frozen = { B1: '=SUM(A1:A5)', C1: '=B1*3', D1: '=C1+1', E1: '=ROUND(C1/3,1)' }
    set({ A1: '4', ...frozen })
    expect(calculation.get('D1')).toBe(13)
    set({ A1: '4', A5: '2', ...frozen })
    expect(calculation.get('D1')).toBe(19)
    expect(calculation.get('E1')).toBe(6)
    set({ ...frozen, B1: '=SUM(A1:A3)', A5: '2' })
    expect(calculation.get('D1')).toBe(1)
    set({ ...frozen, B1: '=SUM(A1:A3)', A5: '8' })
    expect(calculation.get('D1')).toBe(1)
  })

  it('detects indirect and range cycles, propagates errors, and recovers after editing an edge', () => {
    const calculation = new Calculation(source({ A1: '=B1+1', B1: '=SUM(A1:A2)', C1: '=A1*2' }))
    for (const key of ['A1', 'B1', 'C1']) expect(calculation.get(key)).toMatchObject({ code: '#CYCLE!' })
    calculation.update(source({ A1: '4', B1: '=SUM(A1:A2)', C1: '=A1*2' }))
    expect(calculation.get('B1')).toBe(4)
    expect(calculation.get('C1')).toBe(8)
    calculation.update(source({ A1: '=SUM(A1:A2)', B1: '=A1', C1: '=IF(FALSE,B1,17)' }))
    expect(calculation.get('B1')).toMatchObject({ code: '#CYCLE!' })
    expect(calculation.get('C1')).toBe(17)
  })

  it('evaluates long cross-cell chains without overflowing the JavaScript call stack', () => {
    const raw: Record<string, string> = { A1: '1' }
    for (let row = 2; row <= 10_000; row++) raw['A' + row] = `=A${row - 1}+1`
    const calculation = new Calculation(source(raw))
    expect(calculation.get('A10000')).toBe(10_000)
    calculation.update(source({ ...raw, A1: '5' }))
    expect(calculation.get('A10000')).toBe(10_004)
  })
})
