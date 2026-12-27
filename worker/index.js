/* Boîte à suggestions : GET = liste des piles, POST {id, token} = un vote,
   POST {id, remove: true} = retirer son vote.
   Le visiteur n'envoie jamais de texte libre : seulement un identifiant de jeu,
   vérifié auprès de Wikidata, qui fournit aussi le nom affiché. */
const ORIGINS = /^(https:\/\/(www\.)?mnkway\.com|http:\/\/localhost(:\d+)?)$/;
const MAX_VOTES = 3;               // par connexion, sur 48 h glissantes
const WINDOW = 48 * 3_600_000;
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

/* Les piles, celles du visiteur (mine), ses votes restants (left)
   et, s'il n'en a plus, le temps en ms avant le prochain (wait).
   MIN(created_at) : SQLite prend le label du premier vote. */
async function state(db, voter) {
  const now = Date.now();
  const [piles, used] = await db.batch([
    db.prepare(
      `SELECT game_id AS id, label, COUNT(*) AS votes, SUM(voter = ?) AS mine, MIN(created_at) AS first
       FROM votes WHERE game_id NOT IN (SELECT game_id FROM blocked)
       GROUP BY game_id ORDER BY votes DESC, first LIMIT 60`
    ).bind(voter),
    db.prepare(
      'SELECT created_at FROM votes WHERE voter = ? AND created_at > ? ORDER BY created_at DESC LIMIT ?'
    ).bind(voter, now - WINDOW, MAX_VOTES),
  ]);
  const left = MAX_VOTES - used.results.length;
  return {
    suggestions: piles.results.map(({ id, label, votes, mine }) => ({ id, label, votes, mine: mine === 1 })),
    left,
    wait: left ? 0 : used.results.at(-1).created_at + WINDOW - now,
  };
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
    if (!['GET', 'POST'].includes(request.method)) return reply({ error: 'method' }, 405);
    if (request.method === 'POST' && !ORIGINS.test(origin)) return reply({ error: 'origin' }, 403);
    if (!env.SALT || !env.TURNSTILE_SECRET) return reply({ error: 'config' }, 500);

    const ip = request.headers.get('cf-connecting-ip') || 'local';
    const voter = await voterId(ip, env.SALT);
    if (request.method === 'GET') return reply(await state(env.DB, voter));

    const body = await request.json().catch(() => null);
    const { id, token, remove } = body || {};
    if (typeof id !== 'string' || !/^Q[1-9]\d{0,11}$/.test(id)) return reply({ error: 'invalid' }, 400);

    if (remove === true) {
      const { meta } = await env.DB.prepare('DELETE FROM votes WHERE game_id = ? AND voter = ?').bind(id, voter).run();
      return reply({ removed: meta.changes > 0, ...await state(env.DB, voter) });
    }

    if (typeof token !== 'string' || !token || token.length > 2048) return reply({ error: 'robot' }, 403);
    try {
      if (!await isHuman(token, ip, env.TURNSTILE_SECRET)) return reply({ error: 'robot' }, 403);
      const before = await state(env.DB, voter);
      const voted = await env.DB.prepare('SELECT 1 AS n FROM votes WHERE game_id = ? AND voter = ?').bind(id, voter).first('n');
      if (voted) return reply({ added: false, ...before });
      if (!before.left) return reply({ error: 'limit', ...before }, 429);
      const blocked = await env.DB.prepare('SELECT 1 AS n FROM blocked WHERE game_id = ?').bind(id).first('n');
      const label = blocked ? null : await gameName(env.DB, id);
      if (!label) return reply({ error: 'invalid' }, 400);

      /* La limite est revérifiée dans l'INSERT : deux votes simultanés ne la dépassent pas. */
      const now = Date.now();
      const { meta } = await env.DB.prepare(
        `INSERT OR IGNORE INTO votes SELECT ?1, ?2, ?3, ?4
         WHERE (SELECT COUNT(*) FROM votes WHERE voter = ?3 AND created_at > ?5) < ?6`
      ).bind(id, label, voter, now, now - WINDOW, MAX_VOTES).run();
      const after = await state(env.DB, voter);
      if (!meta.changes) return reply({ error: 'limit', ...after }, 429);
      return reply({ added: true, ...after });
    } catch { return reply({ error: 'busy' }, 502); }
  },
};
