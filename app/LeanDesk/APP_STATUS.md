# LeanDesk · Application status

**18 December 2026 · 0.7.0-alpha.4 · Last stable 0.6.1.** See the [approved design](DESIGN-0.7.md) for scope and [Windows setup](DOCKER.md) for installation.

## Current checkpoint

The PostgreSQL Playground resumes its selected worksheet, open tabs, order, titles and pins. Each visited worksheet has an independent editor model, cursor, undo stack, save queue, emergency draft and tab history. One browser controls editing and Lean. Other clients can read saved snapshots, download and explicitly take over. Read-only pages refresh on request.

Alpha 4 keeps up to three virtual documents loaded by default. The worksheet menu offers a shared limit of 1–8 and per-worksheet suspension. Suspension survives restarting the application. It leaves editing and saving available. The managed Playground selects a prepared Mathlib installation automatically, with Core fallback. No new database migration is required after Alpha 3.

Edited worksheets expire seven days after closing. Retention settings, backups and archive recovery are pending. Temporary and explicit --data fixtures remain single-document. Use disposable worksheets during development.

## Evidence

Raul reported that Alpha 3 passed manual checks except Alt+R. The reopen fix added Alt+U and retained Alt+R as an alias. This patch assumes that fix is installed.

Alpha 4 testing on Linux used Node 24.24.0, Lean 4.37.0, PostgreSQL 17.12 and Chromium with disposable data. Coverage includes late replies, eviction, suspension across reload, editing while suspended, takeover and restart. A ten-document Core run with the automatic limit measured a median of 309 ms for documents requiring loading and 1 ms for loaded documents, excluding the browser. Peak sampled Lean process-tree RSS was 1,340 MiB, including shared pages. These numbers describe one machine. Windows, Docker Desktop and full Mathlib measurements remain open.

## Next increment

Alpha 5 introduces the approved Folio interface. Keep the Windows and Docker import benchmarks on the stabilization checklist.
