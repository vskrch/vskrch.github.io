// The server on Node: the same requests as the Worker, with the store in Postgres and a shop fetch that refuses private addresses.
import { handle } from './api.mjs';
import { shopGet } from './net.mjs';
import { openStore } from './pg.mjs';

export function createServer({ env = process.env, connectionString = env.DATABASE_URL, max, onPool } = {}) {
  const store = openStore({ connectionString, max, onPool });
  const all = { ...env, LEDGER: store.LEDGER, CLOSET: store.CLOSET, SHOP_GET: typeof env.SHOP_GET === 'function' ? env.SHOP_GET : shopGet };
  return { fetch: (request) => handle(request, all), close: () => store.close() };
}
