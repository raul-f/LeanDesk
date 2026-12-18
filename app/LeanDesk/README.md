# Learning Lean · LeanDesk 0.6.1

A private, single-user Lean worksheet with Folio's Goal and Trace views. Choose Docker Compose or native Node and Lean. Both use the same local worksheet and history by default. **Run one server per data folder.** Use trusted Lean code only.

[Release status](APP_STATUS.md) · [Roadmap](ROADMAP.md) · [Design decisions](DECISIONS.md) · [Architecture](ARCHITECTURE.md)

## Docker quick start

Use Docker Desktop with Linux containers on Windows, or Docker Engine with the Compose plugin on Linux. From the directory containing `compose.yaml` run the following commands. Linux users should first follow the ownership instructions in [DOCKER.md](DOCKER.md).

~~~powershell
docker compose up -d --build --wait
Start-Process 'http://127.0.0.1:8765/'
~~~

Wait for **Saved** and close the browser tab before running `docker compose down`. The next launch can use `docker compose up -d --wait`. Rebuild after a source update. Docker includes the toolchain, compiled client and server. The native launcher still works independently.

[DOCKER.md](DOCKER.md) covers the first build, optional isolated verification, data location, custom ports, troubleshooting and switching launchers.

## Applying the 0.6.1 patch

Start with 0.6.0. Wait for **Saved**, close the tab and stop the running server. From the Git root on Windows, with the application in app/LeanDesk, run the following in PowerShell.

~~~powershell
$patch = Join-Path $HOME 'Downloads\LeanDesk-0.6.0-to-0.6.1.patch'
git apply --check --ignore-space-change --directory=app/LeanDesk "$patch"
if ($LASTEXITCODE -eq 0) {
  git apply --ignore-space-change --directory=app/LeanDesk "$patch"
}
~~~

If LeanDesk itself is the Git root, omit both directory options. After a successful update, open the app folder. Rebuild using the Docker quick start above or run the native build below. Reuse the existing data folder without importing your worksheet again.

### Upgrading from 0.6.0 with Mathlib already installed

Keep your existing Mathlib installation. For the native launcher, run `npm.cmd run build` followed by `npm.cmd run test:mathlib`. This release starts the Mathlib language server through Lake, which supplies its executable and project search paths even if Lean cannot find Lake independently. A successful installation followed by `unknown module prefix 'Mathlib'` with only Lean’s built-in library in the search path is a reason to check the running build before considering a repair.

## Upgrade from 0.2 on Windows

1. Wait for **Saved** in 0.2. Download a spare copy, close its tab and press Ctrl+C in the old terminal.
2. Place the new source folder beside the old installation. Keep both directories. In this example they are named `LeanDesk` and `LeanDesk-0.6.1` under the same parent directory.
3. Open PowerShell inside `LeanDesk-0.6.1` where you see `package.json`. The first command installs the TypeScript definitions and other development dependencies for VS Code. The next builds the app. The last command copies the old worksheet into a fresh workspace and opens it.

~~~powershell
npm.cmd ci --include=dev
npm.cmd run build
npm.cmd start -- --import "..\LeanDesk\Practice\Workspace.lean" --open
~~~

Use the actual path to the old worksheet if its folder has a different name. Import reads UTF-8 and normalizes line endings to LF. It leaves the original untouched. Import refuses to replace an existing worksheet. If you started with the example by accident, use a separate data folder as described below or copy your old text into the editor after checking what is currently open.

## Everyday use with the native launcher

Use Node 24 or 22.12+ and Lean via Elan. The first launch can download Lean 4.37.0.

Start in the new app folder. Install dependencies and rebuild after applying the patch. Subsequent launches need only the last command.

~~~powershell
npm.cmd ci --include=dev
npm.cmd run build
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

## Optional Mathlib

