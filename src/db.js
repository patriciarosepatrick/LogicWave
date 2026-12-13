const schema = 'CREATE TABLE IF NOT EXISTS resource_records (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(kind,id))';
let database;

async function connect() {
  if (process.env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });

    return { pool };
  }
  if (process.env.VERCEL) throw Object.assign(new Error('DATABASE_URL is required on Vercel'),{code:'DATABASE_NOT_CONFIGURED'});
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(process.env.SQLITE_PATH || 'resource.sqlite');
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; ' + schema);
  return { sqlite };
}

let queue = Promise.resolve();

export async function transaction(work) {
  database ??= connect();
  const { pool, sqlite } = await database;
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(75140921)');
      await client.query(schema);
      const query = (sql, args = []) => client.query(sql.replace(/\?/g, (_, offset) => '$' + sql.slice(0, offset).split('?').length), args);
      const result = await run(query, work);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  const operation = queue.then(async () => {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const result = await run((sql, args = []) => {
        const statement = sqlite.prepare(sql);
        if (sql.startsWith('SELECT')) return { rows: statement.all(...args) };
        return statement.run(...args);
      }, work);
      sqlite.exec('COMMIT');
      return result;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  });
  queue = operation.catch(() => {});
  return operation;
}

function run(query, work) {
  return work({
    async list(kind) {
      const { rows } = await query('SELECT data FROM resource_records WHERE kind=?', [kind]);
      return rows.map(row => JSON.parse(row.data));
    },
    async get(kind, id) {
      const { rows } = await query('SELECT data FROM resource_records WHERE kind=? AND id=?', [kind, id]);
      return rows[0] && JSON.parse(rows[0].data);
    },
    async save(kind, record) {
      await query('INSERT INTO resource_records(kind,id,data) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET data=excluded.data', [kind, record.id, JSON.stringify(record)]);
      return record;
    },
    async remove(kind, id) { await query('DELETE FROM resource_records WHERE kind=? AND id=?', [kind, id]); }
  });
}
