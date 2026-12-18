# LeanDesk · Application status

**18 December 2026 · 0.7.0-alpha.6 · Last stable 0.6.1.** See the [approved design](DESIGN-0.7.md) for scope and [Windows setup](DOCKER.md) for installation.

## Current checkpoint

The PostgreSQL Playground resumes its selected worksheet, open tabs, order, titles and pins. Each visited worksheet has an independent editor model, cursor, undo stack, save queue, emergency draft and tab history. One browser controls editing and Lean. Other clients can read saved snapshots, download and explicitly take over. Read-only pages refresh on request.

The Lean server keeps up to three virtual documents loaded by default. The worksheet menu offers a shared limit of 1–8 and per-worksheet suspension. Suspension survives restarting the application. It leaves editing and saving available. The managed Playground selects a prepared Mathlib installation automatically, with Core fallback. Alpha 6 reuses the existing preferences table. No schema migration is required.

The first editing browser seeds shared appearance and proof settings. PostgreSQL stores these choices, editor options, default worksheet text and Trash retention. Focus, pane widths, section navigation and expanded panels stay local. Existing read-only windows receive fresh settings on reload or takeover.

Edited worksheets stay in Trash for seven days by default. The writer may select 1, 3, 7, 14, 30, 60 or 90 days. Each closure fixes its own deadline. Untouched templates are discarded. Temporary and explicit --data fixtures remain single-document. Use disposable worksheets during development.

## Evidence

Raul verified Alpha 4 manually on Windows. His ten-worksheet Docker runs with the automatic limit measured a Core median of 315 ms for newly loaded documents and under 1 ms on return. The first full Mathlib import took 45.986 s. The next four took 5.747–10.488 s with a median of 6.019 s. The median return in the mixed run was 1 ms. Peak sampled process-tree RSS reached 1,322 MiB in Core and 8,995 MiB in the mixed run. These figures include shared pages and omit browser rendering. Keep first-import time and memory on the stabilization checklist.

Alpha 6 adds regression tests for browser preference import, two independent profiles, delayed or lost replies, takeover, editor behavior across models, per-category resets, retention and preambles. The production test checks settings after container recreation. Verify with Windows Docker and check touch interactions on a physical iPad when available.

## Next increment

Alpha 7 covers session history and Trash refinements, automatic local backups, export and archive recovery. During stabilization address the unstyled opening placeholder and reload flash, especially in dark mode.