**Core** is the default Playground. It works without downloading Mathlib. To use Mathlib, prepare it once for your usual launcher. Docker users should follow [Docker setup](DOCKER.md#optional-mathlib) instead of installing it on the host. For native Windows, use the application folder after the native build. Have Lean 4.37.0, Lake, Git, curl and tar available and allow 12–15 GiB of free space beyond the toolchain.

~~~powershell
npm.cmd run mathlib
npm.cmd run test:mathlib
npm.cmd start -- --open
~~~

The first command uses HTTPS to fetch the Mathlib 4.37.0 release and eight dependencies, verifies their source archives against pinned SHA-256 hashes and uses the official Mathlib cache. A Git remote warning from the cache utility can occur with archives. Wait for the installer to confirm success. It checks a proof using the full library before activation. The second command tests the compiled server in a temporary workspace. Skip the start command if already running.

Once the editor shows **Saved**, refresh the page and choose **Mathlib** in the header. LeanDesk remembers your choice in this browser for this workspace. Selecting an environment preserves your text, undo history and saved revisions. You control which modules to load. Try the following in a disposable worksheet.

~~~lean
module
import Mathlib.Data.Set.Image
#check Set.image_univ

example (f : Nat → Nat) : f '' Set.univ = Set.range f := by
  exact Set.image_univ
~~~

For the whole library, replace the import with `import Mathlib`. Expect a longer initial check and higher memory use. In Core, a worksheet that still imports Mathlib will normally report a missing module. Switch back to Mathlib to continue. The application never adds or removes imports for you.

The native installer uses `%LOCALAPPDATA%\LeanDesk\env` on Windows and `$XDG_DATA_HOME/LeanDesk/env` (normally `~/.local/share/LeanDesk/env`) on Linux. For another location, set `$env:LEANDESK_ENV_DIR = 'D:\LeanDesk-env'` before setup and every native launch. Choose a short absolute path outside your repository and worksheet data. Lake stores absolute paths, so install again after a move.

If installation fails, review the first error and retry after correcting it. Run only one installer at a time. A normal rerun reuses a prepared environment. For damaged files run `npm.cmd run mathlib -- --repair`, allow space for another installation and use **Restart Lean** after success. Refresh after saving if the picker still offers setup or repair. The previous installation stays on disk. Keep your worksheet backups separate.

## Saving and recovery

- **Saved** refers to disk. **Checking file…** refers to diagnostics. Cursor goals can arrive while diagnostics are pending. Moving the cursor cancels an obsolete goal query. While Lean catches up, the Infoview keeps its previous result and footer position. The editor footer follows your cursor immediately. Copy waits for the two positions to agree. Editing replaces the in-memory document and cancels old queries. This works independently of autosave.
- Edits update the browser draft immediately. Lean checks after 175 ms of inactivity. Disk autosave waits 1.5 seconds. An automatic save archives the previous disk text in `.history` if the newest revision is at least 10 seconds old or history is empty. Ctrl+S and Restore copy request immediate saves and always archive the previous disk text when replacing it. Saving unchanged text creates no revision. History keeps the latest 30 versions plus up to 30 earlier half-hour checkpoints. These are local copies on the same disk. Keep independent backups of important work.
- **History** shows the newest retained version, earlier checkpoints spaced at least five minutes apart and the oldest retained version. The oldest may be closer than five minutes to the next one. Choose **All saves** when available for every retained version. Browser drafts appear separately in both lists. Grouping only affects the list. It does not change the copies on disk. **Download copy** exports the selected text. **Restore copy** asks for confirmation, replaces the buffer, and requests a save. You can undo a restore. The previous saved version is archived during replacement.
- Browser drafts are stored per workspace and tab until acknowledged by the server. Reopen the same address, port and browser profile after a failure. If a different draft survives, History opens with a preview. Restore, download, discard or close to decide later. Private browsing, storage limits, clearing site data or moving the workspace may prevent recovery. A draft contains your local source in plain text.
- If another editor changes the worksheet, save pauses on a detected mismatch. Download your buffer first, reload the disk copy and reconcile the texts. Avoid simultaneous writers. Digest checks and short file locks reduce conflicts but cannot fully coordinate arbitrary external editors.
- If the terminal closes, restart the app with the same data directory and keep the original tab. If Lean stalls, try moving the cursor or **Restart Lean**. Goals time out after 45 seconds and diagnostics after five minutes. A slow query is cancelled individually. Startup failures and a crashed process can require reconnection. Trace is an auxiliary parser and can be unavailable while Goal works.
- The next save automatically recovers an abandoned lock when LeanDesk can verify the owner exited in the same process environment. When ownership is uncertain, including after container replacement or with a legacy lock, saving stays blocked. If “Workspace busy” persists, **download your draft and stop all native and Docker servers using the folder**. Rename only the leftover `.saving` file or directory to a unique backup name in the data folder. Restart the same launcher and verify the worksheet and draft before editing. If the worksheet itself is missing, use `--import` with a known-good .lean file from `.history` or your own backup.

## Try the example

These line numbers apply to a fresh example. An imported worksheet keeps its own content.

- Place the cursor at the end of line 6 after **by**. Then move to the end of lines 7 and 8. Watch the left input change from a to b. The last rewrite should leave no goals. In **Trace**, the three proof states appear together without visiting each line. Click any step to move the cursor to its proof state.
- Delete the final bracket. Wait for the diagnostic, then undo with Ctrl+Z. **Restart Lean** should reconnect without resetting the document.
- Switch between **Goal** and **Trace** in Infoview. Both use Folio typography and colors. Formatted goals show case names separately from hypotheses. **Plain text** shows the original Lean goal strings. **Light**, **Dark** and **System** are independent of the Infoview. Preferences are stored in this browser.
- Type a Lean abbreviation such as `\to`, `\forall` or `\_1` and press Tab. Space and Tab leave backslash escapes in string and character literals intact. Unicode input remains available in comments. Ctrl+F searches. Ctrl+H opens Find and Replace. Ctrl+S requests an immediate save.
- Hover over a name to see the type and documentation available from Lean. Try `h₁` in the first rewrite or `List.map` in `#check List.map`.
- Ctrl+/ toggles `--` on the current or selected lines, including when your keyboard requires Shift to type slash. Alternatively press Ctrl+K followed by Ctrl+C to comment, or Ctrl+K followed by Ctrl+U to uncomment. Shift+Alt+A toggles `/- … -/` around a selection. Ctrl+Z undoes either operation.
- **Copy** places the full buffer, Lean version, cursor position, goals and messages on the clipboard for you to review and paste. It reports when diagnostics are pending, incomplete or empty. Nothing is sent to ChatGPT.

## Reading Trace

- **Goal** follows the exact cursor position. **Trace** lists the initial goal at `by` and the states after the direct tactics in that proof. The highlighted step is the last one completed at the cursor. Click a row to visit its position. Open **Hypotheses & variables** to inspect the selected context. A simple one-token change between successive single targets is highlighted.
- Core warms the parser in the background using the Init grammar. Mathlib loads the parser on demand with your imports. Changing imports can restart it. Allow up to 90 seconds for startup, then 20 seconds to read a Core worksheet or 120 seconds to load imports in Mathlib. While Trace starts, the current goal can still be available. Use **Retry Trace** after a failure. **Restart Lean** also resets the parser.
- Trace finds positions without running the proof again. The live Lean server supplies each proof state. Editing invalidates the previous steps. The live cursor and the selected card can differ inside a tactic.
- A disposable .trace-index.json file in the data directory holds source positions and hashes for one worksheet version. Reopening unchanged text can skip the wait for the parser. Every new Lean session still queries the language server for the actual goals. You may delete this cache with the app closed.
- A compound tactic or a focused branch can occupy one row. When a focused branch finishes, the row can point to the start of the next tactic to show the remaining goals. Select inside a nested `by` to see its own steps. For very long proofs the display follows the cursor in a window of up to 80 rows. The label above a long trace shows the selected step, total and visible range. Selecting step 80 in an 84-step proof shifts the range from 1–80 to 5–84.
- Incomplete syntax, locally defined syntax, scoped notation and complex macros can cause missing steps. If in doubt, inspect **Goal**, **Plain text** and **Messages**. A local “No goals” message does not rule out errors or placeholders in the file.

## Scope and verification

The application uses Monaco, React and TypeScript, plus a Node.js bridge to Lean's language server. The custom Infoview presents Lean's plain goals and file diagnostics. Highlighting of source tokens is approximate. Plain text preserves Lean's goal strings. No goals at one position does not certify the whole worksheet. Review warnings, assumptions and the statement.

Core supports standard Lean and Std. Mathlib is optional. This build has no semantic completion, official Infoview widgets, a full execution tree of compound tactics, general expression differences, LaTeX conversion, multi-file navigation or remote access. The hypotheses and variables share a collapsible section. The worksheet limit is one million UTF-16 units.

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
| `node --test tests/reconnect.test.mjs` | Exercise network retry behavior without Docker |
| `npm run test:examples` | Exercise all 20 worksheets against a temporary native server |
| `npm run mathlib` | Prepare the optional native Mathlib environment |
| `npm run test:mathlib` | Check the optional native installation against the production build |
| `npm run test:docker` | Build the production image and check all 20 worksheets and persistence in a temporary Compose project |
| `npx playwright install chromium` | Install the browser for end-to-end tests once |
| `npm run test:browser` | Exercise the production build in temporary workspaces using Chromium |

Stop the previous server before starting another. Use `npm run dev -- --port 8766` for a different port. For development with disposable data, use `npm run dev -- --data "../LeanDesk-sandbox"`. Editing a React component normally preserves the editor. Changes to backend modules restart the server. Some changes, including shared code, may reload the page. Wait for **Saved** before making structural changes. Restart dev manually after editing the Lean parser.

Once per release on Windows, try a temporary data folder with spaces, --open, Ctrl+S, Goal, Trace, History restore, Restart Lean and Ctrl+C. Reopen the same folder and verify persistence. The included GitHub Actions workflow targets Windows and Linux when this folder is the repository root. It has not been run on a hosted Windows runner here.

See [Architecture](ARCHITECTURE.md) for the boundaries and test strategy. Third-party licenses are in THIRD-PARTY.txt and client/src/styles/fonts.css.
