"use strict";
// Stage: board, pieces, moments and screen effects.
// Scene is drawn on a hidden 2D canvas, then a WebGL pass adds the screen effects.

const view = document.getElementById("view");
const scene = document.createElement("canvas");
const g = scene.getContext("2d");
const gl = view.getContext("webgl", { antialias: false, alpha: false });

// ---------------------------------------------------------------- post shader
const VS = "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0,1);}";
const FS = `precision mediump float;varying vec2 v;uniform sampler2D tex;
uniform float time,aber,blur,flash,invert,glitch,grey,vig,wave,shockR,shockK,aspect;
uniform vec2 shake,focus;
float rnd(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453);}
vec3 tap(vec2 u){
  vec2 d=(u-focus)*aber;
  return vec3(texture2D(tex,u+d).r,texture2D(tex,u).g,texture2D(tex,u-d).b);
}
void main(){
  vec2 u=v+shake;
  float band=floor(u.y*28.+time*9.);
  if(rnd(vec2(band,floor(time*20.)))<glitch*.5) u.x+=(rnd(vec2(band,1.))-.5)*glitch*.14;
  u.x+=sin(u.y*14.+time*9.)*wave; u.y+=sin(u.x*11.+time*7.)*wave*.6;
  vec2 q=(u-focus)*vec2(aspect,1.);
  float dist=length(q);
  float ring=1.-smoothstep(0.,.09,abs(dist-shockR));
  u-=normalize(q+.0001)*ring*shockK;
  vec3 c=vec3(0.);
  for(int i=0;i<6;i++){ c+=tap(u-(u-focus)*blur*float(i)/6.); }
  c/=6.;
  c+=ring*shockK*5.;
  float l=dot(c,vec3(.3,.59,.11));
  c=mix(c,vec3(pow(l,1.25)*1.1),grey);
  c=mix(c,1.-c,invert);
  c*=1.-vig*smoothstep(.25,.95,length((v-.5)*vec2(aspect,1.)/max(aspect,1.)*1.6));
  c+=(rnd(v*731.+time)-.5)*.045;
  c=mix(c,vec3(1.),flash);
  gl_FragColor=vec4(c,1.);
}`;
const prog = gl.createProgram();
for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
  gl.attachShader(prog, s);
}
gl.linkProgram(prog);
gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
const U = {};
for (const n of ["time", "aber", "blur", "flash", "invert", "glitch", "grey", "vig", "wave", "shockR", "shockK", "aspect", "shake", "focus"])
  U[n] = gl.getUniformLocation(prog, n);

// ---------------------------------------------------------------- helpers
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
const outBack = (k) => { k = clamp(k) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };
const decay = (t, rate) => (t < 0 ? 0 : Math.exp(-t * rate));
const R = (a, b) => a + Math.random() * (b - a);

let W = 0, H = 0, UNIT = 60, calm = false;
function resize() {
  const d = Math.min(window.devicePixelRatio || 1, 1.5);
  W = Math.round(innerWidth * d);
  H = Math.round(innerHeight * d);
  view.width = scene.width = W;
  view.height = scene.height = H;
  UNIT = Math.min(W, H * 0.72) / 8.7;
  gl.viewport(0, 0, W, H);
}
addEventListener("resize", resize);
resize();

function glowSprite(rgb) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  const r = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, `rgba(${rgb},1)`);
  r.addColorStop(0.35, `rgba(${rgb},.45)`);
  r.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = r;
  x.fillRect(0, 0, 128, 128);
  return c;
}
const GLOW = {
  white: glowSprite("255,255,255"), cyan: glowSprite("45,255,220"), red: glowSprite("255,35,80"),
  violet: glowSprite("150,80,255"), gold: glowSprite("255,190,60"),
};
function glow(sprite, x, y, r, alpha = 1) {
  if (alpha <= 0.01 || r <= 0) return;
  g.save();
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = clamp(alpha);
  g.drawImage(sprite, x - r, y - r, r * 2, r * 2);
  g.restore();
}

