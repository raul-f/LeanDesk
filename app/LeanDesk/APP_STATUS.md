# LeanDesk · Application status

**18 December 2026 · 0.7.0-alpha.1 · Last stable 0.6.1.** The [approved design](DESIGN-0.7.md) defines the rest of 0.7. This status tracks software releases only.

## Current behavior

One local worksheet, disk history, emergency browser drafts, Folio, Goal, Trace, hover and optional Mathlib. Existing launchers and the environment selector remain in place. No database setup yet. See the [README](README.md) for the isolated smoke test.

The application shell and Playground now have separate components. The session connects Monaco to independent document and checking services. Draft recovery and preferences use separate adapters. The HTTP layer can await a store without knowing its paths. See [Architecture](ARCHITECTURE.md).

## Verification

On Linux with Node 24.24.0 and Lean 4.37.0, type checking and the production build passed. The dependency tree came from a matching 0.6.1 lockfile. The new lockfile passed an offline npm ci dry run. Tests passed across 28 unit cases, 35 Node checks, 20 example worksheets, four reconnect checks, 16 Chromium cases and the Mathlib suite (six reported checks including its parent). The browser environment switch also passed with Mathlib installed. Mathlib used the local 4.37.0 cache.

Windows and Docker remain unverified for this alpha. The user reported both working on 0.6.1. Retain the earlier performance question for beta. Full import and restart took about 311 seconds in a Windows test versus about 31 seconds in Docker, with fast interactive Windows imports. Compare cold and repeat runs by phase before attributing the difference.

## Next increment

Alpha 2 introduces Compose PostgreSQL, isolated tests, schema initialization and launchers. Start with a fresh database and leave old worksheets, history and drafts untouched. Include setup instructions for Windows without a host PostgreSQL installation. Keep the course files outside the application patch.
