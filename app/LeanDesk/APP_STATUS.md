# LeanDesk · Application status

**17 December 2026 · 0.6.1 stable · 0.6 closed.** Next is [0.7, Workspace and persistence](ROADMAP.md). Start with design. No database, migration or multi-worksheet feature has shipped. This file tracks software releases. The course keeps its own progress record.

## What works

One local Playground with the Folio interface, light and dark modes, Monaco, Lean hover, Unicode input, comment shortcuts, Goal, Trace, diagnostics, Copy, Download, browser recovery and bounded history. The native and Docker launchers can share the same saved worksheet. Run one server per data directory. [README](README.md) covers commands and recovery. [Docker](DOCKER.md) covers the mounts and tests.

Core is the default. Optional Mathlib 4.37.0 matches Lean 4.37.0. In 0.6.0 a successful native Windows setup could be followed by an editor reporting `unknown module prefix 'Mathlib'` with only Lean's built-in search path. The 0.6.1 server starts Mathlib through `lake serve`. Rebuild after applying the fix. Existing installations are reusable.

## Verification at release

- On Linux the affected suite reproduced all six failures with automatic Lake discovery disabled, then passed all six checks under the same conditions with the fix. The count includes the parent group. Type checking, build, 20 unit tests, 34 Node tests and the targeted browser environment-switch test passed on 0.6.1.
- The user reported passing automated checks after the fix, including Mathlib on native Windows and Docker, and successful manual tests with selective and full imports. These are field results. The development runner did not execute Windows or Docker Engine.
- One open performance observation concerns `full library and restart back in Core` in `tests/mathlib.test.mjs`. A native Windows run took 310.6 seconds, Docker about 31 seconds. Interactive full import took only a few seconds in the reported session. The test also waits for diagnostics, Goal, Trace, hover, restart, Core verification and rejection of a stale token. If the delay recurs, time the phases separately and record cold versus repeat runs. Cause unknown. No 0.6.2 planned.

## Where to resume

1. Read [Decisions](DECISIONS.md) and [Architecture](ARCHITECTURE.md). Trace a save from `client/src/services/session.ts` through `shared/src/protocol.ts` and `server/src/api/routes.ts` to `server/src/storage/workspace.ts`.
2. Propose how to keep a solution, move on in the Playground, then find and reopen either version after a restart. Decide where the authoritative text lives, how to migrate reversibly and what happens if PostgreSQL is unavailable.
3. Before a storage change, establish tests against disposable copies. Include simultaneous edits, a switch during a save, interrupted migration and restoration from backup. Keep real worksheets out of fixtures.

Update this page when the release baseline, evidence, outstanding risks or next action changes. Replace obsolete status rather than accumulating a changelog.
