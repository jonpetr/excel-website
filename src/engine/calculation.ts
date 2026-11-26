import { FormulaError, parseFormula, type Expression, type Scalar } from './parser'
import { address, areaBetween, contains, parseReference, type Area, type Point } from './references'

export type Result = Scalar | FormulaError
export type CellSource = Readonly<Record<string, { raw: string }>>
const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

export function literalValue(raw: string): Scalar {
  if (raw.startsWith("'")) return raw.slice(1)
  if (raw === '') return null
  const text = raw.trim()
  if (/^true$/i.test(text)) return true
  if (/^false$/i.test(text)) return false
  if (numeric.test(text) && Number.isFinite(Number(text))) return Number(text)
  return raw
}

export function asText(value: Scalar): string {
  if (value === null) return ''
  return typeof value === 'boolean' ? String(value).toUpperCase() : String(value)
}

function asNumber(value: Scalar): number {
  if (value === null || value === '') return 0
  if (typeof value !== 'string') return Number(value)
  if (numeric.test(value.trim()) && Number.isFinite(Number(value))) return Number(value)
  throw new FormulaError('#VALUE!', 'expected a number')
}

function finite(value: number): number {
  if (!Number.isFinite(value)) throw new FormulaError('#NUM!')
  return value
}

function compare(left: Scalar, right: Scalar): number {
  const a = left ?? (typeof right === 'string' ? '' : 0)
  const b = right ?? (typeof left === 'string' ? '' : 0)
  if (typeof a === 'string' || typeof b === 'string') return asText(a).localeCompare(asText(b), 'en', { sensitivity: 'base' })
  return Number(a) - Number(b)
}

type Dependency = { cell: string } | { area: Area }

function collectDependencies(expression: Expression): Dependency[] {
  const dependencies: Dependency[] = []
  const pending = [expression]
  while (pending.length) {
    const node = pending.pop()!
    switch (node.kind) {
      case 'ref': dependencies.push({ cell: address(node.ref) }); break
      case 'range': dependencies.push({ area: areaBetween(node.from, node.to) }); break
      case 'unary': pending.push(node.value); break
      case 'binary': pending.push(node.left, node.right); break
      case 'call': pending.push(...node.args); break
    }
  }
  return dependencies
}

interface Resolver {
  range(area: Area): Iterable<string>
}

type Evaluation = Generator<string, Scalar, Result>

function* resolve(key: string): Evaluation {
  const result = yield key
  if (result instanceof FormulaError) throw result
  return result
}

