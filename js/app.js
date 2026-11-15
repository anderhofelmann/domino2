/* Dominó2 — interface e fluxo da partida */
(() => {
'use strict';
const D2 = window.D2;
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fmt = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1).replace('.', ',');
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* sem armazenamento */ } }
};

/* ── Estado ───────────────────────────────────────────────────────────── */
let CSRF = '';
const S = { user: null, npcs: [], prefs: { level: 3, speed: 'normal', coach: true, colors: true, sound: true, dbl: 'flat', chat: 'leve' }, m: null, panelOpen: true, panelTab: 'moves', belief: null, ranking: null };
const SPEED = { rapido: 350, normal: 850, calmo: 2600 };   // tempo de "pensar" do adversário
const FLY = { rapido: 260, normal: 650, calmo: 2000 };     // tempo da peça indo até o lugar na mesa
const LEVEL_TXT = {
  1: 'Joga pelo instinto, esquece passes e erra com frequência.',
  2: 'Lembra da maior parte dos passes e pensa um pouco antes de jogar.',
  3: 'Deduz as mãos pelo que viu e joga bem em dupla.',
  4: 'Simula centenas de mãos possíveis e calcula o final com exatidão.'
};

async function api(path, body, retried) {
  try {
    const r = await fetch('api/' + path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': CSRF } : {}, body: body ? JSON.stringify(body) : undefined });
    let j; try { j = await r.json(); } catch (e) { j = { error: 'Resposta inválida do servidor.' }; }
    if (!r.ok && !j.error) j.error = 'Erro ' + r.status;
    if (j.csrf) CSRF = j.csrf;
    // sessão renovada no servidor (página aberta há muito tempo): pega um código novo e repete uma vez, sem avisar o jogador
    if (r.status === 403 && body && !retried && /Sessão expirada/.test(j.error || '')) {
      const me = await fetch('api/me.php', { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
      if (me && me.csrf) { CSRF = me.csrf; return api(path, body, true); }
    }
    return j;
  } catch (e) { return { error: 'Sem conexão com o servidor.' }; }
}
let toastT = 0;
function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }

/* ── Som ──────────────────────────────────────────────────────────────── */
let AC = null;
function toc(vol = 0.18) {
  if (!S.prefs.sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.09);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + 0.14);
  } catch (e) { /* sem áudio */ }
}

/* ── Peças em SVG ─────────────────────────────────────────────────────── */
const POS = { 0: [], 1: [[50, 50]], 2: [[27, 27], [73, 73]], 3: [[27, 27], [50, 50], [73, 73]], 4: [[27, 27], [73, 27], [27, 73], [73, 73]], 5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]], 6: [[27, 28], [73, 28], [27, 50], [73, 50], [27, 72], [73, 72]] };
// seis na horizontal: 3 colunas de 2 (na vertical: 2 colunas de 3)
const POS6H = [[28, 27], [28, 73], [50, 27], [50, 73], [72, 27], [72, 73]];
const COL = ['#8995a3', '#d9482b', '#2a7fb8', '#2f9e55', '#7a4fc9', '#e07a14', '#1f2a37'];
function pcSVG(a, b, o = {}) {
  const v = !!o.vertical, tone = o.tone || 'ivory', colors = S.prefs.colors;
  const back = tone === 'back', ghost = tone === 'ghost';
  const fill = back ? '#2a4a43' : (ghost ? 'rgba(63,208,184,0.12)' : '#fffdf8');
  const stroke = back ? '#3f6a60' : (tone === 'last' ? '#f2b01e' : (tone === 'sel' ? '#3fd0b8' : '#d8cfba'));
  const sw = tone === 'last' || tone === 'sel' ? 5 : 3;
  const dv = back ? '#3f6a60' : '#d8cfba';
  const pip = (val, dx, dy) => (!v && val === 6 ? POS6H : POS[val]).map((p) => `<circle cx="${p[0] + dx}" cy="${p[1] + dy}" r="9.5" fill="${colors ? COL[val] : '#1f2a37'}"/>`).join('');
  let body, div, pips = '';
  if (v) { body = `<rect x="2.5" y="2.5" width="95" height="195" rx="17" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`; div = `<line x1="16" y1="100" x2="84" y2="100" stroke="${dv}" stroke-width="3" stroke-linecap="round"/>`; }
  else { body = `<rect x="2.5" y="2.5" width="195" height="95" rx="17" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`; div = `<line x1="100" y1="16" x2="100" y2="84" stroke="${dv}" stroke-width="3" stroke-linecap="round"/>`; }
  if (back) pips = v ? `<circle cx="50" cy="50" r="9" fill="#4f7f73"/><circle cx="50" cy="150" r="9" fill="#4f7f73"/>` : `<circle cx="50" cy="50" r="9" fill="#4f7f73"/><circle cx="150" cy="50" r="9" fill="#4f7f73"/>`;
  else if (!ghost) pips = v ? pip(a, 0, 0) + pip(b, 0, 100) : pip(a, 0, 0) + pip(b, 100, 0);
  return `<svg viewBox="${v ? '0 0 100 200' : '0 0 200 100'}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}${div}${pips}</svg>`;
}
const pieceName = (id) => `${D2.PA[id]}-${D2.PB[id]}`;

/* ── Disposição da cadeia na mesa (serpente) ──────────────────────────── */
function layout(chain, c, W, H, u, flat) {
  const m = 5, cx = W / 2, cy = H / 2, L2 = 2 * u;
  const items = [];
  const cen = chain[c];
  const cd = !flat && cen.l === cen.r;
  items.push({ x: cx, y: cy, rot: cd ? 90 : 0, a: cen.l, b: cen.r, idx: c, len: L2 });
  const half = cd ? u / 2 : u;
  const xmax = cx + (W / 2 - m), xmin = cx - (W / 2 - m);
  const arm = (list, isLeft) => {
    let dir = 'E', x = cx + half, y = cy;
    for (const it of list) {
      const d = !flat && !it.ghost && it.inn === it.out, len = d ? u : L2;
      let px, py, rot, a, b;
      if (dir === 'E') {
        if (x + len > xmax) { px = x + u / 2; py = y + u / 2; rot = 90; a = it.inn; b = it.out; x = x + u; y += 2 * u; dir = 'W'; }
        else if (d) { px = x + u / 2; py = y; rot = 90; a = it.inn; b = it.out; x += u; }
        else { px = x + u; py = y; rot = 0; a = it.inn; b = it.out; x += L2; }
      } else if (x - len < xmin) { px = x - u / 2; py = y + u / 2; rot = 90; a = it.inn; b = it.out; x = x - u; y += 2 * u; dir = 'E'; }
      else if (d) { px = x - u / 2; py = y; rot = 90; a = it.inn; b = it.out; x -= u; }
      else { px = x - u; py = y; rot = 0; a = it.out; b = it.inn; x -= L2; }
      items.push({ x: isLeft ? 2 * cx - px : px, y: isLeft ? 2 * cy - py : py, rot: isLeft ? rot + 180 : rot, a, b, idx: it.idx, ghost: !!it.ghost, side: isLeft ? 'l' : 'r', len: L2 });
    }
  };
  const right = chain.slice(c + 1).map((p, i) => ({ inn: p.l, out: p.r, idx: c + 1 + i }));
  const left = [];
  for (let i = c - 1; i >= 0; i--) left.push({ inn: chain[i].r, out: chain[i].l, idx: i });
  right.push({ ghost: true }); left.push({ ghost: true });
  arm(right, false); arm(left, true);
  let ok = true;
  for (const p of items) {
    if (p.ghost) continue;
    const vert = (p.rot % 180) !== 0, w = vert ? u : p.len, h = vert ? p.len : u;
    if (p.x - w / 2 < -0.5 || p.x + w / 2 > W + 0.5 || p.y - h / 2 < -0.5 || p.y + h / 2 > H + 0.5) { ok = false; break; }
  }
  return { items, ok };
}

/* ── Workers de IA ────────────────────────────────────────────────────── */
function mkWorker() {
  const w = new Worker('js/worker.js?v=11');
  const pend = new Map(); let n = 0;
  w.onmessage = (e) => { const p = pend.get(e.data.id); if (!p) return; pend.delete(e.data.id); e.data.ok ? p.res(e.data.out) : p.rej(new Error(e.data.error)); };
  w.call = (cmd, payload) => new Promise((res, rej) => { const id = ++n; pend.set(id, { res, rej }); w.postMessage({ id, cmd, payload }); });
  return w;
}
let wNpc = null, wCoach = null;
function ensureWorkers() { if (!wNpc) { wNpc = mkWorker(); wCoach = mkWorker(); } }

