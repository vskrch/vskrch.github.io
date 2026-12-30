// Sends the sign-up email over SMTP, for the server on Node. Nodemailer is loaded at the first mail.
const LOCAL = /^(localhost|127\.0\.0\.1|::1)$/;

/** env.MAIL made from SMTP_URL and MAIL_FROM, or nothing: then sign-up is off. No log line holds a value or an address. */
export function mailer({ SMTP_URL, MAIL_FROM } = {}) {
  if (!SMTP_URL) return;
  let o, from;
  try {
    const u = new URL(SMTP_URL), host = u.hostname.replace(/^\[|\]$/g, ''), secure = u.protocol === 'smtps:', user = decodeURIComponent(u.username);
    from = MAIL_FROM || user; if (!/^smtps?:$/.test(u.protocol) || !host || !from) throw new Error();
    // TLS from the start (smtps) or before anything is sent (smtp), except to this computer. The time limits keep a silent mail server from holding the request
    o = { host, port: Number(u.port) || (secure ? 465 : 587), secure, requireTLS: !secure && !LOCAL.test(host), ...(user ? { auth: { user, pass: decodeURIComponent(u.password) } } : {}), dnsTimeout: 10000, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 };
  } catch { console.error('mail: SMTP_URL cannot be used (or no sender): sign-up is off'); return; }
  let transport = null;
  return async ({ to, subject, text, html }) => {
    transport ??= import('nodemailer').then((m) => m.default.createTransport(o));
    await (await transport).sendMail({ from, to: { name: '', address: to }, subject, text, html }); // as an object, the address is not read for names or lists
  };
}
