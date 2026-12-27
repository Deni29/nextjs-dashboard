## Next.js App Router Course - Final

This is the final template for the Next.js App Router Course. It contains the final code for the dashboard application.

For more information, see the [course curriculum](https://nextjs.org/learn) on the Next.js Website.

### Development and security checks

Use Node.js 22.13 or newer (`nvm use`). Install and validate the locked dependencies:

```sh
npm ci
npm audit
npm run typecheck
npm run lint
npm run build
```

Set `AUTH_SECRET` and `POSTGRES_URL` in your local environment for authenticated database-backed flows. Never commit these values. To verify public pages and unauthenticated redirects against a running application, run `npm run test:security` (optionally set `SMOKE_BASE_URL` to its local URL). This does not modify the database or test authenticated CRUD.

### PostgreSQL and continuous integration

The application uses `pg` (node-postgres), replacing the deprecated Vercel Postgres client. It retains `POSTGRES_URL`, tagged parameterized queries, and the existing schema. Use a TCP PostgreSQL connection string; for a hosted database use a provider-supplied pooled connection string with TLS certificate verification (for example `sslmode=verify-full`). The client enforces `sslmode=verify-full` for remote databases and rejects insecure SSL options. Never disable certificate verification. Use a restricted database role and confirm the connection string and configuration in staging before deployment.

The GitHub Actions workflow runs clean installation, npm audit (including development dependencies), dependency tree validation, TypeScript, ESLint, TLS configuration tests, production build and Chromium integration tests with an isolated PostgreSQL 17 service. It does not deploy, use repository secrets or connect to production.

To repeat the browser integration tests locally, provision a **disposable** PostgreSQL database named `nextjs_dashboard_test` listening on 127.0.0.1. Use a test-only database role with permission to create and drop schemas. The test generates its own schema, random credentials and Auth.js secret, starts a loopback Next.js server, checks the real application and removes only the schema it created. It never uses the application's configured `POSTGRES_URL`.

```sh
npm ci
npm run build
npx playwright install chromium
TEST_DATABASE_URL='postgresql://dashboard_test:<test-password>@127.0.0.1:5432/nextjs_dashboard_test' npm run test:e2e
```

The test verifies anonymous redirects, invalid and valid login, dashboard and customer data, invoice validation, search, creation/editing with exact cents, deletion and logout. To use an existing Chromium binary, set `CHROMIUM_PATH`.

The existing tutorial seed creates a publicly documented demo user. It is now deliberately restricted to a local database called `nextjs_dashboard_demo`; explicitly set `ALLOW_DEMO_SEED=true` to run it during local development. Do not copy demo accounts or data into a production database. See [SECURITY.md](SECURITY.md) for deployment blockers and review scope.
