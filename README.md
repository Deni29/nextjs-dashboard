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
