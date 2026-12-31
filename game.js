"use strict";
// Game logic: daily puzzles, training, bot games, ratings, and which moment a move deserves.

const $ = (id) => document.getElementById(id);
const VALUE = [0, 1, 3, 3, 5, 9, 100];
const TYPE = " PNBRQK";

// ---------------------------------------------------------------- saved progress
const save = Object.assign(
  { game: 800, games: 0, puzzle: 800, solved: 0, day: "", daily: [], streak: 0, lastDone: "", seen: [] },
  JSON.parse(localStorage.getItem("aura") || "{}"));
const persist = () => localStorage.setItem("aura", JSON.stringify(save));
function rate(mine, theirs, score, k) {
  return Math.max(100, Math.round(mine + k * (score - 1 / (1 + 10 ** ((theirs - mine) / 400)))));
}

// ---------------------------------------------------------------- engine worker
const worker = new Worker(window.WORKER_SRC ? URL.createObjectURL(new Blob([window.WORKER_SRC], { type: "text/javascript" })) : "engine.js");
const waitingFor = new Map();
let requests = 0;
const ask = (message) => new Promise((resolve) => {
  waitingFor.set(++requests, resolve);
  worker.postMessage({ ...message, id: requests });
});
worker.onmessage = ({ data }) => { waitingFor.get(data.id)?.(data); waitingFor.delete(data.id); };

// second worker: judges moves like a game review, never blocks the board or the bot
const critic = new Worker(window.CRITIC_SRC ? URL.createObjectURL(new Blob([window.CRITIC_SRC], { type: "text/javascript" })) : "review.js");
critic.onmessage = worker.onmessage;
const judge = (before, m, more = {}) => new Promise((resolve) => {
  waitingFor.set(++requests, resolve);
  critic.postMessage({ kind: "judge", state: before, move: Rules.uci(m), past: past.slice(-40), prevLoss: lastLoss, id: requests, ...more });
});
// the player may move: prepare what the next move will need
function ready() {
  busy = false;
  Cutscene.expect(position);
  critic.postMessage({ kind: "prime", state: position, past: past.slice(-40), ms: 300 });
}
let past = [], lastLoss = 0; // positions before the current one, for repetition and "miss"

// ---------------------------------------------------------------- position on the stage
let mode = "daily", session = 0, position = null, player = 1, busy = true;
let puzzle = null, bot = null;
const colour = (sign) => (sign > 0 ? "w" : "b");

function show(state, asSide) {
  clearStage();
  Cutscene.abort();
  position = state;
  past = [];
  lastLoss = 0;
  player = asSide;
  side = asSide;
  pieces = [];
  for (let i = 0; i < 64; i++) {
    const p = state.b[i];
    if (p) pieces.push(sprite(colour(p), TYPE[Math.abs(p)], Rules.name(i)));
  }
}

// ---------------------------------------------------------------- how a move looks
const mates = (s) => Rules.inCheck(s) && !Rules.moves(s).length;
// shows a verdict on the board; brilliant and tricky moves of the player get their short effect first
const shown = {};
async function present(verdict, before, m, mine) {
  const token = session, after = Rules.make(before, m), from = Rules.name(m.from), to = Rules.name(m.to);
  const fxDef = window.BOARD_FX[verdict.cls];
  // the same effect twice within six own moves would wear out: then only the badge
  const seen = shown[verdict.cls], rare = !seen || seen.token !== token || past.length - seen.ply >= 12 || window.FX_TIME !== undefined || verdict.cls === "brilliant";
  if (mine && rare && fxDef && fxDef.pick(verdict)) {
    shown[verdict.cls] = { token, ply: past.length };
    marks.last = [];
    await boardEffect(verdict.cls, { ...verdict, before, after, move: m, from, to, hero: pieceOn(to) });
    if (token !== session) return;
    marks.last = [from, to];
    marks.review = { cls: verdict.cls, from, to, t: now, still: true };
  } else marks.review = { cls: verdict.cls, from, to, t: now };
}

