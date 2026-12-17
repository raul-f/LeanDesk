# Learning Lean · Desktop prototype 0.2

This private, single-user browser editor works with one worksheet on your computer. The browser UI is bundled. You can use it without installing any npm packages.

## Updating from 0.1

Wait for **Saved**, close the old tab and stop the old launcher with Ctrl+C. Extract this release into its own **LeanDesk-0.2** folder. To continue your work, copy **Practice/Workspace.lean** from 0.1 into the new **Practice** folder, replacing only the bundled example. Keep your original copy as a backup. The bundled example also lives in tests/Example.lean. Start the new Start.cmd. The prerequisites are unchanged.

## Start on Windows

1. Extract the entire ZIP into a new writable folder, for example inside Documents. Keep later releases in separate folders to protect your work.
2. Have [Node.js 22 or later](https://nodejs.org/en/download) and [Lean via Elan](https://lean-lang.org/install/) installed. If you use the Lean VS Code extension, finish its setup guide first. Elan reads the included lean-toolchain file. The first launch may download Lean 4.37.0.
3. Double-click Start.cmd and leave the console open. If the browser stays closed, open [the workspace](http://127.0.0.1:8765/). Use one tab.
4. To stop, wait for **Saved**, then press Ctrl+C in the console. The file stays in Practice/Workspace.lean.

If you prefer PowerShell, open it inside the extracted LeanDesk-0.2 folder and run

~~~powershell
.\Start.cmd
~~~

To diagnose setup or launch manually, use the same folder and run

~~~powershell
$env:Path = "$env:USERPROFILE\.elan\bin;$env:Path"
node --version
lean --version
lean Practice/Workspace.lean
node server.mjs --open
~~~

If port 8765 is busy, use `node server.mjs --port 8766 --open`. If Elan reports a missing toolchain, use `elan toolchain install leanprover/lean4:v4.37.0`.

## First minute

- Place the cursor at the end of line 6 after **by**. Then move to the end of lines 7 and 8. Watch the left input change from a to b. The last rewrite should leave no goals. In **Trace**, the three proof states appear together without visiting each line. Click any step to move the cursor to its proof state.
- Delete the final bracket. Wait for the diagnostic, then undo with Ctrl+Z. **Restart Lean** should reconnect without resetting the document.
- Switch between **Goal** and **Trace** in Infoview. Both use Folio typography and colors. **Plain text** shows the original Lean goal strings. **Light**, **Dark** and **System** are independent of the Infoview. Preferences are stored in this browser.
- Type a Lean abbreviation such as `\to`, `\forall` or `\_1` and press Tab. Ctrl+F searches. Ctrl+S requests an immediate save.
- **Copy for ChatGPT** places the full buffer, Lean version, cursor position, goals and messages on the clipboard for you to review and paste. It sends nothing to ChatGPT.

## Reading Trace

- **Goal** follows the exact cursor position. **Trace** lists the initial goal at `by` and the states after the direct tactics in that proof. The highlighted step is the last one completed at the cursor. Click a row to visit its position. Open **Hypotheses & variables** to inspect the selected context. A simple one-token change between successive single targets is highlighted.
- The first use starts a local Lean syntax parser, which may take a few seconds. It uses the standard Init grammar. It finds source ranges without running your worksheet again. The running Lean language server supplies each proof state. Editing the proof invalidates the previous steps. The live cursor and the selected card can differ inside a tactic.
- A compound tactic or a focused branch can occupy one row. When a focused branch finishes, the row can point to the start of the next tactic to show the remaining goals. Select inside a nested `by` to see its own steps. For very long proofs the display follows the cursor in a window of up to 80 rows.
- Incomplete syntax, custom macros and imported tactic grammars can cause missing steps. If in doubt, inspect **Goal**, **Plain text** and **Messages**. A local “No goals” message does not rule out errors or placeholders in the file.

## Using your own work

Replace the example in the editor with a trusted exercise. All edits, including incomplete proofs, autosave to **Practice/Workspace.lean** in this extracted folder. The original example remains in tests/Example.lean. Download keeps a separate copy. Copy work you want to retain into your course repository. This app does not modify your course files or STATUS.md.

Use trusted Lean code only. The language server runs with your local account's permissions and can execute code. Keep the server local. This prototype lacks isolation for guests and should never be exposed to the network.

Saving is independent of Lean. If Lean stops responding, requests time out after 45 seconds and the client retries. Restart Lean retries immediately. If the console closes, reopen Start.cmd and keep the original tab. If another tab or editor changes the file, saving pauses on a detected conflict. Download your draft before using Reload disk copy. Session recovery depends on browser storage. Keep backups.

## Scope and verification

The application uses Monaco, React and TypeScript, plus a Node.js bridge to Lean's language server. The custom Infoview presents Lean's plain goals and file diagnostics. Highlighting of source tokens is approximate. Plain text preserves Lean's goal strings. No goals at one position does not certify the whole worksheet. Review warnings, assumptions and the statement.

This build supports standard Lean and Std. It has no Mathlib dependency, semantic completion, official Infoview widgets, a full execution tree of compound tactics, general expression differences, LaTeX conversion, multi-file navigation or remote access. The hypotheses and variables share a collapsible section. The worksheet limit is one million UTF-16 units.

The included theorem states that equalities a = b and b = c give equal images of a and c under the composition of any two functions of the stated types. The check used Lean 4.37.0 on Linux. The example compiled and `#print axioms map_chain` reported no axioms. The 0.1 Windows launcher is unchanged. Trace was tested on Linux with Lean 4.37.0.

## Development

The shipped app uses only Node built-ins at runtime plus the installed Lean executable. Run `node --test tests/server.test.mjs` to exercise the real language server on disposable copies. To rebuild the bundled UI, run `npm ci`, `npx tsc --noEmit` and `npm run build`. See THIRD-PARTY.txt and the embedded font licenses.
