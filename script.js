let zTop = 1000;
const POPUPS = ['win-pc', 'win-insta', 'win-suggest', 'win-kits', 'win-msn'];
const SITE = new URL('.', document.querySelector('script[src$="script.js"]').src);

/* URL du serveur de votes (dossier worker/). Vide = la boîte à suggestions reste cachée. */
const SUGGEST_API = location.hostname === 'localhost' ? 'http://localhost:8787' : 'https://mnkway-suggestions.gogeto2000.workers.dev';
/* Serveur qui transforme un message MSN en e-mail (dossier worker-msn/) */
const MSN_API = location.hostname === 'localhost' ? 'http://localhost:8788' : 'https://mnkway-msn.gogeto2000.workers.dev';
/* Clé publique Turnstile (anti-robots). En local : clé de test officielle de Cloudflare. */
const TURNSTILE_KEY = location.hostname === 'localhost' ? '1x00000000000000000000AA' : '0x4AAAAAAHDMqgt0DZk3L3pM';

/* ─────────────── Jeux list ─────────────── */
const gameSlugs = [
  'The_Legend_Of_Zelda_A_Link_To_The_Past',
  'The_Legend_Of_Zelda',
  'God_Of_War_Ragnaröck',
  'God_Of_War_(2018)',
  'Gregory_Horror_Show',
  'God_Of_War_Trilogie',
  'Metroid_Prime',
  'Sin_&_Punishment_Star_Successor',
  'Super_Metroid',
  'Baroque',
  "Demon's_Souls",
  "Xanadu_Next",
  'Bloodborne',
  'Castlevania_Symphony_Of_The_Night',
  'Resident_Evil_Revelations',
  'Resident_Evil_4',
  'Resident_Evil_3',
  'Resident_Evil_2',
  'Ico',
  'Resident_Evil_0',
  'Resident_Evil',
  "Asura's_Wrath",
  'Metal_Gear_Solid_4',
  'Last_of_Us_Part_II',
  'Zelda_Skyward_Sword',
  "Zelda_Majora's_Mask",
  'Zelda_Ocarina_of_Time',
  'Devil_May_Cry_5',
  'Devil_May_Cry_4',
  'Devil_May_Cry_3',
  'Metal_Gear_Solid_V',
  'Metal_Gear_Solid_3',
  'Metal_Gear_Solid_2',
  'Metal_Gear_Solid_1',
  'Shenmue_I_et_II',
  /*'Devil_May_Cry',
  'Devil_May_Cry_2',
  
  
  */
];

/* ──────────────────────────────────────────
   Helpers for broken-overlay & separator
   ────────────────────────────────────────── */
function updateSeparator() {
  const sep  = document.getElementById('separator');
  if(!sep) return;                           // pages des jeux : une seule fenêtre
  const wins = [...document.querySelectorAll('.xp-window')];
  const visible = wins.filter(w => getComputedStyle(w).display !== 'none');
  sep.style.display = visible.length > 1 ? 'block' : 'none';
  visible.length === 0 ? showBrokenOverlay() : hideBrokenOverlay();
}
function hideBrokenOverlay() {
  document.getElementById('broken-overlay').classList.remove('visible');
}
function showBrokenOverlay() {
  document.getElementById('broken-overlay').classList.add('visible');
}

