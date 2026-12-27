const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeConnectionString } = require('../app/lib/db');

test('remote PostgreSQL always verifies certificates and hostname', () => {
  for (const suffix of ['', '?sslmode=require', '?sslmode=verify-ca', '?sslmode=verify-full']) {
    const normalized = new URL(normalizeConnectionString('postgresql://u:p@db.example.test/db' + suffix));
    assert.equal(normalized.searchParams.get('sslmode'), 'verify-full');
    assert.equal(normalized.hostname, 'db.example.test');
  }
});
test('insecure options, non-TCP URLs and host overrides fail closed', () => {
  for (const url of [
    'postgresql://u:p@db.example.test/db?sslmode=disable',
    'postgresql://u:p@db.example.test/db?sslmode=no-verify',
    'postgresql://u:p@db.example.test/db?sslmode=prefer',
    'postgresql://u:p@db.example.test/db?ssl=0',
    'postgresql://u:p@127.0.0.1/db?host=db.example.test',
    'https://db.example.test/db',
    'not a URL',
  ]) assert.throws(() => normalizeConnectionString(url));
});
test('loopback test databases retain their isolated schema connection options', () => {
  const url = 'postgresql://u:p@127.0.0.1:5432/nextjs_dashboard_test?options=-c+search_path%3De2e_test';
  assert.equal(normalizeConnectionString(url), url);
});
