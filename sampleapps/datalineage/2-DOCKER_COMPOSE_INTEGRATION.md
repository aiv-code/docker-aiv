# Add the Data Lineage app to `docker-aiv/docker-compose.yml`

> Document 2 of 2 for the Data Lineage sample app (`sampleapps/datalineage`).
> Document 1 (`1-AWS_CREDENTIALS_SETUP.md`) explains how to create AWS credentials.
> Do that first.

**The main `docker-compose.yml` has NOT been modified.** This guide shows what to
add by hand if you want the Data Lineage app to start together with AIV. If you do
nothing, AIV behaves exactly as before.

All YAML below was checked with `docker compose config` against this repo's real
`.env` (it parses, every path resolves, and no ports collide with AIV).

---

## 1. What you are adding

The app is **three containers**, not one. All three are needed:

| New service | What it is | Port (host) |
|---|---|---|
| `lineage-dynamodb` | DynamoDB Local: stores the lineage graph on your machine (normal mode only) | 8001 |
| `lineage-api` | FastAPI backend: reads Glue, Athena and CloudTrail from AWS | 8000 |
| `lineage-frontend` | Next.js web UI | 3000 |

The UI (`3000`) calls the API (`8000`) from the browser, so **both ports must be
reachable from the browser**. Deploying only one of them does not work.

Your existing AIV ports are 8080 (AIV), 8087 (auth), 8088 (pgAdmin) and 8002
(AIV AI), so there is no clash. If you have changed them in `.env`, check that none
of them is 3000, 8000 or 8001.

The service names are prefixed with `lineage-` so they cannot collide with your
existing `db`, `aiv`, `universalauth` and so on.

---

## 2. Before you start

1. Finish document 1 so that this file exists with your real keys:

   ```
   sampleapps/datalineage/aws-data-lineage-platform/.env
   ```

   Create it with:

   ```powershell
   cd sampleapps\datalineage\aws-data-lineage-platform
   Copy-Item .env.example .env
   notepad .env
   ```

   It is git-ignored, so your keys will not be committed. Note that the main repo
   has no root `.gitignore`; the one in `sampleapps/datalineage/` is what protects it.

2. Docker Compose v2.24 or newer (`docker compose version`). The `required: false`
   setting below needs it.

3. The Docker host can reach AWS (internet access).

---

## 3. Paste the services into `docker-compose.yml`

Open `docker-aiv/docker-compose.yml`. Paste the block for your mode **at the end of
the `services:` section** (same 2-space indentation as `aiv-ai:`). Do not add a second
`services:` line.

Paths start with `./sampleapps/datalineage/...` because they are relative to the
folder holding `docker-compose.yml`. The folder `frontend 2` has a space, so its
paths are quoted. Keep the quotes.

### 3.1 Normal mode: lineage stored locally in DynamoDB Local

```yaml
  # ---- Data Lineage sample app (sampleapps/datalineage) ----
  lineage-dynamodb:
    image: amazon/dynamodb-local:latest
    container_name: lineage-dynamodb
    restart: unless-stopped
    ports:
      - "8001:8000"
    working_dir: /home/dynamodblocal
    volumes:
      - ./sampleapps/datalineage/aws-data-lineage-platform/dynamodb-data:/home/dynamodblocal/data
    command: ["-jar", "DynamoDBLocal.jar", "-dbPath", "./data", "-sharedDb"]

  lineage-api:
    container_name: lineage-api
    build:
      context: ./sampleapps/datalineage/aws-data-lineage-platform/backend
      dockerfile: Dockerfile.dev
    restart: unless-stopped
    ports:
      - "8000:8000"
    volumes:
      - ./sampleapps/datalineage/aws-data-lineage-platform/backend:/app
    environment:
      - LINEAGE_TABLE=lineage-metadata
      - AWS_ENDPOINT_URL_DYNAMODB=http://lineage-dynamodb:8000
      - CORS_ORIGINS=http://${HOST_IP}:3000,http://localhost:3000,http://127.0.0.1:3000
    env_file:
      - path: ./sampleapps/datalineage/aws-data-lineage-platform/.env
        required: false
    depends_on:
      - lineage-dynamodb

  lineage-frontend:
    container_name: lineage-frontend
    build:
      context: "./sampleapps/datalineage/frontend 2"
      dockerfile: Dockerfile
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - "./sampleapps/datalineage/frontend 2:/app"
      - /app/node_modules
      - /app/.next
    environment:
      - NEXT_PUBLIC_API_BASE_URL=http://${HOST_IP}:8000
      - WATCHPACK_POLLING=true
    depends_on:
      - lineage-api
```

### 3.2 Cloud mode: lineage stored in real AWS DynamoDB

Use this instead of 3.1 (not in addition). It has no `lineage-dynamodb`. You must first
create the DynamoDB table and grant the extra permissions (document 1, Step 5), and
`LINEAGE_TABLE` in the app's `.env` must match the table name.

