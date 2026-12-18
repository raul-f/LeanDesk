# LeanDesk 0.7.0-alpha.1 · Docker on a personal computer

The first Docker milestone runs the compiled client, server, Lean language server and Trace parser in one Linux container. Native development and the existing npm launcher remain available. The app is still for one trusted user on the host machine. PostgreSQL and remote access remain separate milestones.

## First launch on Windows

Start Docker Desktop in Linux container mode. Use a recent Docker Engine (28 or later recommended for localhost publishing) and Docker Compose with `--wait` support. Run these checks from the application folder.

~~~powershell
docker version
docker compose version
docker info --format '{{.OSType}}'
docker compose config
~~~

Look for `linux`, one service named `leandesk`, host IP `127.0.0.1` and a bind mount of your expected data folder at `/data`. If your worksheet is already in use, wait for **Saved**, close that tab and stop the native server before starting the everyday container. Recover any browser drafts in their original launcher first. Download a separate copy of important work.

For an optional first check before mounting personal data, run `npm.cmd run test:docker` as described below. Then start the everyday service.

~~~powershell
docker compose up -d --build --wait
docker compose ps
Start-Process 'http://127.0.0.1:8765/'
~~~

The first build uses Docker Hub, Debian package mirrors, npm and GitHub. Allow several GB of free space for the toolchain, build cache and image. The x86-64 Lean archive alone is about 661 MB and expands to about 3.5 GB. Later builds can reuse the toolchain and dependency layers. The image includes Lean. Running it requires neither host Elan nor host Node. The optional npm test commands use host Node.

The health check fetches the application HTML. Opening a worksheet starts Lean and Trace on demand. To check the full path, move between two tactics and switch to Trace.

## Optional Mathlib

From the application folder, use the same Compose project as your everyday launcher. Allow another 12–15 GiB in Docker storage for the first setup.

~~~powershell
docker compose build leandesk
docker compose run --rm --no-deps leandesk node scripts/mathlib.mjs
docker compose run --rm --no-deps leandesk node --test tests/mathlib.test.mjs
docker compose up -d --wait
~~~

