# LeanDesk · Design decisions

These decisions explain the current product and the constraints on the next design. [Architecture](ARCHITECTURE.md) describes implementation details. [Roadmap](ROADMAP.md) separates approved work from candidates.

## Preserve the Playground

An unrestricted worksheet is useful even inside a future course. Keep the editor available when proof checking fails. Selecting an environment must leave the source, undo history and save queue intact. The learner controls imports. Goal and Trace share Folio typography, colors and layout. Switching views changes the proof presentation. Future themes and settings remain possible.

## Keep Core lightweight and make Mathlib explicit

Core uses `lean --server`. Mathlib uses `lake serve` to provide project paths consistently, including when direct Lake discovery fails on Windows. Installation is explicit, pinned and separate from personal work. Use separate native and Docker environments. Never write the learner's source into a replaceable dependency installation.

Trace locates steps using Lean syntax and obtains proof states from the live server. Cache ranges only on disk. Never use positions from an older buffer to present a current proof state. Local syntax and compound tactics can limit coverage. A solved cursor goal alone cannot certify the file or the intended theorem.

## Distinguish recovery from permanent work

Alpha 1 continues to save one file with digest checks, a lock and atomic replacement. The [0.7 design](DESIGN-0.7.md) selects Compose PostgreSQL as the sole persistent authority at cutover. Start fresh and leave 0.6.1 work untouched. No legacy migration is required.

Playground persistence supports resuming experiments. Session history, emergency drafts, Trash and backups have separate lifetimes. Long-term lesson records remain in ChatGPT until Curriculum. Keep stable document identity, conflict checks and honest acknowledgement across the storage change.

## Protect work across switches

A 0.6.1 workspace identity includes the real data directory path and a marker. Native and Docker launches can share files yet produce different draft keys. Browser storage is also origin-specific. A content digest alone cannot distinguish two worksheets with identical text. Design worksheet identity and stale-response handling together, including pending saves, recovery, diagnostics, hover and Trace.

## Keep private work local by default

Use a trusted single-user installation and one server per data directory. Keep personal data outside the source tree and preserve portable exports. The current server can run Lean code with local privileges. It has no isolation for untrusted users. Keep the published port on loopback. Authentication alone would not make shared execution safe.

Use a workflow that works without additional recurring services. Copy is a user-controlled transfer to a tutor. No automatic sending of code, credentials or learning records. Any later shared instance needs independent workspaces and explicit access boundaries.