```yaml
  # ---- Data Lineage sample app (sampleapps/datalineage), cloud mode ----
  lineage-api:
    container_name: lineage-api
    build:
      context: ./sampleapps/datalineage/aws-data-lineage-platform/backend
      dockerfile: Dockerfile.dev
    restart: unless-stopped
    ports:
      - "8000:8000"
    environment:
      - CORS_ORIGINS=http://${HOST_IP}:3000,http://localhost:3000,http://127.0.0.1:3000
    env_file:
      - path: ./sampleapps/datalineage/aws-data-lineage-platform/.env
        required: false

  lineage-frontend:
    container_name: lineage-frontend
    build:
      context: "./sampleapps/datalineage/frontend 2"
      dockerfile: Dockerfile
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - "./sampleapps/datalineage/frontend 2:/app"
      - /app/node_modules
      - /app/.next
    environment:
      - NEXT_PUBLIC_API_BASE_URL=http://${HOST_IP}:8000
      - WATCHPACK_POLLING=true
    depends_on:
      - lineage-api
```

### Why the block looks like this

| Change | Reason |
|---|---|
| Service names `lineage-*` | Avoids name clashes with AIV services |
| `AWS_ENDPOINT_URL_DYNAMODB=http://lineage-dynamodb:8000` | The DynamoDB service was renamed, so the API must point to the new name |
| Paths start with `./sampleapps/datalineage/...` | Paths are relative to `docker-compose.yml`, not to the app folder |
| `env_file` with `required: false` | Without it, a missing `.env` makes `docker compose up` fail for the **whole** AIV stack |
| `NEXT_PUBLIC_API_BASE_URL=http://${HOST_IP}:8000` | Uses the `HOST_IP` already in your `.env`. With `HOST_IP=localhost` it is `http://localhost:8000`. On a LAN deployment it is your server IP, so other machines can reach the API |
| `CORS_ORIGINS=...${HOST_IP}:3000...` | The API only allows listed UI origins. This adds your `HOST_IP` one |
| `restart: unless-stopped` | Keeps the app up after a reboot without restarting a container you stopped on purpose |

---

## 4. Start and verify

From the `docker-aiv` folder:

```powershell
docker compose up -d --build lineage-dynamodb lineage-api lineage-frontend
```

(Cloud mode: leave out `lineage-dynamodb`.)

Starting only the three new services leaves your running AIV containers alone. Then check:

```powershell
docker compose ps
Invoke-RestMethod http://localhost:8000/health        # status : ok
```

| What | URL |
|---|---|
| Lineage UI | http://localhost:3000/dashboard |
| Lineage API docs | http://localhost:8000/docs |

(Replace `localhost` with your `HOST_IP` if it is not `localhost`.)

In the UI, click **Sync Lineage** (or `POST http://localhost:8000/refresh-all`) to
pull your Glue/Athena data.

The first build takes a few minutes: it runs `npm install` and `pip install`. Data is
kept in `sampleapps/datalineage/aws-data-lineage-platform/dynamodb-data/` (normal mode).

---

## 5. Troubleshooting

| Symptom | Cause / Fix |
|---|---|
| `yaml: ... mapping values are not allowed` or `services must be a mapping` | The block was pasted with the wrong indentation, or a second `services:` was added. Run `docker compose config --quiet` to find the line |
| `lineage-api` keeps restarting, logs show `NoCredentialsError` or `UnrecognizedClientException` | `.env` is missing, still has placeholder values, or the keys are wrong. Fix it, then `docker compose up -d --force-recreate lineage-api` |
| `docker compose logs lineage-api` shows `DynamoDB endpoint never became reachable` | Credentials problem (above), or in cloud mode the table or permissions are missing |
| UI loads but shows no data or network errors | `NEXT_PUBLIC_API_BASE_URL` does not match how you open the site, or the browser origin is missing from `CORS_ORIGINS`. Open the site using the same host as `HOST_IP` |
| `port is already allocated` (3000, 8000 or 8001) | Another program is using that port. Stop it, or change the left side of the port mapping (e.g. `"3001:3000"`) and update `CORS_ORIGINS` / `NEXT_PUBLIC_API_BASE_URL` to match |
| `AccessDeniedException` | The IAM user is missing a permission (document 1, Step 2, and Step 5 for cloud mode) |
| Edits to app code are not showing | Source folders are bind-mounted and hot-reload. If `package.json` or `requirements.txt` changed, rebuild: `docker compose up -d --build lineage-api lineage-frontend` |

---

## 6. Remove it again

1. Delete the pasted `lineage-*` block from `docker-compose.yml`.
2. Stop and remove the containers:

   ```powershell
   docker compose rm -sf lineage-dynamodb lineage-api lineage-frontend
   ```

   (A removed service shows up as an orphan; `docker compose up -d --remove-orphans`
   also cleans it.)
3. Optional: delete `sampleapps/datalineage/` to remove the app completely.

---

## 7. Security notes

- The lineage API has **no authentication**, and anyone who can reach port 8000 can
  read your lineage metadata and trigger scans. Keep ports 3000, 8000 and 8001 on
  localhost or a trusted network. Do not expose them to the internet.
- Use the **read-only** IAM policy from document 1. Never give this app admin keys.
- Never commit `sampleapps/datalineage/aws-data-lineage-platform/.env`.
- The frontend pins Next.js 14.2.5, which has published security advisories.
  Upgrade it before exposing the UI beyond your own machine.
