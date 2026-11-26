import { MAX_COLUMNS, MAX_ROWS } from './references'
import { MAX_EDIT_CELLS } from './workbook'

export function parseDelimited(input: string, delimiter = ','): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  if (!text) return []
  const rows: string[][] = []
  let fields: string[] = []
  let field = ''
  let state: 'start' | 'text' | 'quoted' | 'closed' = 'start'
  const error = (message: string) => new Error(`Row ${rows.length + 1}, column ${fields.length + 1}: ${message}`)
  const addField = () => {
    fields.push(field)
    if (fields.length > MAX_COLUMNS) throw error(`A worksheet supports up to ${MAX_COLUMNS} columns.`)
    field = ''
    state = 'start'
  }
  let widest = 0
  const addRow = () => {
    addField()
    rows.push(fields)
    widest = Math.max(widest, fields.length)
    if (rows.length > MAX_ROWS || rows.length * widest > MAX_EDIT_CELLS) throw error('The data exceeds the worksheet size limit.')
    fields = []
  }
  let endedRow = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    endedRow = false
    if (state === 'quoted') {
      if (char === '"') {
        if (text[index + 1] === '"') { field += '"'; index++ }
        else state = 'closed'
      } else field += char
      continue
    }
    if (char === delimiter) { addField(); continue }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++
      addRow()
      endedRow = true
      continue
    }
    if (state === 'closed') throw error('Expected a delimiter or line break after the closing quote.')
    if (char === '"') {
      if (state !== 'start') throw error('Quote inside an unquoted value.')
      state = 'quoted'
    } else {
      field += char
      state = 'text'
    }
  }
  if (state === 'quoted') throw error('Unclosed quoted value.')
  if (!endedRow) addRow()
  return rows
}

export function stringifyDelimited(rows: Iterable<Iterable<string>>, delimiter = ','): string {
  const encoded = (value: string) => value.includes(delimiter) || /["\r\n]/.test(value) || /^\s|\s$/.test(value)
    ? '"' + value.replaceAll('"', '""') + '"' : value
  return Array.from(rows, row => {
    const fields = Array.from(row, encoded)
    return fields.length === 1 && fields[0] === '' ? '""' : fields.join(delimiter)
  }).join('\r\n')
}
