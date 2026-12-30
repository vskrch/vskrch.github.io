// The server on Node: the same requests as the Worker, with the store in Postgres and a shop fetch that refuses private addresses.
import { readFileSync } from 'node:fs';
import { handle } from './api.mjs';
import { shopGet } from './net.mjs';
import { openStore } from './pg.mjs';

// the card that AI apps show for an outfit. The server also runs without it
let card; try { card = readFileSync(new URL('../../public/wearabouts/card.html', import.meta.url), 'utf8'); } catch { /* no card */ }

export function createServer({ env = process.env, connectionString = env.DATABASE_URL, max, onPool } = {}) {
  const store = openStore({ connectionString, max, onPool });
  const all = { ...env, LEDGER: store.LEDGER, CLOSET: store.CLOSET, SHOP_GET: typeof env.SHOP_GET === 'function' ? env.SHOP_GET : shopGet, OAUTH: true, CARD: card, NOW: typeof env.NOW === 'function' ? env.NOW : undefined };
  return { fetch: (request) => handle(request, all), close: () => store.close() };
}