/* ── Visões ───────────────────────────────────────────────────────────── */
const panelVisible = () => !!(S.m && S.prefs.coach && S.panelOpen);
function applyDock(on) {
  const land = window.matchMedia('(orientation: landscape)').matches;
  document.body.classList.toggle('dock', !!on && land);
  document.body.classList.toggle('dockb', !!on && !land);
}
function show(id) { ['auth', 'menu', 'game'].forEach((v) => { $('#' + v).hidden = v !== id; }); applyDock(id === 'game' && panelVisible()); if (id === 'game') relayout(); }
const names = () => [S.user ? S.user.name.split(' ')[0] : 'Você', S.npcs[1] ? S.npcs[1].name : 'Paulo', S.npcs[0] ? S.npcs[0].name : 'Marta', S.npcs[2] ? S.npcs[2].name : 'Lia'];
const inis = () => [(S.user ? S.user.name : 'Vc').slice(0, 2), S.npcs[1] ? S.npcs[1].ini : 'Pa', S.npcs[0] ? S.npcs[0].ini : 'Ma', S.npcs[2] ? S.npcs[2].ini : 'Li'];

/* ── Entrada ──────────────────────────────────────────────────────────── */
let authMode = 'login';
function drawAuth() {
  $('#auth').innerHTML = `<div class="card">
    <div class="logo"><span aria-hidden="true">${pcSVG(6, 6, {}).replace('<svg', '<svg width="44" height="22"')}</span>Dominó<b>2</b></div>
    <p class="sub">Treino de dominó em dupla. Cada um só vê as suas peças, como numa mesa de verdade.</p>
    <div class="tabs" role="tablist"><button class="${authMode === 'login' ? 'on' : ''}" data-m="login">Entrar</button><button class="${authMode === 'reg' ? 'on' : ''}" data-m="reg">Criar conta</button></div>
    <form id="authForm" autocomplete="on">
      ${authMode === 'reg' ? '<label class="f" for="aName">Seu nome</label><input class="i" id="aName" autocomplete="name" maxlength="30" required>' : ''}
      <label class="f" for="aMail">E-mail</label><input class="i" id="aMail" type="email" autocomplete="email" required>
      <label class="f" for="aPass">Senha</label><input class="i" id="aPass" type="password" autocomplete="${authMode === 'reg' ? 'new-password' : 'current-password'}" minlength="6" required>
      <div class="err" id="aErr" role="alert"></div>
      <button class="btn pri" type="submit" style="margin-top:6px">${authMode === 'reg' ? 'Criar conta e jogar' : 'Entrar'}</button>
    </form></div>`;
  $('#auth').querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { authMode = b.dataset.m; drawAuth(); }));
  $('#authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { email: $('#aMail').value, password: $('#aPass').value };
    if (authMode === 'reg') body.name = $('#aName').value;
    $('#aErr').textContent = '';
    const r = await api(authMode === 'reg' ? 'register.php' : 'login.php', body);
    if (r.error) { $('#aErr').textContent = r.error; return; }
    await boot();
  });
}

