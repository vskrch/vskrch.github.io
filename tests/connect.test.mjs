// Signing in and connecting an AI app: what a person may paste, and the exact words for each app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../public/wearabouts/js/server.js';

const { readInvite, apps, okUrl } = globalThis.GFConnect;
const HOME = 'https://closet.example', link = (server, code = 'abc_DEF-123') => `https://closet.example/#join=${encodeURIComponent(server)}~${code}`;

test('a bare code goes to this server, or to none yet', () => {
  assert.deepEqual(readInvite('  abc_DEF-123\n', HOME), { url: HOME, code: 'abc_DEF-123' });
  assert.deepEqual(readInvite('abc', ''), { url: '', code: 'abc' });
});
test('a whole invitation link gives its address and code', () => {
  assert.deepEqual(readInvite(link(HOME), HOME), { url: HOME, code: 'abc_DEF-123' });
  assert.deepEqual(readInvite(link(HOME + '/'), HOME), { url: HOME, code: 'abc_DEF-123' });
  assert.deepEqual(readInvite(link('https://other.example/api'), ''), { url: 'https://other.example/api', code: 'abc_DEF-123' });
  assert.deepEqual(readInvite('Join here: ' + link('http://localhost:8787'), ''), { url: 'http://localhost:8787', code: 'abc_DEF-123' });
});
test('a link for another server is refused at home, and its host is named', () => {
  for (const far of ['https://evil.example', HOME + '.evil.example', HOME + '/other', 'https://closet.example@evil.example']) {
    const r = readInvite(link(far), HOME); assert.equal(r.code, undefined, far); assert.match(r.error, /another server: (evil\.example|closet\.example)/, far);
  }
});
test('nothing, a broken link and other text are refused', () => {
  for (const t of ['', '  ', 'two words', 'https://closet.example/', 'https://closet.example/#join=', 'https://closet.example/#join=%E0%A4%A~abc', link('http://not-local.example'), link('javascript:alert(1)'), link('https://['), HOME + '/#join=' + encodeURIComponent(HOME)]) {
    const r = readInvite(t, HOME); assert.ok(r.error, t); assert.equal(r.code, undefined, t);
  }
  assert.equal(okUrl('http://not-local.example'), false);
});

const url = 'https://closet.example/mcp', key = 'KEY_123', one = url + '/' + key;
const byId = Object.fromEntries(apps(url, key).map((a) => [a.id, a])), copies = (id) => byId[id].steps.flatMap((s) => s.copy.map((c) => c[1]));

test('the AI apps, each with 2 to 4 steps and something to copy', () => {
  assert.deepEqual(apps(url, key).map((a) => a.name), ['Claude', 'ChatGPT', 'Claude Code', 'Cursor', 'Muse', 'Other']);
  for (const a of apps(url, key)) { assert.ok(a.steps.length >= 2 && a.steps.length <= 4, a.name); assert.ok(copies(a.id).length, a.name); for (const s of a.steps) assert.ok(s.text); }
});
test('the exact strings for each AI app', () => {
  assert.deepEqual(copies('claude'), [one]);
  assert.deepEqual(copies('chatgpt'), [one]);
  assert.deepEqual(copies('code'), ['claude mcp add --transport http wearabouts https://closet.example/mcp --header "Authorization: Bearer KEY_123"']);
  assert.deepEqual(copies('cursor').map((t) => JSON.parse(t)), [{ mcpServers: { wearabouts: { url, headers: { Authorization: 'Bearer KEY_123' } } } }]);
  assert.deepEqual(copies('muse'), ['Create a custom connector called Wearabouts for the MCP server at https://closet.example/mcp (streamable HTTP). It needs an API key in the header "Authorization: Bearer <key>". Ask me for the key in your secure prompt.', key]);
  assert.deepEqual(copies('other'), [url, 'Authorization: Bearer KEY_123', one]);
});
