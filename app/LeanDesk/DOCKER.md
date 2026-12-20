# LeanDesk 0.7.0 · Windows and Docker

## Updating an existing Playground

Follow the [stable upgrade steps](README.md#upgrading-from-070-rc1). Keep the existing project, pgdata and dbkey together. For a failed startup run `docker compose logs --tail 60 leandesk`, check the host backup folder and available disk space, then retry. A failed safety copy blocks the upgrade. Preserve the existing volumes while diagnosing the problem.

The default writable host bind is `app/LeanDesk-data/backups` under the repository root, outside the PostgreSQL volume and ignored by Git. Start.cmd creates the folder. When launching Compose directly, create the folder first and ensure the container user can write there. To use a different drive, set LEANDESK_BACKUP_ROOT to an absolute path in both launch environments. The container sees /backups. Its Settings hint shows the default host path. Use your override when set.

## All automated tests

From app/LeanDesk with the development server stopped, run this after each patch.

~~~powershell
npm.cmd --silent run test:all
~~~

Use Node 22.12+ in the supported range, native Lean 4.37.0 via Elan, Docker Desktop with Linux containers and a prepared Docker Mathlib installation. Windows tries to start Docker Desktop. The command refreshes node_modules from the lockfile, checks types, builds the app, prepares Playwright Chromium and runs the unit, Lean, reconnect, examples, browser, database, managed browser, Docker production and Mathlib suites. A failed install, type check or build stops the run. The remaining suites continue after individual test failures. Any failure produces a nonzero exit code.

Open `test-results/.last-run.json` for the most recent full run. It starts fresh, records failures as they arrive and updates after each step. A status of `running` identifies a run still in progress or interrupted at `currentStep`. A completed run reports `passed` or `failed`.

- `failedTests` contains the suite, individual test name, source location where available, error and stack. Nested failures include their parent names. Browser entries link to local artifacts when available.
- `failedSteps` covers setup problems, missing reports and failures before individual tests could run. Check this list even if no test names appear.

Only failures and run status are written to the final JSON. A clean run replaces previous errors with empty lists. Each test group starts with its name. Results appear as the runner reports them. A green ✓ or red ✗ precedes the colored test name and elapsed time. A failure includes the error below it. Setup runs quietly unless it fails.

The final table shows each group, PASS or FAIL, total tests and failed tests. Counts exclude skipped cases and parent groups that only summarize their children. A failed setup or interrupted group can show FAIL with zero failed tests. Check `failedSteps` in that case.

Redirected output and terminals with NO_COLOR use plain text. The --silent option hides npm’s own banner. Run a suite individually for its original verbose output.

~~~powershell
$report = Get-Content -LiteralPath .\test-results\.last-run.json -Raw -Encoding UTF8 | ConvertFrom-Json
$report.failedTests | Format-List suite, name, file, line, message
$report.failedSteps | Format-List
~~~

Playwright keeps its own last-run IDs and screenshots under `test-results/playwright/`. Standalone browser tests update that folder without replacing the full report. Keep these generated files out of Git. Review local paths, assertion text and command output before sharing.

The Docker Mathlib suite uses the prepared library volume read-only in a separate offline container. For an existing native Mathlib installation use `npm.cmd run test:all -- --native-mathlib`. Missing Mathlib fails the suite. To prepare it, follow the Mathlib instructions below. Docker supplies disposable PostgreSQL databases. Production tests use their own backup directory. No Windows PostgreSQL installation is needed. Manual checks and performance benchmarks stay separate.

## First launch

Install Docker Desktop with Linux containers and Compose v2 supporting --wait or newer. Use the local Docker context. Windows needs no separate PostgreSQL, Node or Lean installation for the full stack.

Stop the old application first. Use the same app directory and Compose project name for subsequent starts. Double-click Start.cmd or run it from PowerShell in the application folder. It attempts to start Docker Desktop, waits for the Linux engine, builds the application using cached layers where possible, starts both services and opens the browser. The first build needs network access to Docker Hub, Debian, npm and GitHub and several GB of disk space.

For manual control with Docker already running, use the following commands from the folder containing compose.yaml.

~~~powershell
docker compose config --quiet
docker compose up -d --build --wait --wait-timeout 180
docker compose ps
Start-Process 'http://127.0.0.1:8765/'
~~~

Look for healthy db and leandesk services. The first Playground has a blank worksheet and a PostgreSQL footer. Add a comment, wait for Saved, close the tab, run Stop.cmd and Start.cmd and verify that the comment returns. No import is needed. Old personal files remain where they were. Stop.cmd uses docker compose down and preserves the volumes. Do not add --volumes or -v to an everyday shutdown.

## Storage

| Volume | Contents |
|---|---|
| pgdata | PostgreSQL 17 cluster, including worksheet text |
| dbkey | Random application password and initialization marker |
| mathlib | Optional Linux Mathlib installation |

Keep pgdata and dbkey together. Do not remove or rename either one. Changing the project name selects a different set of volumes. If an existing Playground looks blank, check the project and mounts before editing. Keep independent copies of essential archives on a second disk. See [backup and restoration](README.md#backups-and-archives).

Database setup uses the pinned official PostgreSQL 17.12 bookworm image and its initialization scripts. Only the database container receives the administrator password. The app uses a separate login that owns the leandesk schema. The key volume is read-only for the app. Never print or share the credentials. Use trusted Lean code only. Code runs with the application account's access, including access to the database. Do not expose either service remotely.

## Native development

Stop full Docker first. Install Node 24 or 22.12+ and Lean 4.37.0 via Elan for native use. From the app directory run npm.cmd ci --include=dev. Develop.cmd launches npm.cmd run dev -- --open with Vite and watch mode. For native production build with npm.cmd run build and run npm.cmd start -- --open.

These commands bring up db only using compose.native.yaml, with a loopback port of 55432 by default. Change LEANDESK_DB_PORT in the calling shell if occupied. The native launcher retrieves the application credential directly from this Compose project. No host PostgreSQL installation is needed. Ctrl+C stops the native application. Stop.cmd stops the database. Close the client and stop one configuration before switching to the other.

For a separate persistent developer database use the following commands. Stop the native process with Ctrl+C before the second command.

~~~powershell
npm.cmd run dev -- --isolated --open
docker compose -p leandesk-development -f compose.yaml -f compose.native.yaml down
~~~

The separate project uses port 55433 by default. Use the same loopback browser address for normal launches. Browser drafts and interface state are origin-specific. Shared application settings live in the selected database.

## Optional standalone PostgreSQL on Windows

Skip this section for LeanDesk. Both `Start.cmd` and `Develop.cmd` use PostgreSQL 17 in Compose. Installing a Windows service creates a separate cluster. It will neither import your Playground nor replace the database used by these launchers.

For a separate Windows installation, for example to use PostgreSQL in other projects, follow the [official Windows download page](https://www.postgresql.org/download/windows/) and [EDB installer guide](https://www.enterprisedb.com/docs/supported-open-source/postgresql/installing/windows/).

1. Choose a current 64-bit PostgreSQL 17 installer to match the major version used here. Run it with administrator privileges.
2. Select PostgreSQL Server and Command Line Tools. pgAdmin 4 is optional. You can skip Stack Builder.
3. Use a new or empty data directory outside the repository. If an older installation left data behind, keep it separate. Store the password for the `postgres` administrator in a password manager.
4. Use port 5432 if free and keep the default locale unless you have a reason to change it. Leave 55432 and 55433 available for LeanDesk. Finish the wizard.
5. For the default installation path, run the following in PowerShell. Adjust the path and port if you changed them. Enter the password at the prompt.

~~~powershell
$pg = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin'
& "$pg\pg_isready.exe" -h 127.0.0.1 -p 5432
& "$pg\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d postgres -W -c 'SELECT version();'
~~~

The first command should report that the service accepts connections. The second should return the installed server version. No change to LeanDesk credentials or configuration is necessary.

## Optional Mathlib

The Linux container and native Windows installations use different binaries. Reuse existing installations where available. To prepare the container for the first time, allow an additional 12–15 GiB. From the application directory with Docker running, use the same Compose project as Start.cmd.

~~~powershell
docker compose build leandesk
docker compose run --rm --no-deps leandesk node scripts/mathlib.mjs
docker compose run --rm --no-deps leandesk node --test tests/mathlib.test.mjs
docker compose up -d --wait
~~~

Restart LeanDesk and refresh the browser. The PostgreSQL Playground selects the prepared installation automatically. If necessary append --repair to the install command. Native setup is in the [README](README.md#optional-mathlib).

## Troubleshooting and isolated checks

- If startup fails, inspect docker compose ps -a and docker compose logs --tail 60 db leandesk. A missing key, failed SQL setup or unknown schema needs diagnosis. Never delete the volumes as a first response.
- With Docker running and the image built, a temporary Playground can run without PostgreSQL. Stop the normal app, run the command below and open the loopback URL in your browser. Download work before leaving. Ctrl+C ends the temporary process.
- The normal app uses port 8765. Stop any conflicting server. To change the port set LEANDESK_PORT in PowerShell before each Compose launch. The native Node option is --port.
- On Linux the default container UID is 1000. For an existing Mathlib volume keep its original numeric owner via LEANDESK_DOCKER_USER if needed.
- npm.cmd run test:docker builds the application with a random Compose project, new volumes and a free port. It runs 20 examples, checks takeover, switching and stale requests, then forces container recreation to verify worksheets, pins, suspension, the load limit, shared settings, preambles and ZIP recovery. The test deletes only its own project volumes. npm.cmd run test:db and npm.cmd run test:db:browser each use a separate disposable database after a native build. The browser test also needs native Lean and Playwright Chromium.

~~~powershell
docker compose run --rm --service-ports --no-deps leandesk node server/dist/index.mjs --temporary
~~~
