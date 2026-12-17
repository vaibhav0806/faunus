# Hosting Faunus

The local scanner needs only Node.js, npm and Chromium. This guide covers the separate hosted stack on `era`. The [Compose definition](../deploy/compose.yaml) assumes a Linux Docker host, an existing PostgreSQL 17 server and a TLS reverse proxy. It publishes no host ports.

## How a request travels

- The edge serves the static [landing page](../faunus/) and proxies `/sign-in`, `/workspace`, `/_next` and `/api` to Next.js. The public host is `faunus.0xvaibhav.com`. Set the external proxy to forward to `faunus:80` on the ingress network, overwrite client-supplied forwarding headers and avoid logging OAuth callback queries.
- Better Auth checks the database session. The Next.js API signs the method, path, user ID, timestamp and request digest for the private Go API. The Go service resolves the user's workspace from PostgreSQL. No workspace ID from a browser is trusted.
- The Go API serves private files and admits jobs. The TypeScript worker runs the same mapping engine as the CLI. A separate browser process starts for each turn in a sandboxed, unprivileged container without the database, identity keys or evidence volume.
- The browser network has no internet route. A forward proxy resolves and checks public IPv4 addresses before dialing, including the VPS address exclusions. Set the exclusions again after an IP change. Only default HTTP and HTTPS ports are supported.
- The worker can contact Ollama on an internal network. One browser and one inference can run concurrently. Browser jobs queue in order. A workspace can have one active or waiting job. A busy inference service asks the user to retry. Set `FAUNUS_MODEL=off` on the worker to disable suggestions.

## Provision once

Create a dedicated login with no superuser, role creation or database creation privileges. Give it access to a separate database named `faunus` and usage and creation rights on its own schema. Restrict public access. Use TLS verification for the database hostname. The deployment uses Docker networks `database` and `tech-digest-net`. Change those external names in Compose when self-hosting elsewhere.

Set `FAUNUS_ROOT` to an absolute directory outside the checkout, such as `/home/era/apps/faunus`. Use permissions 0700 on `private/` and `evidence/`. The API and worker write evidence as UID 1001. Make each environment file under `private/` readable only by the deployment user. Generate independent random values of at least 32 bytes for service keys and the auth secret.

| File | Keys |
| --- | --- |
| `db.env` | `DATABASE_URL` with `sslmode=verify-full` |
| `web.env` | `BETTER_AUTH_SECRET`, `FAUNUS_API_KEY` |
| `oauth.env` | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |
| `api.env` | The same `FAUNUS_API_KEY` as the web process |
| `worker.env` | `FAUNUS_WORKER_KEY` |
| `browser.env` | `FAUNUS_BROWSER_KEY` |
| `network.env` | `FAUNUS_DENY_IPS` with comma-separated public addresses of the host |

Register the GitHub OAuth application with callback `https://faunus.0xvaibhav.com/api/auth/callback/github`. The app requests `read:user` and `user:email`. It discards the provider tokens when creating the account. Update the public origin in Compose, the proxy configuration and OAuth registration together when changing domains.

The Chromium sandbox needs the Playwright seccomp profile plus permission to chroot inside the sandbox's user namespace. Keep all container capabilities dropped. Verify the upstream profile before applying the single rule change.

```sh
python3 - <<'PY'
import hashlib, json, os, pathlib, urllib.request
url = 'https://raw.githubusercontent.com/microsoft/playwright/v1.66.0/utils/docker/seccomp_profile.json'
data = urllib.request.urlopen(url, timeout=20).read()
assert hashlib.sha256(data).hexdigest() == 'cc3e61cabda6bbc1e53e54d27ba4d55a9d3be829b6dd1a596f4a7b31b1cc7849'
profile = json.loads(data)
rule = next(r for r in profile['syscalls'] if r['names'] == ['chroot'])
assert rule['includes'] == {'caps': ['CAP_SYS_CHROOT']}
rule['includes'] = {}
(pathlib.Path(os.environ['FAUNUS_ROOT']) / 'private/seccomp.json').write_text(json.dumps(profile))
PY
```

Populate the private Ollama volume once from a temporary container with outbound connectivity. The long-running service uses only its internal network.

```sh
docker volume create faunus_ollama
image=$(docker compose -f deploy/compose.yaml config --images | grep '^ollama/ollama@')
docker run --rm -d --name faunus-model-setup -v faunus_ollama:/root/.ollama "$image"
docker exec faunus-model-setup ollama pull qwen2.5:1.5b
docker stop faunus-model-setup
```

## Release

From the release checkout, export `FAUNUS_ROOT` and keep the previous release available. Build the landing page before mounting it. The Docker build compiles Next.js separately.

```sh
npm ci
npm run build:site
docker compose -f deploy/compose.yaml config -q
docker compose -f deploy/compose.yaml build api web worker browser
docker compose -f deploy/compose.yaml run --rm --no-deps web node site/migrate.ts
docker compose -f deploy/compose.yaml up -d --no-build
docker compose -f deploy/compose.yaml ps
```

The identity migration rejects unsafe schema changes. The Go API creates the workspace and run tables at startup. On `era`, the top-level Compose file includes `current/deploy/compose.yaml`. Keep `current` pointing at the chosen release and recreate the edge after changing its bind mounts. Keep keys outside both the release and the build context.

Check that the landing page and sign-in load, a guest opening the workspace reaches sign-in, anonymous map and image requests return 401, and the former public example files return 404. Verify sign-in with an authorized test identity and run a small scan of a permitted site. Check the saved screenshot, replay a path, refresh, compare and sign out. Run `npm run test:hosted` against the built site for isolated two-account checks without real GitHub credentials.

## Operations and recovery

Back up PostgreSQL **and** the evidence directory together. The database holds accounts, sessions, ownership and a run index with state references. Each workspace directory holds its maps and JPEGs. A completed write replaces `map.json` atomically. Opening the library reconciles the index with the saved files, including checkpoints. Never serve the evidence directory as static files.

Run a single worker for this browser and evidence volume. The worker writes a private `active.json` in the workspace before accepting a hosted full scan. It identifies the job, the initial request or map, any retry deadline and manual pause or stop requests. Only workspaces with this record rejoin the queue on startup. The saved map contains the progress. Remove active records from an offline backup before restoring it if you do not intend to restart those scans.

A full scan hands off the browser after a minute when another workspace is waiting, at the next safe step. Otherwise it renews the browser after a 15-minute pass or the per-pass attempt limit. The worker validates saved views before continuing. Site cooldowns apply across workspaces for the same origin. Browser startup failures, low server disk space and site rate limits release the browser and allow up to three automatic retries. A full workspace needs the owner to free space.

Admission checks reserve space for a scan and check the 100-run and 512 MiB per-workspace budgets. Imports are capped at 32 MiB. New writes need at least 4 GiB of free space beyond the requested reservation. Monitor disk usage separately because scan sizes vary. The [guide](guide.md#try-the-web-workspace) lists scan limits and what stays local.

Before upgrades, let interactive jobs finish. An active hosted full scan can recover from a worker restart. Pause it first when rolling back to a version without background support. Keep the last working image and static build together. To roll back, restore the prior release and recreate its services. Use the matching backup if a schema change is incompatible. The previous static deployment on `era` can be restored separately via `docker compose -f compose.static.yaml up -d --no-deps faunus`. This takes the private workspace offline while leaving evidence and PostgreSQL intact.
