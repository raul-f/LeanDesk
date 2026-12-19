# LeanDesk · Application status

**19 December 2026 · 0.7.0-rc.1 · Last stable 0.6.1.** See the [approved design](DESIGN-0.7.md) for scope and [Windows setup](DOCKER.md) for installation.

## Current checkpoint

RC 1 adds paired palette previews and uses the secondary color for deleting worksheets, emptying Trash and discarding a draft. Ordinary actions retain the primary color.

LeanDesk retries an uncertain PostgreSQL save with the original revision and text before saving newer edits. Invalid buffers stay editable and downloadable. After an interrupted worksheet operation, the editor pauses while the client verifies the server selection and editing rights. Keep the tab open during recovery. Download unsaved work before reloading.

The PostgreSQL Playground resumes its selected worksheet, open tabs, order, titles and pins. Each visited worksheet has an independent editor model, cursor, undo stack, save queue, emergency draft and tab history. One browser controls editing and Lean. Other clients can read saved snapshots, download and explicitly take over. Read-only pages refresh on request.

The Lean server keeps up to three virtual documents loaded by default. The worksheet menu offers a shared limit of 1–8 and per-worksheet suspension. Suspension survives restarting the application. It leaves editing and saving available. The managed Playground selects a prepared Mathlib installation automatically, with Core fallback. RC 1 keeps the Beta 2 database and archive formats. No schema migration is required.

The first editing browser seeds shared appearance and proof settings. PostgreSQL stores these choices, editor options, default worksheet text and Trash retention. Focus, pane widths, section navigation and expanded panels stay local. Existing read-only windows receive fresh settings on reload or takeover.

Edited worksheets stay in Trash for seven days by default. The writer may select 1, 3, 7, 14, 30, 60 or 90 days. Each closure fixes its own deadline. Untouched templates are discarded. Temporary and explicit --data fixtures remain single-document. Deleting a single worksheet from Trash and emptying the entire list both require confirmation. Both preserve drafts and existing ZIPs. Session history is pruned when a worksheet leaves Trash permanently. A full archive replacement starts fresh history. Use disposable worksheets during development.

Settings → Storage & recovery includes local backups, ZIP export and confirmed replacement. Automatic copies keep 7 daily and 4 weekly snapshots by default. Upgrade and replacement stop if their safety copy fails. See [recovery instructions](README.md#backups-and-archives).

## Evidence

Raul verified Alpha 4 manually on Windows. His ten-worksheet Docker runs with the automatic limit measured a Core median of 315 ms for newly loaded documents and under 1 ms on return. The first full Mathlib import took 45.986 s. The next four took 5.747–10.488 s with a median of 6.019 s. The median return in the mixed run was 1 ms. Peak sampled process-tree RSS reached 1,322 MiB in Core and 8,995 MiB in the mixed run. These figures include shared pages and omit browser rendering. Keep first-import time and memory on the stabilization checklist.

Raul reported that the complete Alpha 7 automated and manual checks passed. Beta 1 adds regression checks for the Trash controls in all eight palette and mode combinations, a delayed dark reload, live per-test timing and group totals. The native Linux Core benchmark with Lean 4.37.0 and the automatic limit measured a 263 ms cold median, a warm median below 1 ms and peak sampled process-tree RSS of 1,326 MiB. These results are specific to this environment.

Raul reported that the Beta 1 automated suite passed. The remaining brief refresh blink was acceptable in normal use.

Raul reported that the full Beta 2 suite and a basic manual check passed.

## RC 1 acceptance

The Linux verification used native PostgreSQL 17, Lean 4.37.0 and Chromium. The production persistence scenario also ran across a native server restart. The tablet checks used an emulated touch viewport. Physical iPad behavior and Docker recreation on Windows remain separate checks.

Run `npm.cmd --silent run test:all` on Windows with Docker Desktop and prepared Mathlib. After the update, confirm the usual Playground opens with the expected worksheet and settings. The tests use disposable data. No manual deletion or archive replacement is needed.

## Next increment

Resolve release blockers before 0.7.0. At stable release, consolidate the remaining design decisions, retire the temporary design document and include optional native PostgreSQL installation instructions. The default Docker and native launchers already share the Compose database.
