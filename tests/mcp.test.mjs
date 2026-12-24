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