// plays a move with its effects; resolves when the board is free again
function perform(m, opt = {}) {
  const before = position, after = Rules.make(before, m);
  const mine = before.turn === player;
  const info = { mate: mates(after), check: Rules.inCheck(after), promo: m.promo };
  const from = Rules.name(m.from), to = Rules.name(m.to);
  const hero = pieceOn(from);
  const victim = m.captured ? pieceOn(m.ep ? Rules.name(m.to - 8 * before.turn) : to) : null;
  position = after;
  past.push(before);
  Object.assign(marks, { selected: null, targets: [], hint: null, check: null, last: [from, to], review: null });
  if (effect) endEffect();

  return new Promise((resolve) => {
    const token = session;
    const done = () => {
      if (token !== session) return;
      if (info.check && !info.mate) marks.check = Rules.name(Rules.kingSquare(after, after.turn));
      resolve(info);
    };
    if (victim) victim.doomed = true;
    if (m.castle) {
      const rank = from[1];
      const [a, b] = m.to > m.from ? ["h", "f"] : ["a", "d"];
      move(pieceOn(a + rank), b + rank, 0.26);
    }
    blip(220, 60, 0.12);
    move(hero, to, m.piece === Rules.N ? 0.3 : 0.24, () => {
      if (token !== session) return;
      if (m.promo) {
        hero.type = TYPE[m.promo];
        burst(hero.x, hero.y, 0.4, 40, GLOW.gold, 6, 1);
      }
      if (victim) {
        victim.taken = now;
        kick(0.2 + VALUE[m.captured] * 0.03);
      }
      if (opt.quiet) return done();

      if (info.mate) {
        return Cutscene.play(before, m).then(() => {
          if (token !== session) return;
          marks.check = Rules.name(Rules.kingSquare(after, after.turn));
          say(mine ? "CHECKMATE" : "YOU GOT MATED", mine ? "#ffc63d" : "#64748b", 1.6);
          done();
        });
      }
      later(0.12, done);
    });
  });
}

// ---------------------------------------------------------------- panel texts and buttons
function info(title, line = "") {
  $("title").textContent = title;
  $("line").textContent = line;
}
function buttons(...list) {
  $("actions").replaceChildren(...list.map(([label, fn, strong]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    if (strong) b.className = "strong";
    return b;
  }));
}
const wait = (sec) => new Promise((resolve) => later(sec, resolve));

// ---------------------------------------------------------------- puzzles
const today = () => new Date().toLocaleDateString("sv"); // yyyy-mm-dd, local
const dayNumber = () => Math.floor(Date.parse(today()) / 864e5);
const TIERS = [["Easy", 0, 1000], ["Medium", 1000, 1500], ["Hard", 1500, 9999]];
const tierList = TIERS.map(([, lo, hi]) => window.PUZZLES.filter((p) => p[2] >= lo && p[2] < hi));
const dailyPuzzle = (i) => tierList[i][dayNumber() % tierList[i].length];
const marksLine = () => TIERS.map((_, i) => (save.daily[i] === undefined ? "○" : save.daily[i] ? "★" : "✕")).join(" ");

function newDay() {
  if (save.day === today()) return;
  save.day = today();
  save.daily = [];
  persist();
}

function trainingPuzzle() {
  const fresh = (p) => !save.seen.includes(p[0]);
  for (let range = 100; ; range += 150) {
    const near = window.PUZZLES.filter((p) => Math.abs(p[2] - save.puzzle) <= range && fresh(p));
    if (near.length >= 5 || range > 2000) return near[Math.floor(Math.random() * near.length)] || window.PUZZLES[0];
  }
}

