# How to set AWS credentials for this project

> Document 1 of 2 for the Data Lineage sample app (`sampleapps/datalineage`).
> This file explains how to set up AWS access.
> Document 2 (`2-DOCKER_COMPOSE_INTEGRATION.md`) explains how to add this app to
> the main `docker-aiv/docker-compose.yml`.
>
> All paths below are relative to `sampleapps/datalineage/`.

## What this project needs from AWS

The app reads **real** metadata from your AWS account (Glue tables, Athena queries,
CloudTrail events) and stores lineage in DynamoDB.

- **Normal mode** (`docker-compose.yml`): lineage is stored in a **local** DynamoDB
  container on your laptop. You only need read-only Glue + Athena + CloudTrail access.
- **Cloud mode**: lineage is stored in **real AWS DynamoDB**.
  You also need DynamoDB permissions (see Step 5).

Your credentials go in **one file only**:

```
sampleapps/datalineage/aws-data-lineage-platform/.env
```

That file is git-ignored. Never commit it, never share it, never paste real keys
into any other file.

---

## Step 1 — Create an IAM user (AWS Console, browser)

1. Go to https://console.aws.amazon.com and sign in.
2. Search **IAM** at the top → open **IAM**.
3. Left menu → **Users** → **Create user**.
4. Name it e.g. `lineage-app-local`. Do **not** enable console access
   (this user is for programmatic / app access only). → **Next**.

## Step 2 — Attach the read-only policy

On the permissions step: **Attach policies directly** → **Create policy** → **JSON** tab → paste this exact policy → **Next**:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "GlueReadOnly",
      "Effect": "Allow",
      "Action": [
        "glue:GetTable",
        "glue:GetTables",
        "glue:GetDatabase",
        "glue:GetDatabases"
      ],
      "Resource": "*"
    },
    {
      "Sid": "AthenaReadOnly",
      "Effect": "Allow",
      "Action": [
        "athena:GetQueryExecution",
        "athena:ListQueryExecutions"
      ],
      "Resource": "*"
    },
    {
      "Sid": "CloudTrailAttributionReadOnly",
      "Effect": "Allow",
      "Action": [
        "cloudtrail:LookupEvents"
      ],
      "Resource": "*"
    }
  ]
}
```

Name it `lineage-glue-athena-readonly` → **Create policy** → back on the user
creation screen refresh the list and attach it → **Next** → **Create user**.

## Step 3 — Create an access key (the important part)

1. Open the user you just created → **Security credentials** tab.
2. **Access keys** → **Create access key**.
3. Use case: **Local code** (or "Application running outside AWS") → **Next** → **Create access key**.

> ⚠️ AWS shows the **Secret Access Key only once**. Copy **both** values right now
> into a password manager. If you lose the secret, you must create a new key.

You will have:
- `AWS_ACCESS_KEY_ID` — e.g. `AKIA...`
- `AWS_SECRET_ACCESS_KEY` — a long random string

## Step 4 — Put the keys into `.env`

In PowerShell, from `sampleapps/datalineage/aws-data-lineage-platform`:

```powershell
Copy-Item .env.example .env
notepad .env
```

Fill in **real** values (no quotes, no spaces around `=`):

```env
AWS_ACCESS_KEY_ID=AKIAyour-real-key-id-here
AWS_SECRET_ACCESS_KEY=your-real-secret-key-here
AWS_DEFAULT_REGION=us-east-1
LINEAGE_TABLE=lineage-metadata
```

| Variable | Required | Notes |
|---|---|---|
| `AWS_ACCESS_KEY_ID` | Yes | From Step 3 |
| `AWS_SECRET_ACCESS_KEY` | Yes | From Step 3 |
| `AWS_DEFAULT_REGION` | Yes | Region where your Glue catalog / Athena workgroup lives. Check the region dropdown (top-right) in AWS Console matches |
| `AWS_SESSION_TOKEN` | Only for temporary credentials | Not in `.env.example`. If your keys are temporary (SSO / session), add this line with the token |
| `LINEAGE_TABLE` | Cloud mode only | DynamoDB table name. Normal mode ignores it (always uses local `lineage-metadata`) |

Save the file. Verify it is **not** tracked by git (it is in `.gitignore`):

```powershell
git status --ignored -- sampleapps/datalineage/aws-data-lineage-platform/.env
# should be listed under "Ignored files", never under "Untracked files"
```

## Step 5 — Cloud mode ONLY: real DynamoDB table + permissions

Skip this step entirely if you use normal mode (local DynamoDB).

For cloud mode you need:

1. **Create the table** in AWS Console → DynamoDB → Create table:
   - Name: `lineage-metadata` (must match `LINEAGE_TABLE` in `.env`)
   - Partition key: `PK` (String), Sort key: `SK` (String)
   - Add a Global Secondary Index named `GSI1`: partition `GSI1PK`, sort `GSI1SK`, projection **ALL**
   - Billing mode: on-demand
2. **Add these permissions** to the same IAM user (edit the policy, add a statement):
   `dynamodb:DescribeTable`, `dynamodb:GetItem`, `dynamodb:PutItem`, `dynamodb:DeleteItem`,
   `dynamodb:Query`, `dynamodb:Scan` on the table + its indexes, and
   `dynamodb:ListTables` on `*`. Add `dynamodb:CreateTable` if you want the startup
   script (`scripts/ensure_table.py`) to create the table for you.

## Step 6 — Start and verify

Start the app by following `2-DOCKER_COMPOSE_INTEGRATION.md`: it adds the services to
the main `docker-aiv/docker-compose.yml`, and everything is started from the
`docker-aiv` folder:

```powershell
cd "<path-to>\docker-aiv"
docker compose up -d --build lineage-dynamodb lineage-api lineage-frontend
```

Cloud mode: paste the cloud-mode block from document 2 instead (leave out
`lineage-dynamodb`).

In another PowerShell window:

```powershell
Invoke-RestMethod -Uri http://localhost:8000/health
# Expected: status : ok
```

Then open `http://localhost:3000/dashboard` and click **Sync Lineage**
(or `POST http://localhost:8000/refresh-all`).

Quick smoke test that your keys work against Glue (replace with your real database name):

```powershell
Invoke-RestMethod -Uri http://localhost:8000/scan -Method Post -ContentType "application/json" -Body '{"database":"your_glue_database"}'
```

## Troubleshooting

| Symptom | Cause / Fix |
|---|---|
| `UnrecognizedClientException` | `.env` still has placeholder values, or keys are wrong/expired. Re-copy from Step 3, then `docker compose up -d --force-recreate lineage-api` |
| `AccessDeniedException` | IAM user is missing a permission. Re-check Step 2 (and Step 5 for cloud mode). Policy changes can take ~1 minute to propagate |
| `tables_synced: 0` | Glue database name typo, or `AWS_DEFAULT_REGION` is wrong. Check the name in Glue Console → Databases |
| `ResourceNotFoundException` (DynamoDB) | Cloud mode: table name in `.env` doesn't match the console table, or GSI1 isn't `ACTIVE` yet. Wait and retry |
| API container exits immediately | Check `docker compose logs lineage-api` — usually invalid keys (first row) |

## Security rules

1. **Never commit `.env`.** It contains your real secret. It is git-ignored — keep it that way.
2. **Never paste real keys** into code, docs, screenshots, or chat logs.
3. If a secret is ever leaked, **delete that access key** in IAM → Security credentials → Delete, and create a new one (Step 3).
4. Prefer short-lived / scoped credentials where possible. This policy is already read-only — do not upgrade it to admin.

