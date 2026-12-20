# LeanDesk · Design decisions

These decisions explain the current product and the constraints on the next design. [Architecture](ARCHITECTURE.md) describes implementation details. [Roadmap](ROADMAP.md) separates approved work from candidates.

## Preserve the Playground

An unrestricted worksheet is useful even inside a future course. Keep the editor available when proof checking fails. Suspending checking or evicting a document from Lean must preserve its source, undo history, cursor and save queue. The learner controls imports. Goal and Trace share Folio typography, colors and layout. Switching views changes the proof presentation. Future themes and settings remain possible.

## Keep Core lightweight and make Mathlib explicit

Core uses `lean --server`. Mathlib uses `lake serve` to provide project paths consistently, including when direct Lake discovery fails on Windows. Installation is explicit, pinned and separate from personal work. Use separate native and Docker environments. Never write the learner's source into a replaceable dependency installation.

Trace locates steps using Lean syntax and obtains proof states from the live server. Cache ranges only on disk. Never use positions from an older buffer to present a current proof state. Local syntax and compound tactics can limit coverage. A solved cursor goal alone cannot certify the file or the intended theorem.

## Distinguish recovery from permanent work

LeanDesk uses Compose PostgreSQL as the persistent authority for the managed Playground. An explicit --data argument keeps the earlier file adapter available for tests. Start fresh and leave 0.6.1 work untouched. No legacy migration is required.

Playground persistence supports resuming experiments. Session history, emergency drafts, Trash and backups have separate lifetimes. Long-term lesson records remain in ChatGPT until Curriculum. Keep stable document identity, conflict checks and honest acknowledgement across the storage change.

## Protect work across switches

Use a stable workspace and document UUID even when titles and source coincide. Duplication creates an independent identity. Preserve identity through moves, rename, suspension, closure and recovery. Close the last worksheet and create its replacement atomically. An edited worksheet that was erased still belongs in Trash. A template left untouched can be discarded.

Only one client can edit or control Lean. Every persistent write checks the writer generation and relevant revision. Protect newer drafts from delayed acknowledgements. Retry the original uncertain save before sending later edits. After a lost structural reply, reconcile the board and verify ownership before resuming. Never blindly repeat a create or close. Reject obsolete proof feedback even when the source matches another document.

## Distinguish shared settings from local state

The database owns appearance, proof presentation, editor options, starter text, checking limits and retention. Keep focus, layout, navigation and other transient view state local. Preserve keyboard and touch access alongside mouse interaction. Keep Goal usable if Trace fails. Retain a source download path during a database outage.

## Protect upgrades and keep development isolated

The full Docker launcher and native development share the same Compose database by default. Use only one application server per Playground. Automated tests always use disposable databases, profiles, worksheets and backup folders. Verify a recovery copy before a release upgrade or archive replacement. Keep backups outside the database volume. A failed automatic daily backup should surface a warning while ordinary editing continues.

## Keep private work local by default

Use a trusted single-user installation and one server per Playground. Keep personal data outside the source tree and preserve portable exports. The current server can run Lean code with local privileges. It has no isolation for untrusted users. Keep the published port on loopback. Authentication alone would not make shared execution safe.

Use a workflow that works without additional recurring services. Copy is a user-controlled transfer to a tutor. No automatic sending of code, credentials or learning records. Any later shared instance needs independent workspaces and explicit access boundaries.
