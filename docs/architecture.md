# Architecture

Ledger runs as a static React application built by Vite. TypeScript uses strict checks and the only runtime dependencies are React, React DOM, and Lucide icons.

## Engine

- **Addressing and parsing.** `references.ts` converts between worksheet coordinates and A1 addresses. `parser.ts` tokenizes formulas and constructs a typed syntax tree using operator precedence. The calculation engine interprets the tree with explicit operators and functions.
- **Calculation.** `calculation.ts` keeps a reverse index of individual references and tracks range dependencies as rectangles. Raw cell edits invalidate direct and transitive dependents, including formulas covering previously empty cells. Values are calculated on demand and cached. Range evaluation walks occupied cells in row order. A suspended evaluation stack handles long cross-cell chains, and a set of active cell addresses identifies cycles.
- **Workbook.** `workbook.ts` stores sparse cells, dimension overrides, and worksheet metadata. It implements immutable workbook updates, formatting, range copies, structural edits, and sorting. Undo and redo retain up to 50 workbook snapshots and share unchanged sheet and cell objects.
- **Data and persistence.** `csv.ts` parses fields with a quoted-field state machine and reports row and column locations for malformed input. `storage.ts` validates a versioned workbook before restoring it. LocalStorage saves raw formulas and formatting so calculated values can be rebuilt on reload.

## Interface

`App.tsx` owns the workbook, active selection, history, editing state, and command routing. The ribbon, formula bar, dialogs, and grid consume that state. The grid renders only the visible rows and columns with a small overscan buffer. Ordered row and column offsets account for variable sizes and filtering. Fixed headers and pointer hit testing use the same coordinates as visible cells.

## Data behavior

- A fresh worksheet starts with 200 rows and 26 columns. Inserts and pasted ranges can extend it to 10,000 rows and 256 columns. CSV imports and rectangular formatting or clipboard operations are capped at 250,000 cells per operation. Imports are limited to 10 MB. Browser storage quotas vary.
- A filter hides rows in the view. Sorting reorders cells inside the chosen rectangle and offsets relative references in the moved formulas. References in other formulas continue to address the same worksheet positions.
- A same-sheet cut moves cells on paste and updates direct references and fully contained range references. Partly overlapping ranges keep their coordinates. A cut between sheets moves the raw formulas to the destination, where they resolve against that worksheet. Sheet-qualified references are outside the supported formula syntax.
- CSV import and export use UTF-8 comma-separated files. The active sheet exports through its last populated row and column. CSV carries values. The browser workbook stores formulas, styles, sizes, names, and multiple sheets in a versioned document.
