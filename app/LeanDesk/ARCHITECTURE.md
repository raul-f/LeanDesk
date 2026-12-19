# LeanDesk 0.7.0-rc.1 · Architecture

The app serves one trusted local Playground. Run npm from the LeanDesk application directory. npm workspaces link three packages under one lockfile.

| Directory | Responsibility |
|---|---|
| client | Vite, React and Monaco. App owns appearance, header and help. The Playground component composes the editor, Goal, Trace and History. Its useWorksheet hook owns opening and teardown. Shared Folio colors live in styles/tokens.css, and History and Trace use CSS Modules. |
| client/src/services | session.ts binds Monaco and one status poll to document.ts (text, save queue, revision), checking.ts (Lean requests and cancellation), drafts.ts (emergency copies) and preferences.ts (local state and shared settings writes). api.ts validates replies. |
| shared/src/protocol.ts | Zod request and response schemas and the TypeScript types derived from them. |
| server/src | The Node HTTP listener checks the host, origin and content type. api/routes.ts validates requests and dispatches the typed endpoints. Routes accept the WorksheetStore interface for synchronous or asynchronous reads. Startup selects the PostgreSQL, temporary or explicit file adapter. |
| lean | TraceIndex.lean identifies source ranges. The language server supplies actual proof states. |
| tests | Vitest for session timing, request errors, schema and display rules, Node tests for Lean and storage, Playwright for the complete application. |

## Folio

App keeps the Playground and its editing session mounted while Settings is active. An inert container prevents keyboard and pointer interaction with the covered editor. Returning to the Playground lays out Monaco and restores focus. The editor listens for size changes independently of the header. The pane divider is keyboard accessible on wide screens. Below 851 CSS pixels the panes stack.

A small same-origin script applies the last displayed palette and mode before the editor bundle runs. Only the opening view uses the `desk.preview` hint. The preference seed and the saved PostgreSQL settings are independent of it.

The appearance hook reads validated application preferences and applies CSS tokens and the matching Monaco palette. Each light and dark palette defines a primary accent and a secondary color in tokens.css. The Settings previews use those same values. Reserve the secondary color for permanent removal actions. Diagnostic severity colors remain independent. The choice of font, size, color, ornament or Focus mode never changes worksheet text. Plain text and Copy use the original Lean strings. The formatted viewer styles standalone letters and splits recognizable context lines into columns. Unrecognized goal formats fall back to the original text.

A close request references its own worksheet. If its model is loaded the client checks for a conflict, flushes that worksheet and supplies its updated revision. An unvisited tab uses the board revision for that document. PostgreSQL still checks the revision and pin state. Closing a background document preserves the active editor.

## Editing and checking

The server keeps recently used worksheets in access order. Opening a document after eviction assigns a fresh URI. Diagnostics must match both URI and version. Changing the active document invalidates query tokens even when two sources are identical. The writer supplies a sequence number to reject out-of-order syncs. Eviction and suspension send didClose. A writer handoff releases the previous buffers.

The existing checking_suspended column stores suspension per worksheet. The checking preference sets a shared limit from 1 to 8. Zero selects automatic management with up to three loaded worksheets. The PostgreSQL Playground uses the prepared Mathlib environment when available and falls back to Core if setup is missing or fails the availability check.

1. The server loads the current document and returns its stable identity and revision in the existing digest field. The client can offer earlier drafts for that workspace.
2. Monaco reports its current text to the document service. Edits update local recovery storage immediately and start independent timers for Lean sync (175 ms) and autosave (1.5 seconds). Each write supplies the last acknowledged revision, new text and save kind.
3. A sync reply carries a token for that in-memory version. Goal, Trace, hover and file diagnostic queries use the token. Monaco requests Lean’s textDocument/hover on demand. A cancelled hover or empty response leaves the Infoview unchanged. Cursor motion cancels obsolete goal queries. New document versions invalidate old results.
4. A superseded query returns HTTP 412. A conflicting revision returns 409 and pauses saving. The document service records the previous text in tab history only after a successful save.
5. Core starts the Trace parser in the background. Mathlib starts it on demand. Its cache stores positions for one document. Only the current server session supplies goals. The editor can display a goal while Trace or whole-file checks are pending.

## Optional Lake project

