# LeanDesk · Application status

**20 December 2026 · 0.7.0 stable** · [Windows setup](DOCKER.md) · [Design decisions](DECISIONS.md) · [Roadmap](ROADMAP.md)

## Released behavior

The stable patch promotes RC 1 without changes to application logic, schema or archive format. One browser test now allows a lease renewal retry and checks that the close control becomes available again. Its release identifier triggers the usual verified backup on an existing Playground.

Folio shows paired palette previews and uses the secondary color for deleting worksheets, emptying Trash and discarding a draft. Ordinary actions retain the primary color.

LeanDesk retries an uncertain PostgreSQL save with the original revision and text before saving newer edits. Invalid buffers stay editable and downloadable. After an interrupted worksheet operation, the editor pauses while the client verifies the server selection and editing rights. Keep the tab open during recovery. Download unsaved work before reloading.

The PostgreSQL Playground resumes its selected worksheet, open tabs, order, titles and pins. Each visited worksheet has an independent editor model, cursor, undo stack, save queue, emergency draft and tab history. One browser controls editing and Lean. Other clients can read saved snapshots, download and explicitly take over. Read-only pages refresh on request.

The Lean server keeps up to three virtual documents loaded by default. The worksheet menu offers a shared limit of 1–8 and per-worksheet suspension. Suspension survives restarting the application. It leaves editing and saving available. The managed Playground selects a prepared Mathlib installation automatically, with Core fallback.

The first editing browser seeds shared appearance and proof settings. PostgreSQL stores these choices, editor options, default worksheet text and Trash retention. Focus, pane widths, section navigation and expanded panels stay local. Existing read-only windows receive fresh settings on reload or takeover.

Edited worksheets stay in Trash for seven days by default. The writer may select 1, 3, 7, 14, 30, 60 or 90 days. Each closure fixes its own deadline. Untouched templates are discarded. Temporary and explicit --data fixtures remain single-document. Deleting a single worksheet from Trash and emptying the entire list both require confirmation. Both preserve drafts and existing ZIPs. Session history is pruned when a worksheet leaves Trash permanently. A full archive replacement starts fresh history. Use disposable worksheets during development.

Settings → Storage & recovery includes local backups, ZIP export and confirmed replacement. Automatic copies keep 7 daily and 4 weekly snapshots by default. Upgrade and replacement stop if their safety copy fails. See [recovery instructions](README.md#backups-and-archives).

## Evidence

Raul verified Alpha 4 manually on Windows. His ten-worksheet Docker runs with the automatic limit measured a Core median of 315 ms for newly loaded documents and under 1 ms on return. The first full Mathlib import took 45.986 s. The next four took 5.747–10.488 s with a median of 6.019 s. The median return in the mixed run was 1 ms. Peak sampled process-tree RSS reached 1,322 MiB in Core and 8,995 MiB in the mixed run. These figures include shared pages and omit browser rendering. Keep first-import time and memory on the stabilization checklist.

Raul reported successful automated and basic manual tests on Beta 2 and a successful full automated suite on RC 1. The brief refresh blink was acceptable in normal use.

## Release checks

The stable build passed type checking, the production build and seven native Linux suites with Node 24, Lean 4.37.0, PostgreSQL 17 and Chromium. One initial interrupted-close test stopped after five seconds during lease renewal. A traced repeat confirmed automatic recovery. The revised test allows a retry, checks the enabled control and still verifies rejection of a stale close. Twelve focused runs and the full managed browser suite passed.

A disposable PostgreSQL 17 upgrade from the RC 1 build to 0.7.0 preserved source, identity, revision, pin, Trash and settings. The stable build read an RC 1 export, wrote an archive marked 0.7.0 and created one verified pre-upgrade backup across two starts.

The Windows full run uses `npm.cmd --silent run test:all` in `app/LeanDesk`. The stable build still needs verification on the target machine with Docker and prepared Mathlib. Chromium tablet tests use an emulated viewport. Physical iPad behavior remains unverified.

## Regression checklist

Use isolated fixtures for destructive cases. Keep automated coverage of independent duplicates, edits across tab switches, Trash expiry, last-tab replacement, delayed saves, takeover, reconnect, invalid archives, interrupted replacement and protected upgrades. Check Focus, keyboard access, touch navigation and all palettes. When changing launchers, verify native and Docker resume the same Playground. When changing the Lean manager, repeat mixed-import switching, suspension, eviction and restart checks and record latency and memory separately.
