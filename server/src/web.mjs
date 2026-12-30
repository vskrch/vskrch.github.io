// What the web host needs around the handler: the address that the person asked for, and large answers. No packages.

/** The request with the address that was asked. vercel.json sends the server paths to /api/index with the path in ?__path=.
 *  Behind the host, the name and the protocol come from its forwarding headers. */
export function asked(req) {
  // an app may send a parameter named __path of its own: of several, the one that is a server path counts
  const url = new URL(req.url), paths = url.searchParams.getAll('__path'), path = paths.find((p) => /^\/?(v1\/|admin\/|oauth\/|\.well-known\/oauth-|mcp(\/|$)|health$)/.test(p)) ?? paths[0];
  const first = (name) => req.headers.get(name)?.split(',')[0].trim();
  const host = first('x-forwarded-host') || first('host') || url.host, proto = first('x-forwarded-proto') || url.protocol.slice(0, -1);
  let at = url;
  if (path != null && /^\/api(\/index(\.mjs)?)?\/?$/.test(url.pathname)) { url.searchParams.delete('__path'); url.pathname = `/${path.replace(/^\/+/, '')}`; }
  try { at = new URL(`${proto === 'http' ? 'http' : 'https'}://${host}${url.pathname}${url.search}`); } catch { /* a broken host header: the address stays */ }
  if (at.href === req.url) return req;
  return new Request(at, { method: req.method, headers: req.headers, ...(req.body && !['GET', 'HEAD'].includes(req.method) ? { body: req.body, duplex: 'half' } : {}) });
}

/** A buffered answer may be at most 4.5 MB on Vercel, a streamed one more. A large answer goes out in pieces. */
export async function inPieces(res, over = 1e6, size = 65536) {
  if (!res.body) return res;
  const bytes = new Uint8Array(await res.arrayBuffer()), init = { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) };
  if (bytes.length <= over) return new Response(bytes, init);
  init.headers.delete('content-length'); let at = 0;
  return new Response(new ReadableStream({ pull(c) { c.enqueue(bytes.subarray(at, at += size)); if (at >= bytes.length) c.close(); } }), init);
}
