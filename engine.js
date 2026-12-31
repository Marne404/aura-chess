"use strict";
// Own small chess engine (alpha-beta). Runs in a worker; strength is set by a target rating.
if (typeof Rules === "undefined") {
  if (typeof importScripts === "function") importScripts("rules.js");
  else globalThis.Rules = require("./rules.js");
}
const Engine = (() => {
  const VALUE = [0, 100, 320, 330, 500, 900, 0];
  const MATE = 100000;

  // piece-square bonus from the owner's point of view
  const TABLE = [null, [], [], [], [], [], []];
  const TABLE_END_KING = [];
  for (let i = 0; i < 64; i++) {
    const f = i % 8, r = i >> 3;
    const centre = 3.5 - Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5)); // 0 edge .. 3 middle
    TABLE[1][i] = (r - 1) * 6 + ((f === 3 || f === 4) && r >= 2 && r <= 4 ? 18 : 0) + (r === 6 ? 40 : 0);
    TABLE[2][i] = centre * 16 - 24 - (r === 0 ? 10 : 0);
    TABLE[3][i] = centre * 9 - 10 - (r === 0 ? 12 : 0);
    TABLE[4][i] = (r === 6 ? 24 : 0) + (f === 3 || f === 4 ? 6 : 0);
    TABLE[5][i] = centre * 4 - 4;
    TABLE[6][i] = (r === 0 ? (f <= 2 || f >= 6 ? 28 : 0) : -18 * Math.min(r, 3));
    TABLE_END_KING[i] = centre * 18 - 20;
  }

  function evaluate(s) {
    let score = 0, heavy = 0, bishopsW = 0, bishopsB = 0;
    const b = s.b;
    for (let i = 0; i < 64; i++) if (b[i] && Math.abs(b[i]) !== 1 && Math.abs(b[i]) !== 6) heavy += VALUE[Math.abs(b[i])];
    const ending = heavy <= 2600;
    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const t = Math.abs(p), c = p > 0 ? 1 : -1;
      const sq = c > 0 ? i : i ^ 56;
      score += c * (VALUE[t] + (t === 6 && ending ? TABLE_END_KING[sq] : TABLE[t][sq]));
      if (t === 3) c > 0 ? bishopsW++ : bishopsB++;
    }
    score += (bishopsW > 1 ? 30 : 0) - (bishopsB > 1 ? 30 : 0);
    return score * s.turn;
  }

  const order = (moves) => moves.sort((a, b) => score(b) - score(a));
  const score = (m) => (m.captured ? 1000 + VALUE[m.captured] * 10 - VALUE[m.piece] : 0) + (m.promo ? VALUE[m.promo] : 0);

  let nodes = 0, deadline = Infinity;
  const TIMEOUT = {};

  function quiet(s, alpha, beta, depth) {
    const stand = evaluate(s);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (depth <= 0) return alpha;
    for (const m of order(Rules.pseudo(s, true))) {
      const next = Rules.make(s, m);
      if (!Rules.legalAfter(next)) continue;
      const v = -quiet(next, -beta, -alpha, depth - 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function search(s, depth, alpha, beta, ply) {
    if ((++nodes & 1023) === 0 && Date.now() > deadline) throw TIMEOUT;
    if (depth <= 0) return quiet(s, alpha, beta, 6);
    let any = false;
    for (const m of order(Rules.pseudo(s))) {
      const next = Rules.make(s, m);
      if (!Rules.legalAfter(next)) continue;
      any = true;
      const v = -search(next, depth - 1, -beta, -alpha, ply + 1);
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    if (!any) return Rules.inCheck(s) ? -MATE + ply : 0;
    return s.half >= 100 ? 0 : alpha;
  }

  // score of every legal move; deepens until `depth` or the time limit
  function analyse(s, depth, ms = 2000, history = []) {
    let list = Rules.moves(s).map((m) => ({ m, v: score(m) }));
    deadline = Infinity;
    for (let d = 1; d <= depth; d++) {
      try {
        const done = list.sort((a, b) => b.v - a.v).map(({ m }) => {
          const next = Rules.make(s, m);
          const repeats = history.filter((h) => h === Rules.key(next)).length;
          return { m, v: repeats >= 2 ? 0 : -search(next, d - 1, -Infinity, Infinity, 1) };
        });
        list = done;
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        break;
      }
      deadline = Date.now() + ms;
    }
    return list.sort((a, b) => b.v - a.v);
  }

  const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
  // how a bot of this rating thinks
  function level(rating) {
    return {
      depth: rating < 700 ? 1 : rating < 1100 ? 2 : rating < 1600 ? 3 : 4,
      noise: lerp(220, 8, (rating - 400) / 1400), // random error added to each move's value, in centipawns
      blunder: lerp(0.22, 0, (rating - 400) / 900), // chance to just play any move
    };
  }

  function choose(s, rating, history = [], random = Math.random, ms = 1500) {
    const lv = level(rating);
    const list = analyse(s, lv.depth, ms, history);
    if (!list.length) return null;
    const mate = list[0].v > MATE - 100 && rating >= 900;
    if (mate) return list[0];
    if (random() < lv.blunder) return list[Math.floor(random() * list.length)];
    const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(6.283 * random());
    let best = list[0], bestValue = -Infinity;
    for (const c of list) {
      const v = c.v + gauss() * lv.noise;
      if (v > bestValue) { best = c; bestValue = v; }
    }
    return best;
  }

  return { evaluate, analyse, choose, level, MATE };
})();
if (typeof module !== "undefined") module.exports = Engine;
else if (typeof importScripts === "function") {
  onmessage = ({ data }) => {
    const { id, kind, state, rating, history } = data;
    if (kind === "move") {
      const c = Engine.choose(state, rating, history);
      postMessage({ id, move: c && c.m });
    } else {
      // value of the position for the side to move
      const list = Engine.analyse(state, 4, 700, history);
      postMessage({ id, value: list.length ? list[0].v : 0 });
    }
  };
}
