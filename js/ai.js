/* Dominó2 — IA com informação oculta.
   Cada assento recebe SÓ a própria mão e o registro público (jogadas e passes).
   Decide por amostragem de mãos possíveis (determinização), pesadas pela plausibilidade
   das jogadas observadas, e simula o resto da rodada em cada mão amostrada. */
(function (root) {
'use strict';
const D2 = root.D2;
const PA = D2.PA, PB = D2.PB, PIP = D2.PIP, ALL = D2.ALL;

/* ── máscaras de bits ─────────────────────────────────────────────────── */
const SUIT = [0, 0, 0, 0, 0, 0, 0];
for (let id = 0; id < 28; id++) { SUIT[PA[id]] |= 1 << id; SUIT[PB[id]] |= 1 << id; }
function popcnt(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
function sumPips(m) {
  let s = 0;
  while (m) { const lsb = m & -m; s += PIP[31 - Math.clz32(lsb)]; m ^= lsb; }
  return s;
}
const maskOf = (ids) => ids.reduce((m, id) => m | (1 << id), 0);

let SELF = -1;
/* Pesos do raciocínio de dupla (ajustados em torneios de autojogo):
   0 bônus ao expor número que o parceiro joga (parceiro à frente) · 1 penalidade extra se o parceiro não tem o número
   2 bônus de quem lidera por não fechar o parceiro · 3 quanto quem acompanha aceita ficar preso
   4 agressividade quando os adversários estão à frente · 5 cautela quando a dupla está à frente
   6 peso dos pontos da peça · 7 bônus por expor número escasso (forçar passe) */
const PAR0 = [1.4, 1.1, 0.3, 0.3, 1.5, 0.4, 0.22, 0, 1, 1];   // em 5.000 rodadas de teste: sem ganho nem perda de força (±0,3), mas reproduz mão/pé/agressividade de quem está atrás
let PAR = PAR0;
const LAM = 1, MU = 1, NU = 2, EPS = 0.5;
let LK = 0;
let AFF = null;   // sinais públicos: AFF[jogador*7+n] = quantas vezes o jogador deixou o número n na ponta ao jogar (provavelmente tem mais dele)
let ROLES = 1;  // raciocínio de dupla: quem está mais perto de bater lidera; o outro abre caminho para ele   // >= 0: avaliação individual (cada um por si), usada só para comparar com o jogo em dupla

/* ── política heurística (usada nas simulações e como modelo de "como se joga") ── */
/** Nota de uma jogada, vista só com informação que o próprio jogador tem
    (a própria mão, as contagens de peças de cada um e os passes já feitos).
    h = máscaras das quatro mãos (só as contagens dos outros são usadas). */
function polScore(h, p, id, side, l, r, empty, voids) {
  const hp = h[p];
  let nl, nr, e, o;
  if (empty) { nl = PA[id]; nr = PB[id]; e = nl; o = nr; }
  else if (side === 0) { nl = PA[id] === l ? PB[id] : PA[id]; nr = r; e = nl; o = r; }
  else { nr = PA[id] === r ? PB[id] : PA[id]; nl = l; e = nr; o = l; }
  const rest = hp & ~(1 << id);
  const nx = (p + 1) & 3, pt = (p + 2) & 3, ot = (p + 3) & 3;
  // Posição na rodada (só contagens de peças, que são públicas)
  let lead = 0, behind = 0;
  if (ROLES > 0 && SELF < 0) {
    const cm = popcnt(hp), cp = popcnt(h[pt]), c1 = popcnt(h[nx]), c3 = popcnt(h[ot]);
    lead = cm - cp; if (lead > 3) lead = 3; else if (lead < -3) lead = -3; lead *= ROLES;   // > 0: parceiro à frente
    behind = Math.min(cm, cp) - Math.min(c1, c3);                                           // > 0: adversários à frente
    if (behind > 3) behind = 3; else if (behind < -3) behind = -3;
    if (behind === 0) behind = ((cm + cp) - (c1 + c3)) > 0 ? 0.5 : (((cm + cp) - (c1 + c3)) < 0 ? -0.5 : 0);
  }
  const esc = lead > 0 ? lead : 0;     // parceiro à frente: eu acompanho e abro caminho
  const hd = lead < 0 ? -lead : 0;     // eu à frente: jogo para bater, sem fechar o parceiro
  let s = 0;
  if (!rest) s += 8;
  s += esc > 0 ? 0 : PAR[6] * PIP[id];   // parceiro é o mão: livrar-se de peça alta fica em segundo plano
  if (PA[id] === PB[id] && rest) s += 0.9;
  const se = popcnt(rest & SUIT[e]), so = popcnt(rest & SUIT[o]);
  let sm = (1 + PAR[2] * hd - PAR[3] * esc) * (1 - PAR[5] * behind);
  if (sm < 0.15) sm = 0.15;
  s += (0.8 * (se > 3 ? 3 : se) + 0.4 * (so > 3 ? 3 : so)) * sm;
  // carroça sem mais nenhuma peça daquele número: engana o parceiro (ele supõe que tenho muitas) e costuma dar errado
  if (PAR[9] && SELF < 0 && ROLES > 0 && rest && PA[id] === PB[id] && se === 0) s -= PAR[9] * (empty ? 1.6 : 0.6);
  let div = 0;
  for (let v = 0; v < 7; v++) if (rest & SUIT[v]) div++;
  s += 0.2 * div;
  const be = 1 << e, bo = 1 << o;
  const fm = 1 + PAR[4] * (behind > 0 ? behind : 0);     // adversários à frente: forçar passes com mais vontade
  if (voids[nx] & be) { s += 1.6 * fm; if (voids[nx] & bo) s += 2.4 * fm; }
  if (PAR[7] !== 0) {
    const unk = (h[0] | h[1] | h[2] | h[3]) & ~hp;       // peças que ninguém jogou e que não são minhas
    const sc = popcnt(unk & SUIT[e]);
    s += PAR[7] * fm * (4 - (sc > 4 ? 4 : sc));
  }
  if (SELF < 0) {
    if (voids[pt] & be) { s -= 1.4 + PAR[1] * esc; if (voids[pt] & bo) s -= 2.5 + 1.0 * esc; }
    else if (esc > 0) s += PAR[0] * esc;
    if (hd > 0 && !(voids[pt] & be)) s += 0.3 * hd;
  }
  if (voids[ot] & be) s += 0.4 * fm;
  if (AFF && SELF < 0 && !empty && PAR[8]) {
    // jogo calado: não cobrir a ponta que o parceiro vem sustentando (cobrir sugere que faltou o número do adversário); os adversários, o inverso
    const x = side === 0 ? l : r;
    if (x !== e) {
      const d = (k) => { const a = AFF[k * 7 + e], b = AFF[k * 7 + x]; return (a > 2 ? 2 : a) - (b > 2 ? 2 : b); };
      s += PAR[8] * d(pt) - 0.5 * PAR[8] * (d(nx) + d(ot));
    }
  }
  return s;
}

/* ── simulação de uma rodada (máscaras) ───────────────────────────────── */
function legalList(hp, l, r, empty, must) {
  const out = [];
  if (empty) {
    if (must != null && (hp & (1 << must))) { out.push(must * 4 + 2); return out; }
    let m = hp;
    while (m) { const lsb = m & -m; out.push((31 - Math.clz32(lsb)) * 4 + 2); m ^= lsb; }
    return out;
  }
  let m = hp & (SUIT[l] | SUIT[r]);
  while (m) {
    const lsb = m & -m, id = 31 - Math.clz32(lsb);
    m ^= lsb;
    if (PA[id] === l || PB[id] === l) out.push(id * 4 + 0);
    if (l !== r && (PA[id] === r || PB[id] === r)) out.push(id * 4 + 1);
  }
  return out;   // código = id*4 + lado (0 esquerda, 1 direita, 2 abertura)
}
function applyMove(h, turn, code, st) {
  const id = code >> 2, side = code & 3;
  h[turn] &= ~(1 << id);
  if (side === 2) { st.l = PA[id]; st.r = PB[id]; st.empty = false; }
  else if (side === 0) st.l = PA[id] === st.l ? PB[id] : PA[id];
  else st.r = PA[id] === st.r ? PB[id] : PA[id];
}
function finalScore(h, lastMover, bat) {
  LK = bat < 0 ? 1 : 0;   // a simulação terminou em trancamento?
  if (SELF >= 0) {        // individual: quem bate ganha a soma das outras mãos; senão, perde as próprias peças
    const own = sumPips(h[SELF]);
    if (bat === SELF) return sumPips(h[(SELF + 1) & 3] | h[(SELF + 2) & 3] | h[(SELF + 3) & 3]);
    return -own;
  }
  const s0 = sumPips(h[0]), s1 = sumPips(h[1]), s2 = sumPips(h[2]), s3 = sumPips(h[3]);
  const t0 = s0 + s2, t1 = s1 + s3;
  if (bat >= 0) return (bat & 1) === 0 ? t1 : -t0;
  if (t0 < t1) return t1;
  if (t1 < t0) return -t0;
  return (lastMover & 1) === 0 ? -t0 : t1;
}
/** Joga a rodada inteira com a política heurística; devolve (pontos da dupla 0 − pontos da dupla 1). */
function rollout(h0, l0, r0, turn, voids0, last0, rng, noise) {
  const h = h0.slice(), voids = voids0.slice();
  const st = { l: l0, r: r0, empty: false };
  let passes = 0, last = last0;
  for (;;) {
    const hp = h[turn];
    const list = legalList(hp, st.l, st.r, false, null);
    if (!list.length) {
      voids[turn] |= (1 << st.l) | (1 << st.r);
      if (++passes >= 4) return finalScore(h, last, -1);
      turn = (turn + 1) & 3;
      continue;
    }
    let best = -1e9, bc = list[0];
    if (list.length > 1) {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const sc = polScore(h, turn, c >> 2, c & 3, st.l, st.r, false, voids) + rng() * noise;
        if (sc > best) { best = sc; bc = c; }
      }
    }
    applyMove(h, turn, bc, st);
    passes = 0; last = turn;
    if (!h[turn]) return finalScore(h, turn, turn);
    turn = (turn + 1) & 3;
  }
}
/** Busca exata (informação completa) para finais. Valor = dupla 0 − dupla 1. */
function solve(h, l, r, turn, last, passes, alpha, beta, budget) {
  if (passes >= 4) return finalScore(h, last, -1);
  if (--budget.n < 0) return null;
  const hp = h[turn];
  const list = legalList(hp, l, r, false, null);
  const maxi = (turn & 1) === 0;
  if (!list.length) {
    return solve(h, l, r, (turn + 1) & 3, last, passes + 1, alpha, beta, budget);
  }
  let best = maxi ? -1e9 : 1e9;
  for (let i = 0; i < list.length; i++) {
    const c = list[i], id = c >> 2, side = c & 3;
    let nl = l, nr = r;
    if (side === 0) nl = PA[id] === l ? PB[id] : PA[id]; else nr = PA[id] === r ? PB[id] : PA[id];
    h[turn] = hp & ~(1 << id);
    let v;
    if (!h[turn]) v = finalScore(h, turn, turn);
    else v = solve(h, nl, nr, (turn + 1) & 3, turn, 0, alpha, beta, budget);
    h[turn] = hp;
    if (v === null) return null;
    if (maxi) { if (v > best) best = v; if (best > alpha) alpha = best; }
    else { if (v < best) best = v; if (best < beta) beta = best; }
    if (alpha >= beta) break;
  }
  return best;
}

/* ── estado público a partir do registro ──────────────────────────────── */
function publicState(seat, hand, log) {
  const pub = { played: 0, owner: new Int8Array(28).fill(-1), plays: [0, 0, 0, 0], voids: [0, 0, 0, 0], l: -1, r: -1, empty: true, last: -1, events: [], aff: new Int8Array(28) };
  for (const ev of log) {
    if (ev.k === 'p') {
      pub.events.push({ k: 'p', s: ev.s, id: ev.id, side: ev.side, l: pub.l, r: pub.r, empty: pub.empty });
      pub.played |= 1 << ev.id; pub.owner[ev.id] = ev.s; pub.plays[ev.s]++; pub.last = ev.s;
      if (pub.empty) { pub.l = PA[ev.id]; pub.r = PB[ev.id]; pub.empty = false; }
      else if (ev.side === 'l') pub.l = PA[ev.id] === pub.l ? PB[ev.id] : PA[ev.id];
      else pub.r = PA[ev.id] === pub.r ? PB[ev.id] : PA[ev.id];
      if (ev.side === 'c') { pub.aff[ev.s * 7 + pub.l]++; pub.aff[ev.s * 7 + pub.r]++; } else pub.aff[ev.s * 7 + (ev.side === 'l' ? pub.l : pub.r)]++;
    } else {
      pub.events.push({ k: 'x', s: ev.s, l: pub.l, r: pub.r });
      pub.voids[ev.s] |= (1 << pub.l) | (1 << pub.r);
    }
  }
  pub.own = maskOf(hand);
  return pub;
}

/* ── amostragem de mãos coerentes com o que se viu ────────────────────── */
function sampleWorld(pub, seat, rng, voids) {
  const others = [(seat + 1) & 3, (seat + 2) & 3, (seat + 3) & 3];
  const unknown = ALL & ~pub.own & ~pub.played;
  const ids = [];
  for (let id = 0; id < 28; id++) if (unknown & (1 << id)) ids.push(id);
  const need = others.map((o) => 7 - pub.plays[o]);
  const allowed = ids.map((id) => {
    let a = 0;
    const sm = (1 << PA[id]) | (1 << PB[id]);
    for (let k = 0; k < 3; k++) if (!(voids[others[k]] & sm)) a |= 1 << k;
    return a;
  });
  const n = ids.length;
  if (need[0] + need[1] + need[2] !== n) return null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const order = ids.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    order.sort((x, y) => popcnt(allowed[x]) - popcnt(allowed[y]));
    const cap = need.slice(), res = new Int8Array(n);
    let nodes = 0;
    const rec = (i) => {
      if (i === n) return true;
      if (++nodes > 4000) return false;
      const pi = order[i], al = allowed[pi];
      const opts = [];
      let tot = 0;
      for (let k = 0; k < 3; k++) if ((al >> k & 1) && cap[k] > 0) { opts.push(k); tot += cap[k]; }
      while (opts.length) {
        let x = rng() * tot, pos = 0;
        for (; pos < opts.length - 1; pos++) { x -= cap[opts[pos]]; if (x < 0) break; }
        const k = opts[pos];
        cap[k]--; res[pi] = k;
        if (rec(i + 1)) return true;
        cap[k]++;
        tot -= cap[k];
        opts.splice(pos, 1);
      }
      return false;
    };
    if (rec(0)) {
      const hands = [0, 0, 0, 0];
      hands[seat] = pub.own;
      for (let i = 0; i < n; i++) hands[others[res[i]]] |= 1 << ids[i];
      return hands;
    }
  }
  return null;
}

/** Log-verossimilhança das jogadas observadas dos outros jogadores, se eles jogassem pela política. */
function logLik(pub, seat, hands, tau) {
  const h = [0, 0, 0, 0];
  for (let p = 0; p < 4; p++) h[p] = hands[p];
  for (const ev of pub.events) if (ev.k === 'p') h[ev.s] |= 1 << ev.id;   // mão inicial de cada um
  const voids = [0, 0, 0, 0];
  let ll = 0;
  const saveAff = AFF, aff = new Int8Array(28); AFF = aff;
  for (const ev of pub.events) {
    if (ev.k === 'x') { voids[ev.s] |= (1 << ev.l) | (1 << ev.r); continue; }
    const p = ev.s, hp = h[p];
    if (p !== seat) {
      const list = legalList(hp, ev.l, ev.r, ev.empty, null);
      if (list.length > 1) {
        const code = ev.id * 4 + (ev.empty ? 2 : (ev.side === 'l' ? 0 : 1));
        let mx = -1e9;
        const sc = list.map((c) => { const s = polScore(h, p, c >> 2, c & 3, ev.l, ev.r, ev.empty, voids) / tau; if (s > mx) mx = s; return s; });
        let z = 0, mine = -1e9;
        for (let i = 0; i < list.length; i++) { z += Math.exp(sc[i] - mx); if (list[i] === code) mine = sc[i]; }
        if (mine > -1e8) ll += (mine - mx) - Math.log(z);
      }
    }
    h[p] = hp & ~(1 << ev.id);
    if (ev.empty) { aff[p * 7 + PA[ev.id]]++; aff[p * 7 + PB[ev.id]]++; }
    else { const x = ev.side === 'l' ? ev.l : ev.r; aff[p * 7 + (PA[ev.id] === x ? PB[ev.id] : PA[ev.id])]++; }
  }
  AFF = saveAff;
  return ll;
}

/* ── níveis ───────────────────────────────────────────────────────────── */
const LEVELS = {
  1: { nome: 'Iniciante', samples: 0, time: 0, noise: 1.6, memory: 0.55, beta: 0, solveN: 0 },
  2: { nome: 'Intermediário', samples: 40, time: 220, noise: 0.9, memory: 0.8, beta: 0, solveN: 5 },
  3: { nome: 'Avançado', samples: 160, time: 500, noise: 0.7, memory: 0.95, beta: 0.5, solveN: 7 },
  4: { nome: 'Mestre', samples: 500, time: 1200, noise: 0.6, memory: 1, beta: 0.7, solveN: 8 }
};
D2.LEVELS = LEVELS;

function seatMoves(pub, seat, hand, must) {
  return legalList(maskOf(hand), pub.l, pub.r, pub.empty, must).map((c) => ({ id: c >> 2, side: (c & 3) === 2 ? 'c' : ((c & 3) === 0 ? 'l' : 'r'), code: c }));
}

/** Decide a jogada. Só recebe a mão do próprio assento e o registro público. */
function decide(o) {
  const seat = o.seat, level = LEVELS[o.level || 3];
  const rng = D2.rng(o.seed != null ? o.seed : (Math.random() * 4294967296) >>> 0);
  const pub = publicState(seat, o.hand, o.log || []);
  const moves = seatMoves(pub, seat, o.hand, o.mustId);
  if (!moves.length) return { pass: true };
  if (moves.length === 1) return { move: { id: moves[0].id, side: moves[0].side }, values: [{ id: moves[0].id, side: moves[0].side, v: 0 }], samples: 0, forced: true };
  const selfishMode = !!o.selfish;
  const myTeam = seat & 1, sign = (selfishMode || myTeam === 0) ? 1 : -1;
  const hp = pub.own;
  const budget = o.timeMs != null ? o.timeMs : level.time;
  const maxS = o.samples != null ? o.samples : level.samples;

  if (maxS === 0) {                       // iniciante: só a heurística, com ruído
    let best = -1e9, bm = moves[0];
    const fake = [0, 1, 2, 3].map((q) => (q === seat ? hp : (1 << (7 - pub.plays[q])) - 1));
    ROLES = o.roles === false ? 0 : (o.rolesScale != null ? o.rolesScale : 1); PAR = o.par || PAR0; AFF = pub.aff;
    const vs = moves.map((m) => {
      const sc = polScore(fake, seat, m.id, m.code & 3, pub.l, pub.r, pub.empty, pub.voids) + rng() * level.noise * 1.5;
      if (sc > best) { best = sc; bm = m; }
      return { id: m.id, side: m.side, v: sc };
    });
    return { move: { id: bm.id, side: bm.side }, values: vs, samples: 0 };
  }

  // lapsos de memória nos níveis baixos: esquece parte dos passes observados
  const voids = pub.voids.slice();
  if (level.memory < 1) for (let p = 0; p < 4; p++) for (let v = 0; v < 7; v++) if ((voids[p] >> v & 1) && rng() > level.memory) voids[p] &= ~(1 << v);

  const acc = moves.map(() => ({ sw: 0, fp: 0, pp: 0, lk: 0 }));
  let wsum = 0, n = 0, w2 = 0;
  const t0 = Date.now();
  const remaining = 28 - popcnt(pub.played);
  const tau = 1.0;
  SELF = selfishMode ? seat : -1;
  ROLES = o.roles === false ? 0 : (o.rolesScale != null ? o.rolesScale : 1); PAR = o.par || PAR0; AFF = pub.aff;
  while (n < maxS && (n < 6 || Date.now() - t0 < budget)) {
    const hands = sampleWorld(pub, seat, rng, voids) || sampleWorld(pub, seat, rng, [0, 0, 0, 0]);
    if (!hands) break;
    let w = 1;
    if (level.beta > 0) { w = Math.exp(level.beta * logLik(pub, seat, hands, tau)); if (!(w > 1e-12)) w = 1e-12; }
    const wseed = (rng() * 4294967296) >>> 0;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const h = hands.slice();
      const st = { l: pub.l, r: pub.r, empty: pub.empty };
      applyMove(h, seat, m.code, st);
      let v;
      const nx = (seat + 1) & 3;
      if (!h[seat]) v = finalScore(h, seat, seat);
      else if (SELF < 0 && remaining - 1 <= level.solveN) {
        const bud = { n: 60000 };
        v = solve(h, st.l, st.r, nx, seat, 0, -1e9, 1e9, bud);
        if (v === null) v = rollout(h, st.l, st.r, nx, voids, seat, D2.rng(wseed), level.noise * 0.5);
        else LK = 0;   // na busca exata o último nó avaliado não diz como a rodada termina
      } else v = rollout(h, st.l, st.r, nx, voids, seat, D2.rng(wseed), level.noise * 0.5);
      acc[i].sw += w * v * sign;
      if (SELF < 0 && LK) acc[i].lk += w * (v * sign > 0 ? 1 : (v * sign < 0 ? -1 : 0));
      // métricas para explicar a jogada
      if (h[seat]) {
        if (!legalList(h[nx], st.l, st.r, false, null).length) acc[i].fp += w;
        if (legalList(h[(seat + 2) & 3], st.l, st.r, false, null).length) acc[i].pp += w;
      }
    }
    wsum += w; w2 += w * w; n++;
  }
  SELF = -1;
  if (!n) { const m = moves[0]; return { move: { id: m.id, side: m.side }, values: [], samples: 0 }; }
  // lógica de equipe direta na escolha: mistura o valor simulado com a nota da heurística de dupla (mão/pé, quem está na frente)
  const lam = o.lam != null ? o.lam : LAM, mu = o.mu != null ? o.mu : MU, nu = o.nu != null ? o.nu : NU;
  const pol = moves.map((m) => {
    if (!lam || SELF >= 0) return 0;
    const fake = [0, 1, 2, 3].map((q) => (q === seat ? hp : (1 << (7 - pub.plays[q])) - 1));
    return polScore(fake, seat, m.id, m.code & 3, pub.l, pub.r, pub.empty, pub.voids);
  });
  // quem é o mão: o mais perto de bater (menos peças; em empate, quem joga primeiro a partir de mim)
  let maoRel = -1, maoW = 1;
  if (SELF < 0) {
    let bk = 1e9;
    for (let d = 0; d < 4; d++) { const q = (seat + d) & 3, k = (q === seat ? o.hand.length : 7 - pub.plays[q]) * 4 + d; if (k < bk) { bk = k; maoRel = d; } }
    maoW = (bk >> 2) <= 3 ? 1.5 : 1;       // mão com 3 peças ou menos: a prioridade pesa mais
  }
  let best = -1e9, bi = 0;
  const values = moves.map((m, i) => {
    const v = acc[i].sw / wsum + (lam ? lam * pol[i] : 0) + (mu && maoRel === 2 ? mu * maoW * (acc[i].pp / wsum) : 0) + (nu && maoRel === 1 ? nu * maoW * (acc[i].fp / wsum) : 0);
    if (v > best + 1e-9 || (Math.abs(v - best) <= 1e-9 && rng() < 0.5)) { best = v; bi = i; }
    return { id: m.id, side: m.side, v, pForcePass: acc[i].fp / wsum, pPartner: acc[i].pp / wsum };
  });
  // desempate: jogadas de valor quase igual (dentro de eps) → prefere a que melhor resolve um possível trancamento
  const eps = o.eps != null ? o.eps : EPS;
  if (eps > 0 && SELF < 0) {
    let tb = -1e9, pick = bi;
    values.forEach((x, i) => { if (x.v >= best - eps) { const t = acc[i].lk / wsum + (i === bi ? 1e-6 : 0); if (t > tb) { tb = t; pick = i; } } });
    bi = pick;
  }
  return { move: { id: moves[bi].id, side: moves[bi].side }, values, samples: n, ess: wsum * wsum / w2 };
}

