// The two stores of api.mjs in Postgres, with the same methods as the Durable Objects in index.mjs.
// Many instances of the server run at once, so everything is in the database, also the counts per minute. A step that reads and then writes
// holds an advisory lock until its transaction ends. Nothing is kept in a session, so a pooled address (Neon) works.
import pg from 'pg';

const month = () => new Date().toISOString().slice(0, 7), now = () => new Date().toISOString();
const big = (n) => Math.max(-Number.MAX_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, n)); // what a bigint column takes from a number
const SCHEMA = `CREATE TABLE IF NOT EXISTS wb_people (seq bigserial, id text PRIMARY KEY, code text UNIQUE NOT NULL, name text NOT NULL, monthly bigint NOT NULL, made text NOT NULL);
  CREATE TABLE IF NOT EXISTS wb_spent (person text NOT NULL, month text NOT NULL, micro bigint NOT NULL, calls integer NOT NULL, PRIMARY KEY (person, month));
  CREATE INDEX IF NOT EXISTS wb_spent_month ON wb_spent (month);
  CREATE TABLE IF NOT EXISTS wb_connectors (person text PRIMARY KEY, code text UNIQUE NOT NULL, made text NOT NULL, used text);
  CREATE TABLE IF NOT EXISTS wb_hits (k text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp());
  CREATE INDEX IF NOT EXISTS wb_hits_k ON wb_hits (k, at);
  CREATE TABLE IF NOT EXISTS wb_doc (person text PRIMARY KEY, rev integer NOT NULL, profile text);
  CREATE TABLE IF NOT EXISTS wb_pics (person text NOT NULL, id text NOT NULL, sum text NOT NULL, pic text NOT NULL, PRIMARY KEY (person, id));
  CREATE TABLE IF NOT EXISTS wb_inbox (n bigserial, person text NOT NULL, body text NOT NULL, PRIMARY KEY (person, n));`;
const PEOPLE = 'SELECT p.id, p.name, p.monthly, p.made, coalesce(s.micro, 0) AS micro, coalesce(s.calls, 0) AS calls FROM wb_people p LEFT JOIN wb_spent s ON s.person = p.id AND s.month = $1';
const person = (r) => ({ ...r, monthly: Number(r.monthly), micro: Number(r.micro) });