/* ── Menu ─────────────────────────────────────────────────────────────── */
function drawMenu() {
  const u = S.user, st = u.stats || {}, p = S.prefs;
  const accNA = st.na_acc_rounds ? Math.round(st.na_acc_sum / st.na_acc_rounds) + '%' : '—';
  const accA = (st.acc_rounds - (st.na_acc_rounds || 0)) > 0 ? Math.round((st.acc_sum - (st.na_acc_sum || 0)) / (st.acc_rounds - (st.na_acc_rounds || 0))) + '%' : '—';
  const saved = u.game && u.game.log;
  $('#menu').innerHTML = `<div class="menu-wrap">
    <div class="menu-head"><div class="logo">Dominó<b>2</b></div><div class="who"><b>${esc(u.name)}</b>${S.admin ? '<a class="btn sm out" href="aprendizado.html" style="margin:4px 6px 0 0">Caderno dos NPCs</a>' : ''}<button class="btn sm out" id="mOut" style="margin-top:4px">Sair</button></div></div>
    <div class="panel"><h2>Nova partida · até 100 pontos</h2>
      <div class="levels">${[1, 2, 3, 4].map((n) => `<button class="lv ${p.level === n ? 'on' : ''}" data-l="${n}"><b>${n} · ${D2.LEVELS[n].nome}</b><small>${LEVEL_TXT[n]}</small></button>`).join('')}</div>
      <div class="row"><span>Velocidade dos adversários</span><div class="seg" id="mSpeed">${[['rapido', 'Rápida'], ['normal', 'Normal'], ['calmo', 'Bem calma']].map((x) => `<button data-v="${x[0]}" class="${p.speed === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div></div>
      <div class="row"><span>Treinador durante a rodada<br><small style="color:var(--mute);font-weight:600">Desligado é o modo prova: sem dicas nem deduções. A revisão no fim da rodada continua.</small></span><div class="seg" id="mCoach"><button data-v="1" class="${p.coach ? 'on' : ''}">Ligado</button><button data-v="0" class="${!p.coach ? 'on' : ''}">Desligado</button></div></div>
      <div class="row"><span>Carroças na mesa</span><div class="seg" id="mDbl"><button data-v="flat" class="${p.dbl !== 'cross' ? 'on' : ''}">Deitadas</button><button data-v="cross" class="${p.dbl === 'cross' ? 'on' : ''}">Atravessadas</button></div></div>
      <div class="row"><span>Conversa dos adversários<br><small style="color:var(--mute);font-weight:600">Comentários sobre a mesa, sem dar dicas. Na velocidade calma, o jogo espera você ler.</small></span><div class="seg" id="mChat">${[['off', 'Não'], ['leve', 'Leve'], ['animada', 'Animada']].map((x) => `<button data-v="${x[0]}" class="${p.chat === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div></div>
      <div class="row"><span>Pontos coloridos</span><div class="seg" id="mColors"><button data-v="1" class="${p.colors ? 'on' : ''}">Sim</button><button data-v="0" class="${!p.colors ? 'on' : ''}">Não</button></div></div>
      <div class="row"><span>Som e voz do parceiro</span><div class="seg" id="mSound"><button data-v="1" class="${p.sound ? 'on' : ''}">Sim</button><button data-v="0" class="${!p.sound ? 'on' : ''}">Não</button></div></div>
      <div style="display:grid;gap:8px;margin-top:10px">
        ${saved ? '<button class="btn pri" id="mCont">Continuar partida salva</button><button class="btn out" id="mNew">Começar uma nova</button>' : '<button class="btn pri" id="mNew">Começar partida</button>'}
      </div></div>
    <div style="display:grid;gap:14px">
      <div class="panel"><h2>Seu desempenho</h2><div class="stats">
        <div><b>${st.matches || 0}</b><small>partidas</small></div><div><b>${st.match_wins || 0}</b><small>vitórias</small></div><div><b>${accNA}</b><small>precisão sem ajuda</small></div>
        <div><b>${st.rounds || 0}</b><small>rodadas</small></div><div><b>${st.round_wins || 0}</b><small>rodadas ganhas</small></div><div><b>${accA}</b><small>precisão com ajuda</small></div></div></div>
      <div class="panel"><h2>Ranking de precisão sem ajuda</h2><div id="mRank" class="cap">Carregando…</div></div>
    </div></div>`;
  $('#menu').querySelectorAll('.lv').forEach((b) => b.addEventListener('click', () => { S.prefs.level = +b.dataset.l; savePrefs(); drawMenu(); }));
  const seg = (id, key, conv) => $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { S.prefs[key] = conv(b.dataset.v); savePrefs(); drawMenu(); }));
  seg('#mSpeed', 'speed', (v) => v); seg('#mDbl', 'dbl', (v) => v); seg('#mChat', 'chat', (v) => v); seg('#mCoach', 'coach', (v) => v === '1'); seg('#mColors', 'colors', (v) => v === '1'); seg('#mSound', 'sound', (v) => v === '1');
  $('#mNew').addEventListener('click', () => newMatch());
  if (saved) $('#mCont').addEventListener('click', () => resumeMatch(u.game));
  $('#mOut').addEventListener('click', async () => { await api('logout.php', {}); S.user = null; ls.del('dn2:m'); drawAuth(); show('auth'); });
  api('ranking.php').then((r) => {
    const el = $('#mRank'); if (!el) return;
    if (!r.ranking || !r.ranking.length) { el.textContent = 'Ainda sem jogadores com 5 rodadas sem ajuda.'; return; }
    el.innerHTML = '<table class="rk">' + r.ranking.slice(0, 8).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.name)}</td><td>${x.accuracy}%</td></tr>`).join('') + '</table>';
  });
}
let prefT = 0;
function savePrefs() { clearTimeout(prefT); prefT = setTimeout(() => api('save.php', { action: 'prefs', prefs: S.prefs }), 400); }

/* ── Partida ──────────────────────────────────────────────────────────── */
function newMatch() {
  ensureWorkers();
  S.m = { score: [0, 0], roundNo: 0, starter: 0, first: true, R: null, deal: null, mustId: null, decisions: [], level: S.prefs.level, token: Math.random(), busy: false, reveal: false, sel: null, humanMoves: null, coach: null, lastId: null, msg: '', say: {}, over: false };
  api('save.php', { action: 'clear' }); ls.del('dn2:m');
  startRound();
}
function resumeMatch(g) {
  ensureWorkers();
  try {
    const R = new D2.Round(g.deal, g.starter, g.mustId);
    for (const ev of g.log) { if (ev.k === 'p') R.play(ev.s, { id: ev.id, side: ev.side }); else R.pass(ev.s); }
    S.m = { score: g.score, roundNo: g.roundNo, starter: g.starter, first: g.first, R, deal: g.deal, mustId: g.mustId, decisions: g.decisions || [], aided: !!g.aided, level: g.level, token: Math.random(), busy: false, reveal: false, sel: null, humanMoves: null, coach: null, lastId: null, msg: '', say: {}, over: false };
    S.prefs.level = g.level;
    show('game'); renderAll(); loop();
  } catch (e) { toast('Não foi possível retomar a partida salva.'); api('save.php', { action: 'clear' }); newMatch(); }
}
function startRound() {
  const m = S.m;
  m.roundNo++;
  const rng = D2.rng((Math.random() * 4294967296) >>> 0);
  const hands = D2.deal(rng);
  if (m.first) { const hd = D2.highestDouble(hands); m.starter = hd.seat; m.mustId = hd.id; }
  else m.mustId = null;
  m.deal = hands.map((h) => h.slice());
  m.R = new D2.Round(hands, m.starter, m.mustId);
  m.chatCool = 0; m.lastSpeaker = -1; m.decisions = []; m.obs = []; m.pend = []; m.aided = false; m.reveal = false; m.over = false; m.sel = null; m.lastId = null; m.msg = ''; m.say = {};
  S.belief = null;
  show('game'); renderAll(); persist(true); loop();
}
function snapshot() {
  const m = S.m;
  return { v: 1, level: m.level, score: m.score, roundNo: m.roundNo, starter: m.starter, first: m.first, deal: m.deal, mustId: m.mustId, log: m.R.log, aided: !!m.aided, decisions: m.decisions.map((d) => ({ turn: d.turn, chosen: d.chosen, best: d.best, loss: d.loss, texts: d.texts })) };
}
let persistT = 0;
function persist(now) {
  const m = S.m; if (!m || m.over) return;
  ls.set('dn2:m', JSON.stringify(snapshot()));
  clearTimeout(persistT);
  persistT = setTimeout(() => { if (S.m && !S.m.over) api('save.php', { action: 'save', game: snapshot() }); }, now ? 50 : 1500);
}

async function loop() {
  const m = S.m;
  if (!m || m.busy) return;
  m.busy = true;
  const tk = m.token;
  try {
    while (!m.R.over) {
      const R = m.R, seat = R.turn, mv = R.moves(seat);
      if (!mv.length) { await doPass(seat); if (m.token !== tk) return; continue; }
      if (seat === 0) await humanTurn(mv); else await npcTurn(seat);
      if (m.token !== tk) return;
    }
    await endRound();
  } catch (e) { console.error(e); toast('Erro na partida: ' + e.message, 4000); }
  finally { if (S.m === m) m.busy = false; }
}

async function doPass(seat) {
  const m = S.m, R = m.R, nm = names();
  const pub = D2.ai.publicState(0, R.hands[0], R.log);
  m.msg = seat === 0 ? 'Você não tem peça: passa a vez.' : `${nm[seat]} não tem peça e passa.`;
  say(seat, seat === 0 ? 'Passo' : ['Passo.', 'Toc!', 'Sem jogo.'][Math.floor(Math.random() * 3)]);
  renderAll();
  await sleep(Math.max(700, SPEED[S.prefs.speed]));
  if (S.m !== m) return;
  R.pass(seat); m.msg = ''; persist(); renderAll(); refreshBelief();
  if (S.m === m) await chat({ kind: 'pass', mover: seat });
  void pub;
}
/* Voz do parceiro: com o som ligado, só o NPC parceiro (assento 2) fala, com uma voz em português do navegador/dispositivo. */
let VOICE = null, voiceTried = false;
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const vs = speechSynthesis.getVoices().filter((v) => /^pt/i.test(v.lang));
  if (!vs.length) return null;
  const score = (v) => (/^pt[-_]BR/i.test(v.lang) ? 10 : 0) + (/natural|neural|online|google/i.test(v.name) ? 3 : 0) + (v.localService ? 0 : 1);
  return vs.slice().sort((a, b) => score(b) - score(a))[0];
}
function speak(text) {
  try {
    if (!S.prefs.sound || !('speechSynthesis' in window) || !text) return;
    if (!VOICE) VOICE = pickVoice();
    if (!VOICE && !voiceTried) { voiceTried = true; speechSynthesis.addEventListener('voiceschanged', () => { VOICE = pickVoice(); }); }
    const u = new SpeechSynthesisUtterance(String(text).replace(/(\d)-(\d)/g, '$1 com $2'));
    u.lang = VOICE ? VOICE.lang : 'pt-BR'; if (VOICE) u.voice = VOICE;
    u.rate = S.prefs.speed === 'calmo' ? 0.95 : 1.05; u.pitch = 1; u.volume = 0.9;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) { /* sem voz: segue só com o balão */ }
}
function say(seat, text, ms = 1700) { const m = S.m; m.say[seat] = text; if (seat === 2) speak(text); renderSeats(); setTimeout(() => { if (S.m === m && m.say[seat] === text) { delete m.say[seat]; renderSeats(); } }, ms); }

async function npcTurn(seat) {
  const m = S.m, R = m.R, t0 = Date.now(), lvl = m.level;
  m.msg = `${names()[seat]} está pensando…`; renderStatus(); renderSeats();
  let mv, res = null;
  const octx = { counts: [0, 1, 2, 3].map((q) => R.hands[q].length), voids: D2.ai.publicState(seat, R.hands[seat], R.log).voids, hand: R.hands[seat].slice(), ends: [R.l, R.r], empty: !R.chain.length };
  try {
    res = await wNpc.call('decide', { seat, hand: R.hands[seat].slice(), log: R.log.slice(), mustId: R.log.length ? null : R.mustId, level: lvl });
    mv = res.move;
  } catch (e) { const l = R.moves(seat); mv = l[Math.floor(Math.random() * l.length)]; }
  if (res && !res.forced && res.values && res.values.length > 1) observe('npc', seat, mv, res.values.find((v) => v.id === mv.id && v.side === mv.side) || res.values.find((v) => v.id === mv.id), octx);
  const rest = SPEED[S.prefs.speed] - (Date.now() - t0);
  if (rest > 0) await sleep(rest);
  if (S.m !== m) return;
  await applyPlay(seat, mv);
}
function originOf(seat, id) {
  if (seat === 0) {
    const t = document.querySelector(`.tile[data-id="${id}"]`);
    if (t) { const r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    const h = $('#hand').getBoundingClientRect(); return { x: h.left + h.width / 2, y: h.top };
  }
  const r = $('#' + ({ 1: 'sR', 2: 'sT', 3: 'sL' }[seat])).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
async function applyPlay(seat, mv) {
  const m = S.m, R = m.R;
  const ms = FLY[S.prefs.speed] || FLY.normal;
  m.fly = Object.assign(originOf(seat, mv.id), { ms });
  const wasFirst = !R.chain.length;
  R.play(seat, mv);
  m.lastId = mv.id; m.msg = ''; m.fresh = true; m.sig = '';
  toc();
  if (R.log.length === 1) say(seat, 'Abro!');
  persist(); renderAll();
  setTimeout(() => { if (S.m === m) m.fresh = false; }, ms + 250);
  if (!R.over) refreshBelief();
  await sleep(ms + 150); m.fresh = false;           // espera a peça chegar antes de o próximo jogar
  if (!R.over && S.m === m) await chat(eventOfPlay(seat, mv, wasFirst, R.hands[seat].length));
}

/* ── Conversa dos NPCs ─────────────────────────────────────────────────── */
async function chat(ev) {
  const m = S.m; if (!m || S.prefs.chat === 'off') return;
  const out = D2.chat.compose(ev, { names: names(), mode: S.prefs.chat, speed: S.prefs.speed, cool: m.chatCool || 0, lastSpeaker: m.lastSpeaker });
  if (!out) { m.chatCool = Math.max(0, (m.chatCool || 0) - 1); return; }
  m.chatCool = S.prefs.chat === 'animada' ? 1 : 2; m.lastSpeaker = out.seat;
  const k = S.prefs.speed === 'calmo' ? 1.7 : (S.prefs.speed === 'rapido' ? 0.6 : 1);
  const ms = Math.round((3200 + out.text.length * 55) * k);
  say(out.seat, out.text, ms);
  const wait = S.prefs.speed === 'calmo' ? ms * 0.85 : (S.prefs.speed === 'normal' ? Math.min(ms * 0.5, 1800) : 0);
  if (wait) await sleep(wait);
}
/** Escolhe o fato público mais marcante da jogada que acabou de acontecer. */
function eventOfPlay(seat, mv, first, handLeft) {
  const R = S.m.R;
  const base = { mover: seat, piece: pieceName(mv.id) };
  if (first) return Object.assign(base, { kind: 'abre' });
  if (handLeft <= 2) return Object.assign(base, { kind: 'pouca', left: handLeft });
  const v = D2.ai.publicState(0, R.hands[0], R.log).voids[(seat + 1) & 3];
  if ((v >> R.l & 1) && (v >> R.r & 1)) return Object.assign(base, { kind: 'force' });
  if (D2.PA[mv.id] === D2.PB[mv.id]) return Object.assign(base, { kind: 'carroca' });
  if (D2.PIP[mv.id] >= 10) return Object.assign(base, { kind: 'pesada' });
  if (R.l === R.r) return Object.assign(base, { kind: 'iguais', num: R.l });
  return Object.assign(base, { kind: 'idle' });
}

/* ── Vez do jogador ───────────────────────────────────────────────────── */
function coachCompute() {
  const m = S.m, R = m.R;
  const p = wCoach.call('decide', { seat: 0, hand: R.hands[0].slice(), log: R.log.slice(), mustId: R.log.length ? null : R.mustId, level: 4, timeMs: 500, samples: 260 });
  return p.catch(() => null);
}
async function humanTurn(mv) {
  const m = S.m, R = m.R;
  m.humanMoves = mv; m.sel = null; m.msg = '';
  const ctxLog = R.log.slice(), ctxHand = R.hands[0].slice(), ctxEnds = [R.l, R.r], ctxEmpty = !R.chain.length;
  m.hCounts = [0, 1, 2, 3].map((q) => R.hands[q].length);
  m.coach = mv.length > 1 ? { pending: true, res: null } : { pending: false, res: null, forced: true };
  const coachP = mv.length > 1 ? coachCompute().then((r) => { if (S.m === m && m.humanMoves) { m.coach = { pending: false, res: r }; renderPanel(); renderHand(); } return r; }) : Promise.resolve(null);
  renderAll();
  const choice = await new Promise((res) => { m.resolveHuman = res; });
  if (S.m !== m) return;
  m.pend = m.pend || [];
  m.pend.push(coachP.then((cres) => { if (cres && cres.values && cres.values.length > 1) recordDecision(choice, cres, ctxLog, ctxHand, ctxEnds, ctxEmpty); }));
  m.coach = null;
  await applyPlay(0, choice);
}

function newEndsFor(mv, l, r, empty) {
  if (empty) return { e: D2.PA[mv.id], o: D2.PB[mv.id] };
  if (mv.side === 'l') return { e: D2.PA[mv.id] === l ? D2.PB[mv.id] : D2.PA[mv.id], o: r };
  return { e: D2.PA[mv.id] === r ? D2.PB[mv.id] : D2.PA[mv.id], o: l };
}
function reasonsFor(val, ctx) {
  const nm = names(), out = [];
  const pub = D2.ai.publicState(0, ctx.hand, ctx.log);
  ctx = Object.assign({ counts: S.m && S.m.humanMoves ? [0, 1, 2, 3].map((q) => S.m.R.hands[q].length) : null }, ctx);
  const ne = newEndsFor(val, ctx.ends[0], ctx.ends[1], ctx.empty);
  const nextV = pub.voids[1];
  if (ctx.hand.length === 1) out.push('Bate a rodada: é a sua última peça.');
  else {
    if ((nextV >> ne.e & 1) && (nextV >> ne.o & 1)) out.push(`${nm[1]} já passou em ${ne.e} e em ${ne.o}: não tem como jogar.`);
    else if (val.pForcePass >= 0.92) out.push(`${nm[1]} não tem peça para essa ponta: passe quase certo.`);
    else if (val.pForcePass >= 0.5) out.push(`${Math.round(val.pForcePass * 100)}% de chance de ${nm[1]} passar.`);
    if (val.pPartner >= 0.8) out.push(`${nm[2]} (sua dupla) joga logo depois em ${Math.round(val.pPartner * 100)}% dos casos.`);
    else if (val.pPartner < 0.4) out.push(`Sua dupla tem pouca chance de jogar em seguida (${Math.round(val.pPartner * 100)}%).`);
  }
  if (ctx.counts) {
    // o mão é quem está mais perto de bater; em empate, quem joga primeiro a partir de você
    const cn = ctx.counts; let mao = 0, bk = 1e9;
    for (let d = 0; d < 4; d++) { const k = cn[d] * 4 + d; if (k < bk) { bk = k; mao = d; } }
    out.push([
      'Você é o mão: jogue equilibrado, abrindo suas pontas para bater.',
      `${nm[1]} (adversário da direita) é o mão: a prioridade é fazê-lo passar, para ${nm[2]} assumir a mão.`,
      `${nm[2]} (sua dupla) é o mão: a prioridade é ele não passar e bater. Deixe as pontas que ele joga; suas peças altas ficam em segundo plano.`,
      `${nm[3]} (adversário da esquerda) é o mão: jogue equilibrado e espere ${nm[2]} forçá-lo a passar.`
    ][mao]);
  }
  if (!out.length) out.push('Melhor resultado esperado nas simulações da rodada.');
  return out.slice(0, 3);
}
function recordDecision(choice, cres, log, hand, ends, empty) {
  const m = S.m, vals = cres.values;
  let best = vals[0];
  vals.forEach((v) => { if (v.v > best.v) best = v; });
  const ch = vals.find((v) => v.id === choice.id && v.side === choice.side) || vals.find((v) => v.id === choice.id);
  if (!ch) return;
  const ctx = { log, hand, ends, empty, counts: m.hCounts };
  observe('humano', 0, choice, ch, { counts: m.hCounts || [7, 7, 7, 7], voids: D2.ai.publicState(0, hand, log).voids, hand, ends, empty, diverge: Math.max(0, best.v - ch.v) > 0.6 });
  m.decisions.push({ turn: log.length, chosen: { id: ch.id, side: ch.side, v: ch.v }, best: { id: best.id, side: best.side, v: best.v }, loss: Math.max(0, best.v - ch.v), texts: reasonsFor(best, ctx), chosenTexts: reasonsFor(ch, ctx) });
}
function commit(mv) {
  const m = S.m;
  if (!m || !m.humanMoves) return;
  m.humanMoves = null; m.sel = null;
  const r = m.resolveHuman; m.resolveHuman = null;
  if (r) r(mv);
}
function onTile(id) {
  const m = S.m; if (!m || !m.humanMoves) return;
  const R = m.R, opts = m.humanMoves.filter((x) => x.id === id);
  if (!opts.length) {
    const t = document.querySelector(`.tile[data-id="${id}"]`); if (t) { t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); }
    toast(R.chain.length ? `Essa peça não encaixa: as pontas são ${R.l} e ${R.r}.` : 'Você precisa abrir com a maior carroça.');
    return;
  }
  if (opts.length === 1 || R.l === R.r) { commit(opts.find((o) => o.side === 'r') || opts[0]); return; }
  m.sel = m.sel === id ? null : id;
  renderHand(); renderBoard(); renderStatus();
}
function chooseSide(side) {
  const m = S.m; if (!m || !m.humanMoves || m.sel == null) return;
  const mv = m.humanMoves.find((x) => x.id === m.sel && x.side === side);
  if (mv) commit(mv);
}

/* ── Caderno de observações (aprendizado dos NPCs) ─────────────────────────
   Para cada decisão com escolha, registra a ESTRATÉGIA usada (etiquetas), o PAPEL de quem jogou
   (mão = menos peças; pé = parceiro do mão) e a SITUAÇÃO da dupla (à frente, atrás, igual).
   No fim da rodada, cada combinação conta uma vez por dupla, com o resultado real. */
function rolesNow(counts, seat) {
  const min = Math.min(...counts), pt = (seat + 2) & 3;
  return counts[seat] === min ? 'mao' : (counts[pt] === min ? 'pe' : 'neutro');
}
function observe(actor, seat, mv, val, ctx) {
  const m = S.m; if (!m) return;
  const counts = ctx.counts, pt = (seat + 2) & 3, nx = (seat + 1) & 3, ot = (seat + 3) & 3;
  const teamMin = Math.min(counts[seat], counts[pt]), oppMin = Math.min(counts[nx], counts[ot]);
  const sit = teamMin < oppMin ? 'frente' : (teamMin > oppMin ? 'atras' : 'igual');
  const role = rolesNow(counts, seat);
  const ne = newEndsFor(mv, ctx.ends[0], ctx.ends[1], ctx.empty);
  const rest = ctx.hand.filter((id) => id !== mv.id);
  const support = rest.filter((id) => D2.PA[id] === ne.e || D2.PB[id] === ne.e).length;
  const tags = [];
  if (ctx.hand.length === 1) tags.push('bate');
  if (val && val.pForcePass != null) {
    const nv = ctx.voids[nx];
    if ((nv >> ne.e & 1) && (nv >> ne.o & 1)) tags.push('forca_passe_certo');
    else if (val.pForcePass >= 0.6) tags.push('forca_passe_provavel');
    if (val.pPartner >= 0.8) tags.push('serve_parceiro');
    else if (val.pPartner < 0.3) tags.push('fecha_parceiro');
    if (role === 'pe' && val.pPartner >= 0.7 && support === 0) tags.push('pe_sacrifica');
    if (sit === 'atras' && (tags.includes('forca_passe_certo') || tags.includes('forca_passe_provavel'))) tags.push('agressivo_atras');
  }
  if (role === 'mao' && support >= 1 && ctx.hand.length > 1) tags.push('mao_equilibrado');
  if (D2.PA[mv.id] === D2.PB[mv.id] && ctx.hand.length >= 6) tags.push('carroca_cedo');
  if (D2.PIP[mv.id] >= 9 && ctx.hand.length >= 5) tags.push('descarta_peca_alta');
  if (ctx.diverge) tags.push('diverge_treinador');   // o humano jogou diferente do que o motor recomendava: o caderno mostra se isso rende mais vitórias
  m.obs = m.obs || [];
  m.obs.push({ actor, team: seat & 1, role, sit, tags });
}
function obsPayload(res) {
  const m = S.m, seen = new Map();
  (m.obs || []).forEach((o) => {
    ['qualquer'].concat(o.tags).forEach((t) => {
      const k = `${o.actor}|${t}|${o.role}|${o.sit}|${o.team}`;
      seen.set(k, true);
    });
  });
  const out = [];
  seen.forEach((_, k) => {
    const [actor, tag, role, sit, team] = k.split('|');
    const w = res.winnerTeam === +team;
    out.push({ k: `${actor}|${tag}|${role}|${sit}`, w: w ? 1 : 0, p: w ? res.points : -res.points });
  });
  return out.slice(0, 120);
}

/* ── Fim da rodada ────────────────────────────────────────────────────── */
function accOf(decs) { if (!decs.length) return null; const avg = decs.reduce((a, d) => a + d.loss, 0) / decs.length; return Math.max(0, Math.round(100 - 6 * avg)); }
function labelOf(loss) { return loss < 0.6 ? { t: 'Ótima', c: '#1f9e8a', i: '#04211c' } : loss < 2 ? { t: 'Boa', c: '#3a8f5c', i: '#04200f' } : loss < 4.5 ? { t: 'Imprecisão', c: '#e0a100', i: '#2b1d00' } : { t: 'Erro', c: '#c2461f', i: '#ffffff' }; }
async function endRound() {
  const m = S.m, R = m.R, res = R.result, nm = names();
  m.over = true; m.reveal = true; m.msg = '';
  const win = res.winnerTeam === 0;
  m.score[res.winnerTeam] += res.points;
  renderAll();
  ls.del('dn2:m');
  const matchOver = m.score[0] >= 100 || m.score[1] >= 100;
  await Promise.all(m.pend || []); m.pend = [];
  const acc = accOf(m.decisions), errs = m.decisions.filter((d) => d.loss >= 4.5).length;
  api('save.php', { action: 'clear' });
  const ob = obsPayload(res);
  if (ob.length) api('learn.php', { action: 'round', level: m.level, obs: ob });
  api('save.php', { action: 'round', level: m.level, won: win, accuracy: acc == null ? 0 : acc, decisions: m.decisions.length, errors: errs, matchOver, matchWon: m.score[0] > m.score[1], aided: !!m.aided }).then((r) => { if (r.stats && S.user) S.user.stats = r.stats; });
  if (res.type === 'bat') await chat({ kind: 'bate', mover: res.batter }); else await chat({ kind: 'trancou', mover: res.closer });
  await sleep(900);
  if (S.m !== m) return;
  const why = res.type === 'bat' ? `${nm[res.batter]} bateu` : 'Jogo trancado';
  const others = [1, 2, 3].map((s) => `<div><b>${esc(nm[s])}</b>${R.hands[s].length ? R.hands[s].map((id) => `<span>${pcSVG(D2.PA[id], D2.PB[id])}</span>`).join('') : '<small>sem peças</small>'}<i>${R.sum(s)}</i></div>`).join('');
  const lances = m.decisions.filter((d) => d.loss >= 0.6).sort((a, b) => b.loss - a.loss).slice(0, 3);
  const lanceHtml = lances.length ? lances.map((d) => {
    const lb = labelOf(d.loss);
    const sd = (x) => (x.side === 'l' ? ' <small>(ponta esquerda)</small>' : x.side === 'r' ? ' <small>(ponta direita)</small>' : '');
    const mesma = d.chosen.id === d.best.id;
    const txt = (mesma ? 'Era a mesma peça, mas na outra ponta. ' : '') + d.texts[0];
    return `<div class="lance" style="border-left-color:${lb.c}"><div class="t"><span>Jogada ${Math.ceil(d.turn / 4) + 1}: você jogou</span>${pcSVG(D2.PA[d.chosen.id], D2.PB[d.chosen.id])}<span>${sd(d.chosen)}</span><span>· melhor era</span>${pcSVG(D2.PA[d.best.id], D2.PB[d.best.id], { tone: 'sel' })}<span>${sd(d.best)}</span><span class="lb" style="background:${lb.c};color:${lb.i}">${lb.t} ${fmt(-d.loss)}</span></div><p>${esc(txt)}</p></div>`;
  }).join('') : `<div class="lance" style="border-left-color:#1f9e8a"><div class="t"><span>${m.decisions.length ? 'Nenhum lance custou mais de meio ponto. Rodada muito bem jogada.' : 'Nesta rodada você teve poucas escolhas de verdade.'}</span></div></div>`;
  const ringArc = acc == null ? 0 : (acc / 100) * 97.4;
  const final = matchOver ? `<h2 style="margin-top:6px">${m.score[0] > m.score[1] ? 'Vocês venceram a partida!' : 'Eles venceram a partida.'} ${m.score[0]} × ${m.score[1]}</h2>` : '';
  openModal(`<div class="rv"><div>
      <div class="res ${win ? '' : 'lose'}"><small>RODADA ${m.roundNo} · ${win ? 'VOCÊS GANHARAM' : 'ELES GANHARAM'} · ${m.aided ? 'COM AJUDA' : 'SEM AJUDA'}</small><b>+${res.points}</b><span>pontos</span><div style="font-size:12px;font-weight:600;margin-top:4px;opacity:.95">${why}. Placar: nós ${m.score[0]} × ${m.score[1]} eles.</div></div>
      <div class="hands">${others}</div>
      <div class="ring"><div class="rg"><svg viewBox="0 0 36 36" width="58" height="58"><circle cx="18" cy="18" r="15.5" fill="none" stroke="#33504a" stroke-width="4"/><circle cx="18" cy="18" r="15.5" fill="none" stroke="#3fd0b8" stroke-width="4" stroke-linecap="round" stroke-dasharray="${ringArc} 97.4" transform="rotate(-90 18 18)"/></svg><b>${acc == null ? '—' : acc + '%'}</b></div><div><b style="font-size:13px">Precisão nas suas jogadas</b><small>${m.decisions.length} decisões com escolha. ${errs} erro${errs === 1 ? '' : 's'} grave${errs === 1 ? '' : 's'}. ${m.aided ? 'Treinador aberto em alguma jogada.' : 'Jogada sem ajuda do treinador.'}</small></div></div></div>
    <div><h2 style="font-size:15px">Lances que mais pesaram</h2>${lanceHtml}${final}
      <div class="acts">${matchOver ? '<button class="btn out sm" data-a="menu">Menu</button><button class="btn pri sm" data-a="new">Nova partida</button>' : '<button class="btn out sm" data-a="menu">Sair para o menu</button><button class="btn pri sm" data-a="next">Próxima rodada</button>'}</div></div></div>`, true);
  const act = await new Promise((r) => { $('#modalBox').onclick = (e) => { const b = e.target.closest('[data-a]'); if (b) r(b.dataset.a); }; });
  closeModal();
  if (S.m !== m) return;
  if (act === 'next') { m.starter = D2.nextStarter(m.starter, res); m.first = false; m.busy = false; startRound(); }
  else if (act === 'new') { m.busy = false; newMatch(); }
  else { S.m = null; await boot(true); }
}

/* ── Renderização ─────────────────────────────────────────────────────── */
function renderAll() { renderBar(); renderSeats(); renderBoard(); renderStatus(); renderHand(); renderPanel(); }
function renderBar() {
  const m = S.m; if (!m) return;
  $('#sNos').textContent = m.score[0]; $('#sEles').textContent = m.score[1]; $('#rod').textContent = 'Rodada ' + m.roundNo;
  const help = !!S.prefs.coach;
  $('#bCoach').classList.toggle('on', help && S.panelOpen); $('#bCoach').classList.toggle('off', !help);
  $('#bCoach').title = help ? 'Treinador ligado (toque para desligar)' : 'Treinador desligado: modo prova (toque para ligar)';
  $('#bCoach').setAttribute('aria-label', $('#bCoach').title);
  $('#bBelief').hidden = !help; $('#bBelief').classList.toggle('on', help && S.panelOpen && S.panelTab === 'belief');
}
function renderSeats() {
  const m = S.m; if (!m) return;
  const R = m.R, nm = names(), ini = inis();
  const pub = D2.ai.publicState(0, R.hands[0], R.log);
  const cnts = [0, 1, 2, 3].map((q) => R.hands[q].length), cmin = Math.min(...cnts);
  let maoSeat = -1; for (let k = 0; k < 4; k++) { const q = (R.turn + k) & 3; if (cnts[q] === cmin) { maoSeat = q; break; } }
  const cfg = [[1, 'sR', 'them'], [2, 'sT', 'us'], [3, 'sL', 'them']];
  cfg.forEach(([s, id, team]) => {
    const el = $('#' + id), n = R.hands[s].length;
    const vs = []; for (let v = 0; v < 7; v++) if (pub.voids[s] >> v & 1) vs.push(v);
    const row = id === 'sT' && window.matchMedia('(orientation:landscape)').matches;
    el.className = `seat ${team} ${row ? 'row' : 'col'} ${R.turn === s && !R.over ? 'active' : ''} ${m.reveal ? 'revealed' : ''}`;
    const backs = m.reveal ? R.hands[s].map((id2) => pcSVG(D2.PA[id2], D2.PB[id2], { vertical: true })).join('') : Array.from({ length: n }, () => pcSVG(0, 0, { vertical: true, tone: 'back' })).join('');
    el.innerHTML = `<div class="av">${esc(ini[s])}</div><div><div class="nm">${esc(nm[s])}</div><div class="ct">${n === 1 ? '1 peça' : n + ' peças'}</div></div><div class="bk">${backs}</div>${!R.over && s === maoSeat ? '<div class="tag mao" title="Mão: quem está mais perto de bater">mão</div>' : (!R.over && s === ((maoSeat + 2) & 3) ? '<div class="tag pe" title="Pé: parceiro do mão, abre caminho para ele">pé</div>' : '')}${vs.length ? `<div class="tag" title="Passou quando as pontas eram estes números">sem ${vs.join('·')}</div>` : ''}${m.say[s] ? `<div class="say${m.sayAnim && m.sayAnim[s] === m.say[s] ? '' : ' fresh'}">${esc(m.say[s])}</div>` : ''}`;
    (m.sayAnim = m.sayAnim || {})[s] = m.say[s];
  });
}
function tileSize() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tw')) || 40; }
function renderHand() {
  const m = S.m; if (!m) return;
  const R = m.R, hand = R.hands[0].slice().sort((a, b) => a - b);
  const playable = new Set((m.humanMoves || []).map((x) => x.id));
  const bestId = m.coach && m.coach.res && panelVisible() && S.panelTab === 'moves' ? bestOf(m.coach.res) : null;
  $('#tiles').innerHTML = hand.map((id) => `<button class="tile ${m.sel === id ? 'sel' : ''} ${m.humanMoves && !playable.has(id) ? 'no' : ''} ${bestId === id ? 'best' : ''}" data-id="${id}" aria-label="Peça ${pieceName(id)}">${pcSVG(D2.PA[id], D2.PB[id], { vertical: true })}</button>`).join('');
  $('#tiles').querySelectorAll('.tile').forEach((b) => b.addEventListener('click', () => onTile(+b.dataset.id)));
  const sb = $('#sideBtns');
  if (m.sel != null && m.humanMoves) sb.innerHTML = `<button class="btn out" data-s="l">◀ Ponta ${R.l}</button><button class="btn out" data-s="r">Ponta ${R.r} ▶</button>`;
  else sb.innerHTML = '';
  sb.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => chooseSide(b.dataset.s)));
}
function bestOf(res) { if (!res || !res.values || !res.values.length) return null; let b = res.values[0]; res.values.forEach((v) => { if (v.v > b.v) b = v; }); return b.id; }
function renderStatus() {
  const m = S.m; if (!m) return;
  const R = m.R, mine = !!m.humanMoves;
  const chip = $('#chip'), hint = $('#hint');
  if (m.over) { chip.textContent = 'Rodada encerrada'; chip.className = 'chip wait'; hint.textContent = ''; }
  else if (mine) {
    const cn = [0, 1, 2, 3].map((q) => R.hands[q].length), mn = Math.min(...cn);
    const papel = cn[0] === mn ? ' · você é o mão' : (cn[2] === mn ? ' · você é o pé' : '');
    chip.textContent = 'Sua vez' + papel; chip.className = 'chip';
    hint.textContent = !R.chain.length ? (m.mustId != null ? `Você abre: jogue a maior carroça (${pieceName(m.mustId)}).` : 'Você abre: escolha qualquer peça.')
      : (m.humanMoves.length === 1 ? 'Só uma jogada possível.' : (m.sel != null ? 'Escolha a ponta onde quer jogar.' : 'Toque numa peça. Se couber só numa ponta, ela já é jogada.'));
  } else { chip.textContent = R.chain.length ? `Vez de ${names()[R.turn]}` : 'Começando'; chip.className = 'chip wait'; hint.textContent = m.msg || ''; }
  const msg = $('#msg'); msg.textContent = m.msg && !mine ? m.msg : ''; msg.hidden = !(m.msg && !mine);
}
let relayoutT = 0;
function relayout() { clearTimeout(relayoutT); relayoutT = setTimeout(renderBoard, 30); }
function renderBoard() {
  const m = S.m; if (!m) return;
  const box = $('#board'), stage = $('#stage');
  const W = Math.floor(box.clientWidth), H = Math.floor(box.clientHeight);
  if (W < 50 || H < 50) return;
  const R = m.R;
  if (!R.chain.length) { stage.innerHTML = ''; m.sig = ''; return; }
  const sig = `${R.log.length}|${m.sel}|${W}x${H}|${S.prefs.dbl}|${m.humanMoves ? 1 : 0}`;
  if (sig === m.sig) return;     // nada mudou: não refaz (evita reiniciar a animação da peça)
  m.sig = sig;
  const c = R.log.filter((e) => e.k === 'p' && e.side === 'l').length;
  const uMax = Math.min(48, Math.floor(H / 5.2), Math.floor(W / 15));
  let lay = null, uu = uMax;
  for (let u = uMax; u >= 14; u -= 2) { lay = layout(R.chain, c, W, H, u, S.prefs.dbl !== 'cross'); uu = u; if (lay.ok) break; }
  const showT = m.sel != null && m.humanMoves ? new Set(m.humanMoves.filter((x) => x.id === m.sel).map((x) => x.side)) : new Set();
  stage.style.width = W + 'px'; stage.style.height = H + 'px';
  let html = '';
  for (const p of lay.items) {
    if (p.ghost) { if (!showT.has(p.side)) continue; }
    const vert = (p.rot % 180) !== 0, len = p.len, w = len, h = uu;
    const tone = p.ghost ? 'ghost' : (R.chain[p.idx] && R.chain[p.idx].id === m.lastId ? 'last' : 'ivory');
    let style = `left:${(p.x - w / 2).toFixed(1)}px;top:${(p.y - h / 2).toFixed(1)}px;width:${w}px;height:${h}px;transform:rotate(${p.rot}deg)`;
    if (tone === 'last' && m.fresh && m.fly && m.animLen !== R.log.length) {
      m.animLen = R.log.length;
      const sr = stage.getBoundingClientRect();
      style += `;--fx:${(m.fly.x - (sr.left + p.x)).toFixed(0)}px;--fy:${(m.fly.y - (sr.top + p.y)).toFixed(0)}px;--rot:${p.rot}deg;animation:fly ${m.fly.ms}ms cubic-bezier(.3,.1,.2,1) both`;
    }
    if (p.ghost) html += `<div class="tgt" data-side="${p.side}" style="${style}"><span style="transform:rotate(${-p.rot}deg)"></span></div>`;
    else html += `<div class="bp ${tone === 'last' && m.fresh && m.animLen === R.log.length && style.includes('animation') ? 'new' : ''}" style="${style}">${pcSVG(p.a, p.b, { tone })}</div>`;
    void vert;
  }
  stage.innerHTML = html;
  stage.querySelectorAll('.tgt').forEach((t) => t.addEventListener('click', () => chooseSide(t.dataset.side)));
}

/* ── Painel do treinador ──────────────────────────────────────────────── */
let beliefT = 0, beliefSeq = 0;
function refreshBelief() {
  const m = S.m; if (!m || !wCoach || !panelVisible() || S.panelTab !== 'belief') return;
  clearTimeout(beliefT);
  beliefT = setTimeout(async () => {
    const R = m.R; if (m.over) return;
    const seq = ++beliefSeq;
    try {
      const b = await wCoach.call('beliefs', { seat: 0, hand: R.hands[0].slice(), log: R.log.slice(), level: 4, timeMs: 350, samples: 400 });
      if (seq === beliefSeq && S.m === m) { S.belief = b; renderPanel(); }
    } catch (e) { /* ignora */ }
  }, 150);
}
function renderPanel() {
  const p = $('#panel'), m = S.m;
  p.hidden = !panelVisible();
  applyDock(panelVisible());
  if (!panelVisible()) { relayout(); return; }
  if (m.humanMoves && m.humanMoves.length > 1) m.aided = true;
  const nm = names();
  let body = '';
  if (S.panelTab === 'moves') {
    const co = m.coach;
    if (!m.humanMoves) body = '<div class="cap wait">As sugestões aparecem na sua vez.</div>';
    else if (co && co.forced) body = '<div class="cap">Você só tem uma jogada possível: não há o que decidir.</div>';
    else if (!co || co.pending) body = '<div class="cap wait">Analisando as jogadas possíveis…</div>';
    else if (!co.res || !co.res.values) body = '<div class="cap">Sem análise disponível.</div>';
    else {
      const vals = co.res.values.slice().sort((a, b) => b.v - a.v);
      const mx = vals[0].v, mn = vals[vals.length - 1].v;
      const ctx = { log: m.R.log.slice(), hand: m.R.hands[0].slice(), ends: [m.R.l, m.R.r], empty: !m.R.chain.length };
      body = '<div class="cap">Pontos esperados na rodada se você jogar:</div>' + vals.slice(0, 4).map((v, i) => {
        const pct = Math.max(8, Math.round(((v.v - mn) / ((mx - mn) || 1)) * 100));
        const side = v.side === 'l' ? 'pela esquerda' : v.side === 'r' ? 'pela direita' : '';
        return `<div class="opt ${i === 0 ? 'best' : ''}"><div class="t">${pcSVG(D2.PA[v.id], D2.PB[v.id])}<span>${pieceName(v.id)} ${side}</span><em>${fmt(v.v)}</em></div><div class="bar"><i style="width:${pct}%"></i></div>${(i < 2 ? reasonsFor(v, ctx) : reasonsFor(v, ctx).slice(0, 1)).map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
      }).join('') + '<button class="btn out sm" id="pDis" style="margin-top:2px">Discordo do treinador</button>';
    }
  } else {
    const b = S.belief;
    if (!b) body = '<div class="cap wait">Calculando as deduções…</div>';
    else {
      const cols = [1, 2, 3];
      const sc = (pr) => `<i style="width:${Math.round(pr * 100)}%;background:${pr >= .75 ? '#2f8f7f' : pr >= .5 ? '#25705f' : '#1f544b'}"></i>`;
      body = `<div class="cap">Chance de cada um ter ao menos uma peça do naipe:</div><div class="bgrid"><div></div>${cols.map((s) => `<div class="h ${s === 2 ? 'us' : 'them'}">${esc(nm[s])}</div>`).join('')}${[0, 1, 2, 3, 4, 5, 6].map((v) => `<div class="dot" style="background:${v === 6 ? '#4b5b66' : COL[v]}">${v}</div>${cols.map((s) => ((b.voids[s] || []).includes(v) || b.suit[s][v] < 0.01) ? '<div class="c no"><b>não tem</b></div>' : `<div class="c">${sc(b.suit[s][v])}<b>${b.suit[s][v] > 0.99 ? 'tem' : Math.round(b.suit[s][v] * 100) + '%'}</b></div>`).join('')}`).join('')}</div>`;
      const notes = [];
      cols.forEach((s) => { const vv = b.voids[s] || []; if (vv.length) notes.push(`${nm[s]} passou quando as pontas eram ${vv.join(' e ')}: não tem ${vv.length > 1 ? 'esses números' : 'esse número'}.`); });
      const sure = [];
      b.unseen.forEach((id, i) => cols.forEach((s) => { if (b.prob[s][i] >= 0.97) sure.push(`${nm[s]} tem o ${pieceName(id)}.`); }));
      if (sure.length) notes.push(sure.slice(0, 3).join(' '));
      body += `<div class="cap">Peças que ainda não apareceram (${b.unseen.length}):</div><div class="unseen">${b.unseen.map((id) => pcSVG(D2.PA[id], D2.PB[id])).join('')}</div>${notes.length ? `<div class="note">${notes.map(esc).join('<br>')}</div>` : ''}`;
    }
  }
  p.innerHTML = `<div class="ph"><b>Treinador</b><div class="pt"><button data-t="moves" class="${S.panelTab === 'moves' ? 'on' : ''}">Jogadas</button><button data-t="belief" class="${S.panelTab === 'belief' ? 'on' : ''}">Deduções</button></div><button class="ib" data-t="x" aria-label="Fechar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="pb">${body}</div>`;
  const dis = $('#pDis'); if (dis) dis.addEventListener('click', disagreeModal);
  p.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.t === 'x') { S.panelOpen = false; renderPanel(); renderBar(); renderHand(); return; }
    S.panelTab = b.dataset.t; renderPanel(); renderHand(); if (S.panelTab === 'belief') refreshBelief();
  }));
  relayout();
}