/** Crenças do assento: chance de cada peça não vista estar com cada outro jogador. */
function beliefs(o) {
  ROLES = 1; PAR = o.par || PAR0;
  const seat = o.seat, level = LEVELS[o.level || 4];
  const rng = D2.rng(o.seed != null ? o.seed : (Math.random() * 4294967296) >>> 0);
  const pub = publicState(seat, o.hand, o.log || []); AFF = pub.aff;
  const others = [(seat + 1) & 3, (seat + 2) & 3, (seat + 3) & 3];
  const unseen = [];
  for (let id = 0; id < 28; id++) if (!(pub.own & (1 << id)) && !(pub.played & (1 << id))) unseen.push(id);
  const prob = {}, suit = {};
  others.forEach((p) => { prob[p] = unseen.map(() => 0); suit[p] = [0, 0, 0, 0, 0, 0, 0]; });
  let wsum = 0, n = 0;
  const t0 = Date.now(), maxS = o.samples || 400, budget = o.timeMs || 400;
  while (n < maxS && (n < 20 || Date.now() - t0 < budget)) {
    const hands = sampleWorld(pub, seat, rng, pub.voids);
    if (!hands) break;
    let w = 1;
    if (level.beta > 0) { w = Math.exp(level.beta * logLik(pub, seat, hands, 1.0)); if (!(w > 1e-12)) w = 1e-12; }
    others.forEach((p) => {
      unseen.forEach((id, i) => { if (hands[p] & (1 << id)) prob[p][i] += w; });
      for (let v = 0; v < 7; v++) if (hands[p] & SUIT[v]) suit[p][v] += w;
    });
    wsum += w; n++;
  }
  others.forEach((p) => {
    prob[p] = prob[p].map((x) => x / (wsum || 1));
    suit[p] = suit[p].map((x) => x / (wsum || 1));
  });
  const voidList = {};
  others.forEach((p) => { voidList[p] = []; for (let v = 0; v < 7; v++) if (pub.voids[p] >> v & 1) voidList[p].push(v); });
  return { unseen, prob, suit, voids: voidList, sizes: others.reduce((a, p) => { a[p] = 7 - pub.plays[p]; return a; }, {}), samples: n };
}

D2.ai = { PAR0, decide, beliefs, publicState, polScore, legalList, LEVELS };
})(typeof self !== 'undefined' ? self : this);
