// Server-side PostgreSQL access. Keep all user values as bound parameters.
const { Pool } = require('pg');

// Remote connections must use certificate and hostname verification.
// Local disposable databases may use ordinary loopback TCP.
function normalizeConnectionString(value) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error('POSTGRES_URL must be a valid PostgreSQL URL.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
      url.searchParams.has('host') || url.searchParams.has('hostaddr')) {
    throw new Error('POSTGRES_URL must specify a TCP PostgreSQL host.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!local) {
    const sslModes = url.searchParams.getAll('sslmode');
    const sslFlags = url.searchParams.getAll('ssl');
    if (sslModes.some(mode => !['require', 'verify-ca', 'verify-full'].includes(mode)) ||
        sslFlags.some(flag => !['1', 'true'].includes(flag)) ||
        process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
      throw new Error('Remote PostgreSQL requires verified TLS.');
    }
    // Explicitly select verify-full so future pg versions cannot weaken it.
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.href;
}

let pool;
function getPool() {
  if (!pool) {
    const connectionString = process.env.POSTGRES_URL;
    if (!connectionString) throw new Error('POSTGRES_URL is not configured.');
    pool = new Pool({
      connectionString: normalizeConnectionString(connectionString),
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
    pool.on('error', () => console.error('An idle PostgreSQL connection failed.'));
  }
  return pool;
}

function sql(strings, ...values) {
  const text = strings.reduce(
    (query, part, index) => query + (index ? '$' + index : '') + part, '',
  );
  return getPool().query(text, values);
}

async function closeDb() {
  const current = pool;
  pool = undefined;
  if (current) await current.end();
}

module.exports = { sql, closeDb, normalizeConnectionString };
