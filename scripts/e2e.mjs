import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
// Never read POSTGRES_URL from the real application or write to a remote DB.
// Each run owns a randomly named schema and may only drop that schema.
const testURL = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://dashboard_test@127.0.0.1:5432/nextjs_dashboard_test');
assert.ok(['postgres:', 'postgresql:'].includes(testURL.protocol));
assert.equal(testURL.hostname, '127.0.0.1', 'Only a local test database is allowed');
assert.equal(testURL.pathname, '/nextjs_dashboard_test', 'Dedicated database required');
assert.equal(testURL.search, '', 'Connection options are set by the test');
const schema = 'e2e_' + randomBytes(12).toString('hex');
const scopedURL = new URL(testURL);
scopedURL.searchParams.set('options', '-c search_path=' + schema);
const admin = new pg.Client({ connectionString: testURL.href, connectionTimeoutMillis: 5000 });
const fixture = new pg.Client({ connectionString: scopedURL.href, connectionTimeoutMillis: 5000 });
let schemaCreated = false;
let fixtureConnected = false;
let adminConnected = false;
let browser;
let server;
const email = 'dashboard-e2e@example.test';
const password = randomBytes(24).toString('base64url');
const customerId = randomUUID();
const baselineCustomerId = randomUUID();
const visible = locator => locator.waitFor({ state: 'visible', timeout: 20000 });
const countNew = async () => Number((await fixture.query(
  'SELECT COUNT(*) FROM invoices WHERE customer_id = $1', [customerId]
)).rows[0].count);

