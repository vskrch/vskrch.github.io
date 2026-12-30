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

await import('../public/wearabouts/js/connect.js');
const C = globalThis.GFConnect;

test('with sign-in, each AI app gets only the address', () => {
  const list = C.signInApps(url), text = JSON.stringify(list);
  assert.deepEqual(list.map((a) => a.name), ['ChatGPT', 'Claude', 'Muse', 'Claude Code', 'Cursor', 'Other']);
  assert.doesNotMatch(text, /key|Bearer|Authorization/i);
  const of = (id) => list.find((a) => a.id === id).steps.flatMap((s) => s.copy.map((c) => c[1]));
  assert.deepEqual(of('chatgpt'), [url]);
  assert.deepEqual(of('code'), ['claude mcp add --transport http wearabouts ' + url]);
  assert.deepEqual(JSON.parse(of('cursor')[0]), { mcpServers: { wearabouts: { url } } });
  assert.match(list[0].steps[0].text, /developer mode/);
});
test('the number of a request is taken out of the address, and only a well formed one', () => {
  const id = 'Ab_-'.repeat(8);
  assert.deepEqual(C.connectId('?connect=' + id), { id, rest: '' });
  assert.deepEqual(C.connectId('?part=1&connect=' + id), { id, rest: '?part=1' });
  for (const s of ['', '?connect=', '?connect=short', '?connect=' + 'a'.repeat(65), '?connect=' + id + '%2F..']) assert.equal(C.connectId(s), null, s);
});
test('the answer goes only to https or to this computer', () => {
  for (const u of ['https://chatgpt.com/cb?code=1', 'http://127.0.0.1:3000/cb', 'http://localhost/cb', 'http://[::1]:8/cb']) assert.ok(C.safeRedirect(u), u);
  for (const u of ['http://evil.example/cb', 'http://localhost.evil.example/', 'javascript:alert(1)', 'data:text/html,x', '/relative', '', undefined]) assert.equal(C.safeRedirect(u), false, String(u));
});
test('the words for ChatGPT and Muse', () => {
  const p = C.askPrompt('  Dinner on\nFriday & later ');
  assert.ok(p.startsWith('Dinner on Friday & later\n\n'));
  for (const w of ['Wearabouts', 'closet', 'forecast', 'try_outfit', 'save_outfit']) assert.match(p, new RegExp(w));
  assert.equal(new URL(C.askUrl('chatgpt', p)).searchParams.get('q'), p);
  assert.equal(C.askUrl('muse', p), 'https://muse.ai/');
  assert.ok(C.askPrompt('x'.repeat(900)).length < 500);
});
test('a known app is named; another one is quoted', () => {
  assert.equal(C.appName({ known: 'ChatGPT', name: 'x' }), 'ChatGPT');
  assert.equal(C.appName({ known: '', name: 'ChatGPT' }), '“ChatGPT”');
});
