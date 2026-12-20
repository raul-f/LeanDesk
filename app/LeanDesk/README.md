# Learning Lean · LeanDesk 0.7.0

One private Playground with PostgreSQL persistence, Folio, Goal, Trace and optional Mathlib. Open multiple worksheets in one editing window. Other local windows can read saved copies or take over. Only open Lean code you trust.

[Release status](APP_STATUS.md) · [Docker and Windows setup](DOCKER.md) · [Decisions](DECISIONS.md) · [Roadmap](ROADMAP.md) · [Architecture](ARCHITECTURE.md)

## Upgrading from 0.7.0-rc.1

Wait for **Saved** and **Saved to Playground** if changing settings. Close the tabs and run `Stop.cmd`. Apply the stable patch from the repository root. Keep the existing Compose project, volumes and backup directory. Run the [full test suite](DOCKER.md#all-automated-tests) in the app folder, then launch `Start.cmd`. The release updates metadata, documentation and one recovery test. The first managed launch on an existing RC 1 database creates and verifies an upgrade backup. No schema change, import or reset is required.

## Start on Windows

Run Start.cmd from this folder. It starts Docker Desktop if needed, provisions PostgreSQL automatically and opens LeanDesk. Wait for Saved before closing. Use Stop.cmd to stop the containers and retain the volumes. The first start opens a fresh blank worksheet. The old 0.6.1 files remain separate.

For terminal startup, native development, isolated projects and recovery see [Docker and Windows setup](DOCKER.md). Full Docker needs no PostgreSQL installation on Windows. The [optional Windows database guide](DOCKER.md#optional-standalone-postgresql-on-windows) is for a separate installation. Native Node and Lean use the same Compose database by default. Stop the full stack before using native mode.

~~~powershell
npm.cmd ci --include=dev
npm.cmd run build
npm.cmd start -- --open
~~~

Develop.cmd starts native hot reload. For temporary editing without Docker, use npm.cmd start -- --temporary --open after a native build. The banner identifies temporary mode. Download before closing. Legacy disk mode is restricted to an explicit --data argument for disposable fixtures. The former LEANDESK_DATA and LEANDESK_DOCKER_DATA settings do not select a database.

## Optional Mathlib

The PostgreSQL Playground uses Mathlib automatically when a prepared installation is available. Otherwise it runs in Core. To use Mathlib, prepare it once for your usual launcher. Docker users should follow [Docker setup](DOCKER.md#optional-mathlib) instead of installing it on the host. For native Windows, use the application folder after the native build. Have Lean 4.37.0, Lake, Git, curl and tar available and allow 12–15 GiB of free space beyond the toolchain.

~~~powershell
npm.cmd run mathlib
npm.cmd run test:mathlib
npm.cmd start -- --open
~~~

The first command uses HTTPS to fetch the Mathlib 4.37.0 release and eight dependencies, verifies their source archives against pinned SHA-256 hashes and uses the official Mathlib cache. A Git remote warning from the cache utility can occur with archives. Wait for the installer to confirm success. It checks a proof using the full library before activation. The second command tests the compiled server in a temporary workspace. Skip the start command if already running.

Once the editor shows **Saved**, restart LeanDesk and refresh the page. Check the environment in the editor footer. Temporary and file-based test sessions retain the environment selector. You control which modules to load. Try the following in a disposable worksheet.

~~~lean
module
import Mathlib.Data.Set.Image
#check Set.image_univ

example (f : Nat → Nat) : f '' Set.univ = Set.range f := by
  exact Set.image_univ
~~~

For the whole library, replace the import with `import Mathlib`. Expect a longer initial check and higher memory use. In Core, a worksheet that still imports Mathlib will normally report a missing module. Install or repair Mathlib to continue. The application never adds or removes imports for you.

The native installer uses `%LOCALAPPDATA%\LeanDesk\env` on Windows and `$XDG_DATA_HOME/LeanDesk/env` (normally `~/.local/share/LeanDesk/env`) on Linux. For another location, set `$env:LEANDESK_ENV_DIR = 'D:\LeanDesk-env'` before setup and every native launch. Choose a short absolute path outside your repository and worksheet data. Lake stores absolute paths, so install again after a move.

If installation fails, review the first error and retry after correcting it. Run only one installer at a time. A normal rerun reuses a prepared environment. For damaged files run `npm.cmd run mathlib -- --repair`, allow space for another installation and restart LeanDesk after success. The previous installation stays on disk. Keep your worksheet backups separate.

## Folio

- The corners in the header toggle **Focus mode**. History, Download and worksheet actions move beside the tabs. Escape closes an open dialog or Find first, then exits Focus. The keyboard icon opens the shortcut list. The clock arrow beside the Lean version restarts Lean.
- Drag the divider to resize the editor. With the divider focused, use the left and right arrows. Double-click it or press Enter to restore the default split. At widths up to 850 px, scroll down from the editor to see the Infoview.
- Open **Settings → Appearance** to choose Jade, Azure, Sienna or Iris, switch between Light, Dark and System, set both typefaces and sizes, or turn off the wave. Reset restores the appearance defaults. Each preview pairs the primary color with a smaller secondary band. The secondary color marks permanent deletion and draft disposal, including their confirmation buttons. Reopening a worksheet uses the primary color. On smaller screens the editor reduces its font size automatically.
- Refreshing Settings reopens the same section in this tab. Select **Playground** or press Escape to leave Settings. The worksheet, its undo stack and pending saves stay active.
- The editor footer shows the save state, a help button, the Lean environment and the cursor position. The Infoview footer controls text formatting and Copy. Its position identifies the displayed proof state while the cursor moves. Collapse hypotheses or messages with their headings. Error and warning counts remain visible when messages are collapsed.

## Settings

The first editing browser initializes the PostgreSQL appearance and proof settings. Future sessions sharing that Playground read the saved choices. A read-only window can preview changes locally. Refresh it or take over to load the latest shared settings. Focus mode, split width, navigation, scroll, cursor and expansion stay local. Device access remains limited to the existing local server.

- **Appearance** includes Goal or Trace and formatted or plain proof display. The controls in the Infoview update the same preferences.
- **Editor → Worksheets** chooses Empty, Mathlib or Custom for new worksheets, including the automatic replacement for the final tab. Empty is the default. Mathlib adds `import Mathlib` and needs a prepared installation. Custom preserves up to 16,384 UTF-16 code units of Lean source. Use only trusted text. Existing worksheets, duplicates and restored copies keep their own source. Choose 2 or 4 spaces for indentation and Compact, Regular or Relaxed line spacing.
- **Editor → Display** controls line numbers, wrapping, current-line highlighting, indentation guides, whitespace and the minimap.
- **Editor → Typing** controls bracket pairing, matching brackets, Unicode abbreviations, hover information and font ligatures. The selected font determines which ligatures are available.
- **Storage & recovery** sets retention for future closures. The header opens Trash. Use this section for backups, ZIP export and replacement.

Changes apply immediately. Wait for **Saved to Playground** before closing the browser. If a settings write fails, keep the tab open and select **Retry settings** after reconnecting. Copy unsaved preamble text before reloading. Reset affects the current category and asks before removing a custom preamble. Temporary and file sessions keep their display and typing choices in the browser.

## Working with worksheets

Use **+** for a new worksheet, **•••** for worksheet actions and **×** to close an unpinned worksheet, including one in the background. Rename, duplicate and move worksheets through the actions menu. Duplicate copies the text currently in the editor, including pending edits. Pinning prevents closure. Selecting a worksheet requests an immediate save of the old one. A dot marks a tab with pending work or a conflict. Wait for every dot to clear before exiting.

| Action | Shortcut |
|---|---|
| New, duplicate | Alt+N, Alt+J |
| Pin or unpin | Alt+P |
| Previous, next | Alt+Up, Alt+Down |
| Close, reopen last closed edited worksheet | Alt+W, Alt+U |

Alt+R also reopens a worksheet when the browser receives the shortcut. Use Alt+U if a desktop overlay captures Alt+R. You can press either shortcut immediately after Close. If that close is still pending, LeanDesk will reopen only the worksheet being closed, provided it goes to Trash.

Edited worksheets stay in **Trash** even if you erased all the text. Choose 1, 3, 7, 14, 30, 60 or 90 days, with seven days as the default. Changing this setting keeps existing expiry dates. Untouched worksheets are discarded, including unmodified preambles. Select a title in Trash to reopen the worksheet. Both deletion controls use the current palette accent, including in dark mode. The bin icon beside each title lets you permanently delete just that worksheet. Confirm the title before deleting. Trash stays open so you can review the remaining worksheets. **Empty Trash…** below the list asks you to confirm the total number to delete. Neither action can be undone in the Playground. Open worksheets, browser drafts and existing ZIP copies remain intact. Browser drafts for closed or missing worksheets can be downloaded separately from Trash on the original device.

A second browser tab opens read-only while an editor is active. It can inspect saved worksheets and download them. Refresh to see changes. **Take over** transfers editing and live Lean checking to that tab. Save first when possible. The previous editor becomes read-only when it detects the transfer. Its pending writes are rejected and unacknowledged drafts stay in that browser profile. Check History on the original device before discarding any drafts. A normal stop expires the editing lease immediately. If an old tab stays open, it can reconnect first and remain the editor. If PostgreSQL stops first, the next LeanDesk startup expires leases left over from before the database restart. If only the app crashes, the lease expires after 30 seconds without renewal. Refresh after that interval or explicitly take over.

Switching worksheets keeps cursor, scroll and undo state in memory. Reloading resumes saved tabs, order, pins and selection.

## Lean checking

LeanDesk keeps up to three worksheets loaded automatically. Returning to a recently used worksheet can avoid a full recheck. Opening another worksheet unloads the least recently used one when needed. This preserves the text, cursor and undo history. To change the limit, open **••• → Lean memory** and choose 1–8 or Automatic. A lower limit can help with large imports.

Use **••• → Suspend checking** to release a worksheet from Lean while you continue to edit and save it. Suspension survives reload and restart. Use **Resume checking** to check the latest text. A suspended worksheet has no live Lean feedback.

After a native build, run `node tests/checking-benchmark.mjs` for a ten-worksheet Core test. Add `--limit=1` to compare or `--mathlib` to include full imports with a prepared installation. Docker users can run `docker compose run --rm --no-deps leandesk node tests/checking-benchmark.mjs`. This uses disposable buffers. Timings exclude the browser. Sampled process memory can count shared pages more than once.

## Saving and recovery

- Each edit updates a browser recovery draft immediately, starts checking after 175 ms when enabled and schedules a database save after 1.5 seconds. Ctrl+S requests an immediate save. Saved means that the latest text has been acknowledged. Checking and saving run independently.
- History in the managed Playground keeps previous versions in this tab. Automatic copies are sampled at ten-second intervals. Explicit saves and restores keep changed versions. History is bounded to 30 copies and 1.5 million UTF-16 units, subject to browser limits. It survives normal refresh. Browser session restoration can retain it after closing. Choose All saves to see retained copies individually.
- Unacknowledged drafts remain in this browser profile at the same address and port. Review the recovery dialog after a failure. Private browsing, clearing site data and limited storage may prevent recovery. Drafts contain plain text.
- During an outage keep the tab open. Saves retry when the connection returns. In a revision conflict saving pauses. Download your text before reloading the saved copy. A new session in temporary mode has its own recovery identity and never writes to PostgreSQL.
- If PostgreSQL saved an edit but the reply was lost, LeanDesk verifies that save before submitting newer text. Keep the tab open. If a worksheet operation is interrupted, editing can pause while LeanDesk verifies the open tabs and editing rights. Download unsaved work before reloading.
- An invalid or oversized worksheet stays editable. Download a copy, then correct the text to resume saving. Lean syntax errors and unfinished proofs do not block saving.
- Closing a worksheet keeps its history while it remains in Trash in this browser tab. Deleting a worksheet, emptying Trash or reaching the expiry date removes the corresponding session history. Restoring an archive starts a new session history.

## Backups and archives

Use **Settings → Storage & recovery** in the editing window. Wait for all worksheets and settings to finish saving.

- **Back up now** saves a verified ZIP in the displayed folder. The default is `app/LeanDesk-data/backups/<workspace UUID>/` relative to the repository root. Manual copies and safety copies before upgrades and replacements stay there until you remove them.
- LeanDesk takes at most one automatic copy per UTC day of use, on the first changed snapshot. The first save can trigger it. Later edits that day appear in the next changed day's copy. Defaults keep seven daily snapshots and one per older week for four weeks. Choose the two counts separately. Automatic rotation acts only on daily files for this Playground. Reducing retention can remove older automatic copies immediately.
- **Export ZIP** downloads the saved Playground, including worksheets, Trash, order, selection, pins, checking options and shared settings. Browser drafts, session history, interface state and Mathlib stay outside the archive. Each numbered UTF-8 Lean file maps to its original title in `manifest.json`. ZIPs contain plain text. Copy important backups to a separate disk.
- **Restore from ZIP…** accepts an original, unmodified LeanDesk export or local backup. Check the release, date, worksheet counts and expired entries. Cancel leaves the Playground unchanged. **Replace Playground** saves and verifies a recovery ZIP, replaces the entire Playground in one database transaction and reloads the page. There is no merge. Trash retains its original expiry dates and expired entries are skipped. To reverse the replacement, restore the relevant `before-restore-…zip` from the same folder.
- Restore only trusted archives. Checksums detect damage but cannot establish who created the source. Lean can execute code during checking. Format 1 supports up to 4,096 worksheets including Trash, 32 MiB of expanded data including metadata and 36 MiB of ZIP input. Keep the original ZIP intact, even if you extract individual files for review.
- A failed automatic backup shows a warning. Save an independent download while you check permissions and space. A failed safety copy blocks replacement or upgrade. If a restore request loses its reply, reload and check the active Playground before trying again.

## Try the example

Use tests/Example.lean in a disposable worksheet for the line references below. The managed Playground starts blank.

- Place the cursor at the end of line 6 after **by**. Then move to the end of lines 7 and 8. Watch the left input change from a to b. The last rewrite should leave no goals. In **Trace**, the three proof states appear together without visiting each line. Click any step to move the cursor to its proof state.
- Delete the final bracket. Wait for the diagnostic, then undo with Ctrl+Z. **Restart Lean** should reconnect without resetting the document.
- Switch between **Goal** and **Trace** in Infoview. Both use Folio typography and colors. Formatted goals show case names separately from hypotheses. **Plain text** shows the original Lean goal strings. **Light**, **Dark** and **System** are independent of the Infoview. These choices follow the shared and local rules under [Settings](#settings).
- Type a Lean abbreviation such as `\to`, `\forall` or `\_1` and press Tab. Space and Tab leave backslash escapes in string and character literals intact. Unicode input remains available in comments. Ctrl+F searches. Ctrl+H opens Find and Replace. Ctrl+S requests an immediate save.
- Hover over a name to see the type and documentation available from Lean. Try `h₁` in the first rewrite or `List.map` in `#check List.map`.
- Ctrl+/ toggles `--` on the current or selected lines, including when your keyboard requires Shift to type slash. Alternatively press Ctrl+K followed by Ctrl+C to comment, or Ctrl+K followed by Ctrl+U to uncomment. Shift+Alt+A toggles `/- … -/` around a selection. Ctrl+Z undoes either operation.
- **Copy** places the full buffer, Lean version, cursor position, goals and messages on the clipboard for you to review and paste. It reports when diagnostics are pending, incomplete or empty. Nothing is sent to ChatGPT.

## Reading Trace

- **Goal** follows the exact cursor position. **Trace** lists the initial goal at `by` and the states after the direct tactics in that proof. The highlighted step is the last one completed at the cursor. Click a row to visit its position. Open **Hypotheses & variables** to inspect the selected context. A simple one-token change between successive single targets is highlighted.
- Core warms the parser in the background using the Init grammar. Mathlib loads the parser on demand with your imports. Changing imports can restart it. Allow up to 90 seconds for startup, then 20 seconds to read a Core worksheet or 120 seconds to load imports in Mathlib. While Trace starts, the current goal can still be available. Use **Retry Trace** after a failure. **Restart Lean** also resets the parser.
- Trace finds positions without running the proof again. The live Lean server supplies each proof state. Editing invalidates the previous steps. The live cursor and the selected card can differ inside a tactic.
- A disposable .trace-index.json file in the Lean working directory holds source positions and hashes for one worksheet version. Every new Lean session still queries the language server for the actual goals. You may delete this cache with the app closed.
- A compound tactic or a focused branch can occupy one row. When a focused branch finishes, the row can point to the start of the next tactic to show the remaining goals. Select inside a nested `by` to see its own steps. For very long proofs the display follows the cursor in a window of up to 80 rows. The label above a long trace shows the selected step, total and visible range. Selecting step 80 in an 84-step proof shifts the range from 1–80 to 5–84.
- Incomplete syntax, locally defined syntax, scoped notation and complex macros can cause missing steps. If in doubt, inspect **Goal**, **Plain text** and **Messages**. A local “No goals” message does not rule out errors or placeholders in the file.

## Scope and verification

The application uses Monaco, React and TypeScript, plus a Node.js bridge to Lean's language server. The custom Infoview presents Lean's plain goals and file diagnostics. Highlighting of source tokens is approximate. Plain text preserves Lean's goal strings. No goals at one position does not certify the whole worksheet. Review warnings, assumptions and the statement.

Core supports standard Lean and Std. Mathlib is optional. This build has no semantic completion, official Infoview widgets, a full execution tree of compound tactics, general expression differences, LaTeX conversion, multi-file navigation or remote access. The hypotheses and variables share a collapsible section. The worksheet limit is one million Unicode code points. A letter such as 𝔸 counts once toward that limit and takes two UTF-16 units in editor offsets.

Lean 4.37.0 checked the example on Linux. It states that equalities a = b and b = c give equal images of a and c under the composition of the two functions. The proof uses the two hypotheses directly. The command `#print axioms map_chain` reported no axioms.

## Development

Run commands from the root directory containing package-lock.json and the three workspaces. Use `npm.cmd` in Windows PowerShell if script execution policy blocks `npm`. Start with `npm ci --include=dev`. The development entry point uses Vite and reads the TypeScript sources directly. The release entry point runs the last production build.

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite, React Fast Refresh and the watched TypeScript server on port 8765 |
| `npm run check` | Check the strict TypeScript client, server, protocol, and TypeScript tests |
| `npm run build` | Build client and server and regenerate THIRD-PARTY.txt |
| `npm start` | Serve the production build |
| `npm --silent run test:all` | Install locked dependencies, check types, build, set up Chromium and run every automated suite including Docker and Mathlib. Shows timed results and a summary by group. See [requirements](DOCKER.md#all-automated-tests). |
| `npm test` | Run Vitest unit tests and the Node suites against Lean and temporary worksheets |
| `npm run test:reconnect` | Exercise network retry behavior without Docker |
| `npm run test:examples` | Exercise all 20 worksheets against a temporary native server |
| `npm run mathlib` | Prepare the optional native Mathlib environment |
| `npm run test:mathlib` | Check the optional native installation against the production build |
| `npm run test:db` | Test PostgreSQL in isolation and verify the production assets after building |
| `npm run test:db:browser` | Verify saves, tab history and an outage with Chromium and a fresh cluster |
| `npm run test:docker` | Build the production image and check all 20 worksheets and persistence in a temporary Compose project |
| `npx playwright install chromium` | Install the browser for end-to-end tests once |
| `npm run test:browser` | Exercise the production build in temporary workspaces using Chromium |

Stop the previous server before starting another. Use `npm run dev -- --port 8766` for a different port. For development with disposable data, use `npm run dev -- --data "../LeanDesk-sandbox"`. Editing a React component normally preserves the editor. Changes to backend modules restart the server. Some changes, including shared code, may reload the page. Wait for **Saved** before making structural changes. Restart dev manually after editing the Lean parser.

Once per release on Windows, try a temporary data folder with spaces, --open, Ctrl+S, Goal, Trace, History restore, Restart Lean and Ctrl+C. Reopen the same folder and verify persistence. The included GitHub Actions workflow targets Windows and Linux when this folder is the repository root. It has not been run on a hosted Windows runner here.

See [Architecture](ARCHITECTURE.md) for the boundaries and test strategy. Third-party notices are in THIRD-PARTY.txt, client/src/styles/fonts.css and the installed runtime packages.

## Repository hygiene

The Learning Lean root owns the ignore rules. Generated files and dependencies under app/LeanDesk stay local. Rules for Obsidian and app/LeanDesk-data remain in place.

Run `node scripts/git-audit.mjs` from app/LeanDesk after committing. It lists visible untracked entries, ignored entries, tracked paths matching current rules and matching paths in available local history. It reads names only and shows up to 30 examples per group. A historical match can be a deleted file. Review the path before taking action. For an already tracked file that should remain local, run `git rm --cached -- "path"` from the repository root and commit that removal. Use `-r --cached` for a directory. This keeps the working copy and leaves earlier commits intact.
