// Sign-up by email: the parts of it that need no store. A guest gets one code by email, which works for 24 hours (api.mjs asks, pg.mjs keeps).
export const HOURS = 24, LASTS = HOURS * 36e5;
// at most so many codes in any 24 hours: for one address, one IP and the whole server
const MOST = { address: 3, ip: 10, all: 100 };
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

// one plain address in printable ASCII. No quotes, brackets, commas or other signs that a mail program could read as a second address or a comment
const PLAIN = /^[A-Za-z0-9!#$%&*+/=?^_`{|}~.-]+@[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/;
export const address = (s) => { const a = typeof s === 'string' ? s.trim() : ''; return a.length <= 254 && PLAIN.test(a) ? a : ''; };

/** A guest's id is a UUID with version digit 8, an invited person's has 4: so the rows of a guest are known also when the person is gone. */
export const guestId = () => { const id = crypto.randomUUID(); return `${id.slice(0, 14)}8${id.slice(15)}`; };
// 30 symbols that are not mistaken for one another. A byte of 240 or more is drawn again, so that each symbol is as likely
const ABC = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export function guestCode() {
  let s = ''; while (s.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 240 && s.length < 16) s += ABC[b % 30];
  return s.match(/.{4}/g).join('-');
}

async function keyed(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
const ipOf = (req) => req.headers.get('x-real-ip')?.trim() || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'none';

/** What is counted, each with its most. Of the address and the IP only a hash with the key is kept. */
export async function limits(req, secret, email) {
  const one = async (kind, v) => [`signup:${kind}:${await keyed(secret, `${kind}:${v}`)}`, MOST[kind]];
  return [await one('address', email.toLowerCase()), await one('ip', ipOf(req)), ['signup:all', MOST.all]];
}

/** The count of one IP for another use (name), apart from the counts of sign-up. */
export const byIp = async (req, secret, name) => `${name}:ip:${await keyed(secret, `${name}:${ipOf(req)}`)}`;

/** The email. Nothing that the person typed is in it. */
export function letter(origin, code) {
  const link = `${origin}/#join=${encodeURIComponent(origin)}~${code}`, safe = link.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const about = [`The code works for ${HOURS} hours. Then it and the copy of your closet on the server are deleted.`, 'Keep it private: whoever has the code or the link can use it.', 'If you did not ask for this, ignore this email.'];
  return {
    subject: 'Your Wearabouts code',
    text: `Your Wearabouts code:\n\n${code}\n\nOr open this link to sign in:\n${link}\n\n${about.join('\n')}\n`,
    html: `<p>Your Wearabouts code:</p><p style="font:bold 22px monospace">${code}</p><p><a href="${safe}">Sign in to Wearabouts</a></p><p style="word-break:break-all">${safe}</p>${about.map((x) => `<p>${x}</p>`).join('')}`,
  };
}
