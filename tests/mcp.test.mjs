// The forecast tool of the MCP connector, with an invented weather service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcp } from '../server/src/mcp.mjs';

const call = async (args, results = [{ name: 'Ottawa', country: 'Canada', latitude: 45.4, longitude: -75.7 }]) => {
  const urls = [], fetchImpl = async (u) => { urls.push(u); return Response.json(u.includes('geocoding') ? { results } : { daily: { temperature_2m_min: [-17], temperature_2m_max: [-9], apparent_temperature_min: [-26], apparent_temperature_max: [-15], precipitation_probability_max: [70], snowfall_sum: [4], wind_speed_10m_max: [31], uv_index_max: [1] } }); };
  const [status, d] = await mcp(new Request('http://x/mcp', { method: 'POST' }), { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_forecast', arguments: args } }, { closet: null, fetchImpl, today: new Date('2026-12-24T10:00:00Z') }); assert.equal(status, 200); return { ...d.result, urls };
};
test('get_forecast gives one day of the real place', async () => { const r = await call({ city: 'Ottawa', date: '2026-12-26' }); assert.equal(r.isError, false); assert.equal(r.structuredContent.min_c, -17); assert.equal(r.structuredContent.place, 'Ottawa, Canada'); assert.match(r.urls[1], /start_date=2026-12-26&end_date=2026-12-26/); });
test('get_forecast says what is wrong, so that the AI can ask again', async () => {
  assert.match((await call({ city: 'Ottawa', date: 'tomorrow' })).content[0].text, /YYYY-MM-DD/); assert.match((await call({ city: 'Ottawa', date: '2027-03-01' })).content[0].text, /15 days/); assert.match((await call({ city: 'Xqz' }, [])).content[0].text, /no city/); assert.match((await call({})).content[0].text, /Give a city/);
});

const rpc = async (method, params = {}, env = {}) => (await mcp(new Request('http://x/mcp', { method: 'POST' }), { jsonrpc: '2.0', id: 1, method, params }, env))[1];
const piece = (id, kind, more) => ({ id, kind, name: `n${id}`, hem: 'hip', sleeve: 'long', colours: [{ hex: '#112233' }], status: 'view', ...more });
const closet = { read: async () => ({ profile: JSON.stringify({ me: { pieces: [piece('1', 'top'), piece('2', 'top', { wash: true }), piece('3', 'trousers'), piece('4', 'trousers', { status: 'storage' }), piece('5', 'top', { status: 'consider' })] } }) }), leave: async () => assert.fail('try_outfit saves nothing') };
test('try_outfit gives the outfit and what can be swapped in, and saves nothing', async () => {
  const use = async (args) => (await rpc('tools/call', { name: 'try_outfit', arguments: args }, { closet })).result;
  const r = (await use({ name: 'A', item_ids: ['1', '3'] })).structuredContent;
  assert.deepEqual(r.items[0], { id: '1', name: 'n1', kind: 'top', colour: '#112233', sleeve: 'long', length: 'hip' });
  assert.deepEqual(Object.fromEntries(Object.entries(r.choices).map(([k, v]) => [k, v.map((x) => x.id)])), { top: ['1'], trousers: ['3'] });
  assert.equal((await use({ name: 'A', item_ids: ['9'] })).isError, true); assert.equal((await use({ name: 'A', item_ids: ['3'] })).isError, true);
});
test('the card is offered only where there is one, and never where the figure is on screen', async () => {
  const names = async (env) => (await rpc('tools/list', {}, env)).result.tools.map((t) => t.name), tool = async (env) => (await rpc('tools/list', {}, env)).result.tools.find((t) => t.name === 'try_outfit');
  assert.ok(!(await names({ exec: async () => {}, card: '<p>' })).includes('try_outfit'));
  assert.equal((await tool({}))._meta, undefined); assert.equal((await rpc('resources/list')).error.code, -32601); assert.equal((await rpc('initialize')).result.capabilities.resources, undefined);
  const env = { card: '<!doctype html>' }, uri = (await tool(env))._meta.ui.resourceUri;
  assert.ok((await rpc('initialize', {}, env)).result.capabilities.extensions['io.modelcontextprotocol/ui']);
  assert.equal((await rpc('resources/list', {}, env)).result.resources[0].uri, uri);
  const c = (await rpc('resources/read', { uri }, env)).result.contents[0]; assert.equal(c.mimeType, 'text/html;profile=mcp-app'); assert.equal(c.text, env.card); assert.deepEqual(c._meta.ui.csp, { connectDomains: [], resourceDomains: [] });
  assert.deepEqual((await rpc('resources/templates/list', {}, env)).result.resourceTemplates, []);
  assert.equal((await rpc('resources/read', { uri: 'ui://other' }, env)).error.code, -32002);
});