The installer prepares the pinned sources and official compiled cache in a named volume mounted at `/mathlib`. The test starts a temporary worksheet inside the container and checks focused imports, full imports, Trace and reopening. Refresh the editor after saving and select Mathlib. See [the example and usage notes](README.md#optional-mathlib). The normal application startup needs no dependency download.

The volume survives container replacement and `docker compose down`. Avoid `docker compose down -v` on your everyday project because it removes this installation. Native installations are separate. For a repair, append `--repair` to the installer command, allow space for a second copy and restart Lean after success. The default account owns the new volume. If using a custom Linux UID, ensure it has write access to the volume before setup.

## Daily use

| Action | Command |
|---|---|
| Start an existing build | `docker compose up -d --wait` |
| Open on Windows | `Start-Process 'http://127.0.0.1:8765/'` |
| Inspect the service | `docker compose ps` |
| Read recent logs | `docker compose logs --tail 80 leandesk` |
| Verify the toolchain | `docker compose exec leandesk lean --version` |
| Stop after the worksheet says Saved | `docker compose down` |
| Rebuild after a patch | `docker compose up -d --build --wait` |

For an attached terminal use `docker compose up --build` and press Ctrl+C to stop it. For native hot reload, stop Compose, then use `npm.cmd run dev`. To go back to native production after patching, run `npm.cmd ci --include=dev`, `npm.cmd run build` and `npm.cmd start -- --open`.

## Worksheet and history

Compose mounts `../LeanDesk-data` relative to `compose.yaml`. With the app under `app/LeanDesk`, the shared files are `app/LeanDesk-data/Practice/Workspace.lean` and `app/LeanDesk-data/.history/`. Data stays on the host when Compose removes or replaces a container. An empty data directory gets the example. If you see the example unexpectedly, check the host path before editing. Back up the whole data folder independently.

A replacement container may have a different PID namespace. If a crash leaves a persistent “Workspace busy” warning, download the draft first. Stop Compose and any native server using the same data folder, then follow the offline lock recovery instructions in [Saving and recovery](README.md#saving-and-recovery). A host PID alone cannot establish whether a container still owns a lock.

Use **one server per data directory**, including servers on other ports. The native and Docker launchers see different absolute paths, so the existing browser draft IDs differ. A change of port also changes browser storage. Finish saving or recovering drafts before switching. Use the same launcher, data directory, port and browser profile to recover an unsaved draft.

For a custom host folder or port, set these in the shell before all Compose commands, or add the equivalent keys to a local ignored `.env` beside `compose.yaml`.

~~~powershell
$env:LEANDESK_DOCKER_DATA = 'D:/LeanDesk-sandbox'
$env:LEANDESK_PORT = '8770'
docker compose config
docker compose up -d --build --wait
Start-Process 'http://127.0.0.1:8770/'
~~~

To return to defaults in this shell, run `docker compose down`, then `Remove-Item Env:LEANDESK_DOCKER_DATA, Env:LEANDESK_PORT -ErrorAction SilentlyContinue`. Remove any corresponding overrides from your local `.env`. Compose uses the same internal and external port so Host and Origin checks still work. The native `LEANDESK_DATA` setting does not select a Docker mount.

## Test without personal data

~~~powershell
npm.cmd run test:docker
~~~

Run from the app folder with host Node 24 or 22.12+ and a local Docker engine. The test uses Node built-ins and the Compose CLI. It builds the actual production image, starts it with a temporary host directory, unique project name and free loopback port, checks a unique worksheet marker before any save, exercises all 20 examples, and forces container recreation. It then compares the worksheet and revision history and checks that Lean evaluates the restored calculation to 8. It cleans up its own project and test data. A successful run reports 20 cases plus their parent group. The build cache can be reused by your everyday project.

After recreation the test opens a fresh connection. It retries only the initial worksheet read on a transient network failure, up to seven attempts. HTTP errors, incorrect data and failed saves still fail the test. To test the reconnection logic separately without Docker, run `node --test tests/reconnect.test.mjs`.

For the native comparison run `npm.cmd run test:examples` after installing development dependencies. The existing test and browser suites are separate. See [the worksheet catalog](tests/examples/README.md).

## Linux hosts and troubleshooting

- On a regular Linux Docker installation, create the data folder with your own user first. Run `mkdir -p ../LeanDesk-data` and `export LEANDESK_DOCKER_USER="$(id -u):$(id -g)"` in a non-root shell. Use a writable folder for a custom path. The default is UID and GID 1000. UID remapping or rootless engines may need different mount permissions.
- A port conflict usually means another launcher is still running. Stop it or select a distinct port **and** a separate data directory.
- For access errors on Windows, check Docker Desktop's access to the drive and the resolved mount in `docker compose config`. The app must be able to create files and rename them inside the data directory.
- If the build fails, check the first failing step and available disk space. For more detail use `docker compose --progress plain build`. If the service exits, inspect `docker compose logs leandesk`.
- Keep the data folder outside the app and out of Git. In a parent repository the rule `/app/LeanDesk-data/` belongs in the root `.gitignore`. Check for existing tracked files with `git ls-files -- app/LeanDesk-data/` from that root. Ignoring a path leaves already tracked files in the index.

## Scope and build details

The build uses the Node 24.24.0 multi-platform manifest digest and verifies the Lean 4.37.0 archive against the published SHA-256 for Linux amd64 or arm64. Update the archive URLs, checksums and toolchain guard together when upgrading Lean. Debian download utilities use the available bookworm packages in a disposable stage. The application is built with the npm lockfile. The runtime omits the build dependencies and host source tree.

The service uses a non-root account, a read-only image filesystem, temporary storage at `/tmp`, writable data and Mathlib mounts and an init process. The image's internal listener accepts bridge traffic. Keep the Compose mapping on IPv4 loopback. The app has no authentication or isolation for guest code. Lean code can access the mounted data and use the network. Do not expose it to a LAN, tunnel or public host. See Docker's [port publishing guidance](https://docs.docker.com/engine/network/port-publishing/) and [Compose startup reference](https://docs.docker.com/reference/cli/docker/compose/up/).
