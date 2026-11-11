/* Dominó2 — conversa dos NPCs.
   Só comenta FATOS PÚBLICOS da mesa (quem passou, carroça jogada, ponta fechada, placar...).
   Nunca fala das peças da própria mão nem sugere jogadas: a ideia é parecer gente jogando. */
(function (root) {
'use strict';
const D2 = root.D2;

const PERSONAS = ['brincalhao', 'caloroso', 'seco'];
const personaOf = (name) => PERSONAS[[...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % 3];

/* Falas por categoria. {m} = quem jogou, {p} = peça, {x} = número, {n} = nome de quem fala. 'g' vale para todos os estilos. */
const L = {
  passou_adv: {
    g: ['Passou, {m}? Acontece.', 'Eita, {m} passou. Anotado.'],
    brincalhao: ['Passou, {m}? Deu branco no número, foi?', 'Chama o suporte que o {m} travou!', '{m} passou... só se foi de propósito.', 'Faltou número aí, {m}? Eu empresto uma piada.'],
    caloroso: ['Poxa, {m}, passou... acontece nas melhores mesas.', 'Calma, {m}, o jogo é longo.'],
    seco: ['{m} sem jogo.', 'Passou o {m}. Seguimos.']
  },
  passou_parc: {
    g: ['Segue o jogo, {m}.', 'Sem problema, {m}.'],
    brincalhao: ['Calma, {m}, quem passa agora bate depois.', 'Sem estresse, {m}. A gente vira esse jogo.'],
    caloroso: ['Tranquilo, {m}, estamos juntos nessa.', 'Cuida da próxima, {m}. Eu confio.'],
    seco: ['Faz parte, {m}.']
  },
  passou_self: {
    g: ['Passo.', 'Sem jogo por aqui.', 'Essa não dá, passo.'],
    brincalhao: ['Passo! Hoje o número me abandonou.', 'Nada pra mim. Passo, com classe.'],
    caloroso: ['Passo, gente, desculpa.', 'Dessa vez não deu, passo.'],
    seco: ['Passo.', 'Nada. Passo.']
  },
  carroca_adv: {
    g: ['Carroça, {m}? Pesava na mão, né?'],
    brincalhao: ['Olha a carroça! {m} se livrou dela cedo.', '{m} soltou a carroça. Corajoso ou desesperado?'],
    caloroso: ['Boa carroça, {m}. Sem ressentimento!'],
    seco: ['Carroça do {m}. Registrado.']
  },
  carroca_parc: {
    g: ['Boa, {m}! Carroça na mesa.'],
    brincalhao: ['Isso, {m}! Tira esse peso da mão.'],
    caloroso: ['Carroça no momento certo, {m}!'],
    seco: ['Bem jogado, {m}.']
  },
  pesada_adv: {
    g: ['{m} soltou peça pesada. Fugindo dos pontos?', 'Peça pesada saindo, {m}.'],
    brincalhao: ['{m} jogando pesado, literalmente.'],
    caloroso: ['Corajoso, {m}.'],
    seco: ['Peça alta do {m}.']
  },
  pesada_parc: { g: ['Isso, {m}, tira o peso da mão.', 'Boa, {m}.'] },
  force_parc: {
    g: ['Fechou direitinho, {m}!', 'Boa jogada, {m}!'],
    brincalhao: ['Isso, {m}! Do jeito que eu gosto.', 'Aí sim, {m}! Cirúrgico.'],
    caloroso: ['Que jogada bonita, {m}!'],
    seco: ['Fechou bem, {m}.']
  },
  force_adv: {
    g: ['Hmm, o {m} sabe o que faz.', 'Bonita essa, {m}. Não vou facilitar.'],
    brincalhao: ['Já vi que o {m} acordou hoje.', 'Opa, {m}, que susto!'],
    caloroso: ['Parabéns pela jogada, {m}. A próxima é minha.'],
    seco: ['Bem jogado, {m}.']
  },
  abre: {
    g: ['{m} abriu com {p}. Vamos ver no que dá.', 'Mesa aberta, bora jogar!'],
    brincalhao: ['{m} abre o jogo. Que comece a farsa!'],
    caloroso: ['Boa sorte pra todos! Abriu o {m}.'],
    seco: ['Abriu o {m}.']
  },
  iguais: {
    g: ['Duas pontas iguais, hein?', 'Tudo no {x} agora.'],
    brincalhao: ['Duas pontas no {x}. Quem tem, que levante a mão (brincadeira!).'],
    caloroso: ['Olha só, pontas iguais.'],
    seco: ['Pontas em {x}.']
  },
  poucas2_adv: { g: ['{m} tá chegando perto, hein!', '{m} com duas peças só... não vou facilitar.'] },
  poucas2_parc: { g: ['Falta pouco, {m}! Segura aí.', 'Tá quase, {m}!'] },
  poucas1_adv: { g: ['Uma peça só? Ninguém deixa o {m} bater!', 'Opa, {m} quase lá!'] },
  poucas1_parc: { g: ['É agora, {m}!', 'Uma só, {m}! Foca!'] },
  bate_self: { g: ['Bati! Foi bonito, né?', 'Batida! Gostei dessa.'], brincalhao: ['Bati! Pode aplaudir.'], caloroso: ['Bati! Obrigado pela parceria.'], seco: ['Bati.'] },
  bate_parc: { g: ['Boa, {m}! Batida limpa.', 'Isso, {m}!'] },
  bate_adv: { g: ['Essa doeu... mas a próxima é nossa.', 'Parabéns, {m}. Só a rodada, hein.'], brincalhao: ['Bateu, {m}? Anota aí que eu cobro depois.'], seco: ['Foi sua. A próxima não.'] },
  trancou: { g: ['Trancou! Vamos contar os pontos.', 'Jogo trancado, ninguém passa.'] },
  frente: { g: ['Estamos na frente, mas ainda falta bastante.', 'Bom placar, mas dominó vira num segundo.'] },
  atras: { g: ['A gente ainda vira, é só uma rodada.', 'Calma, o jogo está longe de acabar.'] },
  idle: {
    g: ['Esse jogo está bom!', 'Quem tem pressa não joga dominó.', 'Ninguém aqui dorme no ponto, hein.'],
    brincalhao: ['Se eu soubesse que seria assim, tinha trazido pipoca.', 'Dominó é o único esporte em que sentar já é jogada.'],
    caloroso: ['Que mesa boa de jogar!'],
    seco: ['Concentração.']
  }
};

const hist = {};   // últimas falas por categoria, para não repetir
function pickLine(cat, persona, rng) {
  const c = L[cat]; if (!c) return null;
  const pool = (c.g || []).concat(c[persona] || []);
  if (!pool.length) return null;
  const h = hist[cat] = hist[cat] || [];
  let cand = pool.filter((t) => !h.includes(t));
  if (!cand.length) { h.length = 0; cand = pool; }
  const t = cand[Math.floor(rng() * cand.length)];
  h.push(t); if (h.length > 5) h.shift();
  return t;
}
const fill = (t, v) => t.replace(/\{(\w)\}/g, (_, k) => (v[k] != null ? v[k] : ''));

/**
 * Decide se alguém comenta o que acabou de acontecer.
 * ev = { kind, mover, ... }  ctx = { names, mode ('leve'|'animada'), speed, rng, cool, extra }
 * Devolve { seat, text } ou null.
 */
function compose(ev, ctx) {
  if (ctx.mode === 'off') return null;
  const rng = ctx.rng || Math.random;
  const mover = ev.mover, names = ctx.names;
  const first = (s) => String(names[s]).split(' ')[0];
  const mode = ctx.mode === 'animada' ? 1 : 0.55;
  const slow = ctx.speed === 'calmo' ? 1.35 : 1;
  const base = { pass: 0.55, carroca: 0.5, force: 0.5, pouca: 0.55, pesada: 0.3, abre: 0.6, iguais: 0.25, idle: 0.1, bate: 0.95, trancou: 0.8, placar: 0.5 }[ev.kind] || 0.2;
  let p = Math.min(0.95, base * mode * slow);
  if (ev.kind !== 'bate' && ev.kind !== 'trancou' && ctx.cool > 0) return null;
  if (rng() > p) return null;

  const partner = (mover + 2) & 3;
  const npc = (s) => s !== 0;
  let cands = [];     // [{seat, rel}]
  const add = (s, rel) => { if (npc(s)) cands.push({ seat: s, rel }); };
  const opps = [(mover + 1) & 3, (mover + 3) & 3];
  switch (ev.kind) {
    case 'pass': opps.forEach((s) => add(s, 'adv')); add(partner, 'parc'); add(mover, 'self'); break;
    case 'carroca': case 'pesada': case 'force': case 'pouca': opps.forEach((s) => add(s, 'adv')); add(partner, 'parc'); break;
    case 'abre': case 'iguais': case 'idle': [0, 1, 2, 3].forEach((s) => { if (s !== mover) add(s, 'g'); }); break;
    case 'bate': add(mover, 'self'); add(partner, 'parc'); opps.forEach((s) => add(s, 'adv')); break;
    case 'trancou': [1, 2, 3].forEach((s) => add(s, 'g')); break;
    case 'placar': [1, 2, 3].forEach((s) => add(s, ev.leaderTeam === (s & 1) ? 'frente' : 'atras')); break;
    default: return null;
  }
  if (!cands.length) return null;
  // quem acabou de falar não repete logo em seguida
  const pool = cands.filter((c) => c.seat !== ctx.lastSpeaker);
  const c = (pool.length ? pool : cands)[Math.floor(rng() * (pool.length ? pool : cands).length)];
  let cat;
  switch (ev.kind) {
    case 'pass': cat = c.rel === 'self' ? 'passou_self' : (c.rel === 'adv' ? 'passou_adv' : 'passou_parc'); break;
    case 'carroca': cat = c.rel === 'adv' ? 'carroca_adv' : 'carroca_parc'; break;
    case 'pesada': cat = c.rel === 'adv' ? 'pesada_adv' : 'pesada_parc'; break;
    case 'force': cat = c.rel === 'adv' ? 'force_adv' : 'force_parc'; break;
    case 'pouca': cat = (ev.left === 1 ? 'poucas1_' : 'poucas2_') + (c.rel === 'adv' ? 'adv' : 'parc'); break;
    case 'bate': cat = c.rel === 'self' ? 'bate_self' : (c.rel === 'parc' ? 'bate_parc' : 'bate_adv'); break;
    case 'trancou': cat = 'trancou'; break;
    case 'placar': cat = c.rel; break;
    default: cat = ev.kind;
  }
  const t = pickLine(cat, personaOf(names[c.seat]), rng);
  if (!t) return null;
  const text = fill(t, { m: first(mover), p: ev.piece || '', x: ev.num != null ? ev.num : '', n: first(c.seat) });
  return { seat: c.seat, text };
}

D2.chat = { compose, personaOf };
})(typeof self !== 'undefined' ? self : this);