function* evaluate(expression: Expression, resolver: Resolver, depth = 0): Evaluation {
  if (depth > 512) throw new FormulaError('#ERROR!', 'formula is too complex')
  const value = (node: Expression) => evaluate(node, resolver, depth + 1)
  switch (expression.kind) {
    case 'literal': return typeof expression.value === 'number' ? finite(expression.value) : expression.value
    case 'error': throw new FormulaError(expression.code)
    case 'ref': return yield* resolve(address(expression.ref))
    case 'range': throw new FormulaError('#VALUE!', 'use a function to evaluate a range')
    case 'unary': {
      const number = asNumber(yield* value(expression.value))
      return expression.op === '%' ? number / 100 : expression.op === '-' ? -number : number
    }
    case 'binary': {
      const left = yield* value(expression.left)
      const right = yield* value(expression.right)
      switch (expression.op) {
        case '&': return asText(left) + asText(right)
        case '=': return compare(left, right) === 0
        case '!=': case '<>': return compare(left, right) !== 0
        case '<': return compare(left, right) < 0
        case '>': return compare(left, right) > 0
        case '<=': return compare(left, right) <= 0
        case '>=': return compare(left, right) >= 0
      }
      const a = asNumber(left)
      const b = asNumber(right)
      switch (expression.op) {
        case '+': return finite(a + b)
        case '-': return finite(a - b)
        case '*': return finite(a * b)
        case '/': if (!b) throw new FormulaError('#DIV/0!'); return finite(a / b)
        case '^': return finite(a ** b)
      }
      throw new FormulaError('#ERROR!')
    }
    case 'call': {
      const { name, args } = expression
      const arity = (min: number, max = Infinity) => {
        if (args.length < min || args.length > max) throw new FormulaError('#VALUE!', `invalid number of arguments for ${name}`)
      }
      if (name === 'IF') {
        arity(2, 3)
        const condition = yield* value(args[0]!)
        if (typeof condition === 'string') throw new FormulaError('#VALUE!', 'IF expects a logical or numeric condition')
        if (condition) return yield* value(args[1]!)
        if (args[2]) return yield* value(args[2])
        return false
      }
      if (name === 'ABS' || name === 'ROUND') {
        arity(1, name === 'ABS' ? 1 : 2)
        const number = asNumber(yield* value(args[0]!))
        if (name === 'ABS') return Math.abs(number)
        const digits = Math.trunc(args[1] ? asNumber(yield* value(args[1])) : 0)
        if (Math.abs(digits) > 100) throw new FormulaError('#NUM!', 'ROUND supports -100 to 100 digits')
        if (number === 0) return number
        const [coefficient, exponent = '0'] = Math.abs(number).toString().split('e')
        const shifted = Number(`${coefficient}e${Number(exponent) + digits}`)
        if (!Number.isFinite(shifted)) return number
        const [rounded, roundedExponent = '0'] = Math.round(shifted).toString().split('e')
        return finite(Math.sign(number) * Number(`${rounded}e${Number(roundedExponent) - digits}`))
      }
      if (!['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'CONCAT'].includes(name)) throw new FormulaError('#NAME?', name)
      arity(1)
      let total = 0
      let count = 0
      let min = Infinity
      let max = -Infinity
      const parts: string[] = []
      const accumulate = (item: Scalar) => {
        if (name === 'CONCAT') parts.push(asText(item))
        if (typeof item !== 'number') return
        count++
        total += item
        min = Math.min(min, item)
        max = Math.max(max, item)
      }
      for (const arg of args) {
        if (arg.kind === 'range') {
          for (const key of resolver.range(areaBetween(arg.from, arg.to))) accumulate(yield* resolve(key))
        } else accumulate(yield* value(arg))
      }
      switch (name) {
        case 'COUNT': return count
        case 'SUM': return finite(total)
        case 'AVERAGE': if (!count) throw new FormulaError('#DIV/0!'); return finite(total / count)
        case 'MIN': return count ? min : 0
        case 'MAX': return count ? max : 0
        case 'CONCAT': return parts.join('')
      }
    }
  }
  throw new FormulaError('#ERROR!')
}

export class Calculation {
  private source: CellSource = {}
  private readonly formulas = new Map<string, Expression | FormulaError>()
  private readonly cache = new Map<string, Result>()
  private readonly direct = new Map<string, Set<string>>()
  private readonly ranges = new Map<string, Area[]>()
  private readonly dependencies = new Map<string, Dependency[]>()
  private occupiedByRow = new Map<number, Map<number, string>>()

  constructor(source: CellSource = {}) { this.update(source) }

  update(next: CellSource): void {
    if (next === this.source) return
    const changed = [...new Set([...Object.keys(this.source), ...Object.keys(next)])]
      .filter(key => (this.source[key]?.raw ?? '') !== (next[key]?.raw ?? ''))
    this.source = next
    for (const key of changed) {
      const point = parseReference(key)
      if (!point) continue
      const raw = next[key]?.raw ?? ''
      const row = this.occupiedByRow.get(point.row) ?? new Map<number, string>()
      if (raw) {
        row.set(point.col, key)
        this.occupiedByRow.set(point.row, row)
      } else {
        row.delete(point.col)
        if (!row.size) this.occupiedByRow.delete(point.row)
      }
      this.removeFormula(key)
      if (raw.startsWith('=')) this.addFormula(key, raw)
    }
    const dirty = new Set(changed)
    for (const key of dirty) {
      this.cache.delete(key)
      for (const dependent of this.direct.get(key) ?? []) dirty.add(dependent)
      const point = parseReference(key)
      if (!point) continue
      for (const [dependent, areas] of this.ranges) {
        if (areas.some(area => contains(area, point))) dirty.add(dependent)
      }
    }
  }

  private removeFormula(key: string): void {
    for (const dependency of this.dependencies.get(key) ?? []) {
      if ('cell' in dependency) {
        const dependents = this.direct.get(dependency.cell)
        dependents?.delete(key)
        if (!dependents?.size) this.direct.delete(dependency.cell)
      }
    }
    this.dependencies.delete(key)
    this.ranges.delete(key)
    this.formulas.delete(key)
  }

  private addFormula(key: string, formula: string): void {
    try {
      const expression = parseFormula(formula)
      this.formulas.set(key, expression)
      const dependencies = collectDependencies(expression)
      this.dependencies.set(key, dependencies)
      for (const dependency of dependencies) {
        if ('cell' in dependency) {
          const dependents = this.direct.get(dependency.cell) ?? new Set<string>()
          dependents.add(key)
          this.direct.set(dependency.cell, dependents)
        } else {
          const ranges = this.ranges.get(key) ?? []
          ranges.push(dependency.area)
          this.ranges.set(key, ranges)
        }
      }
    } catch (error) {
      this.formulas.set(key, error instanceof FormulaError ? error : new FormulaError('#ERROR!'))
    }
  }

  get(key: string | Point): Result {
    const first = typeof key === 'string' ? key.toUpperCase() : address(key)
    const cached = this.cache.get(first)
    if (cached !== undefined) return cached
    if (!this.formulas.has(first)) return literalValue(this.source[first]?.raw ?? '')
    const stack: { key: string; evaluation: Evaluation }[] = []
    const evaluating = new Set<string>()
    const rows = this.occupiedByRow
    const resolver: Resolver = {
      *range(area) {
        for (let r = area.top; r <= area.bottom; r++) {
          const row = rows.get(r)
          if (!row) continue
          const columns = [...row.keys()].filter(col => col >= area.left && col <= area.right).sort((a, b) => a - b)
          for (const col of columns) yield row.get(col)!
        }
      },
    }

    let target: string | undefined = first
    let result: Result = null
    // Suspend evaluation when a formula asks for a reference. The explicit stack
    // allows cross-cell chains to grow independently of the JavaScript call stack.
    while (true) {
      if (target !== undefined) {
        const expression = this.formulas.get(target)
        if (evaluating.has(target)) result = new FormulaError('#CYCLE!', target)
        else if (this.cache.has(target)) result = this.cache.get(target)!
        else if (expression instanceof FormulaError) result = expression
        else if (!expression) result = literalValue(this.source[target]?.raw ?? '')
        else {
          stack.push({ key: target, evaluation: evaluate(expression, resolver) })
          evaluating.add(target)
          result = null
        }
      }
      const frame = stack.at(-1)
      if (!frame) return result
      target = undefined
      try {
        const next = frame.evaluation.next(result)
        if (!next.done) {
          target = next.value
          continue
        }
        result = next.value
      } catch (error) {
        result = error instanceof FormulaError ? error : new FormulaError('#ERROR!')
      }
      this.cache.set(frame.key, result)
      evaluating.delete(frame.key)
      stack.pop()
    }
  }
}
