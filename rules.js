"use strict";
// Chess rules. Board: 64 cells, a1 = 0, h8 = 63. Pieces 1..6 = PNBRQK, black negative.
const Rules = (() => {
  const P = 1, N = 2, B = 3, Rk = 4, Q = 5, K = 6;
  const LETTER = " PNBRQK";
  const name = (i) => "abcdefgh"[i % 8] + (1 + (i >> 3));
  const index = (s) => s.charCodeAt(0) - 97 + 8 * (Number(s[1]) - 1);

  // precomputed rays and jumps
  const ray = (i, df, dr, max = 7) => {
    const out = [];
    let f = i % 8, r = i >> 3;
    while (out.length < max) {
      f += df; r += dr;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      out.push(r * 8 + f);
    }
    return out;
  };
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const KNIGHT = [], KING = [], DRAYS = [], ORAYS = [];
  for (let i = 0; i < 64; i++) {
    KNIGHT[i] = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]].flatMap(([a, b]) => ray(i, a, b, 1));
    KING[i] = [...DIAG, ...ORTH].flatMap(([a, b]) => ray(i, a, b, 1));
    DRAYS[i] = DIAG.map(([a, b]) => ray(i, a, b));
    ORAYS[i] = ORTH.map(([a, b]) => ray(i, a, b));
  }

  function fromFen(fen) {
    const [rows, turn, castle = "-", ep = "-", half = "0", full = "1"] = fen.split(" ");
    const b = new Int8Array(64);
    rows.split("/").forEach((row, n) => {
      let f = 0;
      for (const c of row) {
        if (c >= "1" && c <= "8") { f += Number(c); continue; }
        const t = " pnbrqk".indexOf(c.toLowerCase());
        b[(7 - n) * 8 + f++] = c === c.toLowerCase() ? -t : t;
      }
    });
    let rights = 0;
    "KQkq".split("").forEach((c, i) => { if (castle.includes(c)) rights |= 1 << i; });
    return { b, turn: turn === "b" ? -1 : 1, castle: rights, ep: ep === "-" ? -1 : index(ep), half: Number(half), full: Number(full) };
  }
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  // squares from which side `by` attacks square i
  function attackers(s, i, by, first = false) {
    const b = s.b, out = [];
    const add = (j) => { out.push(j); return first; };
    const f = i % 8, pr = (i >> 3) - by; // rank an attacking pawn stands on
    if (pr >= 0 && pr < 8) {
      if (f > 0 && b[pr * 8 + f - 1] === P * by && add(pr * 8 + f - 1)) return out;
      if (f < 7 && b[pr * 8 + f + 1] === P * by && add(pr * 8 + f + 1)) return out;
    }
    for (const j of KNIGHT[i]) if (b[j] === N * by && add(j)) return out;
    for (const j of KING[i]) if (b[j] === K * by && add(j)) return out;
    for (const [rays, type] of [[DRAYS[i], B], [ORAYS[i], Rk]]) {
      for (const line of rays) for (const j of line) {
        const p = b[j];
        if (!p) continue;
        if ((p === type * by || p === Q * by) && add(j)) return out;
        break;
      }
    }
    return out;
  }
  const kingSquare = (s, colour) => s.b.indexOf(K * colour);
  const inCheck = (s, colour = s.turn) => attackers(s, kingSquare(s, colour), -colour, true).length > 0;

  function pseudo(s, capturesOnly = false) {
    const b = s.b, me = s.turn, out = [];
    const push = (from, to) => out.push({ from, to, piece: Math.abs(b[from]), captured: Math.abs(b[to]), promo: 0 });
    const pawn = (from, to, captured, extra) => {
      const rank = to >> 3;
      if (rank === 0 || rank === 7) for (const promo of [Q, Rk, B, N]) out.push({ from, to, piece: P, captured, promo });
      else out.push({ from, to, piece: P, captured, promo: 0, ...extra });
    };
    for (let i = 0; i < 64; i++) {
      const p = b[i] * me;
      if (p <= 0) continue;
      if (p === P) {
        const f = i % 8, one = i + 8 * me;
        for (const df of [-1, 1]) {
          if (f + df < 0 || f + df > 7) continue;
          const to = one + df;
          if (b[to] * me < 0) pawn(i, to, Math.abs(b[to]));
          else if (to === s.ep) pawn(i, to, P, { ep: true });
        }
        if (!b[one]) {
          if (!capturesOnly || one >> 3 === 0 || one >> 3 === 7) pawn(i, one, 0);
          const two = one + 8 * me;
          if (!capturesOnly && (i >> 3) === (me === 1 ? 1 : 6) && !b[two]) pawn(i, two, 0, { double: true });
        }
      } else if (p === N || p === K) {
        for (const j of p === N ? KNIGHT[i] : KING[i]) if (b[j] * me <= 0 && (!capturesOnly || b[j])) push(i, j);
        if (p === K && !capturesOnly && i === (me === 1 ? 4 : 60)) {
          const bit = me === 1 ? 0 : 2;
          if (s.castle & (1 << bit) && !b[i + 1] && !b[i + 2] && b[i + 3] === Rk * me &&
              [i, i + 1].every((q) => !attackers(s, q, -me, true).length)) out.push({ from: i, to: i + 2, piece: K, captured: 0, promo: 0, castle: true });
          if (s.castle & (2 << bit) && !b[i - 1] && !b[i - 2] && !b[i - 3] && b[i - 4] === Rk * me &&
              [i, i - 1].every((q) => !attackers(s, q, -me, true).length)) out.push({ from: i, to: i - 2, piece: K, captured: 0, promo: 0, castle: true });
        }
      } else {
        const rays = p === B ? DRAYS[i] : p === Rk ? ORAYS[i] : [...DRAYS[i], ...ORAYS[i]];
        for (const line of rays) for (const j of line) {
          if (b[j] * me > 0) break;
          if (!capturesOnly || b[j]) push(i, j);
          if (b[j]) break;
        }
      }
    }
    return out;
  }

  // castling rights lost when a move touches these squares
  const LOSE = { 4: 3, 7: 1, 0: 2, 60: 12, 63: 4, 56: 8 };
  function make(s, m) {
    const b = s.b.slice(), me = s.turn;
    b[m.to] = m.promo ? m.promo * me : b[m.from];
    b[m.from] = 0;
    if (m.ep) b[m.to - 8 * me] = 0;
    if (m.castle) {
      const [rf, rt] = m.to > m.from ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1];
      b[rt] = b[rf];
      b[rf] = 0;
    }
    return {
      b, turn: -me,
      castle: s.castle & ~(LOSE[m.from] || 0) & ~(LOSE[m.to] || 0),
      ep: m.double ? m.from + 8 * me : -1,
      half: m.piece === P || m.captured ? 0 : s.half + 1,
      full: s.full + (me === -1 ? 1 : 0),
    };
  }
  const legalAfter = (next) => !inCheck(next, -next.turn);
  const moves = (s) => pseudo(s).filter((m) => legalAfter(make(s, m)));
  const uci = (m) => name(m.from) + name(m.to) + (m.promo ? " pnbrqk"[m.promo] : "");
  const find = (s, text) => moves(s).find((m) => uci(m) === text);
  const key = (s) => `${s.b.join()},${s.turn},${s.castle},${s.ep}`;

  // null while the game goes on
  function result(s, history = []) {
    if (!moves(s).length) return inCheck(s) ? { winner: -s.turn, why: "Checkmate" } : { winner: 0, why: "Stalemate" };
    if (s.half >= 100) return { winner: 0, why: "50-move rule" };
    const k = key(s);
    if (history.filter((h) => h === k).length >= 3) return { winner: 0, why: "Repetition" };
    const rest = [...s.b].map(Math.abs).filter((t) => t && t !== K);
    if (!rest.length || (rest.length === 1 && (rest[0] === N || rest[0] === B))) return { winner: 0, why: "Insufficient material" };
    return null;
  }

  return { P, N, B, R: Rk, Q, K, LETTER, START, name, index, fromFen, attackers, kingSquare, inCheck, pseudo, make, legalAfter, moves, uci, find, key, result };
})();
if (typeof module !== "undefined") module.exports = Rules;