/* ─────────────── Window bootstrapping ─────────────── */
function setupWindow(win) {
  const btnMin   = win.querySelector('.minimize');
  const btnMax   = win.querySelector('.maximize');
  const btnClose = win.querySelector('.close');
  const titlebar = win.querySelector('.titlebar');

  const isPopup  = POPUPS.includes(win.id);
  const xpIcon   = ()=>{                     // le même dans le titre et la barre des tâches
    const img = document.createElement('img');
    img.className = 'xp-icon'; img.alt = '';
    img.src = new URL(`images/xp/${win.dataset.icon || 'game'}.png`, SITE).href;
    return img;
  };
  titlebar.querySelector('.title-text').before(xpIcon());
  let task;                                  // bouton dans la barre des tâches

  /* Comme sous XP : la fenêtre cliquée passe devant, les autres restent ouvertes derrière.
     Les grandes fenêtres de la page avancent ensemble, sinon une petite se glisse entre elles. */
  function bringToFront() {
    if(!isPopup){
      zTop++;
      document.querySelectorAll('.xp-window').forEach(w=>{ if(!POPUPS.includes(w.id)) w.style.zIndex = zTop; });
    }
    win.style.zIndex = ++zTop;
    markTasks();
  }
  const isFront  = () => win.style.display!=='none' && +win.style.zIndex===zTop;
  function markTasks(){
    document.querySelectorAll('.taskbar-btn').forEach(b=>{
      b.classList.toggle('active', b.isFront());
      if(b.isFront()) b.classList.remove('alert');
    });
  }
  function minimize(){ win.style.display='none'; addTask(); markTasks(); updateSeparator(); }
  function addTask(){
    if(task) return;
    task=document.createElement('button');
    task.className='taskbar-btn';
    const label=document.createElement('span');
    label.textContent=task.title=win.dataset.title || 'Fenêtre';
    task.append(xpIcon(), label);
    task.isFront=isFront;
    task.addEventListener('click',()=>{
      if(isFront()) return minimize();
      win.style.display='';
      if(!isPopup) removeTask();             // les petites gardent leur bouton tant qu'elles sont ouvertes
      bringToFront(); updateSeparator();
    });
    document.getElementById('taskbar').append(task);
  }
  function removeTask(){ task?.remove(); task=undefined; }
  win.addTask = addTask;
  win.isOpen  = () => !!task;                // ouverte, même réduite
  win.alert   = () => { if(!isFront()) task?.classList.add('alert'); };   // clignote en orange
  win.addEventListener('mousedown', bringToFront);
  win.bringToFront = bringToFront;

  /* DRAG for popup windows */
  if (isPopup) {
    let isDragging=false, offsetX=0, offsetY=0;
    titlebar.addEventListener('mousedown', e=>{
      if (e.button!==0||win.classList.contains('maximized')) return;
      isDragging=true; bringToFront();
      const rect = win.getBoundingClientRect();
      win.style.position='fixed'; win.style.margin='0';
      win.style.left=`${rect.left}px`;
      win.style.top =`${rect.top}px`;
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      document.addEventListener('mousemove', onDrag);
      document.addEventListener('mouseup',   stopDrag);
      e.preventDefault();
    });
    function onDrag(e){
      if(!isDragging) return;
      win.style.left=`${e.clientX-offsetX}px`;
      win.style.top =`${Math.max(0, e.clientY-offsetY)}px`;
    }
    function stopDrag(){
      isDragging=false;
      document.removeEventListener('mousemove', onDrag);
      document.removeEventListener('mouseup',   stopDrag);
    }
  }

  /* Resize handle */
  let isResizing=false, startW=0, startH=0, startX=0, startY=0;
  const minW=200, minH=100;
  const handle=document.createElement('div');
  handle.className='resize-handle br';
  win.appendChild(handle);
  handle.addEventListener('mousedown', e=>{
    if(e.button!==0) return;
    isResizing=true; bringToFront();
    const rect=win.getBoundingClientRect();
    startW=rect.width; startH=rect.height;
    startX=e.clientX; startY=e.clientY;
    document.addEventListener('mousemove', onResize);
    document.addEventListener('mouseup',   stopResize);
    e.stopPropagation(); e.preventDefault();
  });
  function onResize(e){
    if(!isResizing) return;
    win.style.width  = `${Math.max(minW, startW + e.clientX - startX)}px`;
    win.style.height = `${Math.max(minH, startH + e.clientY - startY)}px`;
  }
  function stopResize(){
    isResizing=false;
    document.removeEventListener('mousemove', onResize);
    document.removeEventListener('mouseup',   stopResize);
  }

  /* Controls: maximize / minimize / close */
  btnMax.addEventListener('click', e=>{
    e.stopPropagation();
    win.classList.toggle('maximized');
    bringToFront();
  });
  btnMin.addEventListener('click', e=>{ e.stopPropagation(); minimize(); });
  btnClose.addEventListener('click', e=>{
    e.stopPropagation();
    removeTask();
    if(isPopup) win.style.display='none';
    else win.remove();
    updateSeparator();
  });
}

/* ───────── Twitch status + avatar hover swap ───────── */
const profileEl  = document.querySelector('.profile');
const statusText = document.getElementById('stream-text');
const avatarWrapper = document.querySelector('.avatar-wrapper');
const avatarImg     = avatarWrapper?.querySelector('.avatar');
const defaultAvatar = avatarImg?.src;

function showStatus(online){
  profileEl.classList.toggle('online',  online);
  profileEl.classList.toggle('offline', !online);
  statusText.textContent = online ? 'En Stream' : 'Pas en Stream';
}

/* Live check: answers "1 hour, 56 minutes" or "mnkway is offline" */
async function fetchLive(){
  const res  = await fetch('https://decapi.me/twitch/uptime/mnkway', {
    cache:'no-store', signal:AbortSignal.timeout(8000)
  });
  const text = (await res.text()).trim();
  if(res.ok && /^\d+ (second|minute|hour|day|week)/i.test(text)) return true;
  if(res.ok && /is offline$/i.test(text)) return false;
  throw new Error(`Unexpected answer: ${text.slice(0,80)}`);
}

/* Backup: the JSON from the GitHub Action, which can be hours old */
async function fetchBackup(){
  const res = await fetch('./twitch-status.json?ts='+Date.now());
  const { online, checked } = await res.json();
  if(Date.now() - Date.parse(checked) > 30*60_000) throw new Error('Backup status too old');
  return online;
}

async function loadStatus(){
  try { showStatus(await fetchLive().catch(fetchBackup)); }
  catch(e){ console.warn('Could not load Twitch status', e); }
}

// initial + every minute (page d'accueil seulement)
if(profileEl){
  loadStatus();
  setInterval(loadStatus, 60_000);
}

// swap only the IMG on hover—no transform applied
avatarWrapper?.addEventListener('mouseenter', ()=>{
  const isOnline = profileEl.classList.contains('online');
  avatarImg.src = isOnline
    ? 'images/twitchon.jpg'
    : 'images/twitchoff.jpg';
});
avatarWrapper?.addEventListener('mouseleave', ()=>{
  avatarImg.src = defaultAvatar;
});

