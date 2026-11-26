# Excel Web Application

**Status** · Planned

A browser-based spreadsheet project planned in TypeScript. The first milestone is an editable grid that stores cell values, evaluates formulas and imports and exports CSV files.

## Planned scope

- **Grid** · Edit cells and address them with A1-style references.
- **Spreadsheet engine** · Parse a small set of arithmetic operators and cell references. Recalculate dependent cells and report invalid references and circular dependencies.
- **CSV interoperability** · Import and export grid data, including quoted fields, embedded delimiters and newlines.

The repository currently contains the project plan. Setup and usage instructions will accompany the first runnable release.

## Verification plan

- Unit-test formula precedence, dependency recalculation, invalid references and cycles.
- Test CSV round trips with empty fields, quotes, delimiters and multiline values.
- Add a browser smoke test for editing a value, recalculating a dependent cell and exporting the grid.
- Once the toolchain is in place, use GitHub Actions to run type checks, unit tests and a build on pull requests.
