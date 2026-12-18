# LeanDesk · 20 test worksheets

For LeanDesk 0.7.0-alpha.1 and Lean 4.37.0. The examples use built-in Lean features. No Mathlib or database is needed. Each file opens with a short manual check. These worksheets are test data, separate from the lesson sequence.

## Open a disposable copy

Run these commands in the LeanDesk application directory, where package.json lives. If the production build is missing or out of date, first run `npm.cmd run build`.

```powershell
node tests/examples/open.mjs
```

This opens the first 16 examples together at [the test workspace](http://127.0.0.1:8766/). On Windows the launcher requests a browser tab. On other systems follow the printed URL. Search for a heading such as `06 ·` with Ctrl+F, press Escape, then put the cursor at the end of a tactic. The tour should show four informational messages, zero errors and zero warnings.

For a single example, stop that launcher with Ctrl+C, close its tab, and specify the number. A second argument selects the port if needed.

```powershell
node tests/examples/open.mjs 06
```

```powershell
node tests/examples/open.mjs 19 8767
```

Each launch imports a new copy into its own temporary folder. The normal data directory and example sources stay untouched. Reloading the page during a run uses the same copy. Relaunching starts fresh. Download edits you want to keep. After shutdown the temporary folder can be discarded. Avoid leaving an old tab connected when reusing its port.

## Run all 20 automated checks

Use the same application directory with development dependencies installed. If necessary run `npm.cmd ci --include=dev` once. No running server or browser is required.

```powershell
npm.cmd run test:examples
```

The suite starts the source server with a temporary workspace on an available loopback port. It calls the actual Goal, Trace, hover, diagnostics and storage endpoints. It closes the server and removes the automated workspace at the end. Node counts the parent group in addition to the 20 cases. The suite is separate from `npm test`. It checks data and behavior. Evaluate visual details and keyboard interactions in the browser.

To exercise the same cases against a new, isolated Docker container, run `npm.cmd run test:docker`. This also checks that the worksheet and history survive container recreation. See [Docker instructions](../../DOCKER.md).

## What to inspect

| ID | Focus | Expected result |
|---|---|---|
| 01 | Rewrite navigation | The first coordinate changes before the second. Move repeatedly between rows to check for flicker. |
| 02 | Direction and stale results | Removing the reverse arrow raises an error. Undo restores the original goal. |
| 03 | Context | Introducing variables adds hx. Applying v leaves Q x. Hover over hx in the final line to see its type. |
| 04 | Term proof | There is no tactic state. Trace has no steps. |
| 05 | Focused branches | Trace counts 1, 2, 1, 0 open goals. |
| 06 | Nested proof | Two rows inside the local proof, three outside. |
| 07 | Compound tactic | A single tactic row closes both branches. |
| 08 | Unicode columns | Four steps share a line containing 𝕏. Each points to a distinct column. |
| 09 | Comments and strings | Search finds the words. Trace ignores the imitation proofs. |
| 10 | Adjacent proofs | Separate two-row and three-row traces, with no trace on the blank line. |
| 11 | Witness | The remaining target contains x₀. Check Plain text and the clipboard. |
| 12 | Induction | Two named cases. The successor case contains ih. |
| 13 | Wrapping | Both ends of the target remain readable with a narrow window in both themes. |
| 14 | Long proof | The 80-row window moves from steps 1–80 to 5–84. |
| 15 | Message navigation | A type signature, a list of squares and a report of no axioms appear on separate lines. |
| 16 | History | Change the matrix entry three times, pressing Ctrl+S immediately after each change. Restore the version that evaluates to 8. Reload and verify. |
| 17 | Intentional warning | No goals remain, but the axiom report includes sorryAx. The repair removes it. |
| 18 | Intentional type error | The equality is reversed. Fix the term and verify that the error disappears. |
| 19 | Intentional syntax error | Supply the closing bracket. Trace recovers and the final goal closes. |
| 20 | Intentional later error | The earlier proof closes while the file has an unknown identifier. Repair the definition and recheck. |

Examples 17–20 run individually so their diagnostics stay isolated. The automated checks also verify their repaired versions. A successful test for 18–20 means Lean rejected the initial text for the expected reason.