async function startPuzzle(data, tier = null) {
  const token = ++session;
  const [fen, line, rating] = data;
  const start = Rules.fromFen(fen);
  puzzle = { data, rating, tier, line: line.split(" "), at: 0, rated: false, failed: false };
  busy = true;
  show(start, -start.turn);
  const who = player > 0 ? "White" : "Black";
  puzzle.title = tier === null ? `Training · ${save.puzzle}` : `Daily ${TIERS[tier][0]} · ${marksLine()}`;
  info(puzzle.title, `${who} to move · Puzzle ${rating}`);
  buttons(["Hint", hint], ["Solution", solution]);
  await wait(0.7);
  if (token !== session) return;
  await perform(Rules.find(position, puzzle.line[puzzle.at++]), { quiet: true });
  if (token === session) ready();
}

// first try counts for the puzzle rating
function score(won) {
  if (puzzle.rated) return "";
  puzzle.rated = true;
  const old = save.puzzle;
  save.puzzle = rate(old, puzzle.rating, won ? 1 : 0, save.solved < 10 ? 60 : 28);
  save.solved++;
  save.seen = [...save.seen, puzzle.data[0]].slice(-800);
  if (puzzle.tier !== null && save.daily[puzzle.tier] === undefined) {
    save.daily[puzzle.tier] = won;
    if (TIERS.every((_, i) => save.daily[i] !== undefined) && save.lastDone !== today()) {
      const yesterday = new Date(Date.now() - 864e5).toLocaleDateString("sv");
      save.streak = save.lastDone === yesterday ? save.streak + 1 : 1;
      save.lastDone = today();
    }
  }
  persist();
  const delta = save.puzzle - old;
  return `Puzzle Elo ${save.puzzle} (${delta >= 0 ? "+" : ""}${delta})`;
}

function hint() {
  if (busy || !puzzle) return;
  const text = score(false); // using help counts as not solved
  puzzle.failed = true;
  marks.hint = puzzle.line[puzzle.at].slice(0, 2);
  if (text) info(puzzle.title, `Hint used · ${text}`);
}

async function solution() {
  if (busy || !puzzle) return;
  const token = session;
  const text = score(false);
  puzzle.failed = true;
  busy = true;
  buttons();
  while (puzzle.at < puzzle.line.length && token === session) {
    await perform(Rules.find(position, puzzle.line[puzzle.at++]), { quiet: true });
    await wait(0.6);
  }
  if (token === session) finishPuzzle(text, "That was the solution");
}

function finishPuzzle(ratingText, headline) {
  busy = true;
  const next = puzzle.tier === null ? null : TIERS.findIndex((_, i) => save.daily[i] === undefined);
  if (puzzle.tier === null) {
    info(headline, ratingText || `Puzzle Elo ${save.puzzle}`);
    buttons(["Next puzzle", () => startPuzzle(trainingPuzzle()), true]);
  } else if (next >= 0) {
    info(`${headline} · ${marksLine()}`, ratingText);
    buttons(["Next: " + TIERS[next][0], () => startPuzzle(dailyPuzzle(next), next), true]);
  } else {
    info(`Daily complete · ${marksLine()}`, `Streak: ${save.streak} ${save.streak === 1 ? "day" : "days"} · new puzzles tomorrow`);
    buttons(["Training", () => openMode("training"), true]);
  }
}

async function puzzleMove(m) {
  const token = session;
  const ends = mates(Rules.make(position, m)), start = position, verdict = judge(start, m, { rating: save.puzzle, known: Rules.uci(m) === puzzle.line[puzzle.at] });
  busy = true;
  if (Rules.uci(m) !== puzzle.line[puzzle.at] && !ends) {
    const before = position, side_ = player;
    const text = score(false);
    puzzle.failed = true;
    await perform(m, { quiet: true });
    const v = await verdict;
    if (token !== session) return;
    await present(v, start, m, false);
    blip(160, 70, 0.3, "sine", 0.25);
    info("Not the best move", text || "Try again");
    await wait(1.1);
    if (token !== session) return;
    show(before, side_);
    busy = false;
    return;
  }
  puzzle.at = ends ? puzzle.line.length : puzzle.at + 1;
  const done = puzzle.at >= puzzle.line.length;
  const text = done ? score(!puzzle.failed) : "";
  await perform(m);
  if (token !== session) return;
  if (!ends) {
    const v = await verdict;
    if (token !== session) return;
    await present(v, start, m, true);
    if (token !== session) return;
  }
  if (done) return finishPuzzle(text, puzzle.failed ? "Solved" : "Nicely solved!");
  await wait(0.45);
  if (token !== session) return;
  await perform(Rules.find(position, puzzle.line[puzzle.at++]), { quiet: true });
  if (token === session) ready();
}

