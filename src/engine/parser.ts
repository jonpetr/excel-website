import { parseReference, type Reference } from './references'

export const errorMessages = {
  '#ERROR!': 'Invalid formula syntax',
  '#REF!': 'Cell reference is outside the worksheet or was deleted',
  '#DIV/0!': 'Division by zero or an average with no numbers',
  '#VALUE!': 'Invalid argument or value type',
  '#NAME?': 'Unknown function or name',
  '#NUM!': 'Number is outside the supported range',
  '#CYCLE!': 'Circular cell reference',
} as const

export type ErrorCode = keyof typeof errorMessages
export class FormulaError extends Error {
  constructor(readonly code: ErrorCode, detail?: string) {
    super(detail ? `${errorMessages[code]}: ${detail}` : errorMessages[code])
  }
}

export type Scalar = string | number | boolean | null
export type Expression =
  | { kind: 'literal'; value: Scalar }
  | { kind: 'error'; code: ErrorCode }
  | { kind: 'ref'; ref: Reference }
  | { kind: 'range'; from: Reference; to: Reference }
  | { kind: 'unary'; op: string; value: Expression }
  | { kind: 'binary'; op: string; left: Expression; right: Expression }
  | { kind: 'call'; name: string; args: Expression[] }

type Token = { text: string; position: number; kind: 'number' | 'string' | 'word' | 'symbol' | 'error' | 'end' }

const precedence: Record<string, number> = {
  '=': 1, '<>': 1, '!=': 1, '>': 1, '<': 1, '>=': 1, '<=': 1,
  '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5,
}

function tokenize(formula: string): Token[] {
  const tokens: Token[] = []
  const pattern = /\s+|(?<number>(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)|(?<string>"(?:[^"]|"")*")|(?<error>#(?:REF!|DIV\/0!|VALUE!|NAME\?|NUM!|CYCLE!|ERROR!))|(?<word>\$?[a-z_]+\$?\d*)|(?<symbol><=|>=|<>|!=|[+\-*/^&%=<>()\s:,])/giy
  let position = 1
  while (position < formula.length) {
    pattern.lastIndex = position
    const match = pattern.exec(formula)
    if (!match) throw new FormulaError('#ERROR!', `unexpected character at position ${position + 1}`)
    const kind = Object.keys(match.groups ?? {}).find(key => match.groups?.[key] !== undefined) as Token['kind'] | undefined
    if (kind) tokens.push({ text: match[0], position, kind })
    position = pattern.lastIndex
  }
  tokens.push({ text: '', position, kind: 'end' })
  return tokens
}

export function parseFormula(formula: string): Expression {
  if (!formula.startsWith('=')) throw new FormulaError('#ERROR!', 'expected an equals sign')
  if (formula.length > 16_384) throw new FormulaError('#ERROR!', 'formula is too long')
  const tokens = tokenize(formula)
  let index = 0
  const peek = () => tokens[index] ?? tokens[tokens.length - 1]!
  const take = () => { const token = peek(); index++; return token }
  const accept = (text: string) => {
    if (peek().text !== text) return false
    index++
    return true
  }
  const requireToken = (text: string) => {
    if (!accept(text)) throw new FormulaError('#ERROR!', `expected "${text}" at position ${peek().position + 1}`)
  }

  function primary(depth: number): Expression {
    const token = take()
    if (token.text === '+' || token.text === '-') return { kind: 'unary', op: token.text, value: expression(5, depth + 1) }
    if (token.text === '(') {
      const value = expression(1, depth + 1)
      requireToken(')')
      return value
    }
    if (token.kind === 'number') return { kind: 'literal', value: Number(token.text) }
    if (token.kind === 'string') return { kind: 'literal', value: token.text.slice(1, -1).replaceAll('""', '"') }
    if (token.kind === 'error') return { kind: 'error', code: token.text.toUpperCase() as ErrorCode }
    if (token.kind !== 'word') throw new FormulaError('#ERROR!', `expected a value at position ${token.position + 1}`)
    const name = token.text.toUpperCase()
    if (accept('(')) {
      const args: Expression[] = []
      if (!accept(')')) {
        do { args.push(expression(1, depth + 1)) } while (accept(','))
        requireToken(')')
      }
      return { kind: 'call', name, args }
    }
    if (name === 'TRUE' || name === 'FALSE') return { kind: 'literal', value: name === 'TRUE' }
    const ref = parseReference(name)
    if (!ref) throw new FormulaError(/\d|\$/.test(name) ? '#REF!' : '#NAME?', name)
    if (!accept(':')) return { kind: 'ref', ref }
    const end = take()
    const to = parseReference(end.text)
    if (!to) throw new FormulaError('#REF!', end.text)
    return { kind: 'range', from: ref, to }
  }

  function expression(minimum: number, depth: number): Expression {
    if (depth > 128) throw new FormulaError('#ERROR!', 'formula nesting is too deep')
    let left = primary(depth)
    while (accept('%')) left = { kind: 'unary', op: '%', value: left }
    while (peek().kind === 'symbol' && (precedence[peek().text] ?? 0) >= minimum) {
      const op = take().text
      const right = expression(precedence[op]! + (op === '^' ? 0 : 1), depth + 1)
      left = { kind: 'binary', op, left, right }
    }
    return left
  }

  const parsed = expression(1, 0)
  if (peek().kind !== 'end') throw new FormulaError('#ERROR!', `unexpected token at position ${peek().position + 1}`)
  return parsed
}
