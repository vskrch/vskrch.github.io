// The Wearabouts server as a Vercel Function: /v1/*, /admin/*, /mcp and /health (see vercel.json). The settings are environment variables of the project.
import { attachDatabasePool } from '@vercel/functions';
import { createServer } from '../server/src/node.mjs';
import { asked, inPieces } from '../server/src/web.mjs';

let server = null; // one for each instance, made at the first request
const no = (status, code, message) => Response.json({ error: { code, message } }, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

export default {
  async fetch(request) {
    try {
      const env = { ...process.env, ORIGIN: process.env.ORIGIN || 'https://vskrch.github.io', MAX_MS: 280000, NOW: undefined }; // NOW: the clock of the tests only
      if (!env.DATABASE_URL) return no(503, 'not_set_up', 'The server is not set up yet: DATABASE_URL is missing.');
      server ??= createServer({ env, connectionString: env.DATABASE_URL, max: 5, onPool: attachDatabasePool });
      return await inPieces(await server.fetch(asked(request)));
    } catch (e) { console.error(e?.stack ?? String(e)); return no(500, 'failed', 'The server made a mistake.'); } // only the stack: the error itself can hold the address of the database
  },
};
