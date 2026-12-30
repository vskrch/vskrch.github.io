// Wearabouts server: AI answers with one shared key behind personal access codes, spending limits, and a synced closet.
// A Cloudflare Worker with two kinds of Durable Object. Ledger: the people and the money, one object, so that no two requests can pass the same limit.
// Closet: the profile and the pictures of one person. The requests are answered in api.mjs.
import { DurableObject } from 'cloudflare:workers';
import { handle } from './api.mjs';

const month = () => new Date().toISOString().slice(0, 7);

export class Ledger extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.recent = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, monthly INTEGER NOT NULL, made TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS spent (person TEXT NOT NULL, month TEXT NOT NULL, micro INTEGER NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY (person, month));
      CREATE TABLE IF NOT EXISTS connectors (person TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, made TEXT NOT NULL, used TEXT);`);
  }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0] ?? null; }
  add(id, name, code, monthly) { this.sql.exec('INSERT INTO people VALUES (?, ?, ?, ?, ?)', id, code, name, monthly, new Date().toISOString()); }
  remove(id) { const p = this.one('SELECT id FROM people WHERE id = ?', id); this.sql.exec('DELETE FROM people WHERE id = ?', id); this.sql.exec('DELETE FROM connectors WHERE person = ?', id); return !!p; }
  // the key of the MCP connector: one for each person, apart from the access code, so that it can be ended alone and can spend nothing
  setConnector(id, code) { this.sql.exec('DELETE FROM connectors WHERE person = ?', id); if (code) this.sql.exec('INSERT INTO connectors VALUES (?, ?, ?, NULL)', id, code, new Date().toISOString()); }
  connector(id) { return this.one('SELECT made, used FROM connectors WHERE person = ?', id); }
  chat(code) {
    const p = this.one('SELECT person FROM connectors WHERE code = ?', code); if (!p) return null; const k = `mcp:${p.person}`, now = Date.now(), last = (this.recent.get(k) ?? []).filter((t) => now - t < 60000); if (last.length >= 60) return { fast: true };
    last.push(now); this.recent.set(k, last); this.sql.exec('UPDATE connectors SET used = ? WHERE person = ?', new Date().toISOString(), p.person); return { id: p.person };
  }
  // at most n requests in a minute of one kind
  slow(k, n) { const now = Date.now(), last = (this.recent.get(k) ?? []).filter((t) => now - t < 60000); if (last.length >= n) return false; last.push(now); this.recent.set(k, last); return true; }
  list() { return this.sql.exec('SELECT p.id, p.name, p.monthly, p.made, coalesce(s.micro, 0) AS micro, coalesce(s.calls, 0) AS calls FROM people p LEFT JOIN spent s ON s.person = p.id AND s.month = ? ORDER BY p.made', month()).toArray(); }
  who(code) { return this.one('SELECT p.id, p.name, p.monthly, coalesce(s.micro, 0) AS micro FROM people p LEFT JOIN spent s ON s.person = p.id AND s.month = ? WHERE p.code = ?', month(), code); }
  // Takes the highest possible cost before the AI is asked. If the server stops half-way, that cost stays counted, so the limit errs on the early side.
  reserve(id, micro, total) {
    const p = this.one('SELECT monthly FROM people WHERE id = ?', id); if (!p) return { no: 'gone' };
    const now = Date.now(), last = (this.recent.get(id) ?? []).filter((t) => now - t < 60000); if (last.length >= 20) return { no: 'fast' };
    const m = month(), mine = this.one('SELECT micro FROM spent WHERE person = ? AND month = ?', id, m)?.micro ?? 0, all = this.one('SELECT coalesce(sum(micro), 0) AS n FROM spent WHERE month = ?', m).n;
    if (mine + micro > p.monthly) return { no: 'mine' }; if (all + micro > total) return { no: 'all' };
    this.sql.exec('INSERT INTO spent VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET micro = micro + excluded.micro, calls = calls + 1', id, m, micro);
    last.push(now); this.recent.set(id, last); return { month: m };
  }
  settle(id, m, change) { this.sql.exec('UPDATE spent SET micro = max(0, micro + ?) WHERE person = ? AND month = ?', change, id, m); }
}

export class Closet extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS doc (one INTEGER PRIMARY KEY CHECK (one = 1), rev INTEGER NOT NULL, profile TEXT); CREATE TABLE IF NOT EXISTS pics (id TEXT PRIMARY KEY, sum TEXT NOT NULL, pic TEXT NOT NULL); CREATE TABLE IF NOT EXISTS inbox (n INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL); INSERT OR IGNORE INTO doc VALUES (1, 0, NULL)');
  }
  read() { const d = this.sql.exec('SELECT rev, profile FROM doc').one(); return { rev: d.rev, profile: d.profile, pics: this.sql.exec('SELECT id, sum FROM pics').toArray() }; }
  // rev: the version that the change was made from. Another device was quicker: nothing is written, and that device's copy has to be joined first
  write(rev, profile, keep) {
    const now = this.sql.exec('SELECT rev FROM doc').one().rev; if (now !== rev) return null;
    const k = new Set(keep); for (const p of this.sql.exec('SELECT id FROM pics').toArray()) if (!k.has(p.id)) this.sql.exec('DELETE FROM pics WHERE id = ?', p.id);
    this.sql.exec('UPDATE doc SET rev = rev + 1, profile = ?', profile); return now + 1;
  }
  setPic(id, sum, pic) { if (this.sql.exec('SELECT count(*) AS n FROM pics WHERE id <> ?', id).one().n >= 400) return false; this.sql.exec('INSERT INTO pics VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET sum = excluded.sum, pic = excluded.pic', id, sum, pic); return true; }
  // what an AI chat left for the person, until the app has taken it
  leave(body) { if (this.sql.exec('SELECT count(*) AS n FROM inbox').one().n >= 50) return false; this.sql.exec('INSERT INTO inbox (body) VALUES (?)', body); return true; }
  inbox() { return this.sql.exec('SELECT n, body FROM inbox ORDER BY n').toArray(); }
  taken(n) { this.sql.exec('DELETE FROM inbox WHERE n <= ?', n); }
  pic(id) { return this.sql.exec('SELECT pic FROM pics WHERE id = ?', id).toArray()[0]?.pic ?? null; }
  // the empty profile stays with a new version, so that the other devices empty theirs too
  empty() { this.sql.exec('DELETE FROM pics'); this.sql.exec('DELETE FROM inbox'); this.sql.exec('UPDATE doc SET rev = rev + 1, profile = ?', JSON.stringify({ v: 3, units: 'cm', me: { updated: Date.now() } })); }
}

export default { fetch: handle };