/* ───────── Primary link cards ───────── */
const primaryCards = document.querySelectorAll('.links.primary .link-card');
primaryCards.forEach(c=>{
  c.addEventListener('click', goToLink);
});

function openPopup(id){
  const win=document.getElementById(id);
  win.classList.remove('maximized');
  win.style.display=''; win.addTask(); win.bringToFront();
  win.style.position='fixed'; win.style.transition='none';
  updateSeparator();
  requestAnimationFrame(()=>{
    const {width:w, height:h}=win.getBoundingClientRect();
    win.style.left=`${(innerWidth-w)/2}px`;
    win.style.top =`${Math.max(0,(innerHeight-42-h)/2)}px`;   // 42 = barre des tâches
  });
}

function goToLink(){
  const dest=this.dataset.link;
  if(dest==='mon-pc') return openPopup('win-pc');
  if(dest==='insta')  return openPopup('win-insta');
  if(dest==='model-kits') return openPopup('win-kits');
  const urlMap = {
    twitter:'https://x.com/MNKway_',
    'chaine-vod':'https://www.youtube.com/@mnkway/featured',
    letterboxd:'https://letterboxd.com/mnkway/',
    mangacollec:'https://www.mangacollec.com/user/mnkway/collection',
    tiktok:'https://www.tiktok.com/@devilmnkway'
  };
  if(urlMap[dest]) { window.open(urlMap[dest], '_blank'); return; }
  if(dest.startsWith('jeux/')) {
    window.location.href = `${dest}/game.html`;
    return;
  }
  window.location.href=`${dest}`;
}

/* ───────── Auto-load & search jeux ───────── */
function autoLoadJeux(){
  const c = document.getElementById('jeux-list');
  gameSlugs.forEach(slug=>{
    const label = slug.replace(/_/g,' ');
    const card  = document.createElement('div');
    card.className    ='link-card';
    card.dataset.link =`jeux/${slug}`;
    card.innerHTML    =`<span class="text">${label}</span>`;
    card.addEventListener('click',goToLink);
    c.appendChild(card);
  });
}
function setupJeuxSearch(){
  const input = document.getElementById('game-search');
  if(!input) return;
  input.addEventListener('input',()=>{
    const q=input.value.trim().toLowerCase();
    document.querySelectorAll('#jeux-list .link-card').forEach(card=>{
      const title=card.querySelector('.text').textContent.toLowerCase();
      card.style.display= title.includes(q)?'':'none';
    });
  });
}

/* ───────── Anti-robots : Cloudflare Turnstile, chargé au premier vote ───────── */
let turnstileReady;
function humanToken(box){
  turnstileReady ??= new Promise((ok, ko)=>{
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = ok;
    script.onerror = ()=>{ turnstileReady = undefined; script.remove(); ko(new Error()); };
    document.head.append(script);
  });
  return turnstileReady.then(()=>new Promise((ok, ko)=>{
    const id = turnstile.render(box, {
      sitekey:TURNSTILE_KEY, appearance:'interaction-only', language:'fr',
      callback:token=>{ ok(token); turnstile.remove(id); },
      'error-callback':()=>{ ko(new Error()); turnstile.remove(id); return true; }
    });
  }));
}

/* Vrais jeux uniquement : recherche dans Wikidata, base libre et sans clé */
async function searchGames(text){
  const res = await fetch('https://www.wikidata.org/w/api.php?' + new URLSearchParams({
    action:'wbsearchentities', format:'json', origin:'*', type:'item',
    language:'fr', uselang:'fr', limit:30, search:text
  }), { signal:AbortSignal.timeout(8000) });
  if(!res.ok) throw new Error();
  return (await res.json()).search
    .filter(g=>/^(jeu vidéo|extension|remake|remaster|compilation|video game|\d{4} .*video game)/i.test(g.description||''))
    .slice(0,5)
    .map(g=>({ id:g.id, label:g.label, year:g.description.match(/\b(19|20)\d\d\b/)?.[0] || '' }));
}

/* ───────── Boîte à suggestions ───────── */
const toKey = s => s.normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');

