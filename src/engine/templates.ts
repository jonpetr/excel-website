import { address } from './references'
import { createSheet, type CellStyle, type Sheet, type Workbook } from './workbook'

const money: CellStyle = { format: 'currency', decimals: 2 }
const percent: CellStyle = { format: 'percent', decimals: 1 }
const heading: CellStyle = { fill: '#247451', color: '#ffffff', bold: true }
const total: CellStyle = { fill: '#eaf4ee', color: '#175738', bold: true, border: ['top', 'bottom'] }

function set(sheet: Sheet, row: number, col: number, raw: string | number, style?: CellStyle) {
  sheet.cells[address({ row, col })] = { raw: String(raw), style }
}

function band(sheet: Sheet, row: number, first: number, last: number, style: CellStyle) {
  for (let col = first; col <= last; col++) set(sheet, row, col, '', style)
}

function cover(sheet: Sheet, title: string, subtitle: string, widths: number[]) {
  sheet.widths = Object.fromEntries([48, ...widths].map((width, col) => [col, width]))
  sheet.heights[0] = 20
  sheet.heights[1] = 41
  sheet.heights[2] = 26
  set(sheet, 1, 1, title, { bold: true, size: 25, color: '#153f2d' })
  set(sheet, 2, 1, subtitle, { size: 12, color: '#52635b' })
}

function tableHeading(sheet: Sheet, row: number, headers: string[]) {
  sheet.heights[row] = 34
  headers.forEach((name, i) => set(sheet, row, i + 1, name, i > 1 && i < 5 ? { ...heading, align: 'right' } : heading))
}

function tableRow(sheet: Sheet, row: number, data: (string | number)[], styles: Record<number, CellStyle> = {}) {
  sheet.heights[row] = 30
  data.forEach((value, col) => {
    const stripe = row % 2 === 0 ? {} : { fill: '#f6f8f7' }
    set(sheet, row, col + 1, value, { ...stripe, ...styles[col] })
  })
}

function budget(): Sheet {
  const sheet = createSheet('Monthly Budget')
  cover(sheet, 'Monthly budget', 'Studio finances  /  June 2026  /  USD', [200, 114, 120, 120, 120, 130, 230])
  sheet.heights[3] = 20
  sheet.heights[4] = 27
  sheet.heights[5] = 39
  sheet.heights[6] = 20
  sheet.heights[7] = 29
  const metricLabels = ['PLANNED EXPENSES', 'ACTUAL EXPENSES', 'BUDGET REMAINING']
  const metricFormulas = ['=D21', '=E21', '=F21']
  metricLabels.forEach((label, i) => {
    const col = 1 + i * 2
    const fill = i === 2 ? '#e3f2e8' : '#f0f6f2'
    band(sheet, 4, col, col + 1, { fill })
    band(sheet, 5, col, col + 1, { fill })
    set(sheet, 4, col, label, { fill, bold: true, color: '#526a5b', size: 10 })
    set(sheet, 5, col, metricFormulas[i]!, { ...money, fill, bold: true, color: '#175738', size: 22, align: 'left' })
  })
  set(sheet, 7, 1, 'Expense breakdown', { size: 13, bold: true, color: '#24352d' })
  tableHeading(sheet, 8, ['Category', 'Type', 'Planned', 'Actual', 'Variance', 'Status', 'Notes'])
  const expenses: [string, string, number, number, string][] = [
    ['Rent & utilities', 'Fixed', 1800, 1750, 'Studio lease and utilities'],
    ['Software & tools', 'Fixed', 450, 489, 'Design and project tools'],
    ['Contractors', 'Variable', 2200, 1950, 'Freelance production'],
    ['Marketing', 'Variable', 650, 720, 'Campaign and newsletter'],
    ['Office supplies', 'Variable', 300, 215.50, 'Equipment and stationery'],
    ['Travel & transport', 'Variable', 400, 312, 'Client meetings'],
    ['Insurance', 'Fixed', 320, 320, 'Business coverage'],
    ['Professional services', 'Variable', 500, 380, 'Accounting and legal'],
    ['Training', 'Variable', 250, 95, 'Courses and workshops'],
    ['Internet & phone', 'Fixed', 160, 155, 'Monthly service plans'],
  ]
  expenses.forEach(([name, kind, planned, actual, note], i) => {
    const row = i + 9
    const r = row + 1
    tableRow(sheet, row, [name, kind, planned, actual, `=D${r}-E${r}`, `=IF(F${r}>0,"Under budget",IF(F${r}<0,"Over budget","On budget"))`, note], {
      0: { bold: true }, 1: { color: '#52635b' }, 2: money, 3: money,
      4: { ...money, color: actual > planned ? '#a9433e' : '#20744c' },
      5: { color: actual > planned ? '#a9433e' : '#20744c', size: 12 }, 6: { color: '#52635b', size: 12 },
    })
  })
  sheet.heights[19] = 20
  sheet.heights[20] = 32
  band(sheet, 20, 1, 7, total)
  set(sheet, 20, 1, 'Total expenses', total)
  for (const [col, formula] of [[3, '=SUM(D10:D19)'], [4, '=SUM(E10:E19)'], [5, '=D21-E21']] as const) {
    set(sheet, 20, col, formula, { ...total, ...money })
  }
  return sheet
}

