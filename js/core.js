/* Dominó2 — núcleo de regras (puro, sem DOM). Roda na página, no Worker e nos testes. */
(function (root) {
'use strict';
const D2 = root.D2 = root.D2 || {};

/* ── Peças: id 0..27, na ordem 0-0, 0-1 … 0-6, 1-1 … 6-6 ─────────────── */
const PA = [], PB = [], PIP = [], PIDT = [];
for (let a = 0; a <= 6; a++) {
  PIDT[a] = [];
  for (let b = a; b <= 6; b++) { PIDT[a][b] = PA.length; PA.push(a); PB.push(b); PIP.push(a + b); }
}
D2.PA = PA; D2.PB = PB; D2.PIP = PIP;
D2.pid = (a, b) => (a <= b ? PIDT[a][b] : PIDT[b][a]);
D2.isDouble = (id) => PA[id] === PB[id];
D2.ALL = (1 << 28) - 1;

/* ── Aleatório com semente (mulberry32) ────────────────────────────────── */
D2.rng = function (seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
D2.shuffle = function (arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
};

/* ── Assentos: 0 = você (embaixo), 1 = adversário à direita, 2 = parceiro (em cima),
      3 = adversário à esquerda. O jogo anda 0 → 1 → 2 → 3 (anti-horário). Duplas: 0+2 × 1+3. ── */
D2.team = (seat) => seat & 1;
D2.partner = (seat) => (seat + 2) & 3;
D2.next = (seat) => (seat + 1) & 3;

D2.deal = function (rng) {
  const ids = D2.shuffle(Array.from({ length: 28 }, (_, i) => i), rng);
  return [0, 1, 2, 3].map((s) => ids.slice(s * 7, s * 7 + 7).sort((x, y) => x - y));
};

/** Dono da maior carroça (obrigada a abrir a primeira rodada da partida). */
D2.highestDouble = function (hands) {
  for (let v = 6; v >= 0; v--) {
    const id = D2.pid(v, v);
    for (let s = 0; s < 4; s++) if (hands[s].includes(id)) return { seat: s, id };
  }
  return { seat: 0, id: D2.pid(6, 6) };
};

/* ── Rodada ────────────────────────────────────────────────────────────── */
class Round {
  /**
   * @param {number[][]} hands  quatro mãos (ids)
   * @param {number} starter    quem abre
   * @param {number|null} mustId peça obrigatória na abertura (maior carroça na 1ª rodada)
   */
  constructor(hands, starter, mustId = null) {
    this.hands = hands.map((h) => h.slice());
    this.chain = [];          // [{id, l, r}] da esquerda para a direita
    this.l = null; this.r = null;
    this.turn = starter;
    this.starter = starter;
    this.mustId = mustId;
    this.log = [];            // eventos públicos: {k:'p',s,id,side} | {k:'x',s}
    this.over = false;
    this.result = null;
    this.lastMover = null;
  }

  moves(seat) {
    const h = this.hands[seat];
    if (!this.chain.length) {
      if (this.mustId != null && h.includes(this.mustId)) return [{ id: this.mustId, side: 'c' }];
      return h.map((id) => ({ id, side: 'c' }));
    }
    const res = [];
    for (const id of h) {
      const a = PA[id], b = PB[id];
      if (a === this.l || b === this.l) res.push({ id, side: 'l' });
      if (a === this.r || b === this.r) res.push({ id, side: 'r' });
    }
    return res;
  }

  hasMoves(seat) { return this.moves(seat).length > 0; }

  play(seat, mv) {
    if (this.over) throw new Error('rodada encerrada');
    if (seat !== this.turn) throw new Error('não é a vez');
    const legal = this.moves(seat).some((m) => m.id === mv.id && m.side === mv.side);
    if (!legal) throw new Error('jogada ilegal');
    const h = this.hands[seat];
    h.splice(h.indexOf(mv.id), 1);
    const a = PA[mv.id], b = PB[mv.id];
    if (!this.chain.length) {
      this.chain.push({ id: mv.id, l: a, r: b });
      this.l = a; this.r = b;
    } else if (mv.side === 'l') {
      const it = a === this.l ? { id: mv.id, l: b, r: a } : { id: mv.id, l: a, r: b };
      this.chain.unshift(it); this.l = it.l;
    } else {
      const it = a === this.r ? { id: mv.id, l: a, r: b } : { id: mv.id, l: b, r: a };
      this.chain.push(it); this.r = it.r;
    }
    this.log.push({ k: 'p', s: seat, id: mv.id, side: this.chain.length === 1 ? 'c' : mv.side });
    this.lastMover = seat;
    if (!h.length) { this._finish('bat', seat); return; }
    if (![0, 1, 2, 3].some((s) => this.hasMoves(s))) { this._finish('lock', seat); return; }
    this.turn = (seat + 1) & 3;
  }

  pass(seat) {
    if (this.over || seat !== this.turn) throw new Error('passe inválido');
    if (this.hasMoves(seat)) throw new Error('há jogada possível');
    this.log.push({ k: 'x', s: seat });
    this.turn = (seat + 1) & 3;
  }

  sum(seat) { return this.hands[seat].reduce((s, id) => s + PIP[id], 0); }

  /** Pontuação: só a soma das peças, sem multiplicadores. */
  _finish(type, seat) {
    this.over = true;
    const s = [0, 1, 2, 3].map((x) => this.sum(x));
    const t0 = s[0] + s[2], t1 = s[1] + s[3];
    let winner, points;
    if (type === 'bat') {
      winner = seat & 1;
      points = winner === 0 ? t1 : t0;       // soma das peças dos adversários
    } else if (t0 !== t1) {
      winner = t0 < t1 ? 0 : 1;
      points = winner === 0 ? t1 : t0;       // vence quem tem menos pontos na mão
    } else {
      winner = (this.lastMover & 1) ? 0 : 1; // empate: quem fechou perde
      points = t0;
    }
    this.result = { type, winnerTeam: winner, points, batter: type === 'bat' ? seat : null, sums: [t0, t1], closer: this.lastMover };
  }
}
D2.Round = Round;

/** Quem abre a rodada seguinte: na 1ª rodada, o dono da maior carroça; depois, sempre o jogador imediatamente à direita (anti-horário). */
D2.nextStarter = (prevStarter) => (prevStarter + 1) & 3;

})(typeof self !== 'undefined' ? self : this);
