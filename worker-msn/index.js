/* Conversation MSN : POST {message, email, token} = un e-mail envoyé à Tathan.
   L'adresse de destination reste ici (secrets), jamais dans la page. */
const ORIGINS = /^(https:\/\/(www\.)?mnkway\.com|http:\/\/localhost(:\d+)?)$/;
const DAY = 24 * 3_600_000;
const MAX_VISITOR = 5, MAX_TOTAL = 100;      // e-mails par 24 h
const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/* Un abonné IPv6 possède tout un /64 : on ne garde que ce préfixe. */
function network(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - start.length - end.length;
  return [...start, ...Array(zeros).fill('0'), ...end].slice(0, 4).join(':');
}
async function senderId(ip, salt) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + network(ip)));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function isHuman(token, ip, secret) {
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret, response: token, remoteip: ip }),
  });
  return (await res.json()).success === true;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const headers = { vary: 'origin', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (ORIGINS.test(origin)) {
      headers['access-control-allow-origin'] = origin;
      headers['access-control-allow-headers'] = 'content-type';
    }
    const reply = (body, status = 200) => Response.json(body, { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply({ error: 'method' }, 405);
    if (!ORIGINS.test(origin)) return reply({ error: 'origin' }, 403);
    if (!env.SALT || !env.TURNSTILE_SECRET || !env.MAIL_TO || !env.MAIL_FROM) return reply({ error: 'config' }, 500);
    if (+request.headers.get('content-length') > 20_000) return reply({ error: 'invalid' }, 413);

    const { message, email = '', token } = await request.json().catch(() => null) || {};
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) return reply({ error: 'invalid' }, 400);
    if (typeof email !== 'string' || (email && (email.length > 200 || !EMAIL.test(email)))) return reply({ error: 'email' }, 400);
    if (typeof token !== 'string' || !token || token.length > 2048) return reply({ error: 'robot' }, 403);

    const ip = request.headers.get('cf-connecting-ip') || 'local';
    try {
      if (!await isHuman(token, ip, env.TURNSTILE_SECRET)) return reply({ error: 'robot' }, 403);
      const sender = await senderId(ip, env.SALT), now = Date.now();
      /* On garde seulement qui (hash) et quand, jamais le texte. */
      await env.DB.prepare('DELETE FROM msn WHERE created_at <= ?').bind(now - DAY).run();
      const { meta } = await env.DB.prepare(
        `INSERT INTO msn SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM msn WHERE sender = ?1) < ?3
         AND (SELECT COUNT(*) FROM msn) < ?4`
      ).bind(sender, now, MAX_VISITOR, MAX_TOTAL).run();
      if (!meta.changes) return reply({ error: 'limit' }, 429);
      await env.MAIL.send({
        from: env.MAIL_FROM, to: env.MAIL_TO,
        ...(email && { replyTo: email }),
        subject: 'Nouveau message MSN depuis mnkway.com',
        text: `${message.trim()}\n\n--\n${email ? `Répondre à : ${email}` : 'Pas d\'adresse laissée.'}`,
      });
      return reply({ sent: true });
    } catch (e) { console.error(e?.code || '', e?.message || e); return reply({ error: 'busy' }, 502); }
  },
};
