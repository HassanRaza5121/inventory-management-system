# Run Office Inventory on Windows

Use Windows 11 or a Windows 10 build that supports WSL 2. Run the project commands inside Ubuntu. Open the app from your regular Windows browser.

## Install the tools

1. Open **PowerShell as Administrator** and run `wsl --install -d Ubuntu`. Restart if prompted, then open **Ubuntu** from Start and follow its first-run prompts. Confirm Ubuntu shows version 2 with `wsl --list --verbose` in PowerShell.
2. Install and start Docker Desktop for Windows. In **Settings → Resources → WSL Integration**, enable Ubuntu. Verify `docker compose version` in Ubuntu. [Docker Desktop WSL guide](https://docs.docker.com/desktop/features/wsl/)
3. In Ubuntu, install Git and OpenSSL with `sudo apt update && sudo apt install git openssl`. Install Node.js 24 using a version manager such as nvm, then run `nvm install 24` and `nvm use 24`. Check `node -v` and `npm -v`. The project expects Node.js 24 and npm 11. [Node.js installation guide](https://nodejs.org/en/download)

## Run the guided demonstration

For synthetic data and two simultaneous role sign-ins, use `bash deploy/windows-inventory-demo.sh` from your updated WSL checkout. See the [two-tab walkthrough](DEMO_SIGN_IN.md#work-in-two-chrome-tabs-on-windows).

## First run

Keep the checkout inside Ubuntu, for example under `~/projects`. From Ubuntu:

```bash
mkdir -p ~/projects
cd ~/projects
git clone https://github.com/HassanRaza5121/inventory-management-system.git
cd inventory-management-system
npm ci
cp deploy/.env.example deploy/.env
cp backend/.env.example backend/.env
```

Edit `deploy/.env` and `backend/.env` with `nano` or VS Code through its WSL extension. Set a new local-only `POSTGRES_PASSWORD` in `deploy/.env`. In `backend/.env`, set `DATABASE_URL` to a connection URL that starts with `postgresql://` followed by `inventory:<password>@127.0.0.1:5432/inventory?schema=public`. Replace `<password>` with the same password. Use a URL-safe password or percent-encode it for the URL.

```bash
docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait
npm run db:generate
npm run db:migrate -w backend
npm run build -w backend
npm run start -w backend
```

Leave the API running. In a second Ubuntu terminal:

```bash
cd ~/projects/inventory-management-system
npm run dev -w frontend
```

Open [localhost:3000](http://localhost:3000) in Windows. The workspace should report that the API and database are connected. A fresh database has no staff accounts. See the [authentication guide](AUTHENTICATION.md) for local emergency administration or Entra sign-in. Emergency administration grants account administration. Regular stock and purchasing operations require a staff identity with the corresponding role.

## Stop or update

Use Ctrl+C in both Ubuntu terminals to stop the web app and API. To stop PostgreSQL and keep all data, run:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yml stop
```

To update a checkout on `main`, stop the application, run `git pull --ff-only`, `npm ci`, start PostgreSQL, then regenerate Prisma, apply pending migrations and rebuild the backend before restarting. Keep both ignored environment files and the existing database password. If PostgreSQL port 5432 is in use, change `POSTGRES_PORT` and the port in `DATABASE_URL` together.

If `docker` is unavailable in Ubuntu, start Docker Desktop and check WSL integration. If the web page opens but shows the API is unavailable, check `curl http://127.0.0.1:3001/api/health/ready` from Ubuntu and make sure migrations completed.
