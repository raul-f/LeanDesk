# LeanDesk · Application status

**18 December 2026 · 0.7.0-alpha.3 · Last stable 0.6.1.** See the [approved design](DESIGN-0.7.md) for scope and [Windows setup](DOCKER.md) for installation.

## Current checkpoint

The PostgreSQL Playground resumes its selected worksheet, open tabs, order, titles and pins. Each visited worksheet has an independent editor model, cursor, undo stack, save queue, emergency draft and tab history. One browser controls editing and Lean. Other clients can read saved snapshots, download and explicitly take over. Read-only pages refresh on request. Only the active worksheet is sent to Lean.

Migration 002 adds lease ownership to the Alpha 2 database. Keep the same Compose project and volumes. Close old clients and stop the Alpha 2 server before starting this build. The Alpha 2 server rejects the newer schema. No legacy import or reset is needed. Use disposable worksheets during development and download anything valuable.

Basic Trash arrived with Close. Edited worksheets expire seven days after closing. Retention settings, backups and archive recovery are still pending. Temporary and explicit --data fixtures remain single-document.

### Alpha 3 shortcut fix

Raul reported that Alt+R failed while reopening from the menu worked. The app now accepts Alt+U as the primary shortcut and keeps Alt+R as an alias. A reopen pressed during Close waits for that specific worksheet. An untouched worksheet or a failed close leaves earlier Trash entries alone.

## Evidence

Raul reported that the Alpha 2 checks passed. Alpha 3 verification on Linux used Node 24.24.0, Lean 4.37.0, PostgreSQL 17.12 and Chromium with disposable data. Cases include migration from 001, fresh installation, identical sources, delayed saves across switches and takeover, local draft recovery, undo, refresh, expiry, final-tab replacement and a production server restart. Windows and Docker Desktop need local verification. Full Mathlib testing remains part of the later checking and stabilization work.

## Next increment

Alpha 4 gives the Lean server distinct virtual documents. Measure time and memory with multiple tabs. Implement suspension and eviction without losing editor state. Keep the earlier Windows full-import timing observation for beta.