Managed mode uses a temporary Lean directory and one language server with distinct virtual worksheet URIs. The text travels via LSP. Core runs `lean --server` in that directory. Mathlib runs `lake serve` in the selected installation. Lake passes its executable path and the dependency search paths to Lean and its workers. This avoids relying on discovery of an extensionless Lake executable on Windows. In Mathlib mode the server passes a virtual worksheet URI in a generated Lake project and supplies the buffer via LSP. Lean performs Lake file setup with dependency builds disabled on open. No worksheet copy or custom Lake configuration is written into the dependency tree by the editor.

The standalone installer checks the pinned source archives, uses local path overrides for the upstream manifest and verifies a full import and proof. It publishes a platform-specific pointer only after success. Startup checks the marker and representative files. This is a quick availability probe. Missing individual modules can still surface during a check. The API accepts an environment name only. Clients cannot provide project paths or initiate installation.

Switching environments invalidates outstanding checks, resets the parser and keeps the editor and save queue alive. The Trace range cache includes the project path, so new installs and repairs invalidate it. In Mathlib mode, the helper runs via Lake and reads Lean's module header. It loads the imported syntax extensions once per header and requests a fresh process when the header changes. Parsing cannot reproduce every command that changes notation during elaboration.

## Application settings

The shared Zod contract validates the application row in preferences. Its version counts writes independently of worksheet order and the checking limit. On the first successful browser claim, only validated Alpha 5 appearance and proof choices seed the row. The client supplies no preamble in the seed. Open and takeover return the current settings. Renewals omit the potentially large custom text. Read-only views may preview changes in memory. Temporary sessions and file fixtures use browser storage.

A settings write locks the Playground row and checks the client, writer generation, expiry and settings version. A duplicate write with the same content one version ahead acknowledges a lost response. A different stale payload is rejected. The client serializes writes and keeps the unresolved request ahead of more recent input. Template typing waits 300 ms. Creation and closure flush pending preferences before proceeding. Settings errors remain visible and retryable. An unacknowledged setting exists only in memory and is outside the worksheet draft system.

New worksheets and the replacement for a closed final tab read starting text inside the same transaction. Duplication and restoration preserve the source. The ever_edited flag distinguishes initial text from real edits. Retention is measured in 24-hour periods at closure. A settings change never moves an existing deadline.

## Managed write ownership

The pg pool connects as leandesk_app. A transaction advisory lock serializes initialization. Numbered SQL files carry checksums normalized to LF. Initialization rolls back on failure and rejects unknown schema versions. A single blank worksheet is seeded once. The API uses a stable workspace UUID and a separate document UUID. Browser history and drafts use both. Each page gets a new client UUID. The digest field carries the PostgreSQL bigint revision as a decimal string.

Migration 002 adds a writer, expiry and generation to playground_state. All changes lock the workspace row in a transaction before checking ownership and the expected revision. Saves address an open document directly, so a save can finish after switching. A matching retry one revision ahead can acknowledge a lost reply. Structural commands compare the tab-list revision. Closing also checks the document revision. A deferred foreign key enforces an open selection at commit. The server replaces a final tab in the same transaction.

The first client acquires a 30-second lease. It renews every 2.2 seconds and attempts to release on pagehide. On shutdown the server waits for outstanding access transactions and expires only its own client and generation. A still-open tab can renew if it reconnects before a fresh claim. If PostgreSQL stops first, LeanDesk recovers during initialization. It subtracts the fixed 30-second duration from the stored deadline and expires a live lease only when its last grant or renewal predates the current PostgreSQL process. Both timestamps come from PostgreSQL. The conditional update preserves any newer renewal, and the next claim still increments the generation. Revisit this calculation before changing the lease duration. A takeover compares the last observed generation and increments it. Older saves, renewals, releases and Lean requests cannot take control back. These checks coordinate trusted local windows. They do not authenticate users. During a database outage the last known writer may continue local Lean checking. Existing tabs remain in memory and unsaved changes retry. Read-only clients inspect snapshots and never change the persisted selection.

One Monaco editor attaches independent models on demand. Switching cancels the current checking requests and clears markers and proof state, while each document retains its own source and save queue. The Trash retention setting at closure fixes the deadline. Expired rows are excluded from Trash and purged at the next writer acquisition.