// ---------------------------------------------------------------- camera
const HOME = { x: 0, y: 0, zoom: 1, pitch: 0.06, roll: 0 };
const cam = { ...HOME };
const goal = { ...HOME };
let wobble = 0; // cloth wave of the board
function project(x, y, z = 0) {
  if (wobble) z += Math.sin(x * 1.3 + y * 0.9 - now * 9) * wobble;
  let dx = x - cam.x, dy = y - cam.y;
  const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
  [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
  const D = 13, cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const depth = Math.max(3, D - dy * sp - z * cp);
  const k = (D / depth) * UNIT * cam.zoom;
  return { x: W / 2 + dx * k, y: H * 0.5 + (dy * cp - z * sp) * k, k };
}
// board square (file 0..7, rank 1..8) to board coordinates
let side = 1; // -1 shows the board from black's side
const at = (sq) => ({ x: (sq.charCodeAt(0) - 97 - 3.5) * side, y: (4.5 - Number(sq[1])) * side });
// affine frame so that 100 local units = one square
function frame(x, y, z, spin = 0, size = 1) {
  const p = project(x, y, z);
  const a = project(x + 0.5, y, z), b = project(x - 0.5, y, z);
  const c = project(x, y + 0.5, z), d = project(x, y - 0.5, z);
  g.setTransform((a.x - b.x) / 100, (a.y - b.y) / 100, (c.x - d.x) / 100, (c.y - d.y) / 100, p.x, p.y);
  g.rotate(spin);
  g.scale(size, size);
}

// ---------------------------------------------------------------- pieces (cburnett, see pieces/LIZENZ.txt)
const ART = {};
function tinted(img, colour) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0, 256, 256);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = colour;
  x.fillRect(0, 0, 256, 256);
  return c;
}
const piecesReady = Promise.all(Object.entries(window.PIECE_SVG).map(async ([key, svg]) => {
  const img = new Image(256, 256);
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const face = document.createElement("canvas");
  face.width = face.height = 256;
  face.getContext("2d").drawImage(img, 0, 0, 256, 256);
  // a light edge keeps black pieces visible on dark boards
  const black = key[0] === "b";
  const rim = document.createElement("canvas");
  rim.width = rim.height = 256;
  const r = rim.getContext("2d");
  const silhouette = tinted(img, black ? "#d9d4ea" : "#1c1926");
  for (let i = 0; i < 12; i++) r.drawImage(silhouette, Math.cos(i / 12 * 6.283) * 3.5, Math.sin(i / 12 * 6.283) * 3.5);
  const top = document.createElement("canvas");
  top.width = top.height = 256;
  const t = top.getContext("2d");
  t.drawImage(rim, 0, 0);
  t.drawImage(face, 0, 0);
  ART[key] = { face, top, rim, side: tinted(img, black ? "#0e0c13" : "#8f8ba0"), shadow: tinted(img, "#000") };
}));
const stamp = (canvas) => g.drawImage(canvas, -56, -56, 112, 112);
function drawPiece(p, z = 0, opt = {}) {
  const art = ART[p.color + p.type];
  if (!art) return;
  const { spin = 0, size = 1, alpha = 1 } = opt;
  g.save();
  g.globalAlpha = alpha * 0.28;
  frame(p.x + 0.04, p.y + 0.08, 0, spin, size * 0.9);
  stamp(art.shadow);
  g.globalAlpha = alpha;
  frame(p.x, p.y, z, spin, size * 0.9);
  stamp(art.rim);
  frame(p.x, p.y, z + 0.07, spin, size * 0.9);
  stamp(art.side);
  frame(p.x, p.y, z + 0.14, spin, size * 0.9);
  stamp(art.top);
  g.restore();
}

