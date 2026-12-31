"use strict";
// Judges one move like chess.com's game review (sources: recherche/zugklassen.md).
// Classes by lost expected points; brilliant = sound piece sacrifice; tricky (!?) = good/inaccuracy with a sacrifice or threat.
if (typeof module !== "undefined") { globalThis.Rules = require("./rules.js"); globalThis.Analyst = require("./analyst.js"); globalThis.Book = require("./book.js"); }
if (typeof importScripts === "function" && typeof Rules === "undefined") importScripts("rules.js", "analyst.js", "book.js");
const Review = (() => {
  const A = Analyst, WON = A.MATE - 300;
  const points = (v) => (v > WON ? 1 : v < -WON ? 0 : 1 / (1 + Math.exp(-0.00368208 * v)));
  const THREAT = 90, MORE = 50; // a threat worth a pawn, and clearly bigger than the best move's own (measured: about every 15th move)
  const COST = [0, 100, 300, 300, 500, 900, 0];
  const material = (s, me) => { let n = 0; for (const p of s.b) if (p) n += COST[Math.abs(p)] * (p * me > 0 ? 1 : -1); return n; };
  const pass = (s) => ({ ...s, turn: -s.turn, ep: -1 });

  let primed = null; // analysis of the position before the move, made while the player thinks
  const prime = (s, past = [], ms = 700) => { const key = Rules.key(s); if (primed && primed.key === key) return primed; primed = { key, ...A.analyse(s, { ms, multi: 2, past }) }; return primed; };

  // what the opponent can now win for free, minus what the move itself took
  function offer(before, m, after) {
    const me = before.turn, all = A.wins(after).filter((w) => w.victim > 1);
    if (!all.length) return null;
    const got = COST[m.captured] || 0, best = all[0];
    const net = best.gain - got;
    const need = best.victim > 1 && got === 100 ? 100 : 180;
    return net >= need ? { net, take: best.uci, sq: best.sq, piece: best.victim, all } : null;
  }
  // material after the best play that follows the capture: does the piece simply come back?
  function returns(before, after, take, ms) {
    const me = before.turn, s = Rules.make(after, Rules.find(after, take));
    if (Rules.inCheck(s) && !Rules.moves(s).length) return false;
    const r = A.analyse(s, { ms, fresh: false });
    if (!r.moves.length || r.moves[0].v > WON) return false;
    let q = s;
    for (const u of r.moves[0].pv.slice(0, 3)) { const x = Rules.find(q, u); if (!x) break; q = Rules.make(q, x); }
    return material(q, me) - material(before, me) >= -60 && material(q, me) - material(before, me) <= 160;
  }
  // how much better would it get if the mover could move again? That is the size of the threat.
  function threat(after, v, ms) {
    if (Rules.inCheck(after)) return 0;
    const again = A.analyse(pass(after), { ms, fresh: false });
    return again.moves.length ? Math.min(again.moves[0].v, 2000) - Math.max(v, -2000) : 0;
  }

  // a trap: something seems to hang, but taking it costs the opponent far more than declining
  function trap(after, v, ms) {
    for (const w of A.wins(after).filter((w) => w.gain >= 100).slice(0, 2)) {
      const taken = Rules.make(after, Rules.find(after, w.uci)), r = A.analyse(taken, { ms, fresh: false });
      if (r.moves.length && points(r.moves[0].v) - points(v) >= 0.08 && r.moves[0].v >= -20) return w;
    }
    return null;
  }

  function judge(before, m, { ms = 600, past = [], rating = 1200, prevLoss = 0, known = false } = {}) {
    const me = before.turn, after = Rules.make(before, m), u = Rules.uci(m), legal = Rules.moves(before);
    const out = (cls, more = {}) => ({ cls, ...more });
    if (Rules.inCheck(after) && !Rules.moves(after).length) return out("best", { mate: true, loss: 0 });
    if (legal.length === 1) return out("forced", { loss: 0 });
    const a = prime(before, past, ms * 0.5);
    const give = offer(before, m, after);
    const child = A.analyse(after, { ms: ms * (give ? 0.7 : 0.4), past: [...past, before], fresh: false });
    const v = child.moves.length ? -child.moves[0].v : 0;
    const other = a.moves.find((x) => x.uci !== u), top = a.moves[0].uci === u;
    // known: a puzzle solution, checked by a much stronger engine than this one
    const po = other ? points(other.v) : 0, pv = known ? Math.max(points(v), po, 0.5) : points(v);
    const loss = Math.max(0, po - pv), first = top || loss === 0;
    const info = { loss, v, alt: other && other.v, depth: child.depth, give: give && give.net, first, reply: child.moves[0] && child.moves[0].pv, offered: give && { sq: give.sq, piece: give.piece, take: give.take } };
    const soft = rating < 1200 ? 0.02 : 0; // "more generous for newer players"

    const last = past[past.length - 1], book = Book.has(Rules.key(after));
    const retake = m.captured && last && last.b[m.to] !== before.b[m.to] && last.b[m.to] * me > 0;
    const free = m.captured && A.exchange(before, u) >= 200;
    // a piece that comes straight back is no sacrifice, unless only this move changes the result
    const sacrifice = give && !(pv - po < 0.15 && returns(before, after, give.take, ms * 0.12));
    info.sacrifice = !!sacrifice;

    // the upper limit is 0.1; a sacrifice gets a little more because this engine undervalues the attack
    if (loss > (book ? 0.035 : 0.012) && loss < (sacrifice ? 0.12 : 0.1) && !retake && !free && pv >= 0.2 && po < 0.9) {
      const from = Rules.name(m.from), fled = A.wins(pass(before)).some((w) => w.sq === from);
      if (sacrifice) return out("tricky", info);
      if (!fled) {
        const bait = trap(after, v, ms * 0.12);
        if (bait) return out("tricky", { ...info, trap: bait.uci });
        const now = threat(after, v, ms * 0.12);
        info.threat = now;
        if (now >= THREAT) {
          const best = Rules.make(before, Rules.find(before, a.moves[0].uci)), same = threat(best, a.moves[0].v, ms * 0.12);
          info.same = same;
          if (now - same >= MORE) return out("tricky", info);
        }
      }
    }
    if (book && loss < 0.1) return out("book", info);
    if (sacrifice && loss <= 0.02 + soft && pv >= 0.45 && po < 0.9 + soft) return out("brilliant", info);
    if (first && other && pv - po >= 0.1 - soft && pv >= 0.4 && !retake && !free && !(po > 0.85)) return out("great", info);
    if (prevLoss >= 0.1 && Math.max(po, pv) >= 0.75 && pv <= 0.6) return out("miss", info);
    const cls = first && loss < 0.004 ? "best" : loss <= 0.02 ? "excellent" : loss <= 0.05 ? "good" : loss <= 0.1 ? "inaccuracy" : loss <= 0.2 ? "mistake" : "blunder";
    return out(cls, info);
  }
  return { judge, prime, points };
})();
if (typeof module !== "undefined") module.exports = Review;
if (typeof module === "undefined" && typeof importScripts === "function") onmessage = ({ data }) => {
  const s = data.state;
  if (data.kind !== "prime" && data.kind !== "judge") return;
  if (data.kind === "prime") { Review.prime(s, data.past, data.ms); return postMessage({ id: data.id }); }
  postMessage({ id: data.id, ...Review.judge(s, Rules.find(s, data.move), data) });
};
