// Signing in and connecting an AI app: what a person may paste, and the exact words for each app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../public/wearabouts/js/server.js';
import '../public/wearabouts/js/shopkit.js';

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

test('a code from an email may be typed in lower case or with spaces; other codes stay as they are', () => {
  for (const t of ['abcd-efgh-2345-wxyz', 'ABCD EFGH 2345 WXYZ', ' abcd efgh-2345  wxyz\n']) assert.deepEqual(readInvite(t, HOME), { url: HOME, code: 'ABCD-EFGH-2345-WXYZ' }, t);
  assert.equal(readInvite('abc_DEF-123', HOME).code, 'abc_DEF-123');
  assert.equal(readInvite('abcd-efgh-2345', HOME).code, 'abcd-efgh-2345');
  assert.equal(readInvite(link(HOME, 'abcd-efgh-2345-wxyz'), HOME).code, 'abcd-efgh-2345-wxyz'); // a link is exact
  assert.ok(readInvite('abcd efgh 2345', HOME).error);
});
test('a code with an end, and the record that is kept', () => {
  const { ended, record } = globalThis.GFConnect, old = { url: HOME, code: 'a', name: 'Guest', sync: true, until: 100 };
  assert.equal(ended(old, 99), false); assert.equal(ended(old, 100), true);
  assert.equal(ended({ code: 'x' }, 1e15), false); assert.equal(ended(null, 1), false);
  assert.deepEqual(record(old, { url: HOME, code: 'b', name: 'Guest', until: 200 }), { url: HOME, code: 'b', name: 'Guest', sync: true, until: 200 });
  assert.deepEqual(record(old, { url: HOME, code: 'a', sync: false }), { url: HOME, code: 'a', name: '', sync: false, until: 100 });
  assert.equal(record(old, { url: 'https://other.example', code: 'b' }).sync, false);
  assert.deepEqual(record({ url: HOME, code: 'a', sync: true }, { url: HOME, code: 'b' }), { url: HOME, code: 'b', name: '', sync: false });
  assert.equal(record(null, { url: HOME, code: 'b' }).sync, false);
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
  assert.match(p, /at once with save_outfit/, 'the app waits for it');
  assert.equal(new URL(C.askUrl('chatgpt', p)).searchParams.get('q'), p);
  assert.equal(new URL(C.askUrl('muse', p)).searchParams.get('prompt'), p);
  assert.equal(C.askUrl('muse', 'x'.repeat(5000)), 'https://muse.ai/', 'a long question is only copied');
  assert.ok(C.askPrompt('x'.repeat(900)).length < 500);
});
test('the words for an AI that shops: the whole question, an answer to copy, the connector only as an extra', () => {
  const p = C.shopPrompt('QUESTION', false), q = C.shopPrompt('QUESTION', true);
  assert.ok(p.startsWith('QUESTION\n\n')); assert.match(p, /one code block/); assert.match(p, /do not let my app show/); assert.doesNotMatch(C.shopPrompt('QUESTION', false, true), /do not let my app show/); assert.match(p, /Do not buy/); assert.doesNotMatch(p, /connector/);
  assert.match(q, /pick_for_me/); assert.match(q, /the code block is enough/); assert.equal(new URL(C.askUrl('chatgpt', q)).searchParams.get('q'), q);
});
test('a connected chat gets a short question that starts with the connector, and sends the products itself', () => {
  const q = C.linkedPrompt(globalThis.GFShop.askLinked({ want: 'Dinner on Friday', shops: '', place: 'Canada', budget: '100 CAD', sizes: 'M', today: '2026-12-30' }), false);
  assert.match(q, /^Use my Wearabouts connector/);
  for (const w of ['get_closet', 'pick_for_me', 'Dinner on Friday', 'Canada', '100 CAD', 'My sizes: M', '2026-12-30', 'any trustworthy shop', 'Do not buy', 'one code block']) assert.ok(q.includes(w), w);
  assert.ok(q.indexOf('get_closet') < q.indexOf('pick_for_me')); assert.ok(new URL(C.askUrl('muse', q)).searchParams.get('prompt') === q, 'short enough for the link');
  const named = C.linkedPrompt(globalThis.GFShop.askLinked({ want: 'jeans', shops: 'zara.com' }), true); assert.match(named, /only zara\.com/); assert.doesNotMatch(named, /Large chains/);
});
test('which chats are connected', () => {
  assert.deepEqual(C.linkedTo([{ known: 'Muse', host: 'muse.ai' }]), ['muse']); assert.deepEqual(C.linkedTo([{ known: '', name: 'Muse', host: 'x.example' }, { known: 'ChatGPT', host: 'chatgpt.com' }]), ['chatgpt', 'muse']);
  assert.deepEqual(C.linkedTo([{ known: 'Claude', host: 'claude.ai' }]), []); assert.deepEqual(C.linkedTo(undefined), []);
});
test('a known app is named; another one is quoted', () => {
  assert.equal(C.appName({ known: 'ChatGPT', name: 'x' }), 'ChatGPT');
  assert.equal(C.appName({ known: '', name: 'ChatGPT' }), '“ChatGPT”');
});

test('a code that the page made itself stays marked as its own; a code from elsewhere is not', () => {
  const { record } = globalThis.GFConnect, mine = { url: HOME, code: 'a', own: true, sync: true };
  assert.equal(record(null, mine).own, true);
  assert.equal(record(mine, { url: HOME, code: 'a', sync: false }).own, true);
  for (const next of [{ url: HOME, code: 'b' }, { url: 'https://other.example', code: 'a' }, { url: HOME, code: 'b', own: false }]) assert.equal('own' in record(mine, next), false, next.url + next.code);
});
test('the words that set up the task of Muse', () => {
  const p = C.checkPrompt(); assert.ok(p.length < 900, String(p.length));
  for (const w of ['recurring task', 'every hour', 'once now', 'Wearabouts', 'get_requests', 'pick_for_me', 'request_id', 'close_request', 'write nothing', 'without asking', 'Do not buy']) assert.ok(p.includes(w), w);
  assert.equal(new URL(C.askUrl('muse', p)).searchParams.get('prompt'), p);
});
test('waiting requests of two devices: one removed stays removed, one added is kept', async () => {
  await import('../public/wearabouts/js/merge.js');
  const a = { id: 'raaaaaa', want: 'a', at: 1 }, b = { id: 'rbbbbbb', want: 'b', at: 2 }, c = { id: 'rcccccc', want: 'c', at: 3 };
  assert.deepEqual(globalThis.GFMerge({ asks: [a, b] }, { asks: [b] }, { asks: [a, b, c] }).me.asks, [b, c]);
});
