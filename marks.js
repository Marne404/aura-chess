"use strict";
// Move marks like in a game review: tinted squares and a round badge on the corner of the target square.
// Colours and geometry: recherche/zugklassen.md. All signs are drawn here.
const MARK = {
  brilliant: { colour: "#26c2a3", name: "Brilliant" }, great: { colour: "#749bbf", name: "Great" },
  tricky: { colour: "#7a66f4", name: "Tricky" }, book: { colour: "#d5a47d", name: "Book" },
  best: { colour: "#81b64c", name: "Best" }, excellent: { colour: "#81b64c", name: "Excellent" },
  good: { colour: "#95b776", name: "Good" }, inaccuracy: { colour: "#f7c631", name: "Inaccuracy" },
  mistake: { colour: "#ffa459", name: "Mistake" }, miss: { colour: "#ff7769", name: "Miss" },
  blunder: { colour: "#fa412d", name: "Blunder" }, forced: { colour: "#81b64c", name: "Forced" },
};
const SIGN = (() => {
  // unit: the badge has radius 50, origin in its middle
  const bang = (c, x) => { c.beginPath(); c.moveTo(x - 7.5, -29); c.quadraticCurveTo(x, -33, x + 7.5, -29); c.lineTo(x + 4.6, 9); c.quadraticCurveTo(x, 12, x - 4.6, 9); c.closePath(); c.fill(); c.beginPath(); c.arc(x, 22.5, 7, 0, 7); c.fill(); };
  const ask = (c, x) => { c.lineWidth = 11; c.lineCap = "butt"; c.beginPath(); c.arc(x, -15, 12.5, Math.PI * 1.02, Math.PI * 0.32); c.quadraticCurveTo(x, 0, x, 10); c.stroke(); c.beginPath(); c.arc(x, 22.5, 7, 0, 7); c.fill(); };
  const line = (c, w, pts) => { c.lineWidth = w; c.lineCap = c.lineJoin = "round"; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  return {
    brilliant: (c) => { bang(c, -11.5); bang(c, 11.5); }, great: (c) => bang(c, 0),
    tricky: (c) => { bang(c, -17); ask(c, 10); }, inaccuracy: (c) => { ask(c, -10); bang(c, 17); },
    mistake: (c) => ask(c, 0), blunder: (c) => { ask(c, -17); ask(c, 16); },
    miss: (c) => { line(c, 12, [[-16, -16], [16, 16]]); line(c, 12, [[16, -16], [-16, 16]]); },
    good: (c) => line(c, 12, [[-20, 2], [-6, 16], [21, -14]]),
    forced: (c) => { line(c, 11, [[-21, 0], [14, 0]]); line(c, 11, [[4, -15], [20, 0], [4, 15]]); },
    best: (c) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 13.5 : 31; c.lineTo(Math.cos(a) * r, Math.sin(a) * r + 2); } c.closePath(); c.lineJoin = "round"; c.lineWidth = 4; c.fill(); c.stroke(); },
    excellent: (c) => { // thumb up
      c.beginPath(); c.roundRect(-27, -5, 12, 29, 3); c.fill();
      c.beginPath(); c.moveTo(-11, 22); c.lineTo(-11, -4); c.lineTo(1, -27); c.quadraticCurveTo(10, -29, 9, -18); c.lineTo(7, -8); c.lineTo(21, -8); c.quadraticCurveTo(28, -7, 26, 1); c.lineTo(21, 18); c.quadraticCurveTo(19, 24, 12, 24); c.lineTo(-3, 24); c.closePath(); c.fill();
    },
    book: (c) => { // open book
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 2.5, -14); c.quadraticCurveTo(s * 14, -23, s * 28, -18); c.lineTo(s * 28, 15); c.quadraticCurveTo(s * 14, 10, s * 2.5, 20); c.closePath(); c.fill(); }
    },
  };
})();
const MARK_ART = {};
function markArt(cls) {
  if (MARK_ART[cls]) return MARK_ART[cls];
  const n = 160, c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = c.height = n;
  x.translate(n / 2, n / 2);
  x.scale(n / 112, n / 112);
  x.fillStyle = "rgba(0,0,0,.35)";
  x.beginPath(); x.arc(0, 3, 50, 0, 7); x.fill();
  x.fillStyle = MARK[cls].colour;
  x.beginPath(); x.arc(0, 0, 50, 0, 7); x.fill();
  x.fillStyle = x.strokeStyle = "#fff";
  x.save(); x.scale(1.06, 1.06); SIGN[cls](x); x.restore();
  return (MARK_ART[cls] = c);
}
// where the badge sits: on the corner of the square, moved inwards at the edge of the board
function markSpot(sq) {
  const c = at(sq), r = innerWidth < 600 ? 0.23 : 0.2;
  return { x: Math.min(c.x + 0.45, 4 - r), y: Math.max(c.y - 0.45, -4 + r), r };
}
// review = { cls, from, to, t, still }; still = no fade in (an effect already ended in this badge)
function drawMarkSquares(v) {
  const k = v.still ? 1 : clamp((now - v.t) / 0.15);
  g.save();
  g.globalAlpha = 0.5 * k;
  for (const sq of [v.from, v.to]) { const c = at(sq); quad(c.x - 0.5, c.y - 0.5, 1, 1, MARK[v.cls].colour); }
  g.restore();
}
function drawMarkBadge(v) {
  const age = now - v.t, k = v.still ? 1 : clamp(age / 0.18), s = markSpot(v.to), p = project(s.x, s.y), r = p.k * s.r * (112 / 100) * (v.still ? 1 : lerp(0.7, 1, ease(k)));
  g.save();
  g.globalAlpha = k;
  g.drawImage(markArt(v.cls), p.x - r, p.y - r, r * 2, r * 2);
  g.restore();
}