function setupSuggestions(){
  if(!SUGGEST_API) return;
  const win      = document.getElementById('win-suggest');
  const openBtn  = document.getElementById('suggest-open');
  const envelope = document.getElementById('envelope');
  const flap     = envelope.querySelector('.env-flap');
  const form     = document.getElementById('suggest-form');
  const input    = form.elements.game;
  const piles    = document.getElementById('piles');
  const message  = document.getElementById('suggest-message');
  const toggle   = document.getElementById('suggest-toggle');
  const ERRORS   = {
    invalid:'Ce jeu ne passe pas.',
    robot:  'Tu ressembles à un robot, réessaie.'
  };
  const results  = document.getElementById('suggest-results');
  const human    = document.getElementById('suggest-human');
  let busy = false, picked = null, typing;

  async function api(options){
    const res  = await fetch(SUGGEST_API, { signal:AbortSignal.timeout(8000), ...options });
    const data = await res.json();
    if(data.error==='limit') return data;
    if(!res.ok) throw new Error(ERRORS[data.error] || '');
    return data;
  }
  const icon = name => {
    const img = document.createElement('img');
    img.className = 'xp-icon'; img.src = `images/xp/${name}.png`; img.alt = '';
    return img;
  };
  const say = (text, type='info') => message.replaceChildren(...(text ? [icon(type), text] : []));
  /* « 45 h », ou « 20 min » pour la dernière heure */
  const delay = ms => ms>3_600_000 ? `${Math.ceil(ms/3_600_000)} h` : `${Math.max(1, Math.ceil(ms/60_000))} min`;
  const votesLeft = ({ left, wait }) => left
    ? `Il te reste ${left} vote${left>1?'s':''}.`
    : `Tes 3 votes sont utilisés : prochain vote dans ${delay(wait)}, ou retires-en un.`;
  const oops = e => say(Object.values(ERRORS).includes(e.message)
    ? e.message : 'La boîte est coincée, réessaie plus tard.', 'warning');

  function openEnvelope(open){
    envelope.classList.toggle('open', open);
    form.inert = !open;
    results.replaceChildren();
    flap.disabled = open;
    if(open) input.focus({ preventScroll:true });
  }
  function showPiles(show){
    piles.hidden = !show;
    envelope.hidden = show;
    scrollLongNames();
    toggle.replaceChildren(icon(show ? 'write' : 'pages'), show ? 'Écrire une suggestion' : 'Voir les suggestions');
  }

  /* Plus il y a de votes, plus le tas de papier est haut */
  function render(list, dropped){            // dropped : jeu dont la dernière feuille tombe
    const total = list.reduce((n,g)=>n+g.votes, 0);
    const max   = Math.max(12, ...list.map(g=>g.votes));
    piles.replaceChildren(...list.map(({id,label,votes,mine})=>{
      const pile  = document.createElement('button');
      const stack = document.createElement('span');
      const name  = document.createElement('span');
      const count = document.createElement('small');
      pile.type = 'button'; pile.className = 'pile'; pile.classList.toggle('mine', mine); pile.setAttribute('aria-pressed', mine);
      pile.title = `${mine ? 'Retirer mon vote pour' : 'Voter pour'} ${label}`;
      stack.className = 'stack';
      for(let i=0; i<Math.ceil(votes/max*12); i++){
        const sheet = document.createElement('i');
        sheet.style.bottom = `${i*4}px`;
        sheet.style.left   = `${6+((i*37)%5-2)*2}px`;   // pile un peu de travers
        stack.append(sheet);
      }
      const text  = document.createElement('span');
      if(id===dropped) stack.lastChild.classList.add('drop');
      name.className = 'pile-name'; text.textContent = label; name.append(text);
      count.textContent = `${mine?'✓ ':''}${votes} vote${votes>1?'s':''} · ${Math.round(votes/total*100)} %`;
      pile.append(stack, name, count);
      pile.addEventListener('click', ()=>vote(id, mine));
      return pile;
    }));
    if(!list.length) piles.textContent = 'Aucune suggestion pour le moment.';
    scrollLongNames();
  }
  /* Un titre = une ligne ; s'il dépasse, il défile doucement (mesurable seulement si visible) */
  function scrollLongNames(){
    if(piles.hidden) return;
    piles.querySelectorAll('.pile-name').forEach(name=>{
      name.classList.remove('scroll');
      const extra = name.scrollWidth - name.clientWidth;
      if(extra<=0) return;
      name.style.setProperty('--extra', `${-extra}px`);
      name.style.setProperty('--time',  `${3+extra/15}s`);
      name.classList.add('scroll');
    });
  }

  async function vote(id, remove=false){
    if(busy) return false;
    busy = true; say('Un instant…');
    try {
      const data = await api({
        method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify(remove ? { id, remove } : { id, token:await humanToken(human) })
      });
      render(data.suggestions, data.added && id);
      if(data.error){ say(votesLeft(data), 'warning'); return false; }
      say((remove ? 'Vote retiré. ' : data.added ? 'Vote ajouté ! ' : 'Tu as déjà voté pour ce jeu. ') + votesLeft(data));
      return true;
    } catch(e){ oops(e); return false; }
    finally { busy = false; }
  }

  new ResizeObserver(scrollLongNames).observe(piles);   // fenêtre agrandie ou réduite
  openBtn.hidden = false;
  openBtn.addEventListener('click', ()=>{
    say(''); showPiles(false); openEnvelope(false);
    openPopup(win.id);
  });
  envelope.addEventListener('click', ()=>{
    if(!envelope.classList.contains('open')){ say(''); openEnvelope(true); }
  });
  /* On tape, on choisit dans la liste, on envoie */
  function pick(game){
    picked = game; input.value = game.label;
    results.replaceChildren(); say('');
  }
  input.addEventListener('input', ()=>{
    clearTimeout(typing); picked = null; results.replaceChildren();
    const text = input.value.trim();
    if(text.length<2) return;
    typing = setTimeout(async ()=>{
      let games;
      try { games = await searchGames(text); }
      catch(e){ return oops(e); }
      if(input.value.trim()!==text || picked || form.inert) return;   // réponse périmée
      say(games.length ? '' : 'Aucun jeu trouvé avec ce nom.');
      results.replaceChildren(...games.map(game=>{
        const btn  = document.createElement('button');
        const year = document.createElement('small');
        btn.type = 'button'; year.textContent = game.year;
        btn.append(game.label, ' ', year);
        btn.addEventListener('click', e=>{ e.stopPropagation(); pick(game); });
        return btn;
      }));
    }, 500);
  });
  form.addEventListener('submit', async e=>{
    e.preventDefault();
    if(!picked) return say('Choisis un jeu dans la liste.');
    if(gameSlugs.some(slug=>toKey(slug)===toKey(picked.label))) return say('Ce jeu est déjà sur le site !', 'warning');
    if(!await vote(picked.id)) return;
    input.value = ''; picked = null;
    openEnvelope(false);                       // la lettre rentre, puis on montre les piles
    setTimeout(()=>showPiles(true), 1000);
  });
  toggle.addEventListener('click', async ()=>{
    say('');
    if(!piles.hidden){ showPiles(false); openEnvelope(false); return; }
    try { const data = await api(); render(data.suggestions); showPiles(true); say(votesLeft(data)); }
    catch(e){ oops(e); }
  });
}

