# Mainrely

Mainrely is a GitHub App that helps teams identify repository components with concentrated maintainer knowledge. It syncs recent repository history, detects editable components, and presents explainable maintainer-risk signals.

## What it does

- Connects GitHub repositories to a signed-in Mainrely account.
- Syncs repository metadata and up to 500 commits from the last 12 months, including changed file paths and line counts.
- Groups changed files into components that users can rename, reorganize, exclude, or create.
- Calculates versioned risk levels with contributor activity, contribution share, and plain-language reasons.

Mainrely analyzes commit metadata and changed-file information; it does not store source-file contents. Repository access is read-only.

## Stack

- **Backend:** Node.js, TypeScript, Express, Zod, Prisma, PostgreSQL, Octokit, Better Auth, pino
- **Frontend:** React, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query
- **Tests:** Vitest

## Requirements

- Node.js and npm
- Docker Desktop with Docker Compose, or a PostgreSQL database
- A GitHub App configured with read-only repository contents access

## Local development

From the repository root, install dependencies and start PostgreSQL:

```powershell
npm install
docker compose up -d postgres
```

Create the backend environment file:

```powershell
Copy-Item backend\.env.example backend\.env
```

Fill in the required values in `backend\.env`:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL. For the included Compose database: `postgresql://mainrely:mainrely@localhost:5432/mainrely` |
| `BETTER_AUTH_SECRET` | Private authentication secret, at least 32 characters |
| `GITHUB_APP_ID` | App ID from the GitHub App settings |
| `GITHUB_APP_SLUG` | GitHub App URL slug |
| `GITHUB_APP_PRIVATE_KEY` | Full PEM private key; literal `\n` separators are supported |
| `GITHUB_APP_WEBHOOK_SECRET` | Webhook secret configured for the GitHub App |

`BETTER_AUTH_URL` and `FRONTEND_URL` default to `http://localhost:3000` and `http://localhost:5173`.

Apply database migrations:

```powershell
npm run db:migrate --workspace backend
```

Run the backend and frontend in separate terminals:

```powershell
npm run dev:backend
```

```powershell
npm run dev:frontend
```

Open [http://localhost:5173](http://localhost:5173), create an account, and use **Install GitHub App** from the dashboard. Select the repository to connect, then start a sync to view its components and risk analysis.

## GitHub App configuration

Configure the GitHub App with:

- **Repository permissions:** Contents — Read-only; metadata is read-only.
- **Webhook events:** `installation` and `installation_repositories`.
- **Setup URL:** the backend `/api/github/setup` endpoint.
- **Webhook URL:** the backend `/webhooks/github` endpoint.

For GitHub to deliver webhooks during local development, expose the backend through a public HTTPS tunnel and use that URL for the webhook endpoint. Keep the private key and webhook secret out of source control; `backend\.env` is ignored by Git.

## Useful commands

```powershell
npm test
npm run build
npm run lint
```

The backend health check is available at [http://localhost:3000/api/health](http://localhost:3000/api/health).

## Project layout

```text
backend/   Express API, Prisma schema/migrations, and tests
frontend/  React application
docker-compose.yml
```