/* ── Discordar do treinador ───────────────────────────────────────────── */
function disagreeModal() {
  const m = S.m;
  if (!m || !m.humanMoves || !m.coach || !m.coach.res || !m.coach.res.values) return;
  const R = m.R, vals = m.coach.res.values.slice().sort((a, b) => b.v - a.v), best = vals[0];
  const counts = [0, 1, 2, 3].map((q) => R.hands[q].length);
  const ctx = { log: R.log.slice(), hand: R.hands[0].slice(), ends: [R.l, R.r], empty: !R.chain.length, counts };
  const label = (v) => `${pieceName(v.id)}${v.side === 'l' ? ' pela esquerda' : v.side === 'r' ? ' pela direita' : ''}`;
  let pick = null;
  openModal(`<h2>Discordar do treinador</h2>
    <p class="cap" style="margin:0 0 8px">O treinador sugeriu <b>${esc(label(best))}</b>. Se você acha que outra jogada é melhor, diga qual e por quê. Sua sugestão vai para o banco de revisão e só vira aprendizado se for aprovada.</p>
    <div class="picks">${vals.map((v, i) => `<button class="pick" data-i="${i}">${pcSVG(D2.PA[v.id], D2.PB[v.id])}<span>${esc(label(v))}${i === 0 ? ' <small>(sugerida)</small>' : ''}</span></button>`).join('')}</div>
    <label class="f" for="disWhy">Por que essa jogada é melhor?</label>
    <textarea class="ta" id="disWhy" maxlength="500" rows="4" placeholder="Ex.: o parceiro está com menos peças e já jogou esse naipe; deixar essa ponta ajuda ele a bater."></textarea>
    <div class="err" id="disErr" role="alert"></div>
    <div class="acts"><button class="btn out sm" data-a="cancel">Cancelar</button><button class="btn pri sm" data-a="send">Enviar sugestão</button></div>`);
  $('#modalBox').querySelectorAll('.pick').forEach((b) => b.addEventListener('click', () => { pick = vals[+b.dataset.i]; $('#modalBox').querySelectorAll('.pick').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#modalBox').onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'cancel') { closeModal(); return; }
    const err = $('#disErr'), why = $('#disWhy').value.trim();
    if (!pick) { err.textContent = 'Escolha a jogada que você acha melhor.'; return; }
    if (pick === best) { err.textContent = 'Escolha uma jogada diferente da sugerida pelo treinador.'; return; }
    if (why.length < 10) { err.textContent = 'Explique o motivo em pelo menos 10 letras.'; return; }
    const cn = counts, teamMin = Math.min(cn[0], cn[2]), oppMin = Math.min(cn[1], cn[3]);
    const r = await api('suggest.php', {
      action: 'send', level: m.level, role: rolesNow(cn, 0), sit: teamMin < oppMin ? 'frente' : (teamMin > oppMin ? 'atras' : 'igual'), counts: cn,
      hand: ctx.hand, ends: ctx.ends, mustId: R.log.length ? null : R.mustId,
      log: R.log.map((ev) => (ev.k === 'p' ? [ev.s, ev.id, ev.side] : [ev.s, -1])),
      coach: { top: vals.slice(0, 4).map((v) => ({ id: v.id, side: v.side, v: v.v, texts: reasonsFor(v, ctx) })) },
      alt: { id: pick.id, side: pick.side }, reason: why
    });
    if (r.error) { err.textContent = r.error; return; }
    closeModal(); toast('Obrigado! Sua sugestão foi enviada para revisão.', 3200);
  };
}

/* ── Modal ────────────────────────────────────────────────────────────── */
function openModal(html) { $('#modalBox').innerHTML = html; $('#modal').hidden = false; $('#modalBox').onclick = null; }
function closeModal() { $('#modal').hidden = true; }
function menuModal() {
  openModal(`<h2>Menu</h2><div style="display:grid;gap:8px"><button class="btn" data-a="how">Como funciona</button><button class="btn" data-a="leave">Sair da partida (fica salva)</button><button class="btn bad" data-a="quit">Abandonar a partida</button><button class="btn pri" data-a="close">Voltar ao jogo</button></div>`);
  $('#modalBox').onclick = async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'close') closeModal();
    else if (b.dataset.a === 'how') openModal(`<h2>Como funciona</h2><p style="color:var(--soft);line-height:1.5;font-size:14px">Você joga em dupla com a pessoa à sua frente. Ninguém vê as peças dos outros: o que você sabe vem das jogadas e dos passes (quem passou não tem aquele número).<br><br>Vence a rodada quem bater primeiro e ganha a soma das peças dos adversários. Em jogo trancado, ganha a dupla com menos pontos na mão. A partida vai até 100.<br><br>O <b>Treinador</b> simula centenas de mãos possíveis e mostra a melhor jogada, com o motivo. Em <b>Deduções</b> você vê o que ele concluiu sobre cada adversário. Ao fim de cada rodada há uma revisão dos seus lances.</p><div class="acts"><button class="btn pri sm" data-a="close">Entendi</button></div>`);
    else if (b.dataset.a === 'leave') { closeModal(); const m = S.m; if (m) { m.token = Math.random(); persist(true); await api('save.php', { action: 'save', game: snapshot() }); S.user.game = snapshot(); S.m = null; await boot(true); } }
    else if (b.dataset.a === 'quit') { closeModal(); const m = S.m; if (m) { m.token = Math.random(); } S.m = null; await api('save.php', { action: 'clear' }); ls.del('dn2:m'); if (S.user) S.user.game = null; await boot(true); }
  };
}

