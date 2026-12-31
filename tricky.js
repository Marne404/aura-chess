"use strict";
// Board effect "tricky" (!?): the board is a lenticular print, a ribbed plastic card with a violet other side. Script: ../drehbuch/tricky.md
// Every piece stays solid on its own square the whole time. Only a see-through double of the moved piece comes loose, and it
// lies under all pieces. The threat itself is never read here, so nothing can leak.
// Pictures are painted in the first two frames, after that a shader of its own mixes them lens by lens.
window.BOARD_FX.tricky = (() => {
  const LENSES = 5; // per square; odd, so that a lens and not a groove runs through the middle of a piece
  const FACE = 1.4; // squares covered by the texture of the double
  const VERT = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0,1);}`;
  const FRAG = `precision highp float;varying vec2 v;
uniform sampler2D texA,texP,texC,face,sign;
uniform mat3 inv,home;
uniform float rib,rim,tilt,gloss,sweep,seen,edge,fill,reach,open,shut,hold,far,was,soft,time,aspect,px;
uniform vec2 hero;uniform vec4 marks,badge;uniform vec3 ghost;
const float N=${LENSES}.;
float rnd(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453);}
vec3 over(vec3 c,vec4 f){return c*(1.-f.a)+f.rgb;}
float cell(vec2 b,vec2 c){vec2 q=abs(b-c);return step(max(q.x,q.y),.5);}
float card(vec2 b){vec2 r=abs(b)-4.;return length(max(r,0.))+min(max(r.x,r.y),0.)-.12;} // < 0 on the card
void main(){
  vec3 q=inv*vec3(v,1.);vec2 b=q.xy/q.z;
  float u=(b.x+4.)*N,s=fract(u),mid=(floor(u)+.5)/N-4.,rand=card(b),on=step(max(abs(b.x),abs(b.y)),4.);
  float shine=b.x+b.y*.35-sweep; // the reflection of a window on the plastic
  float near=1.-smoothstep(.5,2.1,length(vec2(mid,b.y)-hero));
  float ribs=on*max(rib*smoothstep(.9,-.5,mid+b.y*.45-seen),rim*fill*1.4*near);
  vec2 bb=b;bb.x-=(s-.5)/N*.2*ribs; // every lens bends the picture a little
  vec3 t=home*vec3(bb,1.);vec2 uv=t.xy/t.z;
  // which side this lens shows: a few lenses at the piece, then a wave from its file to both edges, and back
  float d=abs(mid-hero.x+(b.y-hero.y)*.1);
  float hi=min(open*(1.02+edge+far*.11)-d*.11,1.01+edge);
  hi=max(hi,fill*(1.-smoothstep(reach*.25,reach,length(vec2(mid,b.y)-hero))));
  float lo=shut*(1.02+edge+far*.3)-max(far-d,0.)*.3-hold*max(cell(b,marks.xy),cell(b,marks.zw));
  float k=(1.-smoothstep(hi-edge,hi,s))*smoothstep(lo-edge,lo,s+.0001)*on;
  vec4 men=texture2D(texP,uv);
  vec3 a=mix(texture2D(texA,uv).rgb,texture2D(texC,uv).rgb,was);
  // the other side: violet squares, the double, and on top all pieces as they are
  vec2 w=clamp(sin(3.14159*bb)/(3.14159*px),-1.,1.);
  float odd=.5-.5*w.x*w.y;
  vec3 o=mix(vec3(.765,.733,.969),vec3(.376,.322,.714),odd);
  o=mix(o,mix(vec3(.60,.40,.95),vec3(.50,.26,.86),odd),.85*max(cell(b,marks.xy),cell(b,marks.zw)));
  o=mix(o,mix(vec3(.922,.925,.816),vec3(.451,.584,.322),odd),soft);
  vec4 f=texture2D(face,vec2(bb.x-ghost.x,ghost.y-bb.y)/${FACE.toFixed(2)}+.5);
  float ink=dot(f.rgb,vec3(.3,.59,.11))/max(f.a,.01);
  o=mix(o,mix(vec3(.16,.11,.44),vec3(.95,.93,1.),ink),f.a*ghost.z*(.5+.42*(1.-smoothstep(.5,.66,s))));
  o=over(o,men);
  vec3 c=mix(a,o,k);
  // the plastic: dark groove, one flank in the light, a thin line of light that moves inside every lens
  float n=2.*s-1.,n2=n*n,groove=n2*n2;
  c*=1.-ribs*(.27*groove+.13*n*(1.-groove));
  float at=.5+.36*clamp(tilt*.9+shine*.16,-1.6,1.6);
  c+=(1.-c)*.10*ribs*exp(-pow((s-at)/.13,2.));
  float pane=(1.-smoothstep(.45,.7,abs(shine)))+.7*(1.-smoothstep(.06,.2,abs(shine-1.05)));
  c+=(1.-c)*pane*gloss*on*(1.-.6*groove);
  // frame and thickness of the card
  float body=clamp(.5-rand/px,0.,1.),below=clamp(.5-card(b-vec2(tilt*-.05,.11))/px,0.,1.);
  float lit=.74+.26*clamp((-b.y-b.x*.35)*.3+tilt*b.x*.12,-1.,1.)+.5*pane*step(.01,gloss);
  vec3 frame=vec3(.78,.74,1.)*min(lit,1.15)*mix(.55,1.,smoothstep(-.12,-.095,rand))*mix(1.,1.18,smoothstep(-.03,0.,rand));
  c=mix(c,vec3(.33,.28,.60),rim*below*(1.-body)*(1.-on));
  c=mix(c,frame,rim*body*(1.-on));
  vec2 g=(b-badge.xy)/max(badge.zw,.0001);
  if(badge.w>0.&&max(abs(g.x),abs(g.y))<1.)c=over(c,texture2D(sign,vec2(g.x,-g.y)*.5+.5));
  // same finish as the stage
  c*=1.-.28*smoothstep(.25,.95,length((v-.5)*vec2(aspect,1.)/max(aspect,1.)*1.6));
  c+=(rnd(v*731.+time)-.5)*.045;
  gl_FragColor=vec4(c,1.);
}`;
  const FLOATS = ["rib", "rim", "tilt", "gloss", "sweep", "seen", "edge", "fill", "reach", "open", "shut", "hold", "far", "was", "soft", "time"];
  const TEX = ["texA", "texP", "texC", "face", "sign"]; // plain side with the marked squares, pieces alone, last picture of the stage, the double, the badge
  let own, loc = {}, tex = {};

  // ---------------------------------------------------------------- textures
  function texture() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    return { t, w: 0, h: 0 };
  }
  // the stage keeps unit 0 with its own texture
  function upload(name, canvas) {
    const slot = tex[name], clear = name !== "texA" && name !== "texC", f = clear ? gl.RGBA : gl.RGB;
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, slot.t);
    if (clear) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (slot.w === canvas.width && slot.h === canvas.height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, f, gl.UNSIGNED_BYTE, canvas);
    else gl.texImage2D(gl.TEXTURE_2D, 0, f, f, gl.UNSIGNED_BYTE, canvas);
    if (clear) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    slot.w = canvas.width; slot.h = canvas.height;
    gl.activeTexture(gl.TEXTURE0);
  }

  function init() {
    own = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
      gl.attachShader(own, s);
    }
    gl.bindAttribLocation(own, 0, "p");
    gl.linkProgram(own);
    for (const n of [...FLOATS, ...TEX, "inv", "home", "aspect", "px", "hero", "marks", "badge", "ghost"]) loc[n] = gl.getUniformLocation(own, n);
    const stage = gl.getParameter(gl.TEXTURE_BINDING_2D);
    for (const n of TEX) tex[n] = texture();
    gl.bindTexture(gl.TEXTURE_2D, stage);
    for (const n of TEX) upload(n, n === "face" || n === "sign" ? markArt("tricky") : scene);
    // draw once so that the first real frame does not wait for the compiler
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1);
    shade({ hero: [0, 0], marks: [9, 9, 9, 9], badge: [0, 0, 0, 0], ghost: [0, 0, 0], edge: 0.08 }, pose(0, 0));
    gl.disable(gl.SCISSOR_TEST);
  }

  // ---------------------------------------------------------------- geometry
  // board (x, y, 1) to screen (0..1, y up), for a card turned about its upright axis by `turn` and rolled in the picture
  function pose(turn, roll) {
    const D = 13, cp = Math.cos(HOME.pitch), sp = Math.sin(HOME.pitch), c = Math.cos(roll), s = Math.sin(roll), f = D * UNIT;
    const col = (x, y, z, one) => { // homogeneous column: contribution of one board axis
      const dx = x * c - y * s, dy = x * s + y * c, w = one * D - dy * sp - z * cp;
      return [w * 0.5 + (dx * f) / W, w * 0.5 - ((dy * cp - z * sp) * f) / H, w];
    };
    return [...col(Math.cos(turn), 0, Math.sin(turn), 0), ...col(0, 1, 0, 0), ...col(0, 0, 0, 1)];
  }
  function inverse(m) {
    const [a, b, c, d, e, f, g_, h, i] = m, A = e * i - f * h, B = f * g_ - d * i, C = d * h - e * g_, k = 1 / (a * A + b * B + c * C);
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g_, c * d - a * f, C, b * g_ - a * h, a * e - b * d].map((v) => v * k);
  }
  function shade(v, out) {
    gl.useProgram(own);
    TEX.forEach((n, i) => { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, tex[n].t); gl.uniform1i(loc[n], i + 1); });
    gl.uniformMatrix3fv(loc.inv, false, inverse(out));
    gl.uniformMatrix3fv(loc.home, false, pose(0, 0));
    for (const n of FLOATS) gl.uniform1f(loc[n], v[n] || 0);
    gl.uniform1f(loc.aspect, W / H);
    gl.uniform1f(loc.px, 1 / UNIT);
    gl.uniform2fv(loc.hero, v.hero);
    gl.uniform4fv(loc.marks, v.marks);
    gl.uniform4fv(loc.badge, v.badge);
    gl.uniform3fv(loc.ghost, v.ghost);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(prog);
  }

  // ---------------------------------------------------------------- pictures
  const men = () => pieces.filter((p) => !p.gone && !p.taken).sort((a, b) => a.y - b.y).forEach((p) => drawPiece(p));
  function board(review) { // exactly what the stage shows after the effect, without the badge
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = "#12101a";
    g.fillRect(0, 0, W, H);
    quad(-4.12, -4.12, 8.24, 8.24, "#00000050");
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) quad(f - 4, r - 4, 1.012, 1.012, ["#ebecd0", "#739552"][(f + r) % 2]);
    drawMarkSquares(review);
    men();
  }
  function double(p) { // the moved piece with a light edge
    const n = Math.ceil(UNIT * FACE), c = document.createElement("canvas"), x = c.getContext("2d"), art = ART[p.color + p.type], k = n / FACE, r = 0.504 * k, edge = tinted(art.face, "#fff");
    c.width = c.height = n;
    for (let i = 0; i < 20; i++) x.drawImage(edge, n / 2 - r + Math.cos(i / 20 * 6.283) * k * 0.03, n / 2 - r + Math.sin(i / 20 * 6.283) * k * 0.03, 2 * r, 2 * r);
    x.drawImage(art.face, n / 2 - r, n / 2 - r, 2 * r, 2 * r);
    return c;
  }
  function plate() { // the badge in the size it has on the screen, so that it stays sharp
    const n = Math.ceil(UNIT * 0.62), c = document.createElement("canvas");
    c.width = c.height = n;
    c.getContext("2d").drawImage(markArt("tricky"), 0, 0, n, n);
    return c;
  }

  // ---------------------------------------------------------------- timing
  const ramp = (T, a, b) => clamp((T - a) / (b - a));
  const swing = (t, rate, speed) => (t <= 0 ? 0 : 1 - Math.exp(-rate * t) * Math.cos(speed * t)); // 0 -> 1, overshoots and settles

  function make(data, beats) {
    const when = (type, i = 0) => beats.events.filter((e) => e.type === type)[i].t;
    const step = beats.beat / 4, tTilt = when("tilt"), tFake = when("fake"), tDrop = when("drop"), tClap = when("clap"), tKick = when("kick", 1), tSnap = when("snap"), tBack = tSnap + 0.086;
    const claps = [5, 6, 7, 7.5].map((n) => n * step); // the claps that build up the hit that never comes
    const hero = data.hero, a = at(data.from), b = at(data.to), spot = markSpot(data.to);
    const review = { cls: "tricky", from: data.from, to: data.to, t: now, still: true };
    const gentle = calm, size = [W, H], far = 4 + Math.abs(hero.x) + 0.7;
    // the double leaves to the side with an empty neighbour square, otherwise towards the middle
    const free = (s) => Math.abs(hero.x + s) < 4 && !pieces.some((p) => !p.gone && !p.taken && Math.abs(p.x - hero.x - s) < 0.1 && Math.abs(p.y - hero.y) < 0.1);
    const inward = hero.x > 0 ? -1 : 1, first = free(inward) || !free(-inward) ? inward : -inward, second = Math.abs(hero.x - first) < 4 ? -first : 0;
    const wide = (s) => s * (free(s) ? 0.76 : 0.6);
    let painted = 0;

    function pictures() {
      if (painted > 1) return;
      Object.assign(cam, HOME);
      wobble = 0;
      if (!painted) { upload("texC", scene); board(review); upload("texA", scene); } // the yellow squares of the stage fade into the violet ones
      else {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 1;
        g.clearRect(0, 0, W, H);
        men();
        upload("texP", scene); upload("face", double(hero)); upload("sign", plate());
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      painted++;
    }

    // the badge swings in like a small card and starts larger; the same numbers for the shader and for the stage
    function badge(T) {
      const t = T - tSnap + 0.012, rest = 1 - ramp(t, 0.15, 0.2);
      if (t < 0) return null;
      const grow = 1 + (gentle ? 0.15 : 0.6) * Math.exp(-9 * t) * rest, turn = (gentle ? 0.6 : 1.35) * Math.exp(-15 * t) * Math.cos(34 * t) * rest;
      return { w: grow * Math.cos(turn), h: grow };
    }

    function values(T) {
      const v = { hero: [hero.x, hero.y], marks: [a.x, a.y, b.x, b.y], far, time: T, edge: gentle ? 0.5 : 0.08, soft: gentle ? 0.4 : 0, seen: 99 };
      const leave = ramp(T, tSnap + 0.02, tBack);
      let tilt, roll, out = 0;
      v.rim = ease(T / 0.1) * (1 - leave);
      v.was = 1 - ramp(T, 0, 0.12);
      if (T < tDrop) {
        const p = T - tTilt, still = ramp(T, tFake - 0.034, tFake);
        tilt = -0.45 * ease(T / 0.3) + (gentle ? 0.2 : 0.7) * ease(p / 0.03) * (p < 0.09 ? 1 : decay(p - 0.09, 12));
        claps.forEach((t, i) => { tilt += (gentle ? 0.06 : 0.17) * (i % 2 ? -1 : 1) * ease((T - t) / 0.02) * decay(T - t - 0.02, 16); });
        tilt *= 1 - still;
        roll = -0.8 * ease(T / 0.32) * (1 - still);
        v.sweep = v.seen = lerp(-7, 7.5, ramp(T, 0, 0.4));
        v.gloss = 0.22 * (1 - ramp(T, 0.36, 0.42));
        v.rib = 1 - 0.45 * still;
        // a few lenses at the piece already show the other side; they stay awake during the silence
        v.fill = gentle ? 0.42 * ease(p / 0.25) : 0.5 * ease(p / 0.02) - 0.12 * ease((p - 0.09) / 0.06) + 0.2 * ramp(T, tFake, tDrop);
        v.reach = gentle ? 1.5 : 1.5 + 0.9 * ease(p / 0.02) * (p < 0.09 ? 1 : decay(p - 0.09, 14)) + 0.35 * ramp(T, tFake, tDrop);
        out = first * (0.2 + 0.18 * (p < 0.09 ? 1 : decay(p - 0.09, 12))) * ease(p / 0.03);
      } else {
        const p = T - tDrop, away = 1 - (1 - ramp(T, tSnap, tBack)) ** 3;
        tilt = swing(p + 0.016, 15, 33) * (1 - away);
        roll = swing(p + 0.016, 13, 24) * (1 - away);
        v.open = ramp(p + 0.017, 0, gentle ? 0.3 : 0.092);
        v.shut = ease(ramp(T, tKick, tSnap + 0.05));
        v.hold = 0.6 * (1 - ramp(T, tSnap - 0.02, tSnap + 0.05));
        v.rib = 1 - leave;
        v.fill = 0.7 * (1 - ramp(p, 0, 0.15)); v.reach = 1.85;
        v.sweep = lerp(8, -8, ramp(T, tDrop, tKick)); v.gloss = 0.13;
        const side = ease(ramp(T, tClap - 0.03, tClap + 0.11));
        out = lerp(0.2 * first, wide(first), outBack((p + 0.017) / 0.11)) * (1 - side) + wide(second || first) * side;
        if (!second) out *= 1 - 0.7 * Math.sin(Math.PI * side); // on the edge of the board: only back and forth
        out *= 1 - ease(ramp(T, tKick - 0.02, tKick + 0.09));
      }
      if (gentle) { roll = 0; v.gloss *= 0.5; }
      v.tilt = tilt;
      v.ghost = [hero.x + out, hero.y, clamp(Math.abs(out) * 8)];
      const s = badge(T);
      v.badge = s ? [spot.x, spot.y, spot.r * 1.12 * s.w, spot.r * 1.12 * s.h] : [0, 0, 0, 0];
      return [v, pose((gentle ? 2.5 : 4.5) * tilt * Math.PI / 180, roll * Math.PI / 180)];
    }

    return {
      len: beats.end,
      before(T) {
        if (T >= tBack || W !== size[0] || H !== size[1]) return false; // turned or resized: straight to the final picture
        pictures();
        if (T > 0.1) pictures();
        shade(...values(T));
        return true;
      },
      under() { drawMarkSquares(review); },
      over(T) {
        const s = badge(T) || { w: 1, h: 1 }, p = project(spot.x, spot.y), r = p.k * spot.r * 1.12;
        g.drawImage(markArt("tricky"), p.x - r * s.w, p.y - r * s.h, 2 * r * s.w, 2 * r * s.h);
      },
    };
  }
  return { tracks: ["tricky"], pick: () => "tricky", init, make };
})();
