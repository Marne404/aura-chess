"use strict";
// Second engine, only for judging moves: fast make/unmake, transposition table, much deeper than the bots.
// Own code. Scores are centipawns for the side to move; mate = MATE - plies.
const Analyst = (() => {
  const MATE = 30000, INF = 32000, DRAW = 0;
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const MG = [0, 86, 325, 340, 475, 985, 0], EG = [0, 112, 300, 318, 540, 955, 0];
  const PHASE = [0, 0, 1, 1, 2, 4, 0];
  const board = new Int8Array(128); // 0x88
  const DIR = { [N]: [33, 31, 18, 14, -33, -31, -18, -14], [B]: [17, 15, -17, -15], [R]: [16, -16, 1, -1], [Q]: [17, 15, -17, -15, 16, -16, 1, -1], [K]: [17, 15, -17, -15, 16, -16, 1, -1] };
  const DIRS = [null, null, DIR[N], DIR[B], DIR[R], DIR[Q], DIR[K]];

  // piece-square values from white's side, built from simple ideas
  const mgT = Array.from({ length: 7 }, () => new Int16Array(128)), egT = Array.from({ length: 7 }, () => new Int16Array(128));
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const i = r * 16 + f, cf = 3.5 - Math.abs(f - 3.5), cr = 3.5 - Math.abs(r - 3.5), c = Math.min(cf, cr), mid = f === 3 || f === 4;
    const put = (t, a, b) => { mgT[t][i] = MG[t] + Math.round(a); egT[t][i] = EG[t] + Math.round(b); };
    put(P, (mid ? [0, -14, 6, 24, 30, 34, 50, 0][r] : [0, 2, 2, 4, 10, 22, 45, 0][r]) - (f === 0 || f === 7 ? 6 : 0) - (f === 5 && r === 2 ? 6 : 0), [0, 0, 2, 10, 24, 52, 95, 0][r]);
    put(N, c * 15 + cr * 3 - 36 - (r === 0 ? 8 : 0) + (r >= 3 && r <= 5 ? 6 : 0), c * 11 - 22);
    put(B, c * 7 - 8 - (r === 0 ? 12 : 0) + (r === 1 && (f === 1 || f === 6) ? 14 : 0), c * 6 - 9);
    put(R, (mid && r === 0 ? 10 : 0) + (r === 6 ? 14 : 0) - (f === 0 || f === 7 ? 4 : 0), (r === 6 ? 12 : 0));
    put(Q, c * 3 - 4 - (r > 1 && r < 4 ? 2 : 0), c * 9 - 14);
    put(K, r === 0 ? (f === 6 || f === 1 ? 34 : f === 2 ? 26 : f === 7 || f === 0 ? 22 : mid ? -6 : 2) : -16 - r * 14, c * 15 - 26);
  }

  // hashing
  let seed = 20261231;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  const zob = (n) => Int32Array.from({ length: n }, rnd);
  const Z1 = zob(13 * 128), Z2 = zob(13 * 128), C1 = zob(16), C2 = zob(16), E1 = zob(128), E2 = zob(128), T1 = rnd(), T2 = rnd();
  const SIZE = 1 << 19, MASK = SIZE - 1;
  const ttKey = new Int32Array(SIZE), ttKey1 = new Int32Array(SIZE), ttMove = new Int32Array(SIZE), ttScore = new Int16Array(SIZE), ttInfo = new Int16Array(SIZE); // depth*4+flag

  let turn = 1, castle = 0, ep = -1, half = 0, h1 = 0, h2 = 0, mg = 0, eg = 0, phase = 0, kings = [0, 0]; // kings[0] white
  const line1 = new Int32Array(1200), line2 = new Int32Array(1200);
  let depthNow = 0, base = 0;
  const undo = Array.from({ length: 1200 }, () => ({ castle: 0, ep: 0, half: 0, h1: 0, h2: 0, mg: 0, eg: 0, phase: 0, cap: 0 }));

  // move = from | to<<7 | captured<<14 | promo<<17 | flag<<20 (1 en passant, 2 castle, 3 double push)
  const from = (m) => m & 127, to = (m) => (m >> 7) & 127, capt = (m) => (m >> 14) & 7, promo = (m) => (m >> 17) & 7, flag = (m) => (m >> 20) & 3;
  const mk = (a, b, c, p, f) => a | (b << 7) | (c << 14) | (p << 17) | (f << 20);

  function put(i, v) {
    const t = v > 0 ? v : -v, j = v > 0 ? i : i ^ 112, s = v > 0 ? 1 : -1, z = (v + 6) * 128 + i;
    mg += s * mgT[t][j]; eg += s * egT[t][j]; phase += PHASE[t]; h1 ^= Z1[z]; h2 ^= Z2[z]; board[i] = v;
  }
  function take(i) {
    const v = board[i], t = v > 0 ? v : -v, j = v > 0 ? i : i ^ 112, s = v > 0 ? 1 : -1, z = (v + 6) * 128 + i;
    mg -= s * mgT[t][j]; eg -= s * egT[t][j]; phase -= PHASE[t]; h1 ^= Z1[z]; h2 ^= Z2[z]; board[i] = 0;
  }
  const RIGHT = new Uint8Array(128).fill(15);
  RIGHT[4] = 12; RIGHT[7] = 14; RIGHT[0] = 13; RIGHT[116] = 3; RIGHT[119] = 11; RIGHT[112] = 7;

  function make(m) {
    const u = undo[depthNow], a = from(m), b = to(m), v = board[a], f = flag(m);
    u.castle = castle; u.ep = ep; u.half = half; u.h1 = h1; u.h2 = h2; u.mg = mg; u.eg = eg; u.phase = phase; u.cap = 0;
    line1[depthNow] = h1; line2[depthNow] = h2;
    depthNow++;
    if (ep >= 0) { h1 ^= E1[ep]; h2 ^= E2[ep]; }
    ep = -1;
    half = capt(m) || v === turn ? 0 : half + 1;
    if (f === 1) { u.cap = -turn; take(b - 16 * turn); }
    else if (board[b]) { u.cap = board[b]; take(b); }
    take(a);
    put(b, promo(m) ? promo(m) * turn : v);
    if (v === K * turn) {
      kings[turn > 0 ? 0 : 1] = b;
      if (f === 2) { const side = b > a; const r0 = side ? b + 1 : b - 2, r1 = side ? b - 1 : b + 1; take(r0); put(r1, R * turn); }
    }
    if (f === 3) { ep = (a + b) >> 1; h1 ^= E1[ep]; h2 ^= E2[ep]; }
    const c = castle & RIGHT[a] & RIGHT[b];
    if (c !== castle) { h1 ^= C1[castle] ^ C1[c]; h2 ^= C2[castle] ^ C2[c]; castle = c; }
    turn = -turn; h1 ^= T1; h2 ^= T2;
  }
  function unmake(m) {
    turn = -turn;
    const u = undo[--depthNow], a = from(m), b = to(m), f = flag(m);
    const v = promo(m) ? P * turn : board[b];
    board[b] = 0; board[a] = v;
    if (f === 1) board[b - 16 * turn] = u.cap; else if (u.cap) board[b] = u.cap;
    if (v === K * turn) {
      kings[turn > 0 ? 0 : 1] = a;
      if (f === 2) { const side = b > a; board[side ? b - 1 : b + 1] = 0; board[side ? b + 1 : b - 2] = R * turn; }
    }
    castle = u.castle; ep = u.ep; half = u.half; h1 = u.h1; h2 = u.h2; mg = u.mg; eg = u.eg; phase = u.phase;
  }

  function attacked(i, by) { // is square i attacked by colour `by`
    let j = i - 17 * by; if (!(j & 0x88) && board[j] === by) return true;
    j = i - 15 * by; if (!(j & 0x88) && board[j] === by) return true;
    for (const d of DIRS[N]) { j = i + d; if (!(j & 0x88) && board[j] === N * by) return true; }
    for (let k = 0; k < 8; k++) {
      const d = DIRS[Q][k]; j = i + d;
      if (j & 0x88) continue;
      if (board[j] === K * by) return true;
      while (!(j & 0x88)) {
        const v = board[j];
        if (v) { if (v === Q * by || v === (k < 4 ? B : R) * by) return true; break; }
        j += d;
      }
    }
    return false;
  }
  const inCheck = () => attacked(kings[turn > 0 ? 0 : 1], -turn);

  function gen(out, noisy) {
    let n = 0;
    const s = turn, last = s > 0 ? 7 : 0, start = s > 0 ? 1 : 6;
    for (let i = 0; i < 120; i++) {
      if (i & 0x88) { i += 7; continue; }
      const v = board[i] * s;
      if (v <= 0) continue;
      if (v === P) {
        let j = i + 16 * s;
        if (!(j & 0x88) && !board[j]) {
          if (j >> 4 === last) { out[n++] = mk(i, j, 0, Q, 0); if (!noisy) { out[n++] = mk(i, j, 0, N, 0); out[n++] = mk(i, j, 0, R, 0); out[n++] = mk(i, j, 0, B, 0); } }
          else if (!noisy) { out[n++] = mk(i, j, 0, 0, 0); if (i >> 4 === start && !board[j + 16 * s]) out[n++] = mk(i, j + 16 * s, 0, 0, 3); }
        }
        for (const d of [15, 17]) {
          j = i + d * s;
          if (j & 0x88) continue;
          const c = board[j] * -s;
          if (c > 0) { if (j >> 4 === last) { for (const p of noisy ? [Q] : [Q, N, R, B]) out[n++] = mk(i, j, c, p, 0); } else out[n++] = mk(i, j, c, 0, 0); }
          else if (j === ep && !c) out[n++] = mk(i, j, P, 0, 1);
        }
        continue;
      }
      const slide = v >= B && v <= Q;
      for (const d of DIRS[v]) {
        let j = i + d;
        while (!(j & 0x88)) {
          const c = board[j] * -s;
          if (c < 0) break;
          if (c > 0) { out[n++] = mk(i, j, c, 0, 0); break; }
          if (!noisy) out[n++] = mk(i, j, 0, 0, 0);
          if (!slide) break;
          j += d;
        }
      }
      if (v === K && !noisy) {
        const home = s > 0 ? 4 : 116, right = s > 0 ? castle & 3 : castle >> 2;
        if (i === home && right && !attacked(i, -s)) {
          if (right & 1 && !board[i + 1] && !board[i + 2] && !attacked(i + 1, -s) && !attacked(i + 2, -s)) out[n++] = mk(i, i + 2, 0, 0, 2);
          if (right & 2 && !board[i - 1] && !board[i - 2] && !board[i - 3] && !attacked(i - 1, -s) && !attacked(i - 2, -s)) out[n++] = mk(i, i - 2, 0, 0, 2);
        }
      }
    }
    return n;
  }

  // king safety, mobility, passed pawns, open files: small terms on top of the incremental tables
  const danger = [0, 0];
  const files = [new Int8Array(10), new Int8Array(10)], far = [new Int8Array(10), new Int8Array(10)];
  const evKey = new Int32Array(1 << 17), evKey1 = new Int32Array(1 << 17), evVal = new Int16Array(1 << 17);
  // alpha/beta: far outside the window the cheap part (material and squares) is enough
  function evaluate(alpha = -INF, beta = INF) {
    const slot = h1 & 131071;
    if (evKey[slot] === h2 && evKey1[slot] === h1) return evVal[slot];
    const ph = phase > 24 ? 24 : phase, cheap = Math.round(((mg * ph + eg * (24 - ph)) / 24) * turn);
    if (cheap + 480 < alpha || cheap - 480 > beta) return cheap;
    const v = full();
    evKey[slot] = h2; evKey1[slot] = h1; evVal[slot] = v;
    return v;
  }
  function full() {
    let a = mg, b = eg, bw = 0, bb = 0;
    files[0].fill(0); files[1].fill(0); far[0].fill(9); far[1].fill(-1);
    for (let i = 0; i < 120; i++) {
      if (i & 0x88) { i += 7; continue; }
      const v = board[i];
      if (v === 1) { const f = (i & 7) + 1; files[0][f]++; if (i >> 4 < far[0][f]) far[0][f] = i >> 4; }
      else if (v === -1) { const f = (i & 7) + 1; files[1][f]++; if (i >> 4 > far[1][f]) far[1][f] = i >> 4; }
    }
    // far[0][f] = most backward white pawn, far[1][f] = most backward black pawn (highest rank)
    danger[0] = danger[1] = 0;
    for (let i = 0; i < 120; i++) {
      if (i & 0x88) { i += 7; continue; }
      const v = board[i];
      if (!v) continue;
      const s = v > 0 ? 1 : -1, t = v * s, me = s > 0 ? 0 : 1, f = (i & 7) + 1, r = s > 0 ? i >> 4 : 7 - (i >> 4);
      if (t === P) {
        const y = i >> 4, free = s > 0 ? far[1][f] <= y && far[1][f - 1] <= y && far[1][f + 1] <= y : far[0][f] >= y && far[0][f - 1] >= y && far[0][f + 1] >= y;
        if (free) { a += s * [0, 4, 6, 12, 26, 50, 80, 0][r]; b += s * [0, 8, 14, 28, 55, 95, 150, 0][r]; }
        if (!files[me][f - 1] && !files[me][f + 1]) { a -= s * 11; b -= s * 13; }
        if (files[me][f] > 1) { a -= s * 5; b -= s * 11; }
      } else if (t !== K) {
        if (t === B) s > 0 ? bw++ : bb++;
        let m = 0, near = 0;
        const king = kings[me ^ 1], kf = king & 7, kr = king >> 4;
        for (const d of DIRS[t]) {
          let j = i + d;
          while (!(j & 0x88)) {
            const df = Math.abs((j & 7) - kf), dr = Math.abs((j >> 4) - kr);
            if (df < 2 && dr < 2) near++;
            const c = board[j] * s;
            if (c > 0) break;
            m++;
            if (c < 0 || t === N) break;
            j += d;
          }
        }
        const w = [0, 0, 4, 4, 2, 1][t];
        a += s * w * (m - [0, 0, 4, 6, 7, 13][t]); b += s * w * (m - [0, 0, 4, 6, 7, 13][t]) * 1.2;
        if (near) danger[me ^ 1] += [0, 0, 9, 8, 14, 20][t] + near * 5;
        if (t === R) { if (!files[me][f]) { a += s * (files[me ^ 1][f] ? 12 : 26); b += s * 8; } }
      } else {
        let hole = 0; // missing pawn shield
        for (let k = f - 1; k <= f + 1; k++) if (k > 0 && k < 9 && !files[me][k]) hole += files[me ^ 1][k] ? 12 : 18;
        if (r > 1) hole += 12;
        a -= s * hole;
        danger[me] += hole * 0.4;
      }
    }
    for (const me of [0, 1]) if (danger[me] > 24) a += (me ? 1 : -1) * Math.min(420, (danger[me] * danger[me]) / 38);
    if (bw > 1) { a += 26; b += 44; }
    if (bb > 1) { a -= 26; b -= 44; }
    const p = Math.min(24, phase), v = (a * p + b * (24 - p)) / 24;
    return Math.round(v * turn) + 12;
  }

  let nodes = 0, stop = Infinity;
  const TIMEOUT = {};
  const lists = Array.from({ length: 130 }, () => new Int32Array(256)), keys = Array.from({ length: 130 }, () => new Int32Array(256));
  const killers = new Int32Array(260), history = new Int32Array(128 * 128);
  const VAL = [0, 100, 320, 330, 500, 950, 20000];

  // cheapest attacker exchange on one square: does the capture lose material?
  function least(i, by, gone) {
    let best = 0, bj = -1;
    const look = (j, t) => { if (!best || t < best) { best = t; bj = j; } };
    let j = i - 17 * by; if (!(j & 0x88) && board[j] === by && !gone[j]) return (bj = j) * 8 + 1;
    j = i - 15 * by; if (!(j & 0x88) && board[j] === by && !gone[j]) return j * 8 + 1;
    for (const d of DIRS[N]) { j = i + d; if (!(j & 0x88) && board[j] === N * by && !gone[j]) return j * 8 + 2; }
    for (let k = 0; k < 8; k++) {
      const d = DIRS[Q][k]; j = i + d;
      if (!(j & 0x88) && board[j] === K * by && !gone[j]) look(j, K);
      while (!(j & 0x88)) {
        const v = gone[j] ? 0 : board[j];
        if (v) { const t = v * by; if (t === Q || t === (k < 4 ? B : R)) look(j, t); break; }
        j += d;
      }
    }
    return best ? bj * 8 + best : 0;
  }
  const gone = new Uint8Array(128), gain = new Int32Array(40);
  // material result of the capture sequence that starts with m, for the side that plays m
  function see(m) {
    gone.fill(0);
    const sq = to(m);
    let side = turn, on = promo(m) || Math.abs(board[from(m)]), d = 0;
    gain[0] = VAL[capt(m)] + (promo(m) ? VAL[promo(m)] - 100 : 0);
    gone[from(m)] = 1;
    if (flag(m) === 1) gone[sq - 16 * side] = 1;
    while (d < 38) {
      side = -side;
      const a = least(sq, side, gone);
      if (!a) break;
      if ((a & 7) === K && least(sq, -side, Object.assign(gone, { [a >> 3]: 1 }))) { gone[a >> 3] = 0; break; }
      d++;
      gain[d] = VAL[on] - gain[d - 1];
      on = a & 7;
      gone[a >> 3] = 1;
    }
    while (d > 0) { gain[d - 1] = -Math.max(-gain[d - 1], gain[d]); d--; }
    return gain[0];
  }

  function sort(ply, n, best) {
    const L = lists[ply], S = keys[ply];
    for (let i = 0; i < n; i++) {
      const m = L[i], c = capt(m);
      S[i] = m === best ? 1e9 : c || promo(m) ? 1e6 + c * 1000 + promo(m) * 900 - Math.abs(board[from(m)]) : m === killers[ply * 2] ? 9e5 : m === killers[ply * 2 + 1] ? 8e5 : history[(from(m) << 7) | to(m)];
    }
  }
  function pick(ply, i, n) {
    const L = lists[ply], S = keys[ply];
    let b = i;
    for (let j = i + 1; j < n; j++) if (S[j] > S[b]) b = j;
    if (b !== i) { const a = L[i], s = S[i]; L[i] = L[b]; S[i] = S[b]; L[b] = a; S[b] = s; }
    return L[i];
  }
  const legal = () => !attacked(kings[turn > 0 ? 1 : 0], turn); // after make: mover's king is safe

  function quiet(alpha, beta, ply, fresh = false) {
    if ((++nodes & 1023) === 0 && performance.now() > stop) throw TIMEOUT;
    const check = ply < 60 && inCheck();
    let best = -INF;
    if (!check) { best = evaluate(alpha, beta); if (best >= beta || ply > 100) return best; if (best > alpha) alpha = best; }
    const all = fresh && !check && CHECKS, n = gen(lists[ply], !check && !all);
    sort(ply, n, 0);
    let any = false;
    for (let i = 0; i < n; i++) {
      const m = pick(ply, i, n);
      const calm = !capt(m) && !promo(m);
      if (!check && !calm && !promo(m)) {
        if (best + VAL[capt(m)] + 180 < alpha) continue;
        if (Math.abs(board[from(m)]) > capt(m) && see(m) < 0) continue;
      }
      if (all && calm && !gives(m)) continue;
      make(m);
      if (!legal()) { unmake(m); continue; }
      any = true;
      const v = -quiet(-beta, -alpha, ply + 1);
      unmake(m);
      if (v > best) { best = v; if (v > alpha) { alpha = v; if (v >= beta) return v; } }
    }
    return check && !any ? -MATE + ply : best;
  }

  const CHECKS = false; // tried: costs a ply, finds fewer sacrifices in the same time
  // does this quiet move give a direct check? (discovered ones are left to the main search)
  function gives(m) {
    const t = Math.abs(board[from(m)]), i = to(m), k = kings[turn > 0 ? 1 : 0], d = k - i;
    if (t === P) return d === 15 * turn || d === 17 * turn;
    if (t === K) return false;
    if (t === N) return DIR[N].includes(d);
    for (const s of DIRS[t]) {
      if (d % s || d / s < 1 || d / s > 7) continue;
      let j = i + s;
      while (j !== k && !(j & 0x88) && (!board[j] || j === from(m))) j += s;
      if (j === k) return true;
    }
    return false;
  }

  function repeated() {
    for (let i = depthNow - 2, k = 0; i >= 0 && k < half; i -= 2, k += 2) if (line1[i] === h1 && line2[i] === h2) return true;
    return false;
  }

  function search(depth, alpha, beta, ply, nul) {
    if ((++nodes & 1023) === 0 && performance.now() > stop) throw TIMEOUT;
    if (ply && (half >= 100 || repeated())) return DRAW;
    const check = inCheck();
    if (check) depth++;
    if (depth <= 0) return quiet(alpha, beta, ply, true);
    if (ply > 90) return evaluate();
    const slot = h1 & MASK, pv = beta - alpha > 1;
    let best = 0;
    if (ttKey[slot] === h2 && ttKey1[slot] === h1) {
      best = ttMove[slot];
      let v = ttScore[slot];
      if (v > MATE - 200) v -= ply; else if (v < -MATE + 200) v += ply;
      const f = ttInfo[slot] & 3;
      if (ply && !pv && ttInfo[slot] >> 2 >= depth && (f === 0 || (f === 1 && v >= beta) || (f === 2 && v <= alpha))) return v;
    }
    let still = 0;
    if (!pv && !check && Math.abs(beta) < MATE - 200) {
      still = evaluate();
      if (depth <= 3 && still - 110 * depth >= beta) return still;
      if (nul && depth >= 3 && still >= beta && phase > 2) {
        const u = undo[depthNow];
        u.ep = ep; u.h1 = h1; u.h2 = h2; u.half = half;
        line1[depthNow] = h1; line2[depthNow] = h2; depthNow++;
        if (ep >= 0) { h1 ^= E1[ep]; h2 ^= E2[ep]; ep = -1; }
        turn = -turn; h1 ^= T1; h2 ^= T2; half = 0;
        let v;
        try { v = -search(depth - 3 - (depth > 6 ? 1 : 0), -beta, -beta + 1, ply + 1, false); }
        finally { depthNow--; turn = -turn; ep = u.ep; h1 = u.h1; h2 = u.h2; half = u.half; }
        if (v >= beta) return v > MATE - 200 ? beta : v;
      }
    }
    const n = gen(lists[ply], false);
    sort(ply, n, best);
    let top = -INF, topMove = 0, count = 0, a = alpha;
    for (let i = 0; i < n; i++) {
      const m = pick(ply, i, n), calm = !capt(m) && !promo(m);
      if (!pv && !check && calm && depth <= 2 && count > 3 && still + 120 * depth < a && top > -MATE + 200) continue;
      make(m);
      if (!legal()) { unmake(m); continue; }
      count++;
      let v;
      if (count === 1) v = -search(depth - 1, -beta, -a, ply + 1, true);
      else {
        const less = depth >= 3 && count > 3 && calm && !check ? 1 + (count > 10 ? 1 : 0) + (depth > 6 ? 1 : 0) : 0;
        v = -search(depth - 1 - less, -a - 1, -a, ply + 1, true);
        if (v > a && less) v = -search(depth - 1, -a - 1, -a, ply + 1, true);
        if (v > a && v < beta) v = -search(depth - 1, -beta, -a, ply + 1, true);
      }
      unmake(m);
      if (v > top) {
        top = v; topMove = m;
        if (v > a) {
          a = v;
          if (v >= beta) {
            if (calm) { if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; } history[(from(m) << 7) | to(m)] += depth * depth; }
            break;
          }
        }
      }
    }
    if (!count) return check ? -MATE + ply : DRAW;
    ttKey[slot] = h2; ttKey1[slot] = h1; ttMove[slot] = topMove;
    ttScore[slot] = top > MATE - 200 ? top + ply : top < -MATE + 200 ? top - ply : top;
    ttInfo[slot] = (depth << 2) | (top >= beta ? 1 : top <= alpha ? 2 : 0);
    return top;
  }

  // ---- interface with Rules states
  const sq = (i) => "abcdefgh"[i & 7] + (1 + (i >> 4));
  const uci = (m) => sq(from(m)) + sq(to(m)) + (promo(m) ? " pnbrq"[promo(m)] : "");
  function load(s, past = []) { // past = earlier Rules states of the game, for repetition
    const fill = (q) => {
      board.fill(0); h1 = h2 = mg = eg = phase = 0; depthNow = depthNow | 0;
      for (let i = 0; i < 64; i++) if (q.b[i]) { const j = ((i >> 3) << 4) | (i & 7); put(j, q.b[i]); if (Math.abs(q.b[i]) === K) kings[q.b[i] > 0 ? 0 : 1] = j; }
      turn = q.turn; castle = q.castle; // same bits as in rules.js: 1 K, 2 Q, 4 k, 8 q
      ep = q.ep >= 0 ? ((q.ep >> 3) << 4) | (q.ep & 7) : -1; half = q.half || 0;
      h1 ^= C1[castle]; h2 ^= C2[castle];
      if (turn < 0) { h1 ^= T1; h2 ^= T2; }
      if (ep >= 0) { h1 ^= E1[ep]; h2 ^= E2[ep]; }
    };
    depthNow = 0;
    for (const q of past.slice(-60)) { fill(q); line1[depthNow] = h1; line2[depthNow] = h2; depthNow++; }
    fill(s);
  }
  function pvLine(max = 8) {
    const out = [], done = [];
    for (let k = 0; k < max; k++) {
      const slot = h1 & MASK;
      if (ttKey[slot] !== h2 || ttKey1[slot] !== h1 || !ttMove[slot]) break;
      const m = ttMove[slot], n = gen(lists[120], false);
      if (!lists[120].subarray(0, n).includes(m)) break;
      make(m);
      if (!legal()) { unmake(m); break; }
      done.push(m); out.push(uci(m));
      if (repeated()) break;
    }
    while (done.length) unmake(done.pop());
    return out;
  }
  // Best moves with exact scores. multi = how many moves need an exact score; only = restrict to these UCI moves.
  function analyse(s, { ms = 300, depth = 30, multi = 1, only = null, past = [], fresh = true } = {}) {
    load(s, past);
    if (fresh) { history.fill(0); killers.fill(0); }
    nodes = 0;
    const root = depthNow, t0 = performance.now();
    stop = Infinity;
    let list = [];
    const n = gen(lists[0], false), all = lists[0].slice(0, n);
    for (const m of all) { make(m); if (legal() && (!only || only.includes(uci(m)))) list.push({ m, v: capt(m) * 10, pv: [] }); unmake(m); }
    let reached = 0;
    const saved = { castle, ep, half, h1, h2, mg, eg, phase, turn, kings: [...kings], board: board.slice() };
    for (let d = 1; d <= depth && list.length; d++) {
      const next = [];
      try {
        const best = []; // exact scores so far, highest first
        for (const c of list) {
          make(c.m);
          const need = best.length < multi ? -INF : best[multi - 1];
          let v;
          if (best.length < multi) v = -search(d - 1, -INF, INF, 1, true);
          else { v = -search(d - 1, -need - 1, -need, 1, true); if (v > need) v = -search(d - 1, -INF, -need, 1, true); }
          const exact = best.length < multi || v > need;
          const pv = exact ? [uci(c.m), ...pvLine()] : [uci(c.m)];
          unmake(c.m);
          next.push({ m: c.m, v, pv, exact });
          if (exact) { best.push(v); best.sort((x, y) => y - x); }
        }
        next.sort((x, y) => y.v - x.v || y.exact - x.exact);
        list = next; reached = d;
      } catch (e) {
        if (e !== TIMEOUT) throw e;
        ({ castle, ep, half, h1, h2, mg, eg, phase, turn } = saved); kings = [...saved.kings]; board.set(saved.board); depthNow = root;
        break;
      }
      stop = t0 + ms;
      if (performance.now() > t0 + ms * 0.6) break;
      if (Math.abs(list[0].v) > MATE - 200 && MATE - Math.abs(list[0].v) <= d && multi === 1) break;
    }
    return { moves: list.map((c) => ({ uci: uci(c.m), v: c.v, pv: c.pv, exact: c.exact !== false })), depth: reached, nodes, ms: performance.now() - t0 };
  }
  function perft(s, d) {
    load(s);
    const go = (k, ply) => { if (!k) return 1; let c = 0; const n = gen(lists[ply], false); for (let i = 0; i < n; i++) { const m = lists[ply][i]; make(m); if (legal()) c += go(k - 1, ply + 1); unmake(m); } return c; };
    const before = [h1, h2, mg, eg, phase].join(), n = go(d, 0);
    if ([h1, h2, mg, eg, phase].join() !== before) throw new Error("unmake is broken");
    return n;
  }
  // exchange value of a move: material the mover ends up with after best captures on that square
  function exchange(s, u) { load(s); const n = gen(lists[0], false); const m = [...lists[0].subarray(0, n)].find((x) => uci(x) === u); return m === undefined ? 0 : see(m); }
  // every capture of the side to move that wins material on its square, dearest first
  function wins(s) {
    load(s);
    const n = gen(lists[0], false), out = [];
    for (const m of lists[0].slice(0, n)) {
      if (!capt(m)) continue;
      const v = see(m);
      make(m); const ok = legal(); unmake(m);
      if (ok && v > 0) out.push({ uci: uci(m), gain: v, victim: capt(m), sq: sq(to(m)) });
    }
    return out.sort((x, y) => y.gain - x.gain);
  }
  return { analyse, perft, exchange, wins, VAL, evaluate: (s) => (load(s), evaluate()), MATE };
})();
if (typeof module !== "undefined") module.exports = Analyst;
