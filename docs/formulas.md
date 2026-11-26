# Formula reference

Enter a formula in a cell or the formula bar, starting with `=`. Function names and A1 addresses are case-insensitive. Strings use double quotes. Write two double quotes inside a string to include one literal quote, as in `="A ""quoted"" word"`.

## References and operators

- `A1` refers to a cell in the current worksheet. `A1:C10` is an inclusive rectangular range.
- `$A$1` fixes both coordinates when copied. `$A1` fixes the column and `A$1` fixes the row. Inserting or deleting a row or column updates references to follow their source cells.
- Use parentheses to group operations. From highest to lowest, operators are postfix percentage `%`, exponentiation `^` (right-associative), unary signs `+` and `-`, multiplication and division, addition and subtraction, text join `&`, and comparisons `=`, `<>`, `!=`, `<`, `>`, `<=`, and `>=`.
- `TRUE` and `FALSE` are logical values. An empty cell counts as zero in arithmetic. Prefix typed text with an apostrophe to preserve values such as `0042` or `=SUM(A1:A4)` as text.

## Functions

| Function | Example | Result |
| --- | --- | --- |
| `SUM(number, …)` | `=SUM(B2:B20)` | Adds numeric values. |
| `AVERAGE(number, …)` | `=AVERAGE(B2:B20)` | Computes the arithmetic mean of numeric values. |
| `MIN(number, …)` | `=MIN(B2:B20)` | Finds the smallest numeric value. |
| `MAX(number, …)` | `=MAX(B2:B20)` | Finds the largest numeric value. |
| `COUNT(value, …)` | `=COUNT(B2:B20)` | Counts numeric values. |
| `IF(test, yes, [no])` | `=IF(B2>100,"Approved","Rejected")` | Evaluates the selected branch only. The default false result is `FALSE`. |
| `ROUND(value, [digits])` | `=ROUND(B2/3,2)` | Rounds to the nearest value, with ties away from zero. Digits default to zero and can be negative. |
| `ABS(value)` | `=ABS(B2-C2)` | Returns the absolute value. |
| `CONCAT(value, …)` | `=CONCAT(A2," — ",B2)` | Joins values without adding a separator. Ranges are traversed by row. |

The numeric aggregate functions skip blank cells, text, and logical values. `SUM`, `MIN`, `MAX`, and `COUNT` return zero when there are no numbers. `AVERAGE` reports `#DIV/0!`. Range arguments are supported by aggregate functions and `CONCAT`. All formulas that actively read an error propagate it.

## Errors

Cell tooltips and the formula bar give details for formula errors.

| Code | Meaning |
| --- | --- |
| `#ERROR!` | Formula syntax is invalid or exceeds the parser's complexity limit. |
| `#REF!` | An address is outside the supported worksheet limits, or a referenced cell was deleted. |
| `#DIV/0!` | Arithmetic divided by zero, or `AVERAGE` received no numbers. |
| `#VALUE!` | An operator or function received the wrong type or number of arguments. |
| `#NAME?` | The function or name is unknown. |
| `#NUM!` | The calculation produced a number outside the supported range. |
| `#CYCLE!` | Evaluating the formula led back to a cell already being evaluated. |
