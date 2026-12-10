# Test report (development checkpoint)

Date: 10 December 2026

## Executed checks

| Check | Result | Notes |
|---|---|---|
| Domain-rule smoke checks using the globally available TypeScript compiler and Node.js `node:assert/strict` | PASS — 15 assertions | Ticket quantity, inventory bounds, event start-time boundary, price validation, booking total, and cancellation eligibility |
| Jest unit and PostgreSQL API integration suite | NOT RUN | npm dependencies could not be downloaded in the current build environment; run `npm install` and `npm test` locally |
| Backend TypeScript build | NOT VERIFIED | Requires installed npm dependencies and generated Prisma Client |
| Frontend production build | NOT VERIFIED | Requires installed npm dependencies |
| PostgreSQL migration and end-to-end flows | NOT VERIFIED | Requires a running PostgreSQL instance and installed dependencies |

## Important

This is an honest interim report, not the final assessment test report. Before submission, run the full commands from the repository root:

```bash
npm install
npm run db:generate
npm run db:deploy
# Also apply migrations to DATABASE_URL_TEST before running integration tests
npm test
npm run build:backend
npm run build:frontend
```

Replace this checkpoint with the actual final command output and test totals. Do not claim that tests or builds passed unless the commands completed successfully.