/* ───────── Model kits : tout vient de model-kits/kits.txt ───────── */
const KITS = new URL('model-kits/', SITE);
const KIT_TYPES = { EG:'Entry Grade', HG:'High Grade', RG:'Real Grade', MG:'Master Grade', PG:'Perfect Grade', SD:'Super Deformed' };

async function loadKits(){
  const res = await fetch(new URL('kits.txt', KITS), { cache:'no-cache' });
  if(!res.ok) throw new Error(`kits.txt : ${res.status}`);
  /* un bloc commence à chaque ligne « Nom: » ; ce qui précède est le mode d'emploi */
  return (await res.text()).replace(/\r/g,'').split(/^(?=Nom\s*:)/mi).filter(b=>/^Nom\s*:/i.test(b)).map(block=>{
    const [head, ...text] = block.split(/^Texte\s*:/mi);
    const field = name => head.match(new RegExp(`^${name}[ \\t]*:(.*)$`,'mi'))?.[1].trim() || '';
    const name = field('Nom'), type = field('Type').toUpperCase(), icon = field('Ic[oô]ne');
    return {
      name, type, text:text.join('Texte:').trim(),
      file:type ? `${name}.${type.toLowerCase()}` : name,
      icon:/^(none|aucune)?$/i.test(icon) ? 'gundam' : icon.replace(/\.png$/i,''),
      photos:parseInt(field('Photos')) || 0
    };
  }).filter(kit=>kit.name);
}
function kitIcon(img, kit){
  const src = name => new URL(`icones/${encodeURIComponent(name)}.png`, KITS).href;
  img.onerror = ()=>{ img.onerror = null; img.src = src('gundam'); };
  img.src = src(kit.icon);
}

/* La fenêtre dossier */
async function setupKits(){
  const files  = document.getElementById('kits-files');
  const search = document.getElementById('kits-search');
  const type   = document.getElementById('kits-type');
  const status = document.getElementById('kits-status');
  let touch    = matchMedia('(pointer: coarse)').matches;   // puis selon le dernier geste
  let kits;
  if(location.hash==='#model-kits') openPopup('win-kits');
  try { kits = await loadKits(); }
  catch(e){ console.warn(e); status.textContent = 'Le dossier est illisible, réessaie plus tard.'; return; }

  const items = kits.sort((a,b)=>a.file.localeCompare(b.file,'fr',{numeric:true})).map(kit=>{
    const btn = document.createElement('button'), img = document.createElement('img'), name = document.createElement('span');
    btn.type = 'button'; btn.className = 'kit-file'; btn.setAttribute('role','option');
    img.alt = ''; kitIcon(img, kit);
    name.textContent = kit.file;
    btn.append(img, name);
    const open = ()=>{ location.href = new URL(`kit.html?kit=${encodeURIComponent(kit.file)}`, KITS); };
    btn.addEventListener('focus', ()=>select(btn));
    /* souris : double-clic ; au doigt : toucher une fois pour choisir, une autre pour ouvrir */
    let ready = false;
    btn.addEventListener('pointerdown', e=>{ touch = e.pointerType==='touch'; ready = btn.classList.contains('selected'); });
    btn.addEventListener('click', ()=>{ btn.focus(); select(btn); if(touch && ready) open(); });
    btn.addEventListener('dblclick', open);
    btn.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); open(); } });
    return Object.assign(btn, { kit });
  });
  files.append(...items);
  const shown = () => items.filter(i=>!i.hidden);

  function select(btn){
    items.forEach(i=>{
      i.classList.toggle('selected', i===btn); i.setAttribute('aria-selected', i===btn);
      i.tabIndex = i===btn ? 0 : -1;
    });
    const n = shown().length;
    if(!btn && n) shown()[0].tabIndex = 0;
    status.textContent = btn ? `${btn.kit.file} : ${touch ? 'touche encore' : 'double-clique'} pour ouvrir`
      : n ? `${n} objet${n>1?'s':''}` : 'Aucun kit trouvé.';
  }
  function filter(){
    const text = toKey(search.value);
    items.forEach(i=>{ i.hidden = !toKey(i.kit.file).includes(text) || (type.value && i.kit.type!==type.value); });
    select();
  }
  [...new Set(kits.map(k=>k.type).filter(Boolean))].sort().forEach(t=>
    type.add(new Option(KIT_TYPES[t] ? `${t} (${KIT_TYPES[t]})` : t, t)));
  search.addEventListener('input', filter);
  type.addEventListener('change', filter);
  search.addEventListener('keydown', e=>{
    if(e.key!=='Enter' && e.key!=='ArrowDown') return;
    e.preventDefault(); shown()[0]?.focus();
  });
  files.addEventListener('click', e=>{ if(e.target===files) select(); });
  files.addEventListener('keydown', e=>{
    const list = shown(), at = list.indexOf(document.activeElement);
    if(at<0) return;
    const cols = list.filter(i=>i.offsetTop===list[0].offsetTop).length;
    const step = { ArrowRight:1, ArrowLeft:-1, ArrowDown:cols, ArrowUp:-cols }[e.key];
    if(!step) return;
    e.preventDefault(); list[at+step]?.focus();
  });
  filter();
}

