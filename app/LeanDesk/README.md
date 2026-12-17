# Learning Lean · LeanDesk 0.4.2

A private, local, single-user Lean worksheet with Folio's Goal and Trace views. Use Node 22 or later and Lean via Elan to run the release. For development use Node 24 LTS or 22.12+ on the Node 22 line. The ZIP includes production builds of both the browser client and server. The first launch may need to download Lean 4.37.0. Use trusted Lean code only. It runs with your account's permissions. Keep the server on this computer.

## Upgrading an existing Git checkout from 0.4.1

0.4.2 keeps the Infoview steady during cursor navigation and groups related saves in History. Search and confirmation dialogs follow the Folio theme. The server warning appears once when both checking and saving lose the connection. No worksheet migration is needed.

If you keep the sources in Git, apply the companion source patch from the application root, where package.json lives. It targets the published 0.4.1 files. The example assumes you downloaded the patch into Downloads and the app is the repository root. Start with a clean working tree. If the check fails, compare your local changes with the ZIP before proceeding. The ZIP and patch are alternative ways to install this release.

~~~powershell
$patch = Join-Path $HOME 'Downloads\LeanDesk-0.4.1-to-0.4.2.patch'
git status --short
git apply --check --ignore-space-change "$patch"
~~~

When the check succeeds, run these commands. Review the new and deleted files with Git before committing.

~~~powershell
git apply --ignore-space-change "$patch"
npm.cmd ci --include=dev
npm.cmd run check
npm.cmd run build
npm.cmd test
npm.cmd start -- --open
~~~

If your Git root is above the application, run the Git commands from that root and use `--directory=relative/path/to/app` on both apply commands. Run npm from the application directory. The new builds go to client/dist and server/dist. The old root dist folder is unused. If you previously tracked it, review its removal separately. The patch leaves it alone.

## Installing the ZIP alongside 0.4.1, 0.4.0 or 0.3.x

Wait for **Saved**, close the tab and stop the old server with Ctrl+C. Extract the new folder **beside** the existing app folder. Both app folders should be next to the same LeanDesk-data directory. In the new folder containing package.json run `npm.cmd start -- --open`. Check the worksheet path printed in the terminal. If you used a custom --data path, reuse it. Skip --import. The bundled UI works immediately. If an extraction utility added another wrapper folder, move the inner application folder beside the old application. Avoid merging the ZIP into an old source tree since several files moved. Run `npm.cmd ci --include=dev` in the new folder if using VS Code to work on the source.

## Upgrade from 0.2 on Windows

1. Wait for **Saved** in 0.2. Download a spare copy, close its tab and press Ctrl+C in the old terminal.
2. Extract the archive beside the old installation. Keep both directories. In this example they are named `LeanDesk` and `LeanDesk-0.4.2` under the same parent directory.
3. Open PowerShell inside `LeanDesk-0.4.2` where you see `package.json`. The first command installs the TypeScript definitions and other development dependencies for VS Code. The second copies the old worksheet into a fresh workspace and opens it.

~~~powershell
npm.cmd ci --include=dev
npm.cmd start -- --import "..\LeanDesk\Practice\Workspace.lean" --open
~~~

Use the actual path to the old worksheet if its folder has a different name. Import reads UTF-8 and normalizes line endings to LF. It leaves the original untouched. Import refuses to replace an existing worksheet. If you started with the example by accident, use a separate data folder as described below or copy your old text into the editor after checking what is currently open.

## Everyday use

Start in the new app folder. For a fresh installation with the example, begin here.

~~~powershell
npm.cmd start -- --open
~~~

