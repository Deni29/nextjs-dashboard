import assert from 'node:assert/strict';

const base = process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3000';
const publicPaths = ['/', '/login'];
const protectedPaths = [
  '/dashboard',
  '/dashboard/customers',
  '/dashboard/invoices',
  '/dashboard/invoices/create',
  '/dashboard/invoices/test/edit',
];

for (const path of publicPaths) {
  const response = await fetch(new URL(path, base), { redirect: 'manual' });
  assert.equal(response.status, 200, path);
  if (path === '/login') {
    assert.match(await response.text(), /Please log in to continue/);
  }
}

for (const path of protectedPaths) {
  const response = await fetch(new URL(path, base), { redirect: 'manual' });
  assert.ok([302, 303, 307, 308].includes(response.status), path);
  const destination = new URL(response.headers.get('location'), base);
  assert.equal(destination.pathname, '/login', path);
}

console.log('Security smoke test passed: public pages respond and protected routes redirect without a session.');
