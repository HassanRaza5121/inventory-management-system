# Web

The Next.js App Router web shell checks API readiness on the server for each page request. Override the local API origin with `INVENTORY_API_ORIGIN` in an ignored environment file. The browser receives the connection state without needing the internal API URL or database configuration.

Run `npm run dev -w frontend` for the development server. Run `npm run build -w frontend` and `npm run start -w frontend` to use a production build locally. See the [root setup guide](../README.md) for the API and database.
