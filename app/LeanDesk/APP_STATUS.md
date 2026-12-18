# LeanDesk · Application status

**18 December 2026 · 0.7.0-alpha.2 · Last stable 0.6.1.** See the [approved design](DESIGN-0.7.md) for scope and [Windows setup](DOCKER.md) for installation.

## Current checkpoint

Start.cmd starts the Docker application and PostgreSQL. Native Node and watch mode use the same Compose database by default. Develop.cmd runs native development. Stop.cmd stops the normal stack and retains volumes. Normal mode opens one fresh blank worksheet on first use and resumes the last saved source on restart. No legacy data is imported. Explicit --data fixtures keep the earlier file adapter.

The PostgreSQL adapter checks revision numbers. History belongs to the browser tab. Emergency drafts survive refresh where local storage is available. Use a single editing client until Alpha 3. Backups and archives are scheduled for Alpha 7. Use disposable work and download anything valuable.

## Evidence

The user reported all Alpha 1 checks passing. Alpha 2 was exercised on Linux with Node 24.24.0, Lean 4.37.0, PostgreSQL 17.12 and Chromium. Checks included concurrent initialization, transaction rollback, stale writes, conflicting clients, stop and restart, interrupted saves, temporary editing, tab history, and reopening the built app against the same database. All data was disposable.

Docker Compose configurations were validated. The launcher was exercised with simulated Docker commands using PowerShell on Linux. Docker Engine, Windows and the optional Mathlib installation were not exercised for Alpha 2. Check Start.cmd, persisted text after Stop.cmd and restart, and native access to the same database on Windows. Keep the earlier Windows full-import timing observation for beta.

## Next increment

Alpha 3 adds independent tabs and document selection, structural transactions, editing leases and explicit takeover. Check delayed saves across switches, document identity with identical text and stale writes after takeover. Add a numbered migration for schema changes. Keep 001 unchanged. Do not introduce a legacy migration or modify course records.
