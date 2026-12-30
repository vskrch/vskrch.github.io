// Run in server/ after npm install: npm test. No real AI service is asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './boot.mjs';
import { contract } from './contract.mjs';

contract(boot);

// signing in (OAuth) and the outfit card need the server on Node: the Worker stays as it was
test('the Worker has no sign-in paths, keeps its own 401 of /mcp, and offers try_outfit without a card', async () => {
  const s = await boot();
  try {
    const p = await s.person('W', 1), { key } = (await s.call('/v1/connector', { code: p.code, body: {} })).d;
    for (const [path, o] of [['/.well-known/oauth-protected-resource', {}], ['/.well-known/oauth-protected-resource/mcp', {}], ['/.well-known/oauth-authorization-server', {}], ['/.well-known/oauth-authorization-server/mcp', {}], ['/oauth/v1.0/authorize?client_id=x', {}], ['/oauth/token', { method: 'POST' }], ['/oauth/register', { body: { redirect_uris: ['https://app.example/cb'] } }], ['/oauth/revoke', { method: 'POST' }], ['/v1/oauth/request/x', { code: p.code }], ['/v1/connector/apps/x', { code: p.code, method: 'DELETE' }]]) {
      assert.equal((await s.call(path, o)).status, 404, path);
    }
    const rpc = async (method, params = {}) => (await s.call('/mcp', { code: key, body: { jsonrpc: '2.0', id: 1, method, params } })).d;
    for (const code of [undefined, 'wrong']) { const r = await s.call('/mcp', { code, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }); assert.equal(r.status, 401); assert.equal(r.head.get('www-authenticate'), 'Bearer'); }
    const tryIt = (await rpc('tools/list')).result.tools.find((t) => t.name === 'try_outfit'); assert.ok(tryIt, 'try_outfit is listed'); assert.equal(tryIt._meta, undefined);
    const caps = (await rpc('initialize', { protocolVersion: '2025-06-18' })).result.capabilities; assert.ok(caps.tools); assert.equal(caps.resources, undefined);
    assert.equal((await rpc('resources/list')).error.code, -32601);
  } finally { await s.stop(); }
});