## Portable snapshots

The server serializes archive operations under the same row lock as worksheet changes. Export reads all worksheet metadata and source, checking limits and validated application settings. ZIP32 uses DEFLATE, strict local and central directory headers and fixed numbered ASCII filenames. Parsing checks bounded expansion, CRC, SHA-256, valid Unicode, workspace relationships, dates, selection and order without extracting to disk. Preview and replacement both validate the ZIP. A SHA-256 fingerprint binds the replacement request to the preview.

Replacement writes a verified safety file before deletion. One transaction restores the rows, checks the deferred active-document constraint, advances revisions and the lease generation, resets writer ownership and changes the browser history key. Existing drafts remain separate. The route cancels old Lean checks. A later writer must open a new session.

Release metadata in preferences gates startup safety copies under the migration lock. A schema upgrade reads the old layout before applying new SQL. Future migrations must keep a reader for the prior layout. Ordinary backups read committed data in a separate transaction. A failed routine backup leaves saves acknowledged. Host files are written to a private temporary file, flushed, read back and renamed in the same directory. Rotation recognizes daily filenames only in the current workspace folder.

## Explicit file fixtures

Each save uses exclusive directory creation for `.saving` so an existing file cannot be replaced. A uniquely named marker records the writer PID and local process scope. An empty directory can be reclaimed even while the first writer is preparing its marker. Each writer checks that its own marker is the only entry before accessing the worksheet and keeps it in place throughout the save. Releasing a lock removes only the writer’s own marker and then the empty directory. Competing recovery attempts cannot unlink a newer marker by its old name. The server rechecks the disk digest under the lock, including after recovery.

Automatic recovery requires matching platform, host and container mode. Linux also checks the boot ID and PID namespace. Only a missing process (ESRCH) permits removing a recognized owner marker. An active or reused PID, unavailable metadata, an older PID-only file or a different scope requires waiting or offline recovery. An incomplete marker also requires offline recovery. For disposable file fixtures stop all writers and use a fresh directory if a lock cannot be recovered. Use a local filesystem and one server per workspace.

## Running and packaging

The production build generates client/dist, built by Vite, and server/dist/index.mjs, bundled by esbuild. The runtime needs Node and Lean. A source checkout needs npm ci and npm run build before npm start. Build products, private worksheets, browser reports and dependencies stay outside the source history.

Native development and production listen on loopback and use the same HTTP API, port and worksheet convention. The container listens on its bridge interface with Compose publishing the port only on host IPv4 loopback. It uses the same port inside and outside for Host and Origin validation. The image contains a pinned Lean toolchain, the compiled bundles and the runtime support files. It runs unprivileged with read-only access to the database key and a separate Mathlib volume. See [DOCKER.md](DOCKER.md). Development attaches Vite middleware and its WebSocket to the local listener. Production serves only the built assets and uses a restrictive content security policy. The application has no guest isolation or remote-access layer. Lean can execute commands as the current user.

Both server/src and server/dist resolve the application root two levels up. Production loads pg as a runtime dependency. Docker copies the production dependencies and migration files. The dedicated --data option bypasses the database for file fixtures.

## Regression checks

Run `npm --silent run test:all` for a full patch check. The Node, Vitest and Playwright reporters stream one line per finished case. The parent process owns terminal formatting, group counts and the failure-only JSON. An incomplete stream fails the group even if the last test passed.

The database test suite also compares the built client files against the production HTTP server, including media types and byte equality. Managed Chromium tests check the palette previews, restore icon, deletion controls and confirmations in light and dark tablet layouts.

Browser tests create fresh data directories and import an example copy. Set LEANDESK_TEST_DEV=1 to exercise the development middleware instead. LEANDESK_CHROMIUM can point to a compatible local executable. The existing tests include intentionally invalid Lean buffers. These are diagnostics fixtures and are never installed as a worksheet.

The example suite in tests/examples/suite.mjs runs against the native source server and the Docker production build. The Docker harness verifies an empty revision-zero database, saves a unique marker and runs all 20 examples. It then saves its own proof and evaluation before container recreation and checks exact text, revision, worksheet and workspace identity and Lean output after reopening. The persistence assertions are independent of example order. The test uses its own temporary Compose project and dedicated port.