/* ── Eventos fixos ────────────────────────────────────────────────────── */
$('#bMenu').addEventListener('click', menuModal);
$('#bCoach').addEventListener('click', () => {
  if (!S.prefs.coach) { S.prefs.coach = true; S.panelOpen = true; toast('Treinador ligado.'); }
  else if (S.panelOpen) { S.prefs.coach = false; S.panelOpen = false; toast('Treinador desligado: modo prova, sem ajuda durante a rodada.', 2800); }
  else S.panelOpen = true;
  savePrefs(); renderPanel(); renderBar(); renderHand(); if (panelVisible() && S.panelTab === 'belief') refreshBelief();
});
$('#bBelief').addEventListener('click', () => { if (!S.prefs.coach) return; S.panelOpen = true; S.panelTab = S.panelTab === 'belief' ? 'moves' : 'belief'; renderPanel(); renderBar(); renderHand(); if (S.panelTab === 'belief') refreshBelief(); });
$('#modal').addEventListener('pointerdown', (e) => { if (e.target.id === 'modal' && S.m && !S.m.over) closeModal(); });
window.addEventListener('resize', () => { applyDock(panelVisible()); relayout(); if (S.m) renderSeats(); });
document.addEventListener('keydown', (e) => {
  const m = S.m; if (!m || !m.humanMoves || !$('#modal').hidden) return;
  if (/^[1-7]$/.test(e.key)) { const h = m.R.hands[0].slice().sort((a, b) => a - b); const id = h[+e.key - 1]; if (id != null) onTile(id); }
  else if (e.key === 'ArrowLeft') chooseSide('l'); else if (e.key === 'ArrowRight') chooseSide('r');
  else if (e.key === 'Escape') { m.sel = null; renderHand(); renderBoard(); renderStatus(); }
});
new ResizeObserver(() => relayout()).observe($('#board'));

/* ── Início ───────────────────────────────────────────────────────────── */
async function boot(afterGame) {
  const r = await api('me.php');
  if (r.csrf) CSRF = r.csrf;
  if (!r.logged) { drawAuth(); show('auth'); return; }
  S.user = r.user; S.npcs = r.npcs || []; S.admin = !!r.admin;
  Object.assign(S.prefs, r.user.prefs || {});
  S.panelOpen = Math.min(window.innerWidth, window.innerHeight) >= 600;
  closeModal();
  drawMenu(); show('menu');
  void afterGame;
}
boot();
window.__d2 = { S, D2, layout, boot };
})();