// ---------------------------------------------------------------- bot games
function newBotGame() {
  const colourSign = bot ? -bot.player : 1;
  bot = { state: Rules.fromFen(Rules.START), player: colourSign, rating: save.game, history: [], plies: 0, over: null };
  resumeBot();
}

function botPanel(line) {
  info(`Bot ${bot.rating} · You ${save.game}`, line);
  if (bot.over) buttons(["New game", newBotGame, true]);
  else buttons(["Resign", () => endBot(-bot.player, "Resigned")]);
}

function resumeBot() {
  ++session;
  busy = true;
  show(bot.state, bot.player);
  botPanel(bot.over || (bot.state.turn === bot.player ? "Your move" : "Bot is thinking …"));
  if (bot.over) return;
  if (bot.state.turn === bot.player) ready();
  else botTurn();
}

function endBot(winner, why) {
  if (bot.over) return;
  const old = save.game;
  const points = winner === 0 ? 0.5 : winner === bot.player ? 1 : 0;
  save.game = rate(old, bot.rating, points, save.games < 10 ? 60 : 24);
  save.games++;
  persist();
  const delta = save.game - old;
  bot.over = `${why} · ${points === 1 ? "You won" : points === 0 ? "You lost" : "Draw"} · Elo ${save.game} (${delta >= 0 ? "+" : ""}${delta})`;
  busy = true;
  botPanel(bot.over);
}

function settle() {
  bot.state = position;
  bot.history.push(Rules.key(position));
  bot.plies++;
  const result = Rules.result(position, bot.history.slice(0, -1));
  if (result) endBot(result.winner, result.why);
  return !result;
}

async function botTurn() {
  const token = session;
  busy = true;
  botPanel("Bot is thinking …");
  const [{ move: m }] = await Promise.all([
    ask({ kind: "move", state: position, rating: bot.rating, history: bot.history }),
    wait(0.5),
  ]);
  if (token !== session || bot.over) return;
  const chosen = Rules.find(position, Rules.uci(m)), then = Rules.make(position, chosen);
  const before = position, verdict = judge(before, chosen, { rating: bot.rating });
  if (mates(then)) await Cutscene.prepare(position, chosen).catch(() => {});
  if (token !== session) return;
  await perform(chosen);
  if (token !== session) return;
  const stood = position;
  // the bot's move is marked as soon as it is judged; the player need not wait for it
  verdict.then((v) => { if (token === session && position === stood && !mates(position)) { lastLoss = v.loss || 0; present(v, before, chosen, false); } });
  if (settle()) {
    botPanel("Your move");
    ready();
  }
}

async function botMove(m) {
  const token = session;
  busy = true;
  const before = position, verdict = judge(before, m, { rating: save.game });
  const { mate } = await perform(m);
  if (token !== session) return;
  if (!mate) {
    const v = await verdict;
    if (token !== session) return;
    lastLoss = v.loss || 0;
    await present(v, before, m, true);
    if (token !== session) return;
  }
  if (settle()) botTurn();
}

// ---------------------------------------------------------------- input
function squareAt(e) {
  const x = e.clientX * (W / innerWidth), y = e.clientY * (H / innerHeight);
  let best = null, distance = Infinity;
  for (let i = 0; i < 64; i++) {
    const c = at(Rules.name(i)), p = project(c.x, c.y);
    const d = Math.hypot(x - p.x, y - p.y) / p.k;
    if (d < distance) { distance = d; best = i; }
  }
  return distance < 0.75 ? best : null;
}

