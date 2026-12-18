# LeanDesk · Design decisions

These decisions explain the current product and the constraints on the next design. [Architecture](ARCHITECTURE.md) describes implementation details. [Roadmap](ROADMAP.md) separates approved work from candidates.

## Preserve the Playground

An unrestricted worksheet is useful even inside a future course. Keep the editor available when proof checking fails. Selecting an environment must leave the source, undo history and save queue intact. The learner controls imports. Goal and Trace share Folio typography, colors and layout. Switching views changes the proof presentation. Future themes and settings remain possible.

## Keep Core lightweight and make Mathlib explicit

Core uses `lean --server`. Mathlib uses `lake serve` to provide project paths consistently, including when direct Lake discovery fails on Windows. Installation is explicit, pinned and separate from personal work. Use separate native and Docker environments. Never write the learner's source into a replaceable dependency installation.

Trace locates steps using Lean syntax and obtains proof states from the live server. Cache ranges only on disk. Never use positions from an older buffer to present a current proof state. Local syntax and compound tactics can limit coverage. A solved cursor goal alone cannot certify the file or the intended theorem.

## Distinguish recovery from permanent work

The current file is authoritative in 0.6.1. Temporary drafts, revision history and permanent solutions have different lifetimes. The first two exist today. A future saved solution must survive ordinary checkpoint pruning. Require a deliberate recovery path for existing files, retained history and unsaved drafts before changing storage.

The current save path uses a base digest, exclusive lock, temporary file and recheck before replacement. Preserve conflict detection, honest save acknowledgements and recoverability when designing database operations. PostgreSQL is the planned database. Its precise responsibilities, deployment and failure behavior remain open.

## Protect work across switches

A 0.6.1 workspace identity includes the real data directory path and a marker. Native and Docker launches can share files yet produce different draft keys. Browser storage is also origin-specific. A content digest alone cannot distinguish two worksheets with identical text. Design worksheet identity and stale-response handling together, including pending saves, recovery, diagnostics, hover and Trace.

## Keep private work local by default

Use a trusted single-user installation and one server per data directory. Keep personal data outside the source tree and preserve portable exports. The current server can run Lean code with local privileges. It has no isolation for untrusted users. Keep the published port on loopback. Authentication alone would not make shared execution safe.

Use a workflow that works without additional recurring services. Copy is a user-controlled transfer to a tutor. No automatic sending of code, credentials or learning records. Any later shared instance needs independent workspaces and explicit access boundaries.