// ---------------------------------------------------------------- audio
let ac, master, muted = false;
const stings = {}; // id -> { buffer, beats }, short tracks of the board effects
let playing = null; // { node, gain, start }
async function initAudio() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  await ac.resume();
  master = ac.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ac.destination);
  await Promise.all(Object.values(window.BOARD_FX).flatMap((f) => f.tracks).map(async (id) => {
    const src = (kind, file) => (window.EDIT_AUDIO && window.EDIT_AUDIO[id] && window.EDIT_AUDIO[id][kind]) || `audio/${file}`;
    const [sound, beats] = await Promise.all([fetch(src("mp3", id + ".mp3")).then((r) => r.arrayBuffer()), fetch(src("json", id + ".beats.json")).then((r) => r.json())]);
    stings[id] = { buffer: await ac.decodeAudioData(sound), beats };
  }));
}
function stopMusic() {
  if (!playing) return;
  playing.gain.gain.setTargetAtTime(0, ac.currentTime, 0.06);
  playing.node.stop(ac.currentTime + 0.4);
  playing = null;
}
function blip(freq, to, len, type = "sine", vol = 0.3) {
  const o = ac.createOscillator(), a = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(to, ac.currentTime + len);
  a.gain.setValueAtTime(vol, ac.currentTime);
  a.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + len);
  o.connect(a).connect(master);
  o.start();
  o.stop(ac.currentTime + len);
}

// ---------------------------------------------------------------- stage state
let pieces = [], fx = [], parts = [], queue = [], now = 0;
let effect = null; // running board effect, see boardEffect()
const marks = { selected: null, targets: [], last: [], hint: null, check: null, review: null };
const later = (sec, fn) => queue.push({ t: now + sec, fn });
const pieceOn = (sq) => pieces.find((p) => p.sq === sq && !p.gone && !p.taken);
const sprite = (color, type, sq) => ({ color, type, sq, ...at(sq) });

function clearStage() {
  queue = [];
  fx = [];
  parts = [];
  effect = null;
  Object.assign(marks, { selected: null, targets: [], last: [], hint: null, check: null, review: null });
  Object.assign(goal, HOME);
  Object.assign(cam, HOME);
  stopMusic();
}

function move(p, to, sec, done) {
  const from = { x: p.x, y: p.y };
  p.sq = to;
  p.anim = { from, to: at(to), t: now, sec, done };
}

// ---------------------------------------------------------------- moments
function burst(x, y, z, n, sprite, speed = 5, life = 0.9) {
  for (let i = 0; i < n; i++) {
    const a = R(0, 6.28), v = R(0.3, 1) * speed;
    parts.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: R(0, speed * 0.7), t: now, life: R(0.4, 1) * life, s: R(0.08, 0.3), sprite });
  }
}
const kick = (power) => fx.push({ type: "kick", t: now, power });
const say = (text, colour, life = 1.4) => {
  fx = fx.filter((f) => f.type !== "stamp");
  fx.push({ type: "stamp", t: now, text, colour, life });
};

// zoom that still shows this many squares side by side
const fit = (squares, most) => Math.min(most, W / (UNIT * squares));

// Short effects on the board (brilliant, tricky). window.BOARD_FX[id] = {
//   tracks: ["name", ...] files audio/<name>.mp3 and .beats.json, pick(data) -> name of the track or null (then only the badge),
//   init() optional: textures and shaders, called once before the first game,
//   make(data, beats) -> { len, hides: [pieces the effect draws itself],
//     before(T) replaces the normal frame and returns true, or returns false,
//     under(T) after the squares and before the pieces, over(T) after the pieces and the badge, post(T, post) changes the post values,
//     after(T) after the picture has been drawn to the screen (WebGL) } }
// T = seconds of its own track. data = verdict of review.js + { before, after, move, from, to, hero }.
function boardEffect(id, data) {
  const def = window.BOARD_FX[id], sting = def && stings[def.pick(data)];
  if (!sting) return Promise.resolve();
  for (const p of pieces) if (p.anim) { const { to, done } = p.anim; Object.assign(p, to, { z: 0, anim: null }); done && done(); } // a castling rook may still be on its way
  fx = fx.filter((f) => f.type !== "kick"); // the jolt of the landing would shake the first frames
  stopMusic();
  const node = ac.createBufferSource(), gain = ac.createGain(), start = ac.currentTime + 0.03;
  node.buffer = sting.buffer;
  node.connect(gain).connect(master);
  node.start(start);
  playing = { node, gain, start };
  return new Promise((resolve) => { effect = { ...def.make(data, sting.beats), start, from: now, T: 0, resolve }; });
}
function endEffect() {
  if (!effect) return;
  const { resolve } = effect;
  effect = null;
  Object.assign(goal, HOME);
  resolve();
}

