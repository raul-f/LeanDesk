# LeanDesk 0.7 · Workspace and persistence

Approved design · 18 December 2026 · Temporary implementation reference

Use [APP_STATUS.md](APP_STATUS.md) for what runs today. This document describes the target for 0.7. At stable release, move lasting decisions and operating instructions into the regular documentation and retire this file.

## 1. Scope

Keep the Playground free for experimentation. Open a fresh worksheet in one action, return to an earlier one without losing edits, and resume after a restart. ChatGPT conversations remain the record of learning until Curriculum. Exclude permanent solution collections, Curriculum, grading, AI integration, filesystem projects, advanced editor intelligence, remote access, accounts and collaborative editing.

Start PostgreSQL with a fresh Playground. Leave 0.6.1 files, history and browser drafts alone. No migration, discovery wizard or conversion tests for legacy work. Use a new draft namespace at cutover. Breaking schema changes are acceptable during disposable development. Keep resets explicit and confined to disposable data. Introduce protected upgrades before relying on real records.

## 2. Boundaries

Keep one application with client, server and shared npm workspaces. The shell owns navigation and appearance. Playground owns tabs, worksheet actions and workspace state. Reuse the editor and Infoview across future workspaces. React consumes typed session updates. A document service owns its source, save queue and revision. Lean owns checking, diagnostics, cursor queries and Trace. Recovery and preference services isolate browser storage. The Node server validates shared Zod contracts, mediates Lean and owns all database access.

## 3. Persistence

Use PostgreSQL, pg, parameterized SQL and numbered migrations. Maintain a schema version and refuse incompatible writes. Proposed application tables are below. Implementation may refine the schema while preserving these rules.

| Table | Responsibility |
|---|---|
| workspaces | UUID, kind and name |
| documents | UUID, owning workspace, title, source, increasing revision, creation and update times |
| playground_worksheets | Document reference, position, pin, ever edited, checking suspension, closure and expiry |
| playground_state | Workspace reference, active document and revision for structural changes |
| preferences | Category, validated JSONB and version |

Enforce ownership and a valid active open document. Create, duplicate, close, restore, reorder and replace archives atomically. Closing the last tab creates its replacement in the same transaction. Pinning prevents closure. Pinning, renaming, reordering and recovery preserve identity. Duplicating copies current text to an independent UUID. Equal titles or text never imply identity.

Keep one writing client for the Playground. Another client may read or explicitly take over. Renew an expiring lease. Check its current generation and the expected revision in each write transaction, including requests delayed across takeover or archive restoration. Reject stale writes and preserve drafts. Only the writer controls live Lean state.

## 4. Editing and recovery

- Immediately stash a draft scoped to workspace, document and client, with base revision. Serialize saves per document. Start with 1.5 s autosave, immediate manual save and immediate save request on switch. Switch without waiting. Show Saved only for acknowledged current text. Keep newer drafts when older requests complete.
- If PostgreSQL is down, allow loaded and temporary worksheets, checking where available, downloads and emergency drafts. Label temporary work clearly. Never fabricate saved state or silently initialize a replacement database. Reconcile compatible drafts after reconnection and offer conflicting copies for review.
- Keep undo and redo in editor memory. Session history survives refresh in the same browser tab and ends with the tab, subject to browser session restoration. Emergency drafts survive until resolved. No permanent Playground revision history.
- Trash retains edited worksheets for 7 days by default. Offer 1, 3, 7, 14, 30, 60 and 90 days. Set expiry on close, independent of later preference changes. Skip untouched worksheets including unmodified preambles. Preserve edited-then-erased work. Reopen the last closed worksheet or select one in Trash. Restore clears expiry. Purge expired rows.

## 5. Lean integration

One Mathlib-capable Playground with Core fallback and no routine environment selector. Preserve user imports. New tabs start empty unless Mathlib or Custom is chosen. Changes to the preamble affect only future tabs.

Use one language server with distinct virtual documents. Begin benchmarking with one active and two recently used warm worksheets. Evict least recently used inactive documents from Lean only. Keep source, undo, position and history available. Provide automatic management and an advanced limit. Allow individual checking suspension from worksheet actions and remember it on restart. Keep editing and saving while suspended.

