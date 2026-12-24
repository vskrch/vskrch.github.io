/* Trips and weeks: a place and some days give one outfit for each day from the person's own clothes, for the real forecast, and a packing list.
   The choice is made by the rules in js/days.js on this device. The weather service gets the name of the place and nothing else. */
(function () {
  'use strict';
  const D = window.GFDays, W = window.GFWear, esc = W.esc, app = () => window.GoFigureApp, me = () => app().state.me, today = () => app().S.today(), save = () => { app().persist(true); app().redraw(); };
  const deg = (c) => (app().tempUnit() === 'F' ? Math.round(c * 9 / 5 + 32) : Math.round(c)), wday = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const SKY = { sun: 'sunny', cloud: 'cloudy', fog: 'fog', rain: 'rain', snow: 'snow', storm: 'storm' }, wxText = (w) => (!w ? 'no weather' : deg(w.lo) + ' to ' + deg(w.hi) + ' °' + app().tempUnit() + (w.sky ? ', ' + SKY[w.sky] : '') + (w.rain >= 30 && w.sky !== 'snow' ? ', rain ' + w.rain + '%' : '') + (w.live ? '' : ' (usual)'));
  const find = (id) => me().pieces.find((p) => p.id === id), plans = () => me().plans || (me().plans = []), whenOf = (p) => wday(p.from) + (p.days.length > 1 ? ' to ' + wday(p.days[p.days.length - 1].day) : '');
  const skips = {}; /* the outfits that "Another" passed over, for this visit */

  async function weather(place, day) {
    const w = await app().weather({ place, day, from: '8:00', to: '22:00' }); if (!w) return null; const c = window.SP.cleanWeather(w); if (!c || !c.tempC) return null;
    return { lo: c.tempC[0], hi: c.tempC[1], feels: c.feelsC || null, rain: Math.round(c.rainChance || 0), wind: Math.round(c.windKmh || 0), sky: c.sky || (c.wet ? 'rain' : ''), live: w.kind === 'live' };
  }
  const full = (w) => w && { kind: w.live ? 'live' : 'usual', tempC: [w.lo, w.hi], feelsC: w.feels, rainChance: w.rain, windKmh: w.wind, sky: w.sky || undefined };
  /* only: the days (numbers) to choose again; the others stay. A day whose clothes are gone, sold or in the wash is chosen again when it is today or later */
  function fill(p, only) {
    const ok = (d) => d.ids.length && d.ids.every((id) => { const x = find(id); return x && x.status === 'view'; });
    const r = D.plan({ pieces: me().pieces, trip: p.trip, diary: me().diary, warmth: me().warmth, skin: me().skin && me().skin.hex, tone: me().tone, days: p.days.map((d, i) => ({ day: d.day, occ: d.occ, wx: full(d.wx), ids: only && only.indexOf(i) < 0 && ok(d) ? d.ids : null, skip: (skips[p.id] || {})[i] })) }, app().S, window.SP);
    if (!r) return false; p.days.forEach((d, i) => { d.ids = r[i].ids; d.gaps = r[i].gaps; }); return true;
  }
  const clean = () => { me().plans = D.cleanPlans(me().plans); };

  /* a new plan: the weather for each day, then the outfits. A problem is thrown as a sentence for the person, or for an agent */
  async function make(o, isOff) {
    const place = String(o.place || '').trim().slice(0, 60), from = o.from, n = Math.max(1, Math.min(14, Math.round(+o.days) || 1)); if (!place) throw new Error('Type a city.'); if (!D.okDay(from)) throw new Error('Choose the first day.'); if (from < today()) throw new Error('Choose today or a later day.');
    if (!app().isMe()) app().setWho('me'); if (!me().pieces.some((p) => p.status === 'view')) throw new Error('Your closet is empty. Add your clothes first, in My clothes.');
    const days = []; for (let i = 0; i < n; i++) { const day = D.addDays(from, i), wx = await weather(place, day); if (!wx) throw new Error('No weather was found for “' + place + '”. Check the name and your connection.'); days.push({ day, occ: 'day', ids: [], wx }); } if (isOff && isOff()) return null;
    const p = { id: 't' + Date.now().toString(36), place, from, trip: o.trip !== false, days, ticks: [], own: [] }; if (!fill(p)) throw new Error('An outfit needs a top with trousers or a skirt, or a dress. Add them to My clothes, or take them out of the wash.');
    if (plans().length >= 8) plans().sort((a, b) => (a.from < b.from ? -1 : 1)).shift(); plans().push(p); clean(); save(); return p;
  }

  function list() {
    const have = plans().slice().sort((a, b) => (a.from < b.from ? 1 : -1)), t1 = D.addDays(today(), 1);
    const d = window.GFBox('weekbox', 'Trips and weeks', '<p>One outfit for each day, from the clothes you own, for the weather there. For a trip you also get a packing list.</p><form id="weekform"><label class="lab" for="wkplace">Where</label><input class="field" id="wkplace" required maxlength="60" autocomplete="off" placeholder="City" value="' + esc(me().city || '') + '"><div class="gftwo"><span><label class="lab" for="wkfrom">First day</label><input class="field" id="wkfrom" type="date" required min="' + today() + '" value="' + t1 + '"></span><span><label class="lab" for="wkn">Days</label><input class="field" id="wkn" type="number" inputmode="numeric" required min="1" max="14" value="5"></span></div>' +
      '<div class="seg gfseg" role="group" aria-label="What for"><button type="button" data-trip="1" aria-pressed="true">A trip</button><button type="button" data-trip="0" aria-pressed="false">A week at home</button></div><div class="acts-row"><button type="submit" class="btn solid">Plan</button></div><p class="say" role="status"></p></form>' +
      (have.length ? '<h3>Your plans</h3><ul class="gflist">' + have.map((p) => '<li><button type="button" class="link" data-open="' + p.id + '">' + esc(p.place) + '</button><span class="m">' + whenOf(p) + '</span></li>').join('') + '</ul>' : ''));
    const say = (t) => { d.querySelector('.say').textContent = t; }; let trip = true;
    d.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.trip) { trip = b.dataset.trip === '1'; d.querySelectorAll('[data-trip]').forEach((x) => x.setAttribute('aria-pressed', x === b)); } if (b.dataset.open) open(b.dataset.open); });
    d.querySelector('form').onsubmit = async (ev) => {
      ev.preventDefault(); const go = d.querySelector('[type=submit]'); go.disabled = true; say('Getting the weather…');
      try { const p = await make({ place: d.querySelector('#wkplace').value, from: d.querySelector('#wkfrom').value, days: d.querySelector('#wkn').value, trip }, () => !d.isConnected); if (p) open(p.id); } catch (e) { say(e.message); } go.disabled = false;
    };
  }

  function open(id) {
    const p = plans().find((x) => x.id === id); if (!p) return list(); fill(p, p.days.map((d, i) => i).filter((i) => p.days[i].day >= today() && p.days[i].ids.some((x) => { const q = find(x); return !q || q.status !== 'view' || q.wash; })));
    const d = window.GFBox('weekbox', esc(p.place), '<p class="m">' + whenOf(p) + (p.days.some((x) => x.wx && !x.wx.live) ? '. “Usual” is the usual weather of the month: the forecast covers 15 days.' : '') + '</p><ol class="gfdays"></ol><div data-pack></div><div class="gffoot"><button type="button" class="btn sm" data-back>All plans</button><button type="button" class="btn sm" data-wx>Update weather</button><button type="button" class="btn sm" data-del>Delete</button><p class="say" role="status"></p></div>');
    const say = (t) => { d.querySelector('.say').textContent = t || ''; }, keep = () => { const g = p.days.map((x) => x.gaps); save(); p.days.forEach((x, i) => { x.gaps = g[i]; }); };
    const drawDays = () => { d.querySelector('.gfdays').innerHTML = p.days.map((x, i) => '<li' + (x.day < today() ? ' class="past"' : x.day === today() ? ' class="now"' : '') + '><div class="gfdhead"><b>' + (x.day === today() ? 'Today' : wday(x.day)) + '</b><span class="m">' + esc(wxText(x.wx)) + '</span><select class="field" data-occ="' + i + '" aria-label="What for on ' + wday(x.day) + '">' + D.OCC.map((o) => '<option value="' + o.id + '"' + (o.id === x.occ ? ' selected' : '') + '>' + o.name + '</option>').join('') + '</select></div><div class="gfthumbs">' + x.ids.map(find).filter(Boolean).map((q) => '<span title="' + esc(q.name) + '">' + app().ph(q) + '<small>' + esc(q.name) + '</small></span>').join('') + '</div>' + (x.gaps || []).map((t) => '<p class="gfgap">' + esc(t) + '</p>').join('') + '<div class="gfrow"><button type="button" class="btn sm" data-show="' + i + '"' + (x.ids.length ? '' : ' disabled') + '>Show on the figure</button><button type="button" class="btn sm" data-next="' + i + '">Another</button></div></li>').join(''); };
    const drawPack = () => { if (!p.trip) return; const l = D.pack(p, me().pieces), on = (x) => p.ticks.indexOf(x.id) >= 0; d.querySelector('[data-pack]').innerHTML = '<h3>Packing list <span class="m">' + l.filter(on).length + ' of ' + l.length + '</span></h3><ul class="gfpack">' + l.map((x) => '<li><label class="ck"><input type="checkbox" data-tick="' + esc(x.id) + '"' + (on(x) ? ' checked' : '') + '><span>' + esc(x.name) + (x.n > 1 ? ' <span class="m">' + x.n + ' days</span>' : '') + '</span></label>' + (x.own != null ? '<button type="button" class="link" data-rmown="' + x.own + '" aria-label="Remove ' + esc(x.name) + '">Remove</button>' : '') + '</li>').join('') + '</ul><form class="gfrow" data-ownform><input class="field" id="wkown" maxlength="60" placeholder="Something else" aria-label="Something else to pack" autocomplete="off"><button type="submit" class="btn">Add</button><button type="button" class="btn" data-copy>Copy the list</button></form>';
      d.querySelector('[data-ownform]').onsubmit = (ev) => { ev.preventDefault(); const v = d.querySelector('#wkown').value.trim(); if (!v || p.own.length >= 40) return; p.own.push(v.replace(/[<>]/g, '')); keep(); drawPack(); d.querySelector('#wkown').focus(); }; };
    const again = (only) => { fill(p, only); drawDays(); drawPack(); keep(); };
    d.addEventListener('change', (ev) => { const t = ev.target; if (t.dataset.occ) { const i = +t.dataset.occ; p.days[i].occ = t.value; if (skips[p.id]) delete skips[p.id][i]; again([i]); const s = d.querySelector('[data-occ="' + i + '"]'); if (s) s.focus(); } else if (t.dataset.tick) { const k = t.dataset.tick; p.ticks = p.ticks.filter((x) => x !== k).concat(t.checked ? [k] : []); keep(); d.querySelector('[data-pack] h3 .m').textContent = d.querySelectorAll('[data-tick]:checked').length + ' of ' + d.querySelectorAll('[data-tick]').length; } });
    d.addEventListener('click', async (ev) => { const b = ev.target.closest('button'); if (!b) return; const s = b.dataset;
      if (s.show) { const x = p.days[+s.show]; d.close(); app().wearIds(x.ids); } else if (s.next) { const i = +s.next, k = skips[p.id] = skips[p.id] || {}, was = p.days[i].ids; (k[i] = k[i] || []).push(was.slice().sort().join(' ')); again([i]); if (!p.days[i].ids.length) { k[i] = []; p.days[i].ids = was; again([]); say('These were all the outfits for this day.'); } else say(''); const e = d.querySelector('[data-next="' + i + '"]'); if (e) e.focus(); }
      else if (s.rmown) { const at = +s.rmown; p.own.splice(at, 1); p.ticks = p.ticks.filter((x) => x !== 'o:' + at).map((x) => { const m = /^o:(\d+)$/.exec(x); return m && +m[1] > at ? 'o:' + (m[1] - 1) : x; }); keep(); drawPack(); }
      else if ('copy' in s) { try { await navigator.clipboard.writeText(p.place + ', ' + whenOf(p) + '\n' + D.pack(p, me().pieces).map((x) => (p.ticks.indexOf(x.id) >= 0 ? '[x] ' : '[ ] ') + x.name).join('\n')); say('Copied.'); } catch (e) { say('The browser did not allow copying.'); } }
      else if ('back' in s) list(); else if ('del' in s) { const at = plans().indexOf(p); plans().splice(at, 1); save(); d.close(); app().slip('Deleted: ' + p.place + '.', () => { plans().push(p); save(); }); }
      else if ('wx' in s) { b.disabled = true; say('Getting the weather…'); let n = 0; const ch = []; for (let i = 0; i < p.days.length; i++) { if (p.days[i].day < today()) continue; const w = await weather(p.place, p.days[i].day); if (!w) continue; n++; const o = p.days[i].wx; if (!o || Math.abs(o.lo - w.lo) + Math.abs(o.hi - w.hi) >= 6 || (o.rain >= 45) !== (w.rain >= 45)) ch.push(i); p.days[i].wx = w; } b.disabled = false; if (!d.isConnected) return; if (n) again(ch); say(!n ? 'The weather could not be updated. Check your connection.' : ch.length ? 'Updated. New outfits for ' + ch.map((i) => wday(p.days[i].day)).join(', ') + '.' : 'Updated. The outfits still fit.'); } });
    drawDays(); drawPack();
  }

  /* one line in Style me when a plan covers today */
  function now() { if (!app().isMe()) return ''; const p = plans().find((x) => x.days.some((d) => d.day === today() && d.ids.length)); if (!p) return ''; const x = p.days.find((d) => d.day === today()), l = x.ids.map(find).filter(Boolean); return l.length ? '<p class="note gftoday"><b>Planned for today:</b> ' + esc(l.slice(0, 3).map((q) => q.name).join(', ')) + '. <button type="button" class="link" data-gftoday="' + p.id + '">Show</button> <button type="button" class="link" data-gfplan="' + p.id + '">Open the plan</button></p>' : ''; }
  document.addEventListener('click', (ev) => { const c = (s) => ev.target.closest && ev.target.closest(s), a = c('[data-gfplan]'), b = c('[data-gftoday]'); if (!a && !b) return; ev.preventDefault(); ev.stopImmediatePropagation(); const menu = document.getElementById('whomenu'); if (menu) { menu.remove(); document.getElementById('whobtn').setAttribute('aria-expanded', 'false'); } if (b) { const p = plans().find((x) => x.id === b.dataset.gftoday), x = p && p.days.find((d) => d.day === today()); if (x) app().wearIds(x.ids); } else if (a.dataset.gfplan) open(a.dataset.gfplan); else list(); }, true);
  /* the shortcuts of the installed app (manifest.webmanifest): ?open=plan, clothes or diary */
  window.addEventListener('load', () => { const u = new URL(location.href), w = u.searchParams.get('open'); if (!w) return; u.searchParams.delete('open'); history.replaceState(history.state, '', u); setTimeout(() => { if (w === 'plan') list(); else if (w === 'diary') W.diary(); else if (w === 'clothes') app().wearIds([]); }, 300); });
  window.GFWeek = { list, open, now, make };
})();
