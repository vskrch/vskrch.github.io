// Reads one product page, or one product picture, of a shop. For server/ and local/. It asks as itself, once, and takes a no for a no:
// a shop that does not let programs read its pages is not read.
import '../../public/wearabouts/js/shopkit.js';
const G = globalThis.GFShop, UA = 'Wearabouts/1.0 (+https://github.com/vskrch/vskrch.github.io; reads one product page for a person)';
const no = (m) => Object.assign(new Error(m), { status: 422, code: 'failed' });

/** most: the largest picture, in bytes. get(url, { headers, signal }) is fetch, or a fetch that refuses private addresses. */
export async function readShop(address, wantImage, get = fetch, most = 6e6) {
  let url = String(address ?? ''), r; const signal = AbortSignal.timeout(12000);
  for (let hop = 0; ; hop++) {
    if (!(wantImage ? G.picture(url) : G.link(url))) throw no('This is not the address of a shop.'); if (hop > 4) throw no('The shop sent the request in a circle.');
    try { r = await get(url, { redirect: 'manual', signal, headers: { 'user-agent': UA, accept: wantImage ? 'image/avif,image/webp,image/png,image/jpeg' : 'text/html', 'accept-language': 'en;q=0.8,*;q=0.5' } }); } catch { throw no('The shop did not answer.'); }
    const to = r.status >= 300 && r.status < 400 && r.headers.get('location'); if (!to) break; await r.body?.cancel().catch(() => {}); try { url = new URL(to, url).href; } catch { throw no('The shop did not answer.'); }
  }
  const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!r.ok) throw no(r.status === 404 || r.status === 410 ? 'This product is no longer there.' : 'The shop does not let this server read the page.'); if (wantImage ? !/^image\/(jpeg|png|webp|avif)$/.test(type) : type !== 'text/html') throw no('This is not ' + (wantImage ? 'a picture.' : 'a product page.'));
  const max = wantImage ? most : 4e6, parts = []; let n = 0; for await (const c of r.body ?? []) { n += c.length; if (n > max) { if (wantImage) throw no('The picture is too large.'); break; } parts.push(c); }
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer()); if (!wantImage) return { ...G.product(new TextDecoder().decode(bytes), url), url: G.link(url)?.url ?? '' };
  let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { type, data: btoa(s) };
}