/* La page d'un kit : visionneuse + texte */
async function setupKitPage(){
  const win = document.getElementById('kit'), $ = s => win.querySelector(s);
  setupWindow(win);
  const back = e=>{ e.stopImmediatePropagation(); location.href = '../index.html#model-kits'; };
  $('.back').addEventListener('click', back, true);
  $('.close').addEventListener('click', back, true);

  let kit;
  try { kit = (await loadKits()).find(k=>k.file===new URLSearchParams(location.search).get('kit')); }
  catch(e){ console.warn(e); }
  if(!kit){
    $('.kit-viewer').remove(); $('.kit-icon').remove();
    $('h1').textContent = 'Fichier introuvable';
    $('.kit-text').textContent = "Ce model kit n'existe pas, ou plus. La flèche en haut à gauche ramène au dossier.";
    return;
  }
  document.title = `${kit.file} – Mnkway`;
  win.dataset.title = $('.title-text').textContent = kit.file;
  $('h1').textContent = kit.name;
  $('.kit-type').textContent = [kit.type, KIT_TYPES[kit.type]].filter(Boolean).join(' · ');
  kitIcon($('.kit-icon'), kit);
  if(kit.text) $('.kit-text').append(...kit.text.split(/\n+/).map(line=>{
    const p = document.createElement('p'); p.textContent = line; return p;
  }));
  else $('.kit-text').remove();
  if(!kit.photos){ $('.kit-viewer').remove(); return; }

  const zoom = document.querySelector('.kit-zoom'), photo = $('.kit-photo img'), strip = $('.kit-strip');
  const srcs = Array.from({ length:kit.photos }, (_,i)=>new URL(`${encodeURIComponent(kit.file)}/${i+1}.jpg`, KITS).href);
  let now = 0;
  const thumbs = srcs.map((src,i)=>{
    const btn = document.createElement('button'), img = document.createElement('img');
    btn.type = 'button'; btn.setAttribute('aria-label', `Photo ${i+1}`);
    img.alt = ''; img.src = src; btn.append(img);
    btn.addEventListener('click', ()=>show(i));
    return btn;
  });
  strip.append(...thumbs);
  function show(i){
    now = (i+srcs.length) % srcs.length;
    photo.src = zoom.firstElementChild.src = srcs[now];
    photo.alt = zoom.firstElementChild.alt = `${kit.name}, photo ${now+1}`;
    $('#kit-count').textContent = `${now+1} / ${srcs.length}`;
    thumbs.forEach((t,n)=>t.classList.toggle('selected', n===now));
    const t = thumbs[now];                   // ne fait défiler que la bande, pas la page
    strip.scrollLeft = t.offsetLeft - (strip.clientWidth - t.offsetWidth)/2;
  }
  $('#kit-prev').addEventListener('click', ()=>show(now-1));
  $('#kit-next').addEventListener('click', ()=>show(now+1));
  document.addEventListener('keydown', e=>{
    if(e.target.closest?.('input, textarea')) return;   // on écrit dans le chat
    if(e.key==='ArrowLeft') show(now-1);
    if(e.key==='ArrowRight') show(now+1);
  });
  /* glisser du doigt = photo suivante / précédente */
  let startX = 0;
  [$('.kit-photo'), zoom].forEach(el=>{
    el.addEventListener('touchstart', e=>{ startX = e.touches.length===1 ? e.touches[0].clientX : NaN; }, { passive:true });
    el.addEventListener('touchend', e=>{
      const dx = e.changedTouches[0].clientX - startX;
      if(Math.abs(dx)>40) show(now + (dx<0 ? 1 : -1));
    });
  });
  $('.kit-photo').addEventListener('click', ()=>zoom.showModal());
  zoom.addEventListener('click', ()=>zoom.close());
  show(0);
}