Or run `npm start` and open [the local workspace](http://127.0.0.1:8765/). Automatic browser opening is Windows-only. The optional Windows shortcut is `Start.cmd`. Use one tab and one server per workspace. Wait for **Saved**, then press Ctrl+C in the terminal to stop.

The terminal prints the worksheet path. The default is **../LeanDesk-data/Practice/Workspace.lean** relative to the application directory. Later app releases extracted beside this one can reuse that directory. The app seeds an empty installation with `tests/Example.lean`. It will refuse to silently recreate a missing worksheet in a previously initialized workspace.

To select another dedicated workspace, use the same data directory on each launch. You can combine --data and --import on the first launch. In PowerShell, this example also sets the location for subsequent npm commands in the same terminal.

~~~powershell
$env:LEANDESK_DATA = 'D:\LeanDesk-data'
npm.cmd start -- --open
~~~

An explicit `--data "D:\LeanDesk-data"` takes priority over the environment. Choose a dedicated directory outside the application. LeanDesk creates its own Lake configuration and toolchain file there if absent. Keep this folder separate from your course repository. The app leaves STATUS.md alone.

## Saving and recovery

- **Saved** refers to disk. **Checking file…** refers to diagnostics. Cursor goals can arrive while diagnostics are pending. Moving the cursor cancels an obsolete goal query. While Lean catches up, the Infoview keeps its previous result and footer position. The editor footer follows your cursor immediately. Copy for ChatGPT waits for the two positions to agree. Editing replaces the in-memory document and cancels old queries. This works independently of autosave.
- The worksheet saves about 350 ms after typing pauses. Ctrl+S requests an immediate save. Each replacement archives the previous text in `.history`. History keeps the latest 30 versions plus up to 30 earlier half-hour checkpoints. These are local copies on the same disk. Keep independent backups of important work.
- **History** shows the newest retained version, earlier checkpoints spaced at least five minutes apart and the oldest retained version. The oldest may be closer than five minutes to the next one. Choose **All saves** when available for every retained version. Browser drafts appear separately in both lists. Grouping only affects the list. It does not change the copies on disk. **Download copy** exports the selected text. **Restore copy** asks for confirmation, replaces the buffer, and requests a save. You can undo a restore. The previous saved version is archived during replacement.
- Browser drafts are stored per workspace and tab until acknowledged by the server. Reopen the same address, port and browser profile after a failure. If a different draft survives, History opens with a preview. Restore, download, discard or close to decide later. Private browsing, storage limits, clearing site data or moving the workspace may prevent recovery. A draft contains your local source in plain text.
- If another editor changes the worksheet, save pauses on a detected mismatch. Download your buffer first, reload the disk copy and reconcile the texts. Avoid simultaneous writers. Digest checks and short file locks reduce conflicts but cannot fully coordinate arbitrary external editors.
- If the terminal closes, restart the app with the same data directory and keep the original tab. If Lean stalls, try moving the cursor or **Restart Lean**. Goals time out after 45 seconds and diagnostics after five minutes. A slow query is cancelled individually. Startup failures and a crashed process can require reconnection. Trace is an auxiliary parser and can be unavailable while Goal works.
- If a crash leaves a persistent “Workspace busy” error, download unsaved work, stop every LeanDesk process using this workspace, then remove only the leftover `.saving` file in the data directory. If the worksheet itself is missing, use `--import` with a known-good .lean file from `.history` or your own backup.

## Try the example

These line numbers apply to a fresh example. An imported worksheet keeps its own content.

- Place the cursor at the end of line 6 after **by**. Then move to the end of lines 7 and 8. Watch the left input change from a to b. The last rewrite should leave no goals. In **Trace**, the three proof states appear together without visiting each line. Click any step to move the cursor to its proof state.
- Delete the final bracket. Wait for the diagnostic, then undo with Ctrl+Z. **Restart Lean** should reconnect without resetting the document.
- Switch between **Goal** and **Trace** in Infoview. Both use Folio typography and colors. **Plain text** shows the original Lean goal strings. **Light**, **Dark** and **System** are independent of the Infoview. Preferences are stored in this browser.
- Type a Lean abbreviation such as `\to`, `\forall` or `\_1` and press Tab. Ctrl+F searches. Ctrl+H opens Find and Replace. Ctrl+S requests an immediate save.
- **Copy for ChatGPT** places the full buffer, Lean version, cursor position, goals and messages on the clipboard for you to review and paste. It sends nothing to ChatGPT.

## Reading Trace

- **Goal** follows the exact cursor position. **Trace** lists the initial goal at `by` and the states after the direct tactics in that proof. The highlighted step is the last one completed at the cursor. Click a row to visit its position. Open **Hypotheses & variables** to inspect the selected context. A simple one-token change between successive single targets is highlighted.
- Opening the worksheet starts the local Trace parser in the background. While it starts, Trace shows the current goal when available. The terminal prints the parser startup time. Startup has a 90-second limit, followed by a separate 20-second limit for reading the worksheet. Use **Retry Trace** after a failure. Restart Lean keeps a working parser warm. To restart both, stop and start the app. It uses the standard Init grammar. It finds source ranges without running your worksheet again. The running Lean language server supplies each proof state. Editing the proof invalidates the previous steps. The live cursor and the selected card can differ inside a tactic.
- A disposable .trace-index.json file in the data directory holds source positions and hashes for one worksheet version. Reopening unchanged text can skip the wait for the parser. Every new Lean session still queries the language server for the actual goals. You may delete this cache with the app closed.
- A compound tactic or a focused branch can occupy one row. When a focused branch finishes, the row can point to the start of the next tactic to show the remaining goals. Select inside a nested `by` to see its own steps. For very long proofs the display follows the cursor in a window of up to 80 rows.
- Incomplete syntax, custom macros and imported tactic grammars can cause missing steps. If in doubt, inspect **Goal**, **Plain text** and **Messages**. A local “No goals” message does not rule out errors or placeholders in the file.

## Scope and verification

The application uses Monaco, React and TypeScript, plus a Node.js bridge to Lean's language server. The custom Infoview presents Lean's plain goals and file diagnostics. Highlighting of source tokens is approximate. Plain text preserves Lean's goal strings. No goals at one position does not certify the whole worksheet. Review warnings, assumptions and the statement.

This build supports standard Lean and Std. It has no Mathlib dependency, semantic completion, official Infoview widgets, a full execution tree of compound tactics, general expression differences, LaTeX conversion, multi-file navigation or remote access. The hypotheses and variables share a collapsible section. The worksheet limit is one million UTF-16 units.

Lean 4.37.0 checked the example on Linux. It states that equalities a = b and b = c give equal images of a and c under the composition of the two functions. The proof uses the two hypotheses directly. The command `#print axioms map_chain` reported no axioms.

## Development

Run commands from the root directory containing package-lock.json and the three workspaces. Use `npm.cmd` in Windows PowerShell if script execution policy blocks `npm`. Start with `npm ci --include=dev`. The development entry point uses Vite and reads the TypeScript sources directly. The release entry point runs the last production build.

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite, React Fast Refresh and the watched TypeScript server on port 8765 |
| `npm run check` | Check the strict TypeScript client, server, protocol, and TypeScript tests |
| `npm run build` | Build client and server and regenerate THIRD-PARTY.txt |
| `npm start` | Serve the production build |
| `npm test` | Run Vitest unit tests and the Node suites against Lean and temporary worksheets |
| `npx playwright install chromium` | Install the browser for end-to-end tests once |
| `npm run test:browser` | Exercise the production build in temporary workspaces using Chromium |

Stop the previous server before starting another. Use `npm run dev -- --port 8766` for a different port. For development with disposable data, use `npm run dev -- --data "../LeanDesk-sandbox"`. Editing a React component normally preserves the editor. Changes to backend modules restart the server. Some changes, including shared code, may reload the page. Wait for **Saved** before making structural changes. Restart dev manually after editing the Lean parser.

Once per release on Windows, try a temporary data folder with spaces, --open, Ctrl+S, Goal, Trace, History restore, Restart Lean and Ctrl+C. Reopen the same folder and verify persistence. The included GitHub Actions workflow targets Windows and Linux when this folder is the repository root. It has not been run on a hosted Windows runner here.

See [Architecture](ARCHITECTURE.md) for the boundaries and test strategy. Third-party licenses are in THIRD-PARTY.txt and client/src/styles/fonts.css.
