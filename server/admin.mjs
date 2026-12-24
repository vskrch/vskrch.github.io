// People of the Wearabouts server. Set GF_SERVER (the address of the Worker) and GF_ADMIN (the ADMIN_TOKEN secret) in the shell first.
//   node admin.mjs list
//   node admin.mjs add "Priya" 3        a person with a limit of 3 dollars a month; prints the invitation link once
//   node admin.mjs remove <id>          the code stops at once, and the synced closet is deleted
const [cmd, a, b] = process.argv.slice(2), { GF_SERVER, GF_ADMIN, GF_PAGE = 'https://vskrch.github.io/wearabouts/' } = process.env;
if (!GF_SERVER || !GF_ADMIN || !['list', 'add', 'remove'].includes(cmd) || (cmd === 'add' && (!a || !(Number(b) >= 0))) || (cmd === 'remove' && !a)) { console.error('Usage: GF_SERVER=https://… GF_ADMIN=… node admin.mjs list | add "Name" <dollars a month> | remove <id>'); process.exit(1); }
const base = GF_SERVER.replace(/\/+$/, '');
const call = async (path, method = 'GET', body) => { const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${GF_ADMIN}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), d = await r.json(); if (!r.ok) { console.error(d.error?.message ?? r.status); process.exit(1); } return d; };
if (cmd === 'list') { const d = await call('/admin/people'); console.table(d.people); console.log(`${d.month}: ${d.people.reduce((n, p) => n + p.spent, 0).toFixed(2)} of ${d.total} dollars`); }
if (cmd === 'add') { const d = await call('/admin/people', 'POST', { name: a, monthly: Number(b) }); console.log(`${d.name} (${d.id})\nAccess code: ${d.code}\nInvitation link, for this person only:\n${GF_PAGE}#join=${encodeURIComponent(base)}~${d.code}`); }
if (cmd === 'remove') { await call(`/admin/people/${a}`, 'DELETE'); console.log('Removed.'); }
