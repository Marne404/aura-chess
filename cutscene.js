"use strict";
// Plays a mate edit over the board. The picture follows the audio clock, never the frame counter.
const Cutscene = (() => {
  const music = {}; // id -> promise of { buffer, beats, onset }
  let loaded = "", run = null, ratio = 0, broken = false;
  const src = (id, kind) => (window.EDIT_AUDIO && window.EDIT_AUDIO[id] && window.EDIT_AUDIO[id][kind]) || `audio/${id}.${kind === "mp3" ? "mp3" : "beats.json"}`;
  const has = (id) => !broken && window.Edits && window.Edits.list[id];
  const choose = (id) => (has(id) ? id : has("standard") ? "standard" : null);

  function track(id) {
    return music[id] ||= (async () => {
      const [sound, beats] = await Promise.all([fetch(src(id, "mp3")).then((r) => r.arrayBuffer()), fetch(src(id, "json")).then((r) => r.json())]);
      const buffer = await ac.decodeAudioData(sound), d = buffer.getChannelData(0);
      // every track starts with a hit at 0; decoders that keep the mp3 lead-in shift it, this measures by how much
      let i = 0;
      while (i < d.length && Math.abs(d[i]) < 0.02) i++;
      const onset = i / buffer.sampleRate;
      return { buffer, beats, onset: onset < 0.12 ? onset : 0 };
    })().catch((e) => { delete music[id]; throw e; });
  }

  function size() {
    const most = Math.min(window.devicePixelRatio || 1, 1.5);
    ratio = Math.min(ratio || most, most);
    window.Edits.resize(innerWidth, innerHeight, ratio);
  }
  const keyOf = (id, before, m) => [id, calm, player, Rules.key(before), Rules.uci(m)].join("|");

  // builds the scene ahead of time, so that the edit starts on the move and not a second later
  async function prepare(before, m) {
    const pos = Mates.describe(before, m, player > 0 ? "w" : "b"), id = choose(pos.edit);
    if (!id) return null;
    const song = await track(id);
    if (run) return null;
    const key = keyOf(id, before, m);
    if (loaded !== key) {
      try {
        window.Edits.init();
        size();
        await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
        if (run) return null;
        window.Edits.load(id, pos, song.beats, { calm });
        loaded = key;
      } catch (e) { broken = true; console.error(e); return null; }
    }
    return { id, song };
  }

  // resolves when the board is visible again; false = no edit could be shown
  async function play(before, m) {
    const ready = await prepare(before, m).catch(() => null);
    if (!ready) return false;
    stopMusic();
    const { song } = ready, canvas = window.Edits.canvas;
    canvas.id = "edit";
    if (!canvas.isConnected) document.body.append(canvas);
    return new Promise((resolve) => {
      const r = run = { song, resolve, canvas, t: 0, seen: -1, still: 0, last: performance.now(), slow: 0, frames: 0, closing: 0, ...sound(song, 0) };
      window.Edits.frame(0);
      canvas.classList.add("on");
      document.body.classList.add("cut");
      canvas.onpointerdown = skip;
      const tick = (now) => {
        if (run !== r) return;
        const dt = Math.min(0.1, (now - r.last) / 1000);
        r.last = now;
        // the audio clock moves in steps and can stall (call, locked screen): glide towards it, carry on without it
        const clock = ac.currentTime, late = ac.outputLatency || ac.baseLatency || 0, heard = clock - r.start - late;
        r.still = clock === r.seen ? r.still + dt : 0;
        r.seen = clock;
        r.t += dt;
        if (r.still < 0.3) r.t = Math.abs(heard - r.t) > 0.05 ? heard : r.t + (heard - r.t) * 0.1;
        else if (ac.state !== "running") ac.resume();
        if (r.t >= song.beats.end + (TAIL[song.beats.name] || 1.9) && !r.closing) close();
        window.Edits.frame(Math.max(0, r.t));
        adapt(r, dt);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
  function sound(song, offset) {
    const node = ac.createBufferSource(), gain = ac.createGain(), at = ac.currentTime + 0.04;
    node.buffer = song.buffer;
    node.connect(gain).connect(master);
    node.start(at, offset + song.onset);
    return { node, gain, start: at - offset };
  }
  // weak devices get fewer pixels instead of fewer frames
  function adapt(r, dt) {
    if (++r.frames < 12) return;
    r.slow = r.slow * 0.93 + (dt > 0.024 ? 0.07 : 0);
    if (r.slow > 0.5 && ratio > 0.6) { ratio *= 0.8; r.slow = 0; size(); }
  }
  const hush = (r, sec) => { r.gain.gain.setTargetAtTime(0, ac.currentTime, sec / 3); r.node.stop(ac.currentTime + sec * 2); };

  const TAIL = { fools: 1.5, backrank: 0.8 }; // seconds shown after the last hit, for edits whose picture is over earlier

  // first tap: to the drop, later taps: to the end
  function skip() {
    const r = run;
    if (!r || r.closing) return;
    const drop = r.song.beats.drop;
    if (r.t < drop - 0.1) {
      hush(r, 0.03);
      Object.assign(r, sound(r.song, drop - 0.06), { t: drop - 0.1 });
    } else if (r.t > drop + 0.5) close();
  }
  function close() {
    const r = run;
    r.closing = 1;
    hush(r, 0.45);
    r.canvas.classList.remove("on");
    setTimeout(() => {
      if (run !== r) return;
      run = null;
      loaded = "";
      document.body.classList.remove("cut");
      r.resolve(true);
    }, 380);
  }
  function abort() { if (run) { const r = run; hush(r, 0.1); run = null; loaded = ""; r.canvas.classList.remove("on"); document.body.classList.remove("cut"); r.resolve(false); } }

  // called when a player may move: if a mate is on the board, get its edit ready
  let look = 0;
  function expect(state, ms = 450) {
    clearTimeout(look);
    look = setTimeout(() => {
      if (run || !ac) return;
      const m = Rules.moves(state).find((x) => { const a = Rules.make(state, x); return Rules.inCheck(a) && !Rules.moves(a).length; });
      if (m) prepare(state, m).catch(() => {});
    }, ms);
  }
  addEventListener("resize", () => { if (loaded || run) size(); });
  return { play, prepare, expect, skip, abort, warm: () => has("standard") && track("standard").catch(() => {}), get running() { return !!run; }, get time() { return run ? run.t : -1; } };
})();