// ---------------------------------------------------------------- drawing
function quad(x, y, w, h, fill) {
  const p = [project(x, y), project(x + w, y), project(x + w, y + h), project(x, y + h)];
  g.beginPath();
  p.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}
function lightSquare(sq, colour, sprite, alpha) {
  const c = typeof sq === "string" ? at(sq) : sq, p = project(c.x, c.y);
  g.save();
  g.globalAlpha = clamp(alpha);
  quad(c.x - 0.5, c.y - 0.5, 1, 1, colour);
  g.restore();
  glow(sprite, p.x, p.y, p.k * 1.15, alpha * 0.75);
}

// ---------------------------------------------------------------- frame
let post;
function render(t) {
  const dt = Math.min(0.05, t / 1000 - now);
  now = t / 1000;
  requestAnimationFrame(render);
  if (window.CUTSCENE_RUNS && window.CUTSCENE_RUNS()) return; // the edit covers the board and needs the whole GPU
  queue = queue.filter((q) => (q.t > now ? true : (q.fn(), false)));

  const k = 1 - Math.exp(-dt * 7);
  for (const key in cam) cam[key] = lerp(cam[key], goal[key], k);

  post = { aber: 0, blur: 0, flash: 0, invert: 0, glitch: 0, grey: 0, vig: 0.28, wave: 0, shockR: 9, shockK: 0, shake: [0, 0], focus: [0.5, 0.53] };
  let shake = 0, punch = 0;
  wobble = 0;

  // board effect: runs on the clock of its own sting, on the frame clock if the sound is stuck
  if (effect && window.FX_TIME !== undefined) { effect.T = window.FX_TIME; if (effect.T >= effect.len) endEffect(); } // stills and films
  else if (effect) {
    const heard = ac.currentTime - effect.start - (ac.outputLatency || ac.baseLatency || 0), T = effect.T + dt;
    effect.T = Math.abs(heard - T) < 0.05 ? T + (heard - T) * 0.1 : ac.state === "running" && heard > effect.T - 0.2 ? heard : T;
    if (effect.T >= effect.len) endEffect();
  }
  const E = effect, T = E ? Math.max(0, E.T) : 0;
  if (E && E.before && E.before(T)) return;
  if (E && E.post) E.post(T, post);

  for (const f of fx) if (f.type === "kick") {
    const p = decay(now - f.t, 11) * f.power;
    shake += p * 0.015;
    post.aber += p * 0.03;
    punch += p * 0.04;
  }

  // ---- background
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.fillStyle = "#12101a";
  g.fillRect(0, 0, W, H);
  // ---- board
  const zoom = cam.zoom;
  cam.zoom *= 1 + punch;
  const colours = ["#ebecd0", "#739552"];
  quad(-4.12, -4.12, 8.24, 8.24, "#00000050");
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    quad(f - 4, r - 4, 1.012, 1.012, colours[(f + r) % 2]);
  }

  // markers for the player
  {
    if (marks.review) drawMarkSquares(marks.review);
    else for (const sq of marks.last) { const c = at(sq); g.globalAlpha = 0.5; quad(c.x - 0.5, c.y - 0.5, 1, 1, "#f6f669"); g.globalAlpha = 1; }
    if (marks.check) lightSquare(marks.check, "#ff2d50", GLOW.red, 0.7);
    if (marks.selected) lightSquare(marks.selected, "#2dffdc", GLOW.cyan, 0.65);
    if (marks.hint) lightSquare(marks.hint, "#c084fc", GLOW.violet, 0.55 + 0.3 * Math.sin(now * 6));
    for (const sq of marks.targets) {
      const c = at(sq), p = project(c.x, c.y);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.beginPath();
      if (pieceOn(sq)) {
        g.arc(p.x, p.y, p.k * 0.45, 0, 6.283);
        g.lineWidth = p.k * 0.09;
        g.strokeStyle = "#00000059";
        g.stroke();
      } else {
        g.arc(p.x, p.y, p.k * 0.15, 0, 6.283);
        g.fillStyle = "#00000059";
        g.fill();
      }
    }
  }

  if (E && E.under) { g.save(); E.under(T); g.restore(); }

  // ---- pieces
  for (const p of pieces) {
    if (p.anim) {
      const a = p.anim, kk = clamp((now - a.t) / a.sec), e = ease(kk);
      p.x = lerp(a.from.x, a.to.x, e);
      p.y = lerp(a.from.y, a.to.y, e);
      p.z = Math.sin(kk * Math.PI) * 0.7;
      if (kk >= 1) { p.anim = null; p.z = 0; fx.push({ type: "kick", t: now, power: 0.45 }); a.done && a.done(); }
    }
  }
  const order = [...pieces].filter((p) => !p.gone && !(E && E.hides && E.hides.includes(p))).sort((a, b) => a.y - b.y);
  for (const p of order) {
    if (!p.taken) drawPiece(p, p.z || 0);
    else {
      const k = (now - p.taken) / 0.16; // a captured piece just goes
      if (k >= 1) p.gone = true;
      else drawPiece(p, 0, { alpha: 1 - k, size: 1 - k * 0.25 });
    }
  }

  if (marks.review) drawMarkBadge(marks.review);
  if (E && E.over) { g.save(); E.over(T); g.restore(); }
  fx = fx.filter((f) => !f.life || now - f.t < f.life);

  // ---- particles
  parts = parts.filter((p) => now - p.t < p.life);
  for (const p of parts) {
    const age = now - p.t;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vz -= 9 * dt;
    if (p.z < 0) { p.z = 0; p.vz *= -0.35; p.vx *= 0.7; p.vy *= 0.7; }
    const fade = clamp((p.life - age) / (p.life * 0.4));
    const q = project(p.x, p.y, p.z);
    glow(p.sprite, q.x, q.y, q.k * p.s, fade);
  }
  cam.zoom = zoom;

  // ---- flat overlays
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (const f of fx) if (f.type === "stamp" && now - f.t < f.life) {
    const age = now - f.t;
    g.font = "italic 900 100px system-ui,sans-serif";
    const size = Math.min(W * 0.125, H * 0.085, (W * 86) / g.measureText(f.text).width);
    g.save();
    g.globalAlpha = clamp((f.life - age) / 0.25);
    g.translate(W / 2 + (age < 0.3 ? R(-8, 8) : 0), H * (W < H ? 0.2 : 0.15));
    g.rotate(-0.07);
    const sc = lerp(2.8, 1, ease(age / 0.14));
    g.scale(sc, sc);
    g.font = `italic 900 ${size}px system-ui,sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.fillStyle = f.colour;
    g.fillText(f.text, size * 0.08, size * 0.09);
    g.strokeStyle = "#0b0712";
    g.lineWidth = size * 0.2;
    g.strokeText(f.text, 0, 0);
    g.fillStyle = "#fff";
    g.fillText(f.text, 0, 0);
    g.restore();
  }
  document.body.classList.toggle("shout", fx.some((f) => f.type === "stamp" && now - f.t < f.life));
  post.shockK *= clamp((post.shockR - 0.08) / 0.2);

  // ---- post
  const strength = calm ? 0.35 : 1;
  post.shake = [R(-shake, shake) * strength, R(-shake, shake) * strength];
  if (calm) { post.glitch = 0; post.aber *= 0.4; post.flash = Math.min(post.flash, 0.2); }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, scene);
  for (const key in post) {
    if (key === "shake" || key === "focus") gl.uniform2f(U[key], post[key][0], post[key][1]);
    else gl.uniform1f(U[key], post[key]);
  }
  gl.uniform1f(U.time, now % 100);
  gl.uniform1f(U.aspect, W / H);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (E && E.after) E.after(T);
}

requestAnimationFrame(render);
