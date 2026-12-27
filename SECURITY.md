# Security review

The dashboard is a training application. Passing the integration and dependency checks is not a production security certification.

## Automated checks

CI installs from the locked npm dependency tree, fails on audit findings of any severity, typechecks, lints and builds; Chromium then exercises the production build against a disposable PostgreSQL schema using generated credentials. No real database, secrets, external browser requests or deployments are required.

## Data and authentication

- SQL values are bound parameters, never interpolated as SQL source. A bounded pool uses the existing `POSTGRES_URL` and the native PostgreSQL TCP protocol.
- Authentication verifies bcrypt hashes and returns only the public user fields. Invoice mutations require a session and validate UUIDs, status and monetary amounts on the server. Amounts are stored as integer cents; unknown customers and missing invoices are rejected.
- Remote PostgreSQL connections enforce verification of TLS certificates and hostnames; verify the provider's pooled connection string, restricted DB privileges and actual hosting environment before rollout.
- The tutorial's existing authorization model gives authenticated users shared access to the invoice dashboard. It is not tenant isolation or a role-based permission system. Do not use it for unrelated organizations or confidential customer data without a specific access-control design.
- Production deployment also requires login rate limiting, account management/recovery, secure secret management, backups, monitoring, and staging validation. Auth.js is still on its v5 beta line and ESLint 8 is deprecated; these need separate compatibility upgrades.
- The historical demo seed is explicitly restricted to local development. The test does not use that seed or the documented demo credentials.

Report suspected security problems privately to the maintainer. Do not include actual credentials or customer details in issues or logs.
