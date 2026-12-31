/* Joins two copies of a profile that were changed apart. window.GFMerge(base, mine, theirs) -> { me, renamed }
   base: the copy that both sides had at the last sync, or null. No network, no page: tests/wearabouts.test.mjs runs it in Node.
   A thing that only one side changed keeps that change. When both changed the same thing, the side that was saved last wins. */
(function (root) {
  'use strict';
  const J = (x) => JSON.stringify(x === undefined ? null : x), same = (a, b) => J(a) === J(b);
  const empty = (x) => x == null || x === '' || x === 0 || x === false || (Array.isArray(x) && !x.length) || (typeof x === 'object' && !Object.keys(x).length);
  const keyOf = (x) => (x && x.id != null ? 'i' + x.id : 'j' + J(x));

  function list(b, m, t, newer) {
    const map = (a) => new Map((Array.isArray(a) ? a : []).map((x) => [keyOf(x), x])), B = map(b), M = map(m), T = map(t), out = [];
    for (const [k, x] of M) {
      if (T.has(k)) { const y = T.get(k), o = B.get(k); out.push(same(x, y) || same(y, o) ? x : same(x, o) || newer === 't' ? y : x); }
      else if (!B.has(k) || !same(x, B.get(k))) out.push(x); // the other side deleted it, but it was changed here: keep it
    }
    for (const [k, y] of T) if (!M.has(k) && (!B.has(k) || !same(y, B.get(k)))) out.push(y);
    return out;
  }

  function merge(base, mine, theirs) {
    base = base || {}; mine = Object.assign({}, mine); theirs = theirs || {};
    const newer = (+theirs.updated || 0) > (+mine.updated || 0) ? 't' : 'm', renamed = {};
    /* ids are counted up on each device, so two new pieces can have the same id: the one from here gets another */
    const bp = new Set((base.pieces || []).map((p) => p.id)), tp = new Map((theirs.pieces || []).map((p) => [p.id, p]));
    const used = new Set([...(mine.pieces || []).map((p) => p.id), ...tp.keys()]);
    mine.pieces = (mine.pieces || []).map((p) => {
      const o = tp.get(p.id); if (!o || bp.has(p.id) || same(o, p)) return p;
      const y = p.id.split('.')[0]; let n = 1; while (used.has(y + '.' + String(n).padStart(2, '0'))) n++;
      const id = y + '.' + String(n).padStart(2, '0'); used.add(id); renamed[p.id] = id; return Object.assign({}, p, { id });
    });
    const me = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const b = base[k], m = mine[k], t = theirs[k];
      if (k === 'updated') me[k] = Math.max(+m || 0, +t || 0);
      else if (k === 'pieces' || k === 'log' || k === 'kept' || k === 'nots' || k === 'diary' || k === 'plans' || k === 'picks' || k === 'pickSets' || k === 'votes' || k === 'forgot' || k === 'asks') me[k] = list(b, m, t, newer);
      else if (same(m, t) || same(t, b)) me[k] = m;
      else if (same(m, b)) me[k] = t;
      else if (empty(m) !== empty(t) && !Object.keys(base).length) me[k] = empty(m) ? t : m; // the first sync of a device: a value goes before no value
      else me[k] = newer === 't' ? t : m;
    }
    return { me, renamed };
  }
  root.GFMerge = merge;
})(typeof window === 'undefined' ? globalThis : window);