/* Barre des tâches et fenêtre MSN : ajoutées ici pour être sur toutes les pages du site */
function addTaskbar(){
  document.body.insertAdjacentHTML('beforeend', `
<div class="xp-window" id="win-msn" data-icon="msn" data-title="Tathan - Conversation" style="display:none;">
  <div class="titlebar">
    <span class="title-text">Tathan - Conversation</span>
    <div class="controls">
      <button class="control-btn minimize" aria-label="Minimiser"></button>
      <button class="control-btn maximize" aria-label="Maximiser"></button>
      <button class="control-btn close"    aria-label="Fermer"></button>
    </div>
  </div>
  <div class="window-content">
    <div class="msn-head">
      <img src="${SITE}msn/tathan.jpg" alt="Photo de profil de Tathan">
      <p><b>Tathan</b> <small>(En ligne)</small><br>Un site de <a href="https://tathan.moe" target="_blank" rel="noopener">Tathan le maxigoat</a></p>
    </div>
    <div class="msn-log" id="msn-log" role="log" tabindex="0" aria-label="Conversation"></div>
    <p class="msn-typing" id="msn-typing"></p>
    <form id="msn-form">
      <textarea name="message" rows="2" maxlength="2000" required placeholder="Écris à Tathan…" aria-label="Ton message"></textarea>
      <button type="submit">Envoyer</button>
      <input type="email" name="email" maxlength="200" placeholder="Ton e-mail, si tu veux une réponse" aria-label="Ton e-mail (facultatif)" autocomplete="email">
    </form>
    <div id="msn-human"></div>
  </div>
</div>
<div id="taskbar" class="taskbar"><button type="button" class="tray" id="msn-open" title="Un site de Tathan le maxigoat" aria-label="Conversation MSN avec Tathan"><img src="${SITE}images/xp/msn.png" alt=""></button></div>`);
}

