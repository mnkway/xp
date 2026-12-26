/* Boîte à suggestions : GET = liste des piles, POST {id, token} = un vote.
   Le visiteur n'envoie jamais de texte libre : seulement un identifiant de jeu,
   vérifié auprès de Wikidata, qui fournit aussi le nom affiché. */
const ORIGINS = /^(https:\/\/(www\.)?mnkway\.com|http:\/\/localhost(:\d+)?)$/;
const MAX_VOTES_PER_DAY = 30;
const DAY = 86_400_000;
/* jeu, remake, remaster, compilation, extension, DLC, reboot, jeu libre */
const GAME_TYPES = new Set(['Q7889', 'Q4393107', 'Q65963104', 'Q16070115',
  'Q209163', 'Q1066707', 'Q111223304', 'Q21125433']);

/* Un abonné IPv6 possède tout un /64 : on ne garde que ce préfixe. */
function network(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - start.length - end.length;
  return [...start, ...Array(zeros).fill('0'), ...end].slice(0, 4).join(':');
}

async function voterId(ip, salt) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + network(ip)));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function isHuman(token, ip, secret) {
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret, response: token, remoteip: ip }),
  });
  return (await res.json()).success === true;
}

/* Nom du jeu, ou null si l'identifiant n'est pas un jeu vidéo. */
async function gameName(db, id) {
  const known = await db.prepare('SELECT label FROM votes WHERE game_id = ? LIMIT 1').bind(id).first('label');
  if (known) return known;
  const res = await fetch('https://www.wikidata.org/w/api.php?' + new URLSearchParams({
    action: 'wbgetentities', ids: id, props: 'labels|claims', languages: 'fr|mul|en', format: 'json',
  }), { headers: { 'user-agent': 'suggestion-box/1.0' } });
  if (!res.ok) throw new Error(`Wikidata ${res.status}`);
  const entity = (await res.json()).entities?.[id];
  const types = (entity?.claims?.P31 || []).map(c => c.mainsnak.datavalue?.value.id);
  if (!types.some(t => GAME_TYPES.has(t))) return null;
  const { fr, mul, en } = entity.labels;
  return (fr || mul || en)?.value.slice(0, 100) || null;
}

/* MIN(created_at) : SQLite prend le label du premier vote. */
async function list(db) {
  const { results } = await db.prepare(
    `SELECT game_id AS id, label, COUNT(*) AS votes, MIN(created_at) AS first
     FROM votes WHERE game_id NOT IN (SELECT game_id FROM blocked)
     GROUP BY game_id ORDER BY votes DESC, first LIMIT 60`
  ).all();
  return results.map(({ id, label, votes }) => ({ id, label, votes }));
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
    if (request.method === 'GET') return reply({ suggestions: await list(env.DB) });
    if (request.method !== 'POST') return reply({ error: 'method' }, 405);
    if (!ORIGINS.test(origin)) return reply({ error: 'origin' }, 403);
    if (!env.SALT || !env.TURNSTILE_SECRET) return reply({ error: 'config' }, 500);

    const body = await request.json().catch(() => null);
    const { id, token } = body || {};
    if (typeof id !== 'string' || !/^Q[1-9]\d{0,11}$/.test(id)) return reply({ error: 'invalid' }, 400);
    if (typeof token !== 'string' || !token || token.length > 2048) return reply({ error: 'robot' }, 403);

    const ip = request.headers.get('cf-connecting-ip') || 'local';
    let label;
    const voter = await voterId(ip, env.SALT);
    const now = Date.now();
    try {
      if (!await isHuman(token, ip, env.TURNSTILE_SECRET)) return reply({ error: 'robot' }, 403);
      const recent = await env.DB.prepare(
        'SELECT COUNT(*) AS n FROM votes WHERE voter = ? AND created_at > ?'
      ).bind(voter, now - DAY).first('n');
      if (recent >= MAX_VOTES_PER_DAY) return reply({ error: 'limit' }, 429);
      const blocked = await env.DB.prepare('SELECT 1 AS n FROM blocked WHERE game_id = ?').bind(id).first('n');
      label = blocked ? null : await gameName(env.DB, id);
    } catch { return reply({ error: 'busy' }, 502); }
    if (!label) return reply({ error: 'invalid' }, 400);

    const { meta } = await env.DB.prepare(
      'INSERT OR IGNORE INTO votes VALUES (?, ?, ?, ?)'
    ).bind(id, label, voter, now).run();
    return reply({ added: meta.changes > 0, suggestions: await list(env.DB) });
  },
};
