# LeanDesk · Application status

**18 December 2026 · 0.7.0-alpha.5 · Last stable 0.6.1.** See the [approved design](DESIGN-0.7.md) for scope and [Windows setup](DOCKER.md) for installation.

## Current checkpoint

The PostgreSQL Playground resumes its selected worksheet, open tabs, order, titles and pins. Each visited worksheet has an independent editor model, cursor, undo stack, save queue, emergency draft and tab history. One browser controls editing and Lean. Other clients can read saved snapshots, download and explicitly take over. Read-only pages refresh on request.

The Lean server keeps up to three virtual documents loaded by default. The worksheet menu offers a shared limit of 1–8 and per-worksheet suspension. Suspension survives restarting the application. It leaves editing and saving available. The managed Playground selects a prepared Mathlib installation automatically, with Core fallback. Alpha 5 uses the Alpha 4 database unchanged.

Folio now includes a responsive Playground, Focus mode, a resizable desktop split and a Settings page with Appearance and Shortcuts. Use the keyboard icon for shortcuts or the information icon in the editor footer for help. Appearance is local until the shared settings increment.

Edited worksheets expire seven days after closing. Retention settings, backups and archive recovery are pending. Temporary and explicit --data fixtures remain single-document. Use disposable worksheets during development.

## Evidence

Raul verified Alpha 4 manually on Windows. His ten-worksheet Docker runs with the automatic limit measured a Core median of 315 ms for newly loaded documents and under 1 ms on return. The first full Mathlib import took 45.986 s. The next four took 5.747–10.488 s with a median of 6.019 s. The median return in the mixed run was 1 ms. Peak sampled process-tree RSS reached 1,322 MiB in Core and 8,995 MiB in the mixed run. These figures include shared pages and omit browser rendering. Keep first-import time and memory on the stabilization checklist.

Alpha 5 targets the approved LeanDesk-Folio-07.html study. Automated coverage includes keyboard handling, tablet touch navigation in both orientations, aligned header indicators, whole-tab hover, restoring the Settings section on refresh, independent undo, Trash recovery and editing after a normal restart. Verify the restart with Windows Docker and check touch behavior on an iPad when device access is available.

## Next increment

Alpha 6 adds shared application settings, editor customization, preambles and configurable retention. Keep Focus, pane sizes and expansion local. Preserve local appearance choices when initializing shared preferences.
