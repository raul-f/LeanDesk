# LeanDesk 0.7.0-alpha.6 · Windows and Docker

## Updating from Alpha 5

Wait for Saved, close the old browser tabs and stop the running application before updating. Keep the same Compose project, pgdata and dbkey. Alpha 6 expects both Alpha 5 corrections, including restart recovery. It uses the existing preferences table. Open the updated app first in the browser profile whose appearance and proof settings you want to keep. Apply the patch from the Learning Lean repository root, then run Start.cmd from app/LeanDesk. Download valuable work before testing. Automatic backups are still pending.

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

Keep pgdata and dbkey together. Do not remove or rename either one. Changing the project name selects a different set of volumes. If an existing Playground looks blank, check the project and mounts before editing. Automatic backups are planned for Alpha 7. Download any work you need to keep independently.

Database setup uses the pinned official PostgreSQL 17.12 bookworm image and its initialization scripts. Only the database container receives the administrator password. The app uses a separate login that owns the leandesk schema. The key volume is read-only for the app. Never print or share the credentials. Use trusted Lean code only. Code runs with the application account's access, including access to the database. Do not expose either service remotely.

## Native development

Stop full Docker first. Install Node 24 or 22.12+ and Lean 4.37.0 via Elan for native use. From the app directory run npm.cmd ci --include=dev. Develop.cmd launches npm.cmd run dev -- --open with Vite and watch mode. For native production build with npm.cmd run build and run npm.cmd start -- --open.

These commands bring up db only using compose.native.yaml, with a loopback port of 55432 by default. Change LEANDESK_DB_PORT in the calling shell if occupied. The native launcher retrieves the application credential directly from this Compose project. No host PostgreSQL installation is needed. Ctrl+C stops the native application. Stop.cmd stops the database. Close the client and stop one configuration before switching to the other.

For a separate persistent developer database use the following commands. Stop the native process with Ctrl+C before the second command.

~~~powershell
npm.cmd run dev -- --isolated --open
docker compose -p leandesk-development -f compose.yaml -f compose.native.yaml down
~~~

The separate project uses port 55433 by default. Use the same loopback browser address for normal launches. Drafts and preferences are origin-specific.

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
- npm.cmd run test:docker builds the application with a random Compose project, new volumes and a free port. It runs 20 examples, checks takeover, switching and stale requests, then forces container recreation to verify worksheets, pins, suspension, the load limit, shared settings and preambles. The test deletes only its own project volumes. npm.cmd run test:db and npm.cmd run test:db:browser each use a separate disposable database after a native build. The browser test also needs native Lean and Playwright Chromium.

~~~powershell
docker compose run --rm --service-ports --no-deps leandesk node server/dist/index.mjs --temporary
~~~
