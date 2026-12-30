// The shop fetch for Node (the version on a computer, and node.mjs): a fetch that refuses private addresses.
import https from 'node:https';
import { lookup } from 'node:dns';
import { BlockList, isIP, isIPv6 } from 'node:net';

/* a shop is on the public internet. The address is checked at the moment of the connection, so that no name can lead to this computer or its network */
const HOME = new BlockList(); for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) HOME.addSubnet(a, n, 'ipv4'); for (const [a, n] of [['::', 127], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) HOME.addSubnet(a, n, 'ipv6');
export const isHome = (ip) => { const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip); return m ? HOME.check(m[1], 'ipv4') : HOME.check(ip, isIPv6(ip) ? 'ipv6' : 'ipv4') || /^::ffff:/i.test(ip); };
const safeLookup = (host, o, cb) => lookup(host, { ...o, all: true }, (e, list) => { if (e) return cb(e); const ok = list.filter((x) => !isHome(x.address)); if (!ok.length || ok.length < list.length) return cb(new Error('not a public address')); if (o.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family); });
// a bare address in the URL is not looked up, so it is checked here
export const shopGet = (url, { headers, signal }) => new Promise((ok, no) => { const host = new URL(url).hostname.replace(/^\[|\]$/g, ''); if (isIP(host) && isHome(host)) return no(new Error('not a public address')); https.get(url, { headers: { ...headers, 'accept-encoding': 'identity' }, signal, lookup: safeLookup }, (r) => ok({ status: r.statusCode, ok: r.statusCode >= 200 && r.statusCode < 300, headers: { get: (k) => r.headers[k] ?? null }, body: Object.assign(r, { cancel: async () => { r.destroy(); } }) })).on('error', no); });
