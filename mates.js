"use strict";
// Which mate is it? Pattern detection plus everything an edit needs to know about the final position.
const Mates = (() => {
const R = typeof Rules !== "undefined" ? Rules : require("./rules.js");
const { P, N, B, R: Rk, Q, K } = R;
// lower number wins when several patterns fit (from recherche/mattmuster.json)
const RANK = {"castling": 1, "en_passant": 2, "underpromotion": 3, "king_discovered": 4, "fools": 5, "scholars": 6, "legal": 7, "smothered": 8, "king_two_knights": 9, "stamma": 10, "king_bishop_knight": 11, "king_two_bishops": 12, "king_queen": 13, "king_rook": 14, "pawn": 15, "arabian": 16, "hook": 17, "vukovic": 18, "anastasia": 19, "blind_swine": 20, "rainbow": 21, "blackburne": 22, "corner": 23, "boden": 24, "double_bishop": 25, "reti": 26, "morphy": 27, "greco": 28, "opera": 29, "h_file": 30, "mayet": 31, "anderssen": 32, "kill_box": 33, "triangle": 34, "epaulette": 35, "dovetail": 36, "swallowtail": 37, "damiano": 38, "lolli": 39, "max_lange": 40, "damiano_bishop": 41, "damiano_rook": 42, "damiano_knight": 43, "balestra": 44, "pillsbury": 45, "double_check": 46, "ladder": 47, "backrank": 48, "promotion": 49, "suffocation": 50, "double_knight": 51, "knight_queen": 52, "bishop_knight": 53, "diagonal_corridor": 54, "discovered": 55, "pinned_defender": 56, "kiss": 57, "rook_support": 58, "corridor": 59, "open_field": 60};

// Everything a pattern may ask about the final position. w = side that mates, l = mated side.
function context(before, m) {
  const s = R.make(before, m), w = before.turn, l = -w, b = s.b, k = R.kingSquare(s, l);
  const f = k % 8, r = k >> 3;
  const at = (df, dr) => (f + df < 0 || f + df > 7 || r + dr < 0 || r + dr > 7 ? -1 : (r + dr) * 8 + f + df);
  const rel = (q) => [(q % 8) - f, (q >> 3) - r];
  const dist = (q) => Math.max(...rel(q).map(Math.abs));
  const own = (q) => q >= 0 && b[q] * l > 0, foe = (q, ...t) => q >= 0 && b[q] * w > 0 && (!t.length || t.includes(b[q] * w));
  const checkers = R.attackers(s, k, w);
  // attackers of a flight square once the king has left (so a check goes on "through" the king)
  const bare = { ...s, b: s.b.slice() };
  bare.b[k] = 0;
  const guards = (q) => R.attackers(bare, q, w);
  const type = (q) => Math.abs(b[q]);
  const flights = [];
  for (const [df, dr] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]) {
    const q = at(df, dr);
    if (q >= 0) flights.push({ q, df, dr, own: own(q), guards: own(q) ? [] : guards(q) });
  }
  const one = checkers.length === 1 ? checkers[0] : -1; // the only checker, else -1
  const open = flights.filter((x) => !x.own && x.q !== one); // squares the king could use if they were not covered
  const ct = one < 0 ? 0 : type(one);
  const inward = []; // unit vectors from the edge(s) the king stands on into the board
  if (f === 0) inward.push([1, 0]); if (f === 7) inward.push([-1, 0]);
  if (r === 0) inward.push([0, 1]); if (r === 7) inward.push([0, -1]);
  const guardedBy = (...t) => open.filter((x) => x.guards.some((g) => t.includes(type(g)))).length; // number of open flights a piece type covers
  const protectors = (q) => R.attackers(s, q, w);
  const men = (c) => [...b].filter((p) => p * c > 0).map(Math.abs).sort().join("");
  const dir = (from, to) => [Math.sign((to % 8) - (from % 8)), Math.sign((to >> 3) - (from >> 3))];
  const orth = one >= 0 && dist(one) === 1 && rel(one).includes(0), diag = one >= 0 && dist(one) === 1 && !rel(one).includes(0);
  // the one check runs along the edge whose inward vector is n
  const alongEdge = (n) => one >= 0 && [Rk, Q].includes(ct) && rel(one)[0] * n[0] + rel(one)[1] * n[1] === 0 && rel(one).includes(0);
  const front = (n) => flights.filter((x) => x.df * n[0] + x.dr * n[1] === 1); // the 2 or 3 squares in front of the king
  const home = [0, w === 1 ? -1 : 1]; // inward vector of the mated side's home rank
  const onHome = r === (w === 1 ? 7 : 0);
  return { before, m, s, w, l, b, k, f, r, at, rel, dist, own, foe, checkers, one, ct, type, flights, open, inward, guardedBy, guards,
    protectors, men, dir, orth, diag, alongEdge, front, home, onHome, corner: inward.length === 2, edge: inward.length > 0, moved: type(m.to) };
}
const by = (c, q, ...t) => c.protectors(q).filter((p) => t.includes(c.type(p)));
const perp = (n) => [n[1], n[0]];
const lineOf = (n, k, q) => (n[0] ? q % 8 === k % 8 + n[0] : q >> 3 === (k >> 3) + n[1]); // q stands on the line next to the king's edge
const seal = (c, n) => { // squares in front of the king that a second rook/queen, standing on the neighbouring line, closes
  const wall = [...c.b.keys()].filter((q) => c.foe(q, Rk, Q) && q !== c.one && lineOf(n, c.k, q));
  return c.front(n).filter((x) => !x.own && x.guards.some((g) => wall.includes(g))).length;
};
const wholeTeam = (c) => new Set([...c.checkers, ...c.open.flatMap((x) => x.guards), ...(c.one >= 0 && c.dist(c.one) === 1 ? c.protectors(c.one) : [])]);
const teamOf = (c, t) => [...wholeTeam(c)].filter((q) => c.type(q) === t);
const bishopPair = (c) => { // [check direction, guard direction] of two bishops that do all the work
  if (c.ct !== B) return null;
  const other = teamOf(c, B).filter((q) => q !== c.one);
  if (other.length !== 1 || c.open.some((x) => x.guards.some((g) => c.type(g) !== B) && !x.guards.some((g) => c.type(g) === B))) return null;
  const hit = c.open.find((x) => x.guards.includes(other[0]));
  return hit ? [c.dir(c.one, c.k), c.dir(other[0], hit.q)] : null;
};
const parallel = ([a, b]) => a[0] * b[1] === a[1] * b[0];

const DETECT = {
  // --- the move itself
  castling: (c) => !!c.m.castle,
  en_passant: (c) => !!c.m.ep,
  underpromotion: (c) => c.m.promo > 0 && c.m.promo !== Q,
  promotion: (c) => c.m.promo === Q,
  // --- opening mates
  fools: (c) => { // h4-e1 / h5-e8 against the king on its home square
    const [df, dr] = c.one >= 0 ? c.rel(c.one) : [0, 0];
    return [Q, B].includes(c.ct) && c.onHome && c.f === 4 && df === Math.abs(dr) && df >= 2 && c.before.full <= 12 &&
      c.flights.filter((x) => x.own).length >= 3 && !c.own(c.at(1, c.home[1]));
  },
  scholars: (c) => c.ct === Q && c.onHome && c.f === 4 && c.one === c.at(1, c.home[1]) && by(c, c.one, B).length > 0 && c.before.full <= 10,
  legal: (c) => c.before.full <= 15 && !c.onHome && c.f >= 3 && c.f <= 4 && c.r === (c.w === 1 ? 6 : 1) && [N, B].includes(c.ct) &&
    teamOf(c, N).length === 2 && teamOf(c, B).length === 1 && ![Rk, Q].some((t) => teamOf(c, t).length),
  // --- knight gives mate
  smothered: (c) => c.ct === N && !c.open.length,
  king_two_knights: (c) => c.men(c.l) === "6" && c.men(c.w) === "226",
  stamma: (c) => c.ct === N && c.edge && /^1*26$/.test(c.men(c.w)) && /^1+6$/.test(c.men(c.l)) && c.guardedBy(K) > 0,
  blackburne: (c) => [B, N].includes(c.ct) && teamOf(c, B).length === 2 && teamOf(c, N).length >= 1 && ![Rk, Q].some((t) => teamOf(c, t).length),
  corner: (c) => c.ct === N && c.corner && c.open.some((x) => x.guards.some((g) => [Rk, Q].includes(c.type(g)) && c.dir(g, x.q).includes(0))),
  suffocation: (c) => c.ct === N && c.open.length > 0 && c.guardedBy(B) > 0,
  double_knight: (c) => c.ct === N && teamOf(c, N).length >= 2,
  knight_queen: (c) => c.ct === N && c.guardedBy(Q) > 0,
  // --- rook (or queen) gives mate
  king_rook: (c) => c.men(c.l) === "6" && c.men(c.w) === "46",
  arabian: (c) => c.ct === Rk && c.corner && c.orth && by(c, c.one, N).some((q) => c.rel(q).every((d) => Math.abs(d) === 2)),
  hook: (c) => c.ct === Rk && c.orth && by(c, c.one, N).some((q) => c.dist(q) === 1 && by(c, q, P).length > 0) && c.flights.some((x) => x.own),
  vukovic: (c) => c.ct === Rk && c.inward.some((n) => c.one === c.at(n[0], n[1]) && c.foe(c.at(2 * n[0], 2 * n[1]), N)) && by(c, c.one, K, P, B, Rk, Q).length > 0,
  anastasia: (c) => !c.corner && c.inward.some((n) => n[0] && c.alongEdge(n) && c.own(c.at(n[0], 0)) && c.foe(c.at(3 * n[0], 0), N) && c.front(n).some((x) => !x.own)),
  blind_swine: (c) => c.ct === Rk && c.inward.some((n) => {
    const pair = c.front(n).filter((x) => c.foe(x.q, Rk));
    return pair.length === 2 && pair.some((x) => x.q === c.one);
  }),
  kill_box: (c) => c.ct === Rk && c.orth && by(c, c.one, Q).some((q) => { // rook beside the king, queen two steps diagonally from the rook, king inside the 3x3 box
    const a = c.rel(c.one), d = c.rel(q);
    return Math.abs(a[0] - d[0]) === 2 && Math.abs(a[1] - d[1]) === 2 && [0, 1].every((i) => Math.min(a[i], d[i]) <= 0 && Math.max(a[i], d[i]) >= 0);
  }),
  anderssen: (c) => c.orth && c.inward.some((n) => c.alongEdge(n) && by(c, c.one, P).some((q) => q === c.at(n[0], n[1]))),
  opera: (c) => c.orth && c.inward.some((n) => c.alongEdge(n)) && ![0, 7, 56, 63].includes(c.one) && by(c, c.one, B).some((q) => c.open.some((x) => x.guards.includes(q))),
  h_file: (c) => c.orth && c.inward.some((n) => c.alongEdge(n)) && [0, 7, 56, 63].includes(c.one) && by(c, c.one, B).some((q) => c.open.some((x) => x.guards.includes(q))),
  mayet: (c) => c.orth && c.inward.some((n) => c.alongEdge(n)) && by(c, c.one, B).length > 0 && !c.guardedBy(B),
  greco: (c) => c.corner && c.inward.some((n) => { // check down the a/h-file, bishop takes the square on the other edge, own piece on the diagonal one
    const other = c.inward.find((v) => v !== n);
    return n[0] !== 0 && c.alongEdge(n) && c.own(c.at(n[0] + other[0], n[1] + other[1])) &&
      c.open.some((x) => x.q === c.at(n[0], n[1]) && x.guards.some((g) => c.type(g) === B));
  }),
  pillsbury: (c) => [Rk, Q].includes(c.ct) && !c.corner && c.inward.some((n) => c.dist(c.one) >= 2 && c.rel(c.one)[0] * n[1] === c.rel(c.one)[1] * n[0] && c.rel(c.one).includes(0) &&
    c.open.some((x) => [0, 7, 56, 63].includes(x.q) && x.guards.some((g) => c.type(g) === B))),
  ladder: (c) => c.dist(c.one) >= 2 && c.inward.some((n) => { // check along the edge, second heavy piece closes the next line
    const sealed = seal(c, n), blocked = c.front(n).filter((x) => x.own).length;
    return c.alongEdge(n) && sealed >= 1 && sealed >= blocked;
  }),
  backrank: (c) => { // check along the home rank, own pieces in front of the king
    const x = c.front(c.home), blocked = x.filter((y) => y.own).length;
    if (!c.onHome || !c.alongEdge(c.home)) return false;
    if (c.dist(c.one) === 1 && blocked < x.length) return false; // right beside the king: only if every square in front is blocked
    return blocked >= x.length - 1 && blocked > seal(c, c.home);
  },
  // --- queen gives mate
  king_queen: (c) => c.men(c.l) === "6" && c.men(c.w) === "56",
  epaulette: (c) => [Q, Rk].includes(c.ct) && !c.corner && c.dist(c.one) >= 2 && c.inward.some((n) => c.rel(c.one)[0] * n[1] === c.rel(c.one)[1] * n[0] && c.rel(c.one).includes(0) &&
    c.own(c.at(...perp(n))) && c.own(c.at(...perp(n).map((v) => -v)))),
  triangle: (c) => c.ct === Q && c.flights.some((x) => c.foe(x.q, Rk) && x.df && x.dr && c.diag && c.dist(c.one) === 1 && x.q !== c.one &&
    (x.df === c.rel(c.one)[0] || x.dr === c.rel(c.one)[1]) && c.protectors(c.one).includes(x.q)),
  dovetail: (c) => c.ct === Q && c.diag && c.own(c.at(-c.rel(c.one)[0], 0)) && c.own(c.at(0, -c.rel(c.one)[1])),
  swallowtail: (c) => {
    if (c.ct !== Q || !c.orth) return false;
    const [x, y] = c.rel(c.one);
    return c.own(c.at(-x + y, -y + x)) && c.own(c.at(-x - y, -y - x));
  },
  damiano: (c) => c.ct === Q && c.diag && !c.corner && c.inward.some((n) => c.front(n).some((x) => x.q === c.one) && by(c, c.one, P).includes(c.at(2 * n[0], 2 * n[1]))),
  lolli: (c) => c.ct === Q && by(c, c.one, P).length > 0 && (c.corner ? c.diag : c.inward.some((n) => c.one === c.at(n[0], n[1]))),
  max_lange: (c) => c.ct === Q && c.diag && c.r === (c.w === 1 ? 6 : 1) && c.one >> 3 === (c.w === 1 ? 7 : 0) && by(c, c.one, B).some((q) => c.open.some((x) => x.guards.includes(q))),
  damiano_bishop: (c) => c.ct === Q && c.dist(c.one) === 1 && c.edge && by(c, c.one, B).length > 0,
  damiano_rook: (c) => c.ct === Q && c.dist(c.one) === 1 && c.edge && by(c, c.one, Rk).length > 0,
  damiano_knight: (c) => c.ct === Q && c.dist(c.one) === 1 && c.edge && by(c, c.one, N).length > 0,
  // --- bishop gives mate
  king_two_bishops: (c) => c.men(c.l) === "6" && c.men(c.w) === "336",
  king_bishop_knight: (c) => c.men(c.l) === "6" && c.men(c.w) === "236",
  rainbow: (c) => [B, N].includes(c.ct) && teamOf(c, B).length === 2 && teamOf(c, N).length === 2 && !c.edge,
  boden: (c) => { const d = bishopPair(c); return !!d && !parallel(d); },
  double_bishop: (c) => { const d = bishopPair(c); return !!d && parallel(d); },
  reti: (c) => c.ct === B && c.dist(c.one) === 1 && by(c, c.one, Rk, Q).length > 0 && c.flights.filter((x) => x.own).length >= 3,
  morphy: (c) => c.ct === B && c.corner && c.guardedBy(Rk) > 0,
  balestra: (c) => c.ct === B && c.edge && c.guardedBy(Q) >= 2,
  bishop_knight: (c) => c.ct === B && teamOf(c, N).length > 0,
  diagonal_corridor: (c) => c.ct === B && c.dist(c.one) >= 2 && c.open.every((x) => x.guards.includes(c.one)),
  // --- pawn gives mate
  pawn: (c) => c.ct === P && c.one === c.m.to,
  // --- how the check comes about
  king_discovered: (c) => c.m.piece === K && !c.m.castle && c.checkers.length > 0,
  double_check: (c) => c.checkers.length > 1,
  discovered: (c) => c.one >= 0 && c.one !== c.m.to && !c.m.castle,
  pinned_defender: (c) => c.one >= 0 && R.pseudo(c.s).some((m) => { // one of the king's men could take or block, but is pinned by another piece
    if (m.piece === K) return false;
    const after = R.make(c.s, m), left = R.attackers(after, c.k, c.w);
    return left.length > 0 && !left.includes(c.one);
  }),
  // --- catch-alls
  kiss: (c) => c.ct === Q && c.dist(c.one) === 1,
  rook_support: (c) => c.ct === Rk && c.orth,
  corridor: (c) => [Rk, Q].includes(c.ct) && c.dist(c.one) >= 2 && c.rel(c.one).includes(0) && c.open.every((x) => x.guards.includes(c.one)),
  open_field: (c) => !c.edge,
};


// stage 1: patterns with their own edit, everything else gets "standard"
const EDITS = ["smothered", "backrank", "ladder", "fools"];

// Position for the edits. Squares are names ("h8"). See studio/GUIDE.md for the fields.
function describe(before, m, bottom = "w") {
  const c = context(before, m), all = Object.keys(DETECT).filter((id) => DETECT[id](c)).sort((x, y) => RANK[x] - RANK[y]);
  const n = R.name, colour = (v) => (v > 0 ? "w" : "b"), man = (q) => ({ sq: n(q), type: " PNBRQK"[c.type(q)], color: colour(c.b[q]) });
  const checker = c.checkers.includes(m.to) ? m.to : c.checkers[0];
  const [dx, dy] = c.dir(checker, c.k), line = [];
  if (c.type(checker) !== N) for (let q = checker + dx + 8 * dy; q !== c.k; q += dx + 8 * dy) line.push(n(q));
  return {
    pieces: [...c.b.keys()].filter((q) => c.b[q]).map(man),
    before: [...before.b.keys()].filter((q) => before.b[q]).map((q) => ({ sq: n(q), type: " PNBRQK"[Math.abs(before.b[q])], color: colour(before.b[q]) })),
    move: { from: n(m.from), to: n(m.to), type: " PNBRQK"[m.promo || m.piece], captured: m.captured ? " PNBRQK"[m.captured] : null },
    winner: colour(c.w), loser: colour(c.l), bottom,
    king: n(c.k), hero: n(m.to), checker: n(checker), line,
    around: c.flights.map((x) => ({ sq: n(x.q), state: x.own ? "own" : x.q === checker ? "checker" : "covered", type: x.own ? " PNBRQK"[c.type(x.q)] : null, by: x.guards.map(n) })),
    edge: c.inward.map(([f, r]) => [f, r]),
    fullmove: before.full, patterns: all, pattern: all[0], edit: EDITS.includes(all[0]) ? all[0] : "standard",
  };
}
return { context, DETECT, RANK, describe };
})();
if (typeof module !== "undefined") module.exports = Mates;
