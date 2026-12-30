# Fitness Tracker

A phone-first fitness and diet app that adjusts workouts and meals to what you log. In development: accounts, the installable app shell, onboarding and personalised 12-week training plans work. Logging workouts and food is next.

## Set up
Needs Node.js 22 or newer and PostgreSQL 18 programs installed.

```
npm install
npm run db:setup     # private local database in .data with tables and exercises, and a .env with fresh secrets
npm run dev          # http://localhost:3000
```

## Use it on a phone
Run `npm run phone`, then open `http://<this computer's address>:3000` with the phone on the same Wi-Fi. Allow Node.js through the Windows firewall on private networks if asked. This connection is not encrypted, so use it only on a network you trust. Installing it as an app with offline support needs HTTPS.

## Checks
| Command | What it does |
| --- | --- |
| `npm run check` | Types, lint and unit tests |
| `npm run build && npm run e2e` | Full tests at phone sizes in Chromium and WebKit, on a separate test database |
| `npm run scan` | Looks for secrets and private files before a push |

`npm run db:seed` reloads the exercise library after `prisma/data` changes. `npm run db:stop` stops the local database.

See [ARCHITECTURE.md](ARCHITECTURE.md), [DESIGN.md](DESIGN.md) and [CREDITS.md](CREDITS.md).