Start sync after 175 ms. Bind replies to document, version, server generation and cursor where applicable. Reject stale markers, goals, hover and Trace. Let typing continue while checking. Recover after server failure, support manual restart and isolate repeated failures. Trace failure must leave Goal usable.

## 6. Folio and settings

Use the approved LeanDesk-Folio-07.html preview as the visual reference. Preserve the compact contrasting header, wave ornament, tabs, Goal and Trace, collapsible context, mathematical and plain text, responsive layout, optional Focus mode and Escape to exit. Keep copy, download, history and worksheet actions reachable. Follow the preview for keyboard shortcuts and control placement.

Share appearance (four palettes, light/dark/system, curated fonts and sizes, ornament), proof presentation, editor options, custom preamble and retention. Cover indentation, line spacing, line numbers, wrapping, current line, guides, whitespace, minimap, bracket behavior, Unicode abbreviations, hover and ligatures. Keep pane sizes, focus, scroll, cursor and expansion state local. Validate and reset settings by category.

## 7. Portability and backups

Export a consistent snapshot to a ZIP with readable UTF-8 .lean files, settings and versioned manifest. Record identifiers, original titles, order, pins, selection, checking suspension, closure and expiry, checksums, release and export date. Use unique safe filenames. Exclude drafts, device state, session history, caches and dependencies. Validate format, paths, sizes, checksums and relationships before writing. Preview counts, compatibility and expired entries. Restore by full replacement after a recovery backup, keeping original expiry dates. Fence old writers and pending saves. Roll back on failure.

Back up changed data once per day of use, compressed, retaining 7 daily and 4 weekly copies by default with configurable retention. Always create a recovery copy before upgrades or archive replacement. Stop those actions if the copy fails. Ordinary editing can continue with a visible backup warning. Store backups on the host outside the database volume. Backup retention is independent of Trash. A separate disk is needed for drive-loss protection.

## 8. Operating model

Start.cmd defaults to full Docker Compose. Attempt to start Docker Desktop and wait for readiness. Preserve native execution and hot reload with Compose PostgreSQL. Share one database by default, optionally isolate development. Run one app server at a time. Keep native and Linux Mathlib installs separate and explicit. Provide Stop.cmd and Develop.cmd. Keep the app on loopback port 8765. Only publish PostgreSQL locally when needed for native access. Keep credentials, backups and data outside Git. Document first installation for a Windows machine with no host PostgreSQL.

## 9. Increments

| Checkpoint | Deliverable |
|---|---|
| Alpha 1 | Separate shell, Playground, document saving, recovery, preferences and checking while preserving current behavior |
| Alpha 2 | PostgreSQL, schema, Compose, launchers, isolated test infrastructure |
| Alpha 3 | Persistent tabs, transactions, leases, drafts and resume |
| Alpha 4 | Multiple Lean documents, resource management and suspension |
| Alpha 5 | Approved Folio interface |
| Alpha 6 | Settings and customization |
| Alpha 7 | Session history, Trash, backups and archive recovery |
| Beta 1 | Integration, performance, regression and visual review |
| Stable | Verified release, setup instructions and consolidated documentation |

Combine increments where useful. Ship one incremental patch with scoped PowerShell checks and commit commands. Use targeted manual checks per increment and comprehensive acceptance at stabilization.

## 10. Acceptance

Use isolated temporary databases, backup directories, worksheet fixtures and browser profiles. Never exercise destructive tests on the everyday installation.

1. Duplicate identical text, rename and pin one copy, edit the other, switch during a delayed save and restart. Check independent contents, order, selection and labels.
2. Simulate outage, refresh, delayed acknowledgement, takeover and reconnect. Confirm no stale write, lost draft or false Saved indicator.
3. Open ten tabs, alternate lightweight and full imports, suspend one and evict another. Measure peak memory and latency on Windows and Docker. Confirm no feedback crosses documents, including after a Lean restart.
4. Test final-tab closure, untouched custom preambles, erased contents, expiry, restore, malformed archives, interrupted upgrades and backup recovery.
5. Verify both launchers open the same Playground. Compare Folio with the approved preview on desktop and narrow screens, including Focus, themes, keyboard navigation and settings.
