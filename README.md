# Ledger

Ledger is a desktop-oriented spreadsheet for planning, tracking, and calculating in the browser. It opens with an editable studio budget, including example transactions and categories. Use **File → New workbook** for a blank workbook or **Templates** to add a personal budget, investment projection, profit and loss statement, or inventory tracker.

![Ledger in light mode with a monthly budget and selected variance formula](docs/ledger-light.png)

<details>
<summary>Dark mode screenshot</summary>

![The same budget workbook in Ledger dark mode](docs/ledger-dark.png)

</details>

## Run locally

Use Node.js 22.12 or later and npm.

```sh
git clone https://github.com/jonpetr/excel-website.git
cd excel-website
npm ci
npm run dev
```

Open the URL printed by Vite. Run `npm test` for the Vitest suite, `npm run build` for strict type checking and the production bundle, or `npm run preview` to preview the bundle locally.

## Features

- Edit cells directly with double-click or **F2**, or use the formula bar. Click and drag or use **Shift + arrows** to select a range. Enter an address such as `D10` or `B9:H19` in the name box to jump to it.
- Copy, cut, and paste ranges with the toolbar or browser shortcuts. Within Ledger, copied formulas adjust relative references and carry formatting.
- Drag the boundary of a row or column header to resize it. Use **Insert** or the context menu to insert or delete a row or column. Undo and redo apply to workbook edits, including formatting and sheet changes.
- Apply bold, italic, underline, font size, text and fill colors, alignment, borders, number formats, and decimal precision in **Home**. Currency uses USD.
- Open **Data** to sort a range by one column or filter it by case-insensitive text. The dialog lets you keep a header row. A filter hides unmatched rows in the view while formulas and CSV export still use the full sheet.
- Import CSV into a new worksheet and download the active sheet from **File** or the worksheet bar. CSV handles quoted delimiters, Unicode, embedded line breaks, and escaped quotes. Import treats leading equals signs as literal text. Downloads contain calculated values and plain text.
- Add, rename, switch, and delete worksheets with the worksheet bar. Ledger restores the most recently saved workbook and theme from browser storage. Undo history, selection, filter, and zoom last for the current session.
- Use **View** to toggle gridlines, change zoom, or look up keyboard shortcuts.

## Formulas and architecture

Start formulas with `=`. Try `=SUM(A1:A10)`, `=A1*B1`, `=IF(A1>100,"Approved","Rejected")`, or `=AVERAGE(B2:B20)`. Ledger supports worksheet-local A1 references, absolute references, and nine functions.

- [Formula reference](docs/formulas.md)
- [Architecture and data behavior](docs/architecture.md)

## GitHub Actions and Pages

The **Test and build** workflow runs Vitest and type checking on pushes and pull requests. The **Deploy GitHub Pages** workflow builds and uploads `dist/` and deploys it after tests pass on `main`.

For a new Pages setup, select **Settings → Pages → Build and deployment → Source → GitHub Actions**, then run **Deploy GitHub Pages** from the **Actions** tab. The deployment job reports the public URL. Vite uses relative asset paths so the bundle works under a repository subpath.

## License

[MIT](LICENSE)