function investment(): Sheet {
  const sheet = createSheet('Investment')
  cover(sheet, 'Investment projection', 'Edit the contribution, growth rate and starting balance to model a different scenario.', [174, 155, 155, 155, 155])
  tableHeading(sheet, 4, ['Assumption', 'Value'])
  tableRow(sheet, 5, ['Starting balance', 10000], { 1: money })
  tableRow(sheet, 6, ['Annual contribution', 3600], { 1: money })
  tableRow(sheet, 7, ['Annual growth rate', 0.07], { 1: percent })
  tableHeading(sheet, 9, ['Year', 'Opening balance', 'Contribution', 'Growth', 'Closing balance'])
  for (let i = 0; i < 12; i++) {
    const row = i + 11
    tableRow(sheet, row - 1, [i + 1, i === 0 ? '=$C$6' : `=F${row - 1}`, '=$C$7', `=ROUND((C${row}+D${row})*$C$8,2)`, `=SUM(C${row}:E${row})`],
      { 1: money, 2: money, 3: money, 4: money })
  }
  return sheet
}

function profitLoss(): Sheet {
  const sheet = createSheet('Profit & Loss')
  cover(sheet, 'Profit & loss statement', 'Quarterly income and expenses  /  USD', [208, 150, 150, 150, 150])
  tableHeading(sheet, 4, ['Account', 'April', 'May', 'June', 'Quarter'])
  const items: [string, number, number, number][] = [
    ['Product revenue', 16000, 17150, 18200], ['Service revenue', 5500, 5900, 6200],
    ['Cost of goods sold', -6100, -6700, -6900], ['Payroll', -7600, -7600, -7800],
    ['Operating expenses', -2900, -3200, -3100],
  ]
  items.forEach((item, i) => tableRow(sheet, i + 5, [...item, `=SUM(C${i + 6}:E${i + 6})`], { 1: money, 2: money, 3: money, 4: money }))
  const summary = { ...total, ...money }
  tableRow(sheet, 11, ['Net profit', '=SUM(C6:C10)', '=SUM(D6:D10)', '=SUM(E6:E10)', '=SUM(F6:F10)'], { 0: total, 1: summary, 2: summary, 3: summary, 4: summary })
  return sheet
}

function inventory(): Sheet {
  const sheet = createSheet('Inventory')
  cover(sheet, 'Inventory tracker', 'Monitor stock on hand, inventory value and reorder thresholds.', [190, 120, 116, 116, 120, 145, 126])
  tableHeading(sheet, 4, ['Product', 'SKU', 'On hand', 'Reorder at', 'Unit cost', 'Stock value', 'Status'])
  const items: [string, string, number, number, number][] = [
    ['A5 notebook', 'ST-101', 65, 30, 4.20], ['Fine-tip marker set', 'ST-104', 18, 25, 8.50],
    ['Archival paper pack', 'ST-205', 43, 20, 13.25], ['Desk organizer', 'ST-310', 24, 12, 17.50],
    ['Mailing envelopes', 'ST-415', 11, 15, 6.75], ['Binder clips', 'ST-420', 51, 20, 2.80],
  ]
  items.forEach((item, i) => {
    const row = i + 6
    tableRow(sheet, row - 1, [...item, `=D${row}*F${row}`, `=IF(D${row}<=E${row},"Reorder","In stock")`], { 4: money, 5: money })
  })
  return sheet
}

function transactions(): Sheet {
  const sheet = createSheet('Transactions')
  cover(sheet, 'Transactions', 'June 2026 activity  /  USD', [135, 215, 186, 120, 130])
  tableHeading(sheet, 4, ['Date', 'Description', 'Category', 'Amount', 'Method'])
  const rows: [string, string, string, number, string][] = [
    ['2026-06-01', 'Studio lease', 'Rent & utilities', 1600, 'Transfer'],
    ['2026-06-03', 'Design software', 'Software & tools', 99, 'Card'],
    ['2026-06-05', 'Production support', 'Contractors', 850, 'Transfer'],
    ['2026-06-09', 'Client site visit', 'Travel & transport', 112, 'Card'],
    ['2026-06-12', 'Business insurance', 'Insurance', 320, 'Transfer'],
  ]
  rows.forEach((row, index) => tableRow(sheet, index + 5, row, { 3: money }))
  return sheet
}

function categories(): Sheet {
  const sheet = createSheet('Categories')
  cover(sheet, 'Expense categories', 'Common expense categories for studio operations.', [207, 140, 320])
  tableHeading(sheet, 4, ['Category', 'Type', 'Description'])
  tableRow(sheet, 5, ['Rent & utilities', 'Fixed', 'Workspace lease and utility bills'])
  tableRow(sheet, 6, ['Software & tools', 'Fixed', 'Subscriptions and software licenses'])
  tableRow(sheet, 7, ['Contractors', 'Variable', 'Freelance production and design'])
  tableRow(sheet, 8, ['Marketing', 'Variable', 'Promotion and audience development'])
  return sheet
}

export const templates = [
  { title: 'Personal budget', description: 'Plan expenses and compare them with actual spending.', create: budget },
  { title: 'Investment projection', description: 'Model contribution and compound growth over time.', create: investment },
  { title: 'Profit & loss', description: 'Track revenue, expenses and quarterly profit.', create: profitLoss },
  { title: 'Inventory tracker', description: 'Monitor quantities, stock value and reorder points.', create: inventory },
]

export function initialWorkbook(): Workbook {
  const sheets = [budget(), transactions(), categories()]
  return { title: 'Studio Finances', sheets, activeId: sheets[0]!.id }
}