try {
  await admin.connect();
  adminConnected = true;
  await admin.query('CREATE SCHEMA ' + schema);
  schemaCreated = true;
  await fixture.connect();
  fixtureConnected = true;
  assert.equal((await fixture.query('SELECT current_schema()')).rows[0].current_schema, schema);
  await fixture.query(`
    CREATE TABLE users (id UUID DEFAULT gen_random_uuid() PRIMARY KEY, name VARCHAR(255) NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL);
    CREATE TABLE customers (id UUID DEFAULT gen_random_uuid() PRIMARY KEY, name VARCHAR(255) NOT NULL, email VARCHAR(255) NOT NULL, image_url VARCHAR(255) NOT NULL);
    CREATE TABLE invoices (id UUID DEFAULT gen_random_uuid() PRIMARY KEY, customer_id UUID NOT NULL, amount INT NOT NULL, status VARCHAR(255) NOT NULL, date DATE NOT NULL);
    CREATE TABLE revenue (month VARCHAR(4) NOT NULL UNIQUE, revenue INT NOT NULL);
    INSERT INTO revenue VALUES ('Jan', 1000), ('Feb', 2000);
  `);
  const hash = await bcrypt.hash(password, 10);
  assert.ok(await bcrypt.compare(password, hash));
  assert.ok(!(await bcrypt.compare('incorrect-password', hash)));
  await fixture.query('INSERT INTO users(name,email,password) VALUES ($1,$2,$3)', ['CI User', email, hash]);
  await fixture.query('INSERT INTO customers(id,name,email,image_url) VALUES ($1,$2,$3,$4),($5,$6,$7,$8)', [
    customerId, 'E2E Customer', 'customer@example.test', '/customers/amy-burns.png',
    baselineCustomerId, 'Baseline Customer', 'baseline@example.test', '/customers/evil-rabbit.png',
  ]);
  await fixture.query('INSERT INTO invoices(customer_id,amount,status,date) VALUES ($1,1234,$2,$3)', [baselineCustomerId, 'paid', '2025-01-01']);

  // Reserve an available loopback port before starting the production bundle.
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const origin = 'http://localhost:' + port;
  const secret = randomBytes(48).toString('base64url');
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: root,
    env: { ...process.env, POSTGRES_URL: scopedURL.href, AUTH_SECRET: secret, NEXTAUTH_SECRET: secret,
      AUTH_URL: origin, NEXTAUTH_URL: origin, AUTH_TRUST_HOST: 'true', NEXT_TELEMETRY_DISABLED: '1' },
    stdio: 'inherit',
  });
  let response;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null || server.signalCode !== null) throw new Error('Next.js exited before startup');
    response = await fetch(origin + '/login').catch(() => null);
    if (response?.ok) break;
    await delay(250);
  }
  assert.equal(response?.status, 200);
  execFileSync(process.execPath, ['scripts/security-smoke.mjs'], {
    cwd: root, env: { ...process.env, SMOKE_BASE_URL: origin }, stdio: 'inherit',
  });

  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('incorrect-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await visible(page.getByText('Invalid credentials.', { exact: true }));
  assert.ok(new URL(page.url()).pathname.endsWith('/login'));

  // Login must use the actual stored bcrypt hash and reach real DB-backed pages.
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await visible(page.getByRole('heading', { name: 'Dashboard', exact: true }));
  await visible(page.getByRole('heading', { name: 'Recent Revenue' }));
  await page.getByRole('link', { name: 'Customers', exact: true }).click();
  await visible(page.getByRole('row').filter({ hasText: 'E2E Customer' }));
  await page.getByRole('link', { name: 'Invoices', exact: true }).click();
  await visible(page.getByRole('row').filter({ hasText: 'Baseline Customer' }));
  await page.getByRole('link', { name: 'Create Invoice' }).click();

  // Invalid values should never produce a database record.
  await page.getByLabel('Choose customer').selectOption(customerId);
  await page.getByLabel('Choose an amount').fill('-1');
  await page.getByRole('radio', { name: 'Pending' }).check();
  await page.getByRole('button', { name: 'Create Invoice' }).click();
  await visible(page.getByRole('alert').filter({ hasText: 'Failed to Create Invoice' }));
  assert.equal(await countNew(), 0);
  await page.getByLabel('Choose customer').selectOption(customerId);
  await page.getByLabel('Choose an amount').fill('19.99');
  await page.getByRole('radio', { name: 'Pending' }).check();
  await page.getByRole('button', { name: 'Create Invoice' }).click();
  const row = page.getByRole('row').filter({ hasText: 'E2E Customer' });
  await visible(row.getByText('$19.99', { exact: true }));
  const inserted = (await fixture.query('SELECT id,amount,status FROM invoices WHERE customer_id=$1', [customerId])).rows;
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].amount, 1999);
  assert.equal(inserted[0].status, 'pending');

  // Search uses a bound parameter; search, edit cents, change status and delete.
  await page.getByPlaceholder('Search invoices...').fill('E2E Customer');
  await visible(row);
  await page.getByRole('row').filter({ hasText: 'Baseline Customer' }).waitFor({ state: 'hidden' });
  await row.getByRole('link', { name: 'Edit invoice' }).click();
  await visible(page.getByRole('button', { name: 'Edit Invoice' }));
  assert.equal(await page.getByLabel('Choose an amount').inputValue(), '19.99');
  await page.getByLabel('Choose an amount').fill('12.29');
  await page.getByRole('radio', { name: 'Paid' }).check();
  await page.getByRole('button', { name: 'Edit Invoice' }).click();
  await visible(row.getByText('$12.29', { exact: true }));
  const updated = (await fixture.query('SELECT amount,status FROM invoices WHERE id=$1', [inserted[0].id])).rows[0];
  assert.deepEqual(updated, { amount: 1229, status: 'paid' });
  await row.getByRole('button', { name: 'Delete' }).click();
  await row.waitFor({ state: 'hidden', timeout: 20000 });
  assert.equal(await countNew(), 0);
  assert.equal(Number((await fixture.query('SELECT COUNT(*) FROM invoices')).rows[0].count), 1);

  await page.getByRole('button', { name: 'Sign Out' }).click();
  await visible(page.getByRole('heading', { name: 'Please log in to continue.' }));
  const denied = await page.request.get(origin + '/dashboard/invoices', { maxRedirects: 0 });
  assert.ok([302, 303, 307, 308].includes(denied.status()));
  assert.equal(new URL(denied.headers().location, origin).pathname, '/login');
  assert.deepEqual(errors, []);
  console.log('PASS: anonymous redirects, invalid and valid login, dashboard, customers, invoice validation, search, exact create/edit cents, delete and logout with real PostgreSQL.');
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit');
    server.kill('SIGTERM');
    const timer = setTimeout(() => server.kill('SIGKILL'), 5000);
    try { await stopped; } finally { clearTimeout(timer); }
  }
  if (fixtureConnected) await fixture.end();
  if (adminConnected) {
    try {
      if (schemaCreated) await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
    } finally { await admin.end(); }
  }
}