function play_(m) {
  if (mode === "bot") botMove(m);
  else puzzleMove(m);
}

function choosePromotion(list) {
  const box = $("promo");
  box.replaceChildren(...list.map((m) => {
    const b = document.createElement("button");
    b.append(ART[colour(position.turn) + TYPE[m.promo]].top.cloneNode());
    b.firstChild.getContext("2d").drawImage(ART[colour(position.turn) + TYPE[m.promo]].top, 0, 0);
    b.onclick = () => { box.hidden = true; play_(m); };
    return b;
  }));
  box.hidden = false;
}

view.addEventListener("pointerdown", (e) => {
  if (Cutscene.running) return;
  if (effect) { stopMusic(); return void endEffect(); }
  if (busy || !$("promo").hidden || position.turn !== player) return;
  const i = squareAt(e);
  if (i === null) return;
  const legal = Rules.moves(position);
  if (marks.selected) {
    const chosen = legal.filter((m) => Rules.name(m.from) === marks.selected && m.to === i);
    if (chosen.length > 1) return choosePromotion(chosen);
    if (chosen.length) return play_(chosen[0]);
  }
  marks.selected = null;
  marks.targets = [];
  if (position.b[i] * player > 0) {
    marks.selected = Rules.name(i);
    marks.targets = legal.filter((m) => m.from === i).map((m) => Rules.name(m.to));
    blip(600, 900, 0.06, "triangle", 0.12);
  }
});

function openMode(next) {
  mode = next;
  $("promo").hidden = true;
  for (const b of $("tabs").children) b.classList.toggle("on", b.dataset.mode === next);
  if (next === "bot") return bot ? resumeBot() : newBotGame();
  if (next === "training") return startPuzzle(trainingPuzzle());
  newDay();
  const open = TIERS.findIndex((_, i) => save.daily[i] === undefined);
  if (open >= 0) return startPuzzle(dailyPuzzle(open), open);
  startPuzzle(dailyPuzzle(2), 2).then(() => {});
  puzzle.rated = true;
  info(`Daily complete · ${marksLine()}`, `Streak: ${save.streak} · new puzzles tomorrow`);
}
for (const b of $("tabs").children) b.onclick = () => openMode(b.dataset.mode);

$("calm").onclick = (e) => {
  calm = !calm;
  e.target.classList.toggle("on", calm);
};
$("mute").onclick = (e) => {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 1;
  e.target.classList.toggle("on", muted);
};
$("credits").onclick = () => { $("about").hidden = false; };
$("aboutClose").onclick = () => { $("about").hidden = true; };
$("go").onclick = async () => {
  $("go").textContent = "Loading ...";
  await Promise.all([initAudio(), piecesReady]);
  $("start").style.display = "none";
  Cutscene.warm();
  openMode("daily");
};

window.CUTSCENE_RUNS = () => Cutscene.running;
for (const f of Object.values(window.BOARD_FX)) piecesReady.then(() => f.init && f.init());
// board behind the start screen
show(Rules.fromFen(Rules.START), 1);
// for the automated check
window.proto = {
  // shows an effect directly: position, move, verdict
  effect: async (fen, u, verdict) => { const s = Rules.fromFen(fen), m = Rules.find(s, u); ++session; show(s, window.FX_SIDE || s.turn); await perform(m, { quiet: true }); await present(verdict, s, m, true); },
  review: () => marks.review && marks.review.cls,
  state: () => ({ mode, busy, player, turn: position.turn, fen: position.b.join(), title: $("title").textContent, line: $("line").textContent, save }),
  legal: () => Rules.moves(position).map(Rules.uci),
  expected: () => puzzle && puzzle.line[puzzle.at],
  play: (u) => { if (!busy) play_(Rules.find(position, u)); },
  load: (fen, line, rating = 1000) => startPuzzle([fen, line, rating]),
  screen: (sq) => { const c = at(sq), p = project(c.x, c.y); return { x: p.x * innerWidth / W, y: p.y * innerHeight / H }; },
};