/* ───────── MSN : Tathan écrit tout seul (msn/messages.txt), les réponses partent par e-mail ───────── */
function setupMsn(){
  const win    = document.getElementById('win-msn');
  const tray   = document.getElementById('msn-open');
  const log    = document.getElementById('msn-log');
  const typing = document.getElementById('msn-typing');
  const form   = document.getElementById('msn-form');
  const { message, email } = form.elements;
  const send   = form.querySelector('button');
  const sleep  = ms => new Promise(ok=>setTimeout(ok, ms));
  const LEFT = [                             // messages restants, annoncés à partir du 2e
    ' C\'était ton dernier message pour aujourd\'hui.',
    ' Plus qu\'un seul message pour aujourd\'hui.'
  ];
  const ERRORS = {
    limit:'Tu as déjà envoyé 3 messages aujourd\'hui, réessaie demain.',
    full:'La boîte de Tathan est pleine pour aujourd\'hui, réessaie demain.',
    email:'Cette adresse e-mail ne passe pas.',
    robot:'Tu ressembles à un robot, réessaie.'
  };
  let started = false, answered = false, quietSince = 0, patience = 30_000;

  /* L'icône sonne après 30 s puis de temps en temps, 3 fois au plus par visite,
     et seulement sur l'accueil : on ne dérange pas quelqu'un qui lit un article */
  const rings = () => +sessionStorage.getItem('msn-rang') || 0;
  function ring(){
    if(!win.isOpen()){
      tray.classList.add('ring');
      sessionStorage.setItem('msn-rang', rings()+1);   // le premier message est donc déjà arrivé
      loadMessages().catch(()=>{});
      setTimeout(()=>tray.classList.remove('ring'), 4000);
      unread(true);
    }
    plan(Date.now() + 75_000);
  }
  /* pastille « 1 » : reste jusqu'à l'ouverture, même en changeant de page */
  function unread(on){
    sessionStorage.setItem('msn-unread', on ? 1 : '');
    tray.classList.toggle('unread', on);
    tray.setAttribute('aria-label', `Conversation MSN avec Tathan${on ? ' : 1 message non lu' : ''}`);
  }
  if(sessionStorage.getItem('msn-unread')) unread(true);
  function plan(next){
    if(rings()>=3) return;
    sessionStorage.setItem('msn-ring', next);          // gardé si le visiteur change de page
    setTimeout(ring, Math.max(3000, next - Date.now()));
  }
  if(document.getElementById('jeux-list')) plan(+sessionStorage.getItem('msn-ring') || Date.now() + 30_000);

  function add(who, text, className=''){
    const box = document.createElement('div');
    box.className = `msn-msg ${className}`;
    if(who){
      const name = document.createElement('b');
      name.textContent = `${who} dit :`; box.append(name);
    }
    const body = document.createElement('p');
    text.split(/(https?:\/\/\S+)/i).forEach((part,i)=>{
      if(i%2===0) return body.append(part);
      if(!/\.(png|jpe?g|gif)$/i.test(part)){
        const link = document.createElement('a');
        link.href = link.textContent = part; link.target = '_blank'; link.rel = 'noopener';
        return body.append(link);
      }
      const img = document.createElement('img');
      img.alt = ''; img.src = part;
      img.onerror = ()=>{                    // lien bloqué : copie locale, sinon rien
        img.onerror = ()=>img.remove();
        img.src = new URL(`msn/${part.split('/').pop()}`, SITE).href;
      };
      body.append(img);
    });
    box.append(body); log.append(box);
    log.scrollTop = box.offsetTop - 6;       // un long message se lit depuis le début
    return box;
  }
  async function say(text, fast){
    typing.textContent = 'Tathan est en train d\'écrire…';
    await sleep(fast ? 450 : Math.min(4000, 900 + text.length*35));
    typing.textContent = '';
    if(!win.isOpen()) await until(win.isOpen);
    add('Tathan', text); win.alert();
  }
  async function until(test){ while(!test()) await sleep(500); }

  let messages;
  function loadMessages(){
    return messages ??= fetch(new URL('msn/messages.txt', SITE), { cache:'no-cache' }).then(async res=>{
      if(!res.ok) throw new Error(`messages.txt : ${res.status}`);
      return (await res.text()).replace(/\r/g,'').split(/^---$/m).slice(1).map(b=>b.trim()).filter(Boolean);
    }).catch(e=>{ messages = undefined; throw e; });
  }
  async function talk(){
    let blocks;
    try { blocks = await loadMessages(); }
    catch(e){ console.warn(e); return; }
    const [intro, ...jokes] = blocks, lines = intro.split('\n');
    if(rings()) add('Tathan', lines.shift());   // ça a sonné : il attend déjà
    for(const line of lines){ await say(line); await sleep(700); }
    quietSince = Date.now();
    let deck = [];
    while(jokes.length){
      await until(()=>answered || (win.isOpen() && !document.hidden && Date.now()-quietSince > patience));
      if(answered) return;
      if(!deck.length) deck = jokes.map(j=>[Math.random(), j]).sort((a,b)=>a[0]-b[0]).map(j=>j[1]);
      const joke = deck.pop(), spam = joke.startsWith('[spam]');
      for(const text of spam ? joke.split('\n').slice(1) : [joke]){
        if(answered) return;
        await say(text, spam);
      }
      quietSince = Date.now();
      patience = Math.min(60_000, 12_000 + Math.random()*13_000 + joke.length*30);   // le temps de lire
    }
  }

  tray.addEventListener('click', ()=>{
    tray.classList.remove('ring'); unread(false);
    openPopup('win-msn');
    if(!started){ started = true; talk(); }
  });
  form.addEventListener('input', ()=>{ quietSince = Date.now(); patience = 30_000; });
  message.addEventListener('keydown', e=>{   // Entrée envoie, Maj+Entrée va à la ligne
    if(e.key==='Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener('submit', async e=>{
    e.preventDefault();
    const text = message.value.trim();
    if(!text || send.disabled) return;
    answered = true; send.disabled = true;
    const box = add('Toi', text, 'me'), info = add('', 'Envoi…', 'info');
    message.value = '';
    try {
      const res = await fetch(MSN_API, {
        method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify({ message:text, email:email.value.trim(), token:await humanToken(document.getElementById('msn-human')) }),
        signal:AbortSignal.timeout(15_000)
      });
      const data = await res.json();
      if(!data.sent) throw new Error(ERRORS[data.error] || '');
      info.textContent = 'Message envoyé pour de vrai à Tathan, par e-mail.'
        + (email.value.trim() ? '' : ' Laisse ton e-mail en dessous si tu veux une réponse.')
        + (LEFT[data.left] || '');
    } catch(err){
      box.classList.add('failed');
      if(!message.value) message.value = text;
      info.textContent = Object.values(ERRORS).includes(err.message) ? err.message : 'Le message n\'est pas parti, réessaie plus tard.';
    } finally { send.disabled = false; }
  });
}

/* ───────── Konami code ───────── */
function setupKonami(){
  const code = ['arrowup','arrowup','arrowdown','arrowdown',
                'arrowleft','arrowright','arrowleft','arrowright','b','a'];
  let keys = [], crashed = false;
  document.addEventListener('keydown', e=>{
    if(crashed || !e.key) return;
    keys = [...keys, e.key.toLowerCase()].slice(-code.length);
    if(keys.join()===code.join()){ crashed = true; crash(); }
  });
}
function crash(){
  const layer = document.createElement('div');
  layer.className = 'crash';
  document.body.append(layer);
  document.activeElement?.blur();
  const total = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 28;
  let n = 0;
  const timer = setInterval(()=>{
    if(n===total){ clearInterval(timer); setTimeout(blueScreen, 700, layer); return; }
    const box = document.createElement('div');
    box.className = 'crash-box';
    box.innerHTML = '<div class="titlebar">mnkway.exe</div><p><b>×</b> Benêt ! T\'as trouvé le code.</p>';
    box.style.left = `${(n*26) % Math.max(1, innerWidth-280)}px`;
    box.style.top  = `${(n*22) % Math.max(1, innerHeight-120)}px`;
    layer.append(box);
    n++;
  }, 60);
}
function blueScreen(layer){
  layer.classList.add('bsod');
  layer.innerHTML = `<p>Un problème a été détecté et Mnkway a été arrêté
pour éviter d'endommager votre backlog.</p>
<p>SKILL_ISSUE_NOT_HANDLED</p>
<p>*** STOP: 0x00000072 (0xUUDDLRLR, 0x0000000B, 0x0000000A)</p>
<p>Appuyez sur une touche pour redémarrer_</p>`;
  const restart = ()=>location.reload();
  document.addEventListener('keydown', restart, { once:true });
  layer.addEventListener('click', restart, { once:true });
}

/* ───────── Boot everything ───────── */
addTaskbar();
/* Les pages des jeux préparent leur fenêtre elles-mêmes */
if(document.getElementById('jeux-list')){
  document.querySelectorAll('.xp-window').forEach(setupWindow);
  document.getElementById('reset-link')?.addEventListener('click',e=>{
    e.preventDefault(); location.reload();
  });
  autoLoadJeux();
  setupJeuxSearch();
  setupSuggestions();
  setupKits();
  updateSeparator();
}
else setupWindow(document.getElementById('win-msn'));
if(document.getElementById('kit')) setupKitPage();
setupMsn();
setupKonami();