/** onPool(pool) is for the host of the server, for example attachDatabasePool of Vercel. */
export function openStore({ connectionString, max = 5, onPool } = {}) {
  if (!connectionString) throw new Error('The address of the database is missing.');
  // the certificate of a database on another computer is always checked, whatever the address says
  const at = new URL(connectionString); if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(at.hostname)) at.searchParams.set('sslmode', 'verify-full');
  const pool = new pg.Pool({ connectionString: at.href, max, idleTimeoutMillis: 5000, connectionTimeoutMillis: 8000, query_timeout: 15000 }); // the two limits are counted here, so they work through a pooler
  // a connection that breaks must not end the process
  pool.on('error', (e) => console.error('database', e.message)); pool.on('connect', (c) => c.on('error', () => {}));
  onPool?.(pool);

  /* one short transaction that holds one lock. After a mistake the connection is closed, which also undoes the transaction */
  async function locked(lock, work) {
    const c = await pool.connect(); let failed = true;
    try {
      await c.query('BEGIN'); await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lock]);
      const out = await work(async (q, a) => (await c.query(q, a)).rows); await c.query('COMMIT'); failed = false; return out;
    } finally { c.release(failed); }
  }
  // the tables are made at the first use, all in one transaction. The lock keeps instances that start together apart. Once they are there,
  // nothing is run again: CREATE INDEX IF NOT EXISTS locks its table also when there is nothing to do, which stops the writes of other instances
  let made = null;
  const ready = () => made ??= locked('wb:schema', async (q) => { if (!(await q("SELECT to_regclass('wb_inbox') IS NOT NULL AS there"))[0].there) await q(SCHEMA); }).catch((e) => { made = null; throw e; });
  const tx = async (lock, work) => { await ready(); return locked(lock, work); };
  const all = async (q, a) => { await ready(); return (await pool.query(q, a)).rows; };
  const one = async (q, a) => (await all(q, a))[0] ?? null;

  // the requests of the last minute of one kind, inside a lock of that kind or of a wider one
  const count = async (q, k) => { await q("DELETE FROM wb_hits WHERE k = $1 AND at <= clock_timestamp() - interval '60 seconds'", [k]); return (await q('SELECT count(*)::int AS n FROM wb_hits WHERE k = $1', [k]))[0].n; };
  const hit = (q, k) => q('INSERT INTO wb_hits (k) VALUES ($1)', [k]);
  const slow = (k, n) => tx(`wb:hits:${k}`, async (q) => { if (await count(q, k) >= n) return false; await hit(q, k); return true; });

  const ledger = {
    async add(id, name, code, monthly) { await all('INSERT INTO wb_people (id, code, name, monthly, made) VALUES ($1, $2, $3, $4, $5)', [id, code, name.replaceAll('\0', ''), big(monthly), now()]); },
    async remove(id) { return !!await one('WITH p AS (DELETE FROM wb_people WHERE id = $1 RETURNING id), c AS (DELETE FROM wb_connectors WHERE person = $1) SELECT id FROM p', [id]); },
    async setConnector(id, code) {
      if (!code) await all('DELETE FROM wb_connectors WHERE person = $1', [id]);
      else await all('INSERT INTO wb_connectors (person, code, made) VALUES ($1, $2, $3) ON CONFLICT (person) DO UPDATE SET code = excluded.code, made = excluded.made, used = NULL', [id, code, now()]);
    },
    connector: (id) => one('SELECT made, used FROM wb_connectors WHERE person = $1', [id]),
    async chat(code) {
      const p = await one('SELECT c.person FROM wb_connectors c JOIN wb_people p ON p.id = c.person WHERE c.code = $1', [code]); if (!p) return null;
      if (!await slow(`mcp:${p.person}`, 60)) return { fast: true };
      await all('UPDATE wb_connectors SET used = $1 WHERE person = $2', [now(), p.person]); return { id: p.person };
    },
    slow,
    async list() { return (await all(`${PEOPLE} ORDER BY p.made, p.seq`, [month()])).map((r) => ({ ...person(r), calls: r.calls })); },
    async who(code) { const r = await one(`${PEOPLE} WHERE p.code = $2`, [month(), code]); if (!r) return null; const { id, name, monthly, micro } = person(r); return { id, name, monthly, micro }; },
    // Takes the highest possible cost before the AI is asked. One lock for all money, so that no two requests pass the same limit.
    reserve: (id, micro, total) => tx('wb:money', async (q) => {
      const p = (await q('SELECT monthly FROM wb_people WHERE id = $1', [id]))[0]; if (!p) return { no: 'gone' };
      if (await count(q, `ai:${id}`) >= 20) return { no: 'fast' };
      const m = month(), s = (await q('SELECT coalesce(sum(micro), 0) AS total, coalesce(sum(micro) FILTER (WHERE person = $2), 0) AS mine FROM wb_spent WHERE month = $1', [m, id]))[0];
      if (Number(s.mine) + micro > Number(p.monthly)) return { no: 'mine' }; if (Number(s.total) + micro > total) return { no: 'all' };
      await q('INSERT INTO wb_spent AS s VALUES ($1, $2, $3, 1) ON CONFLICT (person, month) DO UPDATE SET micro = s.micro + excluded.micro, calls = s.calls + 1', [id, m, big(micro)]);
      await hit(q, `ai:${id}`); return { month: m };
    }),
    async settle(id, m, change) { await all('UPDATE wb_spent SET micro = greatest(0, micro + $1) WHERE person = $2 AND month = $3', [big(change), id, m]); },
  };

  // every change of one closet holds the lock of that closet
  const closet = (me) => {
    const change = (work) => tx(`wb:closet:${me}`, work);
    return {
      // one statement, so that the version and the list of pictures are of the same moment
      async read() { return one(`SELECT coalesce(d.rev, 0) AS rev, d.profile, (SELECT coalesce(json_agg(json_build_object('id', id, 'sum', sum)), '[]') FROM wb_pics WHERE person = $1) AS pics FROM (SELECT 1) x LEFT JOIN wb_doc d ON d.person = $1`, [me]); },
      // rev: the version that the change was made from. Another device was quicker: nothing is written
      write: (rev, profile, keep) => change(async (q) => {
        const was = (await q('SELECT rev FROM wb_doc WHERE person = $1', [me]))[0]?.rev ?? 0; if (was !== rev) return null;
        await q('DELETE FROM wb_pics WHERE person = $1 AND NOT (id = ANY($2::text[]))', [me, keep.filter((id) => !id.includes('\0'))]);
        await q('INSERT INTO wb_doc VALUES ($1, $2, $3) ON CONFLICT (person) DO UPDATE SET rev = excluded.rev, profile = excluded.profile', [me, was + 1, profile]); return was + 1;
      }),
      setPic: (id, sum, pic) => change(async (q) => {
        if ((await q('SELECT count(*)::int AS n FROM wb_pics WHERE person = $1 AND id <> $2', [me, id]))[0].n >= 400) return false;
        await q('INSERT INTO wb_pics VALUES ($1, $2, $3, $4) ON CONFLICT (person, id) DO UPDATE SET sum = excluded.sum, pic = excluded.pic', [me, id, String(sum), pic]); return true;
      }),
      // what an AI chat left for the person, until the app has taken it
      leave: (body) => change(async (q) => {
        if ((await q('SELECT count(*)::int AS n FROM wb_inbox WHERE person = $1', [me]))[0].n >= 50) return false;
        await q('INSERT INTO wb_inbox (person, body) VALUES ($1, $2)', [me, body]); return true;
      }),
      async inbox() { return (await all('SELECT n, body FROM wb_inbox WHERE person = $1 ORDER BY n', [me])).map((r) => ({ n: Number(r.n), body: r.body })); },
      async taken(n) { await all('DELETE FROM wb_inbox WHERE person = $1 AND n <= $2::numeric', [me, n]); },
      async pic(id) { return (await one('SELECT pic FROM wb_pics WHERE person = $1 AND id = $2', [me, id]))?.pic ?? null; },
      // the empty profile stays with a new version, so that the other devices empty theirs too
      empty: () => change(async (q) => {
        await q('DELETE FROM wb_pics WHERE person = $1', [me]); await q('DELETE FROM wb_inbox WHERE person = $1', [me]);
        await q('INSERT INTO wb_doc AS d VALUES ($1, 1, $2) ON CONFLICT (person) DO UPDATE SET rev = d.rev + 1, profile = excluded.profile', [me, JSON.stringify({ v: 3, units: 'cm', me: { updated: Date.now() } })]);
      }),
    };
  };

  let ended = null;
  return { LEDGER: { getByName: () => ledger }, CLOSET: { getByName: closet }, close: () => ended ??= pool.end() };
}
