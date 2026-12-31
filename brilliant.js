"use strict";
// Board effect "!!" (script: drehbuch/brilliant.md). The shadow of the capturing piece swallows the offered piece,
// on the drop the piece turns out to be a cut gemstone, tears the shadow and throws its light along its own lines.
// Every picture is a function of T only; all textures are made in init().
window.BOARD_FX.brilliant = (() => {
  const TAU = Math.PI * 2, N = 256;
  const MINT = "#26c2a3", SHADE = "#03110e";
  const TONE = { // depth, middle, bright
    w: [[0.045, 0.36, 0.31], [0.37, 0.85, 0.75], [0.8, 0.97, 0.92]],
    b: [[0.012, 0.10, 0.09], [0.10, 0.55, 0.46], [0.5, 0.93, 0.83]],
  };
  const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const canvas = (w, h = w) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const inCubic = (k) => { k = clamp(k); return k * k * k; };
  const outCubic = (k) => 1 - (1 - clamp(k)) ** 3;
  const span = (T, a, b) => clamp((T - a) / (b - a));

  // ================================================================ the stone
  // A stone is the lower envelope of planes, like a real cut: the plane that is lowest at a point is the facet you see.
  // plane = { a: direction, o: distance from the centre where height is h, s: slope, h, tilt: for the light, ring: 0 middle .. 1 rim }
  const CUT = {
    Q: { c: [0.5, 0.6], edge: [2, 0.011], front() { // round brilliant: table, 8 stars, 8 kites, 16 rim facets
      const p = [{ a: 0, o: 0, s: 0, h: 0.12, tilt: 0, ring: 0 }];
      for (let i = 0; i < 8; i++) {
        p.push({ a: i * TAU / 8 + TAU / 16, o: 0.125, s: 0.25, h: 0.12, tilt: 0.36, ring: 0.25 });
        p.push({ a: i * TAU / 8, o: 0.1355, s: 0.33, h: 0.12, tilt: 0.56, ring: 0.45 });
      }
      for (let i = 0; i < 16; i++) p.push({ a: (i + 0.5) * TAU / 16, o: 0.19, s: 0.5, h: 0.12, tilt: 0.72, ring: 0.7 });
      return p;
    }, back() {
      const p = [];
      for (let i = 0; i < 8; i++) p.push({ a: i * TAU / 8 + TAU / 16, o: 0, s: 0.4, h: 0.2, tilt: 0.62 });
      for (let i = 0; i < 16; i++) p.push({ a: (i + 0.5) * TAU / 16, o: 0.17, s: 0.75, h: 0.135, tilt: 0.8 });
      return p;
    } },
    R: { c: [0.5, 0.55], edge: [2, 0.011], bevel: 3.6, front: () => steps([0.065, 0.12], 0.048, 0.028), back: () => steps([0.02, 0.06], 0.07, 0.02, 0.35) },
    B: { c: [0.5, 0.52], edge: [3, 0.012], bevel: 3.6, front() { // lozenge with long facets
      const p = [{ a: 0, o: 0, s: 0, h: 0.12, tilt: 0, ring: 0 }];
      for (const m of [0, Math.PI]) for (const s of [-1, 1]) {
        const up = (m > 1) === (s > 0) ? 0.1 : 0;
        p.push({ a: m + s * 0.5, o: 0.062, s: 0.3, h: 0.12, tilt: 0.42, ring: 0.3, r: 0.75 + up });
        p.push({ a: m + s * 0.5, o: 0.125, s: 0.62, h: 0.101, tilt: 0.66, ring: 0.55, r: 0.05 + up });
        p.push({ a: m + s * 0.5, o: 0.185, s: 0.9, h: 0.064, tilt: 0.74, ring: 0.75, r: 0.6 + up });
      }
      return p;
    }, back() {
      const p = [];
      for (const m of [0, Math.PI]) for (const s of [-1, 1]) for (const [a, o, t] of [[0.45, 0, 0.55], [0.8, 0.1, 0.75], [0.15, 0.07, 0.75]]) p.push({ a: m + s * a, o, s: t, h: 0.2 - o * 0.45, tilt: t + 0.05 });
      return p;
    } },
    N: { c: [0.5, 0.54], edge: [3, 0.014], front: () => null, back: () => null },
  };
  function steps([w, h], gap, clip, from = 0) { // emerald cut: rectangles with clipped corners inside each other
    const p = from ? [] : [{ a: 0, o: 0, s: 0, h: 0.12, tilt: 0, ring: 0 }];
    let top = 0.12;
    [0.25, 0.42, 0.7].forEach((s, j) => {
      const W2 = w + gap * j, H2 = h + gap * j, tilt = [0.34, 0.56, 0.76][j] + from * 0.3, ring = 0.25 + j * 0.25;
      for (let q = 0; q < 4; q++) {
        p.push({ a: q * TAU / 4, o: q % 2 ? H2 : W2, s, h: top, tilt, ring, r: [0.9, 0.1, 0.75][j] - (q % 2) * 0.1 });
        p.push({ a: q * TAU / 4 + TAU / 8, o: (W2 + H2) / Math.SQRT2 - clip, s, h: top, tilt, ring, r: [0.55, 0.45, 0.35][j] });
      }
      top -= s * gap;
    });
    return p;
  }
  // knight: irregular triangles over a dome
  function triangles(seed, count) {
    const pt = (i, j) => { const x = (i + (j % 2) * 0.5 - 0.25 + (hash(seed + i * 7 + j * 31) - 0.5) * 0.62) / count, y = (j + (hash(seed + i * 13 + j * 57 + 3) - 0.5) * 0.62) / count, r = Math.hypot(x - 0.5, y - 0.54); return [x, y, 0.135 - r * r * 0.55 + (hash(seed + i * 3 + j * 17) - 0.5) * 0.035]; };
    const out = [];
    for (let j = -1; j <= count; j++) for (let i = -1; i <= count; i++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i, j + 1), d = pt(i + 1, j + 1);
      for (const t of j % 2 ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]]) {
        const [p, q, r] = t, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
        const det = ux * vy - uy * vx, gx = (uz * vy - uy * vz) / det, gy = (ux * vz - uz * vx) / det;
        out.push({ t, gx, gy, det });
      }
    }
    return out;
  }

  // angular outline of a piece: closed gaps, then straight edges
  function outline(art, wide, eps) {
    const n = 128, c = canvas(n), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(art, 0, 0, n, n);
    const src = x.getImageData(0, 0, n, n).data;
    let m = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) m[i] = src[i * 4 + 3] > 110 ? 1 : 0;
    const grow = (from, r, v) => { const to = from.slice(); for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) if (from[yy * n + xx] === v) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r + 1 && xx + a >= 0 && xx + a < n && yy + b >= 0 && yy + b < n) to[(yy + b) * n + xx + a] = v; return to; };
    m = grow(grow(m, wide, 1), wide - 1, 0);
    // walk around the largest shape (first filled cell from the top left belongs to it in all pieces, holes are ignored)
    const on = (a, b) => a >= 0 && b >= 0 && a < n && b < n && m[b * n + a] === 1;
    let sx = 0, sy = 0;
    outer: for (sy = n - 1; sy >= 0; sy--) for (sx = 0; sx < n; sx++) if (on(sx, sy)) break outer;
    const D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], path = [];
    let px = sx, py = sy, dir = 0;
    for (let guard = 0; guard < 4000; guard++) {
      path.push([(px + 0.5) / n, (py + 0.5) / n]);
      let k = 0;
      for (; k < 8; k++) { const d = (dir + 5 + k) % 8; if (on(px + D[d][0], py + D[d][1])) { px += D[d][0]; py += D[d][1]; dir = d; break; } }
      if (k === 8 || (px === sx && py === sy)) break;
    }
    const cut = (pts, eps) => { // Douglas-Peucker
      if (pts.length < 3) return pts;
      const [a, b] = [pts[0], pts.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
      let far = 0, at_ = 0;
      pts.forEach((p, i) => { const d = Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L; if (d > far) { far = d; at_ = i; } });
      return far < eps ? [a, b] : [...cut(pts.slice(0, at_ + 1), eps).slice(0, -1), ...cut(pts.slice(at_), eps)];
    };
    const half = path.length >> 1;
    return [...cut(path.slice(0, half + 1), eps).slice(0, -1), ...cut([...path.slice(half), path[0]], eps).slice(0, -1)];
  }

  const byte = (v) => Math.round(clamp(v * 0.5 + 0.5) * 255);
  // the cut of a piece type without its outline: per texel the lowest plane, the distance to the next one and its light values
  function pattern(type) {
    const { c: [cx, cy], front, back } = CUT[type], n = N * N, out = { h: new Float32Array(n), id: new Uint8Array(n), e: new Float32Array(n), B: new Uint8Array(n * 4), list: [] };
    const planes = front();
    if (planes) {
      const lowest = (list, each) => {
        const m = list.length, gx = Float32Array.from(list, (p) => -Math.cos(p.a) * p.s / N), gy = Float32Array.from(list, (p) => -Math.sin(p.a) * p.s / N), h0 = Float32Array.from(list, (p) => p.h + p.s * p.o);
        for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o++) {
          const X = i + 0.5 - cx * N, Y = j + 0.5 - cy * N; let a = 9, b = 9, ka = 0, kb = 0;
          for (let k = 0; k < m; k++) { const h = h0[k] + gx[k] * X + gy[k] * Y; if (h < a) { b = a; kb = ka; a = h; ka = k; } else if (h < b) { b = h; kb = k; } }
          each(o, ka, a, b, Math.hypot(gx[ka] - gx[kb], gy[ka] - gy[kb]));
        }
      };
      lowest(planes, (o, k, a, b, slope) => { out.h[o] = a; out.id[o] = k; out.e[o] = slope > 1e-5 ? (b - a) / slope : 99; });
      out.list = planes.map((p, k) => ({ nx: Math.cos(p.a) * p.tilt, ny: Math.sin(p.a) * p.tilt, gx: -Math.cos(p.a) * p.s, gy: -Math.sin(p.a) * p.s, ring: p.ring, rnd: p.r ?? hash(k + 1) }));
      const pav = back(), px = pav.map((p) => byte(Math.cos(p.a) * p.tilt)), py = pav.map((p) => byte(-Math.sin(p.a) * p.tilt));
      lowest(pav, (o, k) => { out.B[o * 4] = px[k]; out.B[o * 4 + 1] = py[k]; });
    } else {
      const fill = (list, each) => list.forEach((f, k) => {
        const T = f.t, xs = T.map((p) => p[0] * N), ys = T.map((p) => p[1] * N), sg = Math.sign(f.det), E = [0, 1, 2].map((q) => { const w = (q + 1) % 3, dx = xs[w] - xs[q], dy = ys[w] - ys[q], L = Math.hypot(dx, dy) * sg; return [xs[q], ys[q], dx / L, dy / L]; });
        for (let j = Math.max(0, Math.floor(Math.min(...ys))); j < Math.min(N, Math.ceil(Math.max(...ys)) + 1); j++) for (let i = Math.max(0, Math.floor(Math.min(...xs))); i < Math.min(N, Math.ceil(Math.max(...xs)) + 1); i++) {
          let m = 99; for (const [x, y, dx, dy] of E) m = Math.min(m, dx * (j + 0.5 - y) - dy * (i + 0.5 - x));
          if (m >= -0.01) each(j * N + i, k, f, m, i, j);
        }
      });
      fill(triangles(5, 5), (o, k, f, m, i, j) => { const [p] = f.t; out.h[o] = p[2] + f.gx * ((i + 0.5) / N - p[0]) + f.gy * ((j + 0.5) / N - p[1]); out.id[o] = k; out.e[o] = m; });
      out.list = triangles(5, 5).map((f, k) => { const L = Math.hypot(f.gx, f.gy) || 1, t = 0.12 + Math.min(0.68, L * 1.35), mx = (f.t[0][0] + f.t[1][0] + f.t[2][0]) / 3 - cx, my = (f.t[0][1] + f.t[1][1] + f.t[2][1]) / 3 - cy; return { nx: -f.gx / L * t, ny: -f.gy / L * t, gx: f.gx, gy: f.gy, ring: Math.min(0.75, Math.hypot(mx, my) * 2.4), rnd: hash(k + 1) }; });
      fill(triangles(41, 4), (o, k) => { const a = hash(k + 90) * TAU, t = 0.5 + hash(k + 70) * 0.35; out.B[o * 4] = byte(Math.cos(a) * t); out.B[o * 4 + 1] = byte(-Math.sin(a) * t); });
    }
    return out;
  }
  // the two textures of a stone: F = slope x, y, random number, distance to the outline; B = back slope x, y, order, edge
  function carve(type, art, cut) {
    const { edge, bevel = 1.9 } = CUT[type], F = new Uint8Array(N * N * 4), B = cut.B.slice();
    const poly = outline(art, ...edge), n = poly.length, turn = poly.reduce((s, p, i) => { const q = poly[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;
    const ax = new Float32Array(n), ay = new Float32Array(n), dx = new Float32Array(n), dy = new Float32Array(n), len = new Float32Array(n);
    poly.forEach((p, i) => { const q = poly[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]); ax[i] = p[0] * N; ay[i] = p[1] * N; dx[i] = (q[0] - p[0]) / L; dy[i] = (q[1] - p[1]) / L; len[i] = L * N; });
    const mask = canvas(N), x = mask.getContext("2d", { willReadFrequently: true });
    x.beginPath(); poly.forEach((p) => x.lineTo(p[0] * N, p[1] * N)); x.fill();
    const alpha = x.getImageData(0, 0, N, N).data;
    for (let j = 0, p = 0; j < N; j++) for (let i = 0; i < N; i++, p++) {
      const o = p * 4, X = i + 0.5, Y = j + 0.5, inside = alpha[o + 3] > 127; let best = 1e9, k = 0;
      for (let q = 0; q < n; q++) { const u = X - ax[q], v = Y - ay[q]; let t = u * dx[q] + v * dy[q]; t = t < 0 ? 0 : t > len[q] ? len[q] : t; const a = u - dx[q] * t, b = v - dy[q] * t, d = a * a + b * b; if (d < best - 1e-4) { best = d; k = q; } }
      const D = Math.sqrt(best), ox = dy[k] * turn, oy = -dx[k] * turn, h = inside ? D / N * bevel : 0, f = cut.list[cut.id[p]], rim = h < cut.h[p];
      const cross = Math.abs(h - cut.h[p]) / Math.max(0.02, Math.hypot(f.gx + ox * bevel, f.gy + oy * bevel)) * N, e = rim ? cross : Math.min(cross, cut.e[p]);
      const rnd = rim ? hash(k + 101) : f.rnd, ring = rim ? 0.92 : f.ring;
      F[o] = byte(rim ? ox * 0.86 : f.nx); F[o + 1] = byte(-(rim ? oy * 0.86 : f.ny)); F[o + 2] = Math.round(rnd * 255); F[o + 3] = Math.round(clamp(0.5 + (inside ? D : -D) / 24) * 255);
      B[o + 2] = Math.round(clamp(ring + (ring ? rnd * 0.08 : 0)) * 255); B[o + 3] = Math.round(255 * Math.exp(-(e * e) / 5));
    }
    return { F, B };
  }

  const VS2 = "attribute vec4 q;varying vec2 v;void main(){v=q.zw;gl_Position=vec4(q.xy,0,1);}";
  const STONE = `precision highp float;varying vec2 v;uniform sampler2D tex,F,B;
uniform vec2 res;uniform vec3 L,deep,mid,high;uniform float on,cut,hole,ring,gleam,seen,px,dark,own,fade,T;
float env(vec3 d){
  float s=0.;
  s+=1.05*smoothstep(.62,.86,dot(d,L));
  s+=.62*smoothstep(.70,.88,dot(d,normalize(vec3(-L.x,-L.y*.6,L.z*.8))));
  s+=.34*smoothstep(.1,.5,sin(atan(d.y,d.x)*4.+1.1+ring))*smoothstep(.25,.6,length(d.xy));
  s+=.16*smoothstep(-.2,.9,d.y);
  return s;
}
float inner(vec3 I,vec3 n,float ior){
  vec3 r=refract(I,n,1./ior);
  vec2 p=v+r.xy/max(.25,-r.z)*.34;
  vec2 b=texture2D(B,p,-8.).rg*2.-1.;       // always the full size: the lookup jumps from facet to facet
  vec3 m=vec3(-b,-sqrt(max(.05,1.-dot(b,b))));
  vec3 o=reflect(r,m); if(o.z<0.) o.z=-o.z;
  return env(normalize(vec3(o.xy*1.25+n.xy*.35,o.z)));
}
void main(){
  vec4 f=texture2D(F,v),b=texture2D(B,v);
  float e=(f.a-.5)*24./px;           // distance to the outline in screen pixels
  float a=clamp(e+.5,0.,1.), rim=clamp(e+2.1,0.,1.);
  if(rim<.004) discard;
  vec2 s=f.rg*2.-1.; if(dot(s,s)<.0009) s=vec2(0.);
  vec3 n=vec3(s,sqrt(max(.06,1.-dot(s,s))));
  float ed=smoothstep(.04,.42,b.a);   // on an edge the textures mix two facets: there only the edge colour counts
  vec3 I=normalize(vec3((v-.5)*.7,-1.6));
  // inside: light that went through the facet, bounced off the back of the stone and came out again
  vec3 t=vec3(inner(I,n,1.75),inner(I,n,1.9),inner(I,n,2.05));
  float face=.5+.5*dot(n.xy,normalize(L.xy));
  t=mix(vec3(t.g),t,.7*(1.-smoothstep(.5,.8,length(s)))*(1.-ed));   // a little fire, none on the steep rim
  t=mix(t*.86+face*.16-.1+(f.b-.5)*.42,vec3(face*.72+f.b*.86-.36)+t*.26,own);
  t=(t-.5)*1.22+.5;
  // surface: the lamp itself, seen in one facet at a time
  vec3 h=reflect(I,n);
  float shine=pow(max(0.,dot(h,normalize(L+vec3((.5-v)*.25,0.)))),24.);
  shine=max(shine,.9*pow(max(0.,dot(h,normalize(vec3(-L.x*1.5,-L.y*.9-.35,L.z*.55)+vec3((.5-v)*.25,0.)))),24.));
  shine=smoothstep(.42,.86,shine);
  float turn=fract(f.b*3.1+atan(s.y,s.x+.001)*.37+length(s)*2.3);   // every facet has its own moment, one after the other
  shine=max(shine,(1.-smoothstep(.012,.04,abs(T-1.06-turn*.52)))*step(.01,dot(s,s))*(1.-ed)*step(.5,gleam)*.95);
  vec3 c=mix(deep,mid,smoothstep(.0,.5,t));
  c=mix(c,high,smoothstep(.48,.98,t));
  // the board behind, bent
  vec3 back=texture2D(tex,gl_FragCoord.xy/res+n.xy*.035).rgb;
  c=mix(c,c*.6+back*(.35+mid*.5),.3*seen*(1.-smoothstep(.1,.7,t.g)));
  c=mix(c,mix(deep*.7,high,smoothstep(.3,.75,face)),ed*(.2+.5*abs(face-.5)*2.));
  float w=clamp(shine*gleam,0.,1.)*(1.-.6*ed);
  c=mix(c,mix(mid,high,.6)*1.08,smoothstep(0.,.55,w));      // on the way to white it stays mint, never grey
  c=mix(c,vec3(.949,1.,.984),smoothstep(.45,.9,w));
  float mid0=1.-smoothstep(.02,.1,b.b);
  c*=1.-.72*hole*mid0;
  c=mix(vec3(.012,.05,.043),c,fade);
  float open=step(b.b,on);
  c=mix(mid*.5,c,open);   // not cut yet: dark turquoise, never black
  c=mix(mix(vec3(.01,.07,.06),mid,dark*open*.9),c,a);   // thin contour, so that the stone stands out on every square
  rim*=step(cut,v.y+(f.b-.5)*.16);
  gl_FragColor=vec4(c*rim,rim);
}`;
  // the facet that leaves the stone, flies to the corner and becomes the badge
  const FACET = `precision highp float;varying vec2 v;uniform vec3 deep,mid,high,mint;uniform vec2 L;uniform float n,rot,morph,px,alpha,tilt;
float rnd(float x){return fract(sin(x*127.1+11.7)*43758.5);}
void main(){
  vec2 p=(v-.5)*2.2; float a=atan(p.x,p.y)+3.14159/n+6.28318-rot, w=6.28318/n, k=floor(a/w), len=length(p);
  float edge=mix(cos(w*.5)/cos(mod(a,w)-w*.5),1.,morph), d=len/edge;
  float m=(k+.5)*w-3.14159/n+rot; vec2 dir=vec2(sin(m),cos(m));
  float in1=step(d,.52);
  float t=mix(.5+.5*dot(dir,L)+(rnd(mod(k,n))-.5)*.3,.62+.38*sin(tilt*2.+p.x*1.5+p.y),in1);
  vec3 c=mix(mix(deep,mid,smoothstep(0.,.45,t)),high,smoothstep(.45,.95,t));
  c=mix(c,high,exp(-pow((d-.52)*px*.5,2.))*.7);
  c=mix(c,vec3(.95,1.,.985),smoothstep(.93,1.,sin(tilt+1.2))*in1);
  c=mix(c,mint,morph);
  float o=(1.-d)*px, body=clamp(o+.5,0.,1.), rim=clamp(o+1.9,0.,1.);
  c=mix(vec3(.01,.07,.06),c,body);
  rim=mix(rim,body,morph)*alpha;
  gl_FragColor=vec4(c*rim,rim);
}`;
  const skin = {}; let stone, facet, quadBuf, mainBuf, mainTex, light, ready = false;
  function program(fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS2], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error("brilliant", gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 1, "q");
    gl.linkProgram(p);
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  function texture(data) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  // All textures, in small steps so that the page never stands still. Until it is done pick() says no and only the badge comes.
  async function init() {
    mainBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING); mainTex = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const pause = () => new Promise((r) => setTimeout(r, 0)), home = () => { gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, mainBuf); gl.bindTexture(gl.TEXTURE_2D, mainTex); };
    stone = program(STONE); facet = program(FACET);
    quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.bufferData(gl.ARRAY_BUFFER, 64, gl.DYNAMIC_DRAW);
    home();
    for (const t of "QRBN") {
      await pause();
      const cut = pattern(t);
      for (const c of "wb") { await pause(); const { F, B } = carve(t, ART[c + t].top, cut); skin[c + t] = { F: texture(F), B: texture(B) }; home(); }
    }
    await pause();
    light = caustics();
    await pause();
    for (const a of Object.values(ART)) a.shade = tinted(a.shadow, SHADE);
    light.edge = Object.fromEntries(Object.entries(ART).map(([k, a]) => [k, tinted(a.rim, "#7df2d8")]));
    // contours: the outline of a piece, made wider once here (canvas 320, the piece in its middle)
    const widen = (a, colour, wide) => { const c = canvas(320), x = c.getContext("2d"), t = tinted(a.rim, colour); for (let q = 0; q < 16; q++) x.drawImage(t, 32 + Math.cos(q * TAU / 16) * wide, 32 + Math.sin(q * TAU / 16) * wide); return c; };
    light.halo = {}; light.pale = {};
    for (const [k, a] of Object.entries(ART)) { light.halo[k] = widen(a, "#c4ffee", 12); light.pale[k] = widen(a, "#c9d6d2", 6); }
    badgeParts();
    await pause();
    // first use of a picture or a shader costs time: do it here, the next frame paints over it
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.01;
    for (const c of [light.Q, light.R, light.B, light.net, light.field, light.pool, disc, sign, ...Object.values(light.edge), ...Object.values(light.pale), ...Object.values(light.halo), ...Object.values(ART).map((a) => a.shadow)]) g.drawImage(c, 0, 0, 40, 40);
    g.restore();
    for (const key in skin) drawStone(key, 0, 0, 0, 0.01, { light: [0, 1, 1], on: 1, fade: 1, cut: -1, hole: 0, ring: 0, gleam: 1, seen: 1, T: 1 });
    drawFacet("wQ", 9, 9, 1, 0, 1, 1, 0, 1);
    ready = true;
  }
  // where the piece art lies on the screen: same numbers as frame() and stamp()
  function corners(x, y, z, size) {
    const p = project(x, y, z), a = project(x + 0.5, y, z), b = project(x - 0.5, y, z), c = project(x, y + 0.5, z), d = project(x, y - 0.5, z), k = size * 0.9 * 0.56;
    const ux = (a.x - b.x) * k, uy = (a.y - b.y) * k, vx = (c.x - d.x) * k, vy = (c.y - d.y) * k;
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([i, j]) => [(p.x + ux * i + vx * j) / W * 2 - 1, 1 - (p.y + uy * i + vy * j) / H * 2, i / 2 + 0.5, 0.5 - j / 2]);
  }
  function drawStone(key, x, y, z, size, o) {
    const { p, u } = stone, tone = TONE[key[0]];
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, skin[key].F);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, skin[key].B);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.tex, 0); gl.uniform1i(u.F, 1); gl.uniform1i(u.B, 2);
    gl.uniform2f(u.res, W, H);
    const l = Math.hypot(...o.light); gl.uniform3f(u.L, o.light[0] / l, o.light[1] / l, o.light[2] / l);
    gl.uniform3f(u.deep, ...tone[0]); gl.uniform3f(u.mid, ...tone[1]); gl.uniform3f(u.high, ...tone[2]);
    gl.uniform1f(u.own, key[1] === "R" ? 0.6 : key[1] === "B" ? 0.5 : 0);
    for (const k of ["on", "cut", "hole", "ring", "gleam", "seen", "fade", "T"]) gl.uniform1f(u[k], o[k]);
    const q = corners(x, y, z, size);
    gl.uniform1f(u.px, N / (Math.hypot((q[4] - q[0]) * W, (q[5] - q[1]) * H) / 2)); gl.uniform1f(u.dark, key[0] === "b" ? 1 : 0);
    blit(q);
  }
  // draws four corners with the current program and hands the context back as the stage expects it
  function blit(q) {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(q));
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND); gl.disableVertexAttribArray(1);
    gl.bindBuffer(gl.ARRAY_BUFFER, mainBuf); gl.useProgram(prog);
  }

  const SHAPE = { Q: [8, 0.39, 0.155], R: [4, 0, 0.15], B: [4, Math.PI / 4, 0.17], N: [3, 0.25, 0.17] }; // corners, turn, size of the flying facet
  function drawFacet(key, x, y, r, turn, squash, lean, morph, alpha) {
    const { p, u } = facet, tone = TONE[key[0]], c = Math.cos(turn), s = Math.sin(turn), q = 1.1 * r, ax = c * q * squash, ay = s * q * squash, bx = -s * q * lean, by = c * q * lean;
    gl.useProgram(p);
    gl.uniform3f(u.deep, ...tone[0]); gl.uniform3f(u.mid, ...tone[1]); gl.uniform3f(u.high, ...tone[2]); gl.uniform3f(u.mint, 0x26 / 255, 0xc2 / 255, 0xa3 / 255);
    gl.uniform2f(u.L, -0.55, 0.83); gl.uniform1f(u.n, SHAPE[key[1]][0]); gl.uniform1f(u.rot, SHAPE[key[1]][1]); gl.uniform1f(u.morph, morph); gl.uniform1f(u.px, r * Math.min(squash, 1)); gl.uniform1f(u.alpha, alpha); gl.uniform1f(u.tilt, turn * 2 + squash * 3);
    blit([[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([i, j]) => [(x + ax * i + bx * j) / W * 2 - 1, 1 - (y + ay * i + by * j) / H * 2, i / 2 + 0.5, 0.5 - j / 2]));
  }

  // ================================================================ light on the board
  // Real caustics: many rays go through a wavy surface, where they meet the picture gets bright. Made once.
  function caustics() {
    const PX = 96, NET = 48, LONG = 4, sub = 2, M = 24;
    // waves: [cycles per square along x, along y, height]; loop = the picture repeats along x (lanes)
    const cast = (w, h, waves, amp, mask, gain, seed, loop) => {
      const sum = new Float32Array(w * h), m = waves.length, mx = loop ? 0 : M;
      const co = new Float64Array(m), si = new Float64Array(m), rc = new Float64Array(m), rs = new Float64Array(m), wx = new Float64Array(m), wy = new Float64Array(m);
      waves.forEach(([a, b, k], i) => { const st = a / PX * TAU / sub; rc[i] = Math.cos(st); rs[i] = Math.sin(st); wx[i] = a * k * amp; wy[i] = b * k * amp; });
      for (let j = -M * sub; j < (h + M) * sub; j++) {
        for (let q = 0; q < m; q++) { const ph = (-mx * waves[q][0] + j / sub * waves[q][1]) / PX * TAU + hash(seed + q) * TAU; co[q] = Math.cos(ph); si[q] = Math.sin(ph); }
        for (let i = -mx * sub; i < (w + mx) * sub; i++) {
          let X = i / sub - 0.5, Y = j / sub - 0.5;
          for (let q = 0; q < m; q++) { const c = co[q]; X += wx[q] * c; Y += wy[q] * c; co[q] = c * rc[q] - si[q] * rs[q]; si[q] = si[q] * rc[q] + c * rs[q]; }
          let xi = Math.floor(X); const yi = Math.floor(Y), u = X - xi, v = Y - yi; let xj = xi + 1;
          if (loop) { xi = ((xi % w) + w) % w; xj = (xi + 1) % w; } else if (xi < 0 || xj >= w) continue;
          if (yi < 0 || yi >= h - 1) continue;
          sum[yi * w + xi] += (1 - u) * (1 - v); sum[yi * w + xj] += u * (1 - v); sum[yi * w + w + xi] += (1 - u) * v; sum[yi * w + w + xj] += u * v;
        }
      }
      const wide = loop ? w + PX * 1.5 : w, c = canvas(wide, h), x = c.getContext("2d"), im = x.createImageData(wide, h);
      for (let j = 0; j < h; j++) for (let i = 0; i < wide; i++) {
        const o = (j * wide + i) * 4, d = sum[j * w + (i % w)] / (sub * sub), hot = clamp((d - 1.1) / 2.6), v = clamp((0.1 + 0.2 * d + 0.75 * hot) * gain) * mask(i / PX, j / PX), core = clamp(hot * 1.5);
        im.data[o] = lerp(38, 191, core); im.data[o + 1] = lerp(194, 247, core); im.data[o + 2] = lerp(163, 232, core); im.data[o + 3] = Math.round(v * 255);
      }
      x.putImageData(im, 0, 0);
      return c;
    };
    const across = (y, half, soft) => ease((half - Math.abs(y - 0.5)) / soft);
    const lane = (seed, fine, half, soft, gain) => cast(PX * LONG, PX, Array.from({ length: 6 }, (_, i) => [Math.round((hash(seed + i * 3) - 0.5) * 1.3 * LONG) / LONG, (1 + hash(seed + i * 5) * 2) * fine * (i % 2 ? 1 : -1), 1 / (1 + i * 0.35)]), 4.6 / fine, (x, y) => across(y, half, soft), gain, seed, true);
    const ring = (seed, n) => Array.from({ length: n }, (_, i) => { const a = hash(seed + i * 9) * TAU, f = 1 + hash(seed + i * 4) * 1.6; return [Math.cos(a) * f, Math.sin(a) * f, 1 / (1 + i * 0.25)]; });
    return { PX, LONG, NET,
      Q: lane(3, 1.25, 0.33, 0.24, 0.95), R: lane(17, 0.8, 0.44, 0.05, 1), B: lane(29, 1.7, 0.25, 0.2, 1),
      net: cast(NET * 8, NET * 8, Array.from({ length: 8 }, (_, i) => { const a = i * 2.4 + 0.5, f = (0.62 + hash(i + 57) * 0.75) * PX / NET; return [Math.cos(a) * f, Math.sin(a) * f, 1]; }), 1.7, () => 1, 0.95, 57),
      field: cast(PX, PX, ring(7, 7), 5, (x, y) => ease((0.5 - Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5))) / 0.07), 1.05, 11),
      pool: cast(PX * 2, PX * 2, ring(23, 7), 6.5, (x, y) => ease((1 - Math.hypot(x - 1, y - 1)) / 0.75), 1, 31) };
  }

  // ================================================================ one run
  const DIRS = { R: [[1, 0], [0, 1], [-1, 0], [0, -1]], B: [[1, 1], [-1, 1], [-1, -1], [1, -1]], Q: [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] };
  const JUMPS = [[1, -2], [2, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2]];
  const dusk = canvas(4), k2 = dusk.getContext("2d"), LOW = 2; // shadow layer, half size
  let disc, sign;
  function badgeParts() { // the badge in two layers, together exactly markArt("brilliant")
    if (disc) return;
    const n = 160; disc = canvas(n); sign = canvas(n);
    let x = disc.getContext("2d"); x.translate(n / 2, n / 2); x.scale(n / 112, n / 112);
    x.fillStyle = "rgba(0,0,0,.35)"; x.beginPath(); x.arc(0, 3, 50, 0, 7); x.fill();
    x.fillStyle = MINT; x.beginPath(); x.arc(0, 0, 50, 0, 7); x.fill();
    x = sign.getContext("2d"); x.translate(n / 2, n / 2); x.scale(n / 112, n / 112);
    x.fillStyle = x.strokeStyle = "#fff"; x.scale(1.06, 1.06); SIGN.brilliant(x);
  }

  function make(data, beats) {
    const { offered, after, from, to } = data, soft = calm;
    const victim = pieceOn(offered.sq), key = victim.color + victim.type, art = ART[key], home = at(offered.sq), S = CUT[victim.type].c;
    badgeParts();
    // who can take: the named piece first, at most one more
    const first = offered.take.slice(0, 2);
    const others = Rules.moves(after).filter((m) => m.to === Rules.index(offered.sq) && Rules.name(m.from) !== first).sort((a, b) => a.piece - b.piece).map((m) => Rules.name(m.from));
    const takers = [first, ...others.slice(0, 1)].map((sq, i) => {
      const p = pieceOn(sq), a = at(sq), dx = home.x - a.x, dy = home.y - a.y, dist = Math.hypot(dx, dy);
      return { p, sq, a, dx: dx / dist, dy: dy / dist, dist, weak: i ? 0.5 : 1, knight: p.type === "N", bend: Math.abs(dx) > Math.abs(dy) ? { x: home.x, y: a.y } : { x: a.x, y: home.y } };
    });
    const main = takers[0], start = at(from), goalSq = at(to), apart = to !== offered.sq, mover = pieceOn(to);
    const king = pieces.find((p) => p.type === "K" && p.color !== victim.color && !p.taken && !p.gone), crown = king && at(king.sq);
    const check = marks.check && at(marks.check);
    // light runs to the king only along a real check, from the piece that gives it: a beam that is no attack would explain the move wrongly
    const checkers = crown ? Rules.attackers(after, Rules.index(king.sq), -after.turn).map((sq) => at(Rules.name(sq))) : [];
    // squares that get light: along the lines of the offered piece up to the first piece or the edge of the board: no lane ends in the open
    const free = (x, y) => Math.abs(x) < 4 && Math.abs(y) < 4;
    const standing = (x, y) => pieces.find((p) => p !== victim && !p.gone && !p.taken && Math.abs(p.x - x) < 0.3 && Math.abs(p.y - y) < 0.3);
    const lanes = (DIRS[victim.type] || []).map(([dx, dy], n) => {
      let reach = 0;
      for (let i = 1; free(home.x + dx * i, home.y + dy * i); i++) { const p = standing(home.x + dx * i, home.y + dy * i); if (p && p.color === victim.color) break; reach = i; if (p) break; }
      return { dx, dy, n, reach, spin: Math.atan2(dy, dx), step: Math.hypot(dx, dy) };
    });
    const jumps = JUMPS.map(([dx, dy]) => ({ x: home.x + dx, y: home.y + dy })).filter((c) => { const p = free(c.x, c.y) && standing(c.x, c.y); return free(c.x, c.y) && !(p && p.color === victim.color); });
    const aim = { x: main.dx, y: main.dy }, tear = DIRS[victim.type] || JUMPS.map(([a, b]) => [a, b]);
    // pieces near the stone catch its light on the side that faces it
    const near = pieces.filter((p) => p !== victim && !p.gone && !p.taken).map((p) => { const dx = home.x - p.x, dy = home.y - p.y, d = Math.hypot(dx, dy); return { p, d, dx: dx / d, dy: dy / d }; }).sort((a, b) => b.d - a.d);
    const spot = markSpot(to), size0 = { Q: 1.42, R: 1.42, B: 1.46, N: 1.44 }[victim.type];

    // the shadow layer covers only the squares between the takers and the offered piece
    const xs = [home.x, ...takers.map((t) => t.a.x)], ys = [home.y, ...takers.map((t) => t.a.y)], box = [Math.min(...xs) - 1.5, Math.min(...ys) - 1.8, Math.max(...xs) + 1.5, Math.max(...ys) + 1.5];
    dusk.width = Math.ceil((box[2] - box[0]) * UNIT * 1.12 / LOW); dusk.height = Math.ceil((box[3] - box[1]) * UNIT * 1.12 / LOW);
    let ox = 0, oy = 0; // its corner on the screen

    // ---- curves, all of T
    const dim = (T) => (soft ? 0.25 : lerp(0.42, 0.6, ease(span(T, 0.6, 0.8)))) * ease(T / 0.2) * (1 - ease(span(T, 1.5, 1.95)));
    const jolt = (T) => (T < 1 || soft ? 0 : Math.exp(-(T - 1) * 18) * Math.cos((T - 1) * 55));
    const size = (T) => {
      if (T < 1) return lerp(1, 1.12, outBack(T / 0.2));
      const up = soft ? lerp(1.12, 1.35, ease(span(T, 1, 1.25))) : lerp(1.2, size0, outBack(span(T, 1, 1.09)));
      return lerp(lerp(up, 1.26, ease(span(T, 1.25, 1.42))), 1, ease(span(T, 1.5, 1.85)));
    };
    const place = (T) => { const k = 0.12 * outBack(T / 0.2) * (1 - ease(span(T, 1.5, 1.9))); return { x: home.x + aim.x * k, y: home.y + aim.y * k, z: (T < 1 ? 0 : 0.22 * outCubic(span(T, 1, 1.1)) * (1 - ease(span(T, 1.5, 1.85)))) }; };
    const reach = (T) => (T < 0.5 ? 0.5 * ease(span(T, 0.25, 0.47)) : T < 1 ? 0.5 + 0.5 * inCubic(span(T, 0.5, 0.75)) : 1 - outCubic(span(T, 1, soft ? 1.25 : 1.15)));
    const lit = (T) => (T < 1 ? 0 : soft ? 0.42 * ease(span(T, 1, 1.25)) : 0.72 + 0.28 * Math.exp(-(T - 1) * 9));

    // ---- shadow of the capturing piece: its own upright figure, huge, with a pale contour, so that one sees who is reaching
    function castShadow(T) {
      const k = reach(T);
      if (T < 0.25 || k <= 0.01) return false;
      k2.setTransform(1, 0, 0, 1, 0, 0); k2.globalAlpha = 1; k2.globalCompositeOperation = "source-over"; k2.clearRect(0, 0, dusk.width, dusk.height);
      { const c = project((box[0] + box[2]) / 2, (box[1] + box[3]) / 2); ox = Math.round(c.x - dusk.width * LOW / 2); oy = Math.round(c.y - dusk.height * LOW / 2); }
      for (const t of [...takers].reverse()) {
        // it stops a little before the piece, its head stays visible behind it
        const e = k * (1 - 0.4 / t.dist); let x = lerp(t.a.x, home.x, e), y = lerp(t.a.y, home.y, e), lift = 0;
        if (t.knight) { const i = 1 - e; x = i * i * t.a.x + 2 * i * e * t.bend.x + e * e * home.x; y = i * i * t.a.y + 2 * i * e * t.bend.y + e * e * home.y; lift = Math.abs(Math.sin(k * TAU)) * 0.2; }
        const id = t.p.color + t.p.type, p = project(x, y - 0.12 * k), s = p.k / LOW * (lerp(1, t.weak < 1 ? 1.5 : 2, ease(k)) + lift) / 256, line = p.k / LOW * 0.035;
        const px = -t.dy, py = t.dx, arm = t.knight ? null : [[t.a.x + px * 0.2, t.a.y + py * 0.2], [x + px * 0.3, y + py * 0.3], [x - px * 0.3, y - py * 0.3], [t.a.x - px * 0.2, t.a.y - py * 0.2]].map(([a, b]) => project(a, b));
        const put = (img, half = 128) => { k2.setTransform(s, 0, 0, s, (p.x - ox) / LOW, (p.y - oy) / LOW); k2.drawImage(img, -half, -half); };
        const path = () => { k2.setTransform(1 / LOW, 0, 0, 1 / LOW, -ox / LOW, -oy / LOW); k2.beginPath(); arm.forEach((q) => k2.lineTo(q.x, q.y)); k2.closePath(); };
        k2.globalAlpha = t.weak;
        if (arm) { path(); k2.strokeStyle = "#c9d6d2"; k2.lineWidth = line * LOW * 2; k2.stroke(); }
        put(light.pale[id], 160);
        k2.globalAlpha = t.weak < 1 ? 0.8 : 1;
        if (arm) { path(); k2.fillStyle = SHADE; k2.fill(); }
        put(ART[id].shade);
        k2.globalAlpha = 0.2; put(ART[id].top);
      }
      if (T >= 1 && !soft) { // light cuts it into strips
        const c = project(home.x, home.y), L = span(T, 0.985, 1.08) * 4.5;
        k2.globalAlpha = 1; k2.globalCompositeOperation = "destination-out"; k2.setTransform(1 / LOW, 0, 0, 1 / LOW, -ox / LOW, -oy / LOW); k2.beginPath();
        for (const [a, b] of tear) { const n = Math.hypot(a, b), ux = a / n, uy = b / n, w = victim.type === "R" ? 0.3 : 0.13, p = project(home.x + ux * L - uy * w, home.y + uy * L + ux * w), q = project(home.x + ux * L + uy * w, home.y + uy * L - ux * w); k2.moveTo(c.x, c.y); k2.lineTo(p.x, p.y); k2.lineTo(q.x, q.y); k2.closePath(); }
        k2.fill();
      }
      return true;
    }
    function layShadow(T, strength) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = strength * (T < 1 ? 1 : 1 - span(T, 1.05, soft ? 1.25 : 1.15));
      g.drawImage(dusk, ox, oy, dusk.width * LOW, dusk.height * LOW);
      g.globalAlpha = 1;
    }

    // ---- light on the squares
    function strip(img, l, i, part, alpha, T, tip) { // one square of a lane; part = how far the front has come into it
      if (alpha < 0.02 || part <= 0) return;
      const P = light.PX, x = home.x + l.dx * i, y = home.y + l.dy * i, len = 100 * l.step, w = P * l.step;
      g.globalAlpha = clamp(alpha);
      frame(x, y, 0, l.spin);
      const sx = (l.n * 53 + (i - 1) * w + P * light.LONG * 2 - (T - 1) * 95) % (P * light.LONG);
      const piece = (a, b) => g.drawImage(img, sx + w * a, 0, w * (b - a), P, -len / 2 + len * a, -50, len * (b - a) + (b === 1 ? 0.6 : 0), 100);
      if (!tip) return piece(0, part);
      piece(0, part * 0.4); // the light runs out towards its end
      for (let k = 0; k < 6; k++) { g.globalAlpha = clamp(alpha) * (1 - (k + 0.7) / 6.4); piece(part * (0.4 + k * 0.1), part * (0.5 + k * 0.1)); }
    }
    // a thread of light between any two points, from part p0 to part p1, brightest at its head
    function beam(a, b, p0, p1, alpha, wide, T, img = light.Q) {
      if (alpha < 0.02 || p1 <= p0) return;
      const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy), spin = Math.atan2(dy, dx), n = Math.ceil(L * 1.4), P = light.PX, len = 100 * L / n;
      if (L < 0.1) return;
      for (let i = 0; i < n; i++) {
        const u = Math.max(i / n, p0), v = Math.min((i + 1) / n, p1); if (v <= u) continue;
        const m = (i + 0.5) / n, q = u * n - i, w = v * n - i;
        g.globalAlpha = clamp(alpha * lerp(1, 0.55, clamp((p1 - m) * L / 3)) * clamp((m - p0) * L * 1.4 + 0.02));
        frame(a.x + dx * m, a.y + dy * m, 0, spin);
        g.drawImage(img, (i * P * L / n + P * light.LONG * 4 - T * 150) % (P * light.LONG) + q * P * L / n, 0, (w - q) * P * L / n, P, -len / 2 + q * len, -50 * wide, (w - q) * len + 0.6, 100 * wide);
      }
    }
    const spark = (x, y, size, alpha, T) => { if (alpha < 0.02) return; g.globalAlpha = clamp(alpha); frame(x, y, 0, T * 2, size); g.drawImage(light.pool, -100, -100, 200, 200); };
    // the move first: light runs from the start square to the moved piece and on to the piece that is offered
    const legs = apart ? [[start, goalSq, 0.02, 0.2], [goalSq, home, 0.24, 0.5]] : [[start, goalSq, 0.02, 0.24]];
    function guide(T) {
      g.globalCompositeOperation = "lighter";
      legs.forEach(([a, b, t0, t1], n) => {
        const k = ease(span(T, t0, t1)), last = apart && n === 1, gone = last ? 1 - ease(span(T, 0.8, 1)) : 1 - ease(span(T, t1 + 0.08, t1 + 0.35));
        if (k <= 0 || gone <= 0) return;
        const power = (soft ? 0.7 : 1) * gone;
        beam(a, b, last ? 0 : k * 0.35, k, power, last ? 1.15 : 0.9, T);
        if (last) beam(a, b, 0, k, power, 0.65, T + 0.3);
        if (k < 1) spark(lerp(a.x, b.x, k), lerp(a.y, b.y, k), 0.42, power, T);
      });
      if (apart && T >= 1.5) { // and the way back, under the flying facet
        const k = span(T, 1.5, 1.75), gone = 1 - ease(span(T, 1.78, 1.97));
        beam(home, goalSq, 0, k * k * (1.6 - 0.6 * k), (soft ? 0.7 : 1) * gone, 0.85, T); if (!soft) beam(home, goalSq, 0, k * k * (1.6 - 0.6 * k), gone * 0.7, 0.5, T + 0.3);
      }
      g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    }
    // the whole board answers: a net of light runs over all squares, on the drop from the stone, on the clap from the king
    const waves = [[1, home, soft ? 0.3 : 1, 0.018], [1.5, crown || home, soft ? 0.2 : 0.8, 0.018]];
    const wave = (T, x, y) => { let sum = 0; for (const [t, c, a, slow] of waves) { const age = T - t - Math.hypot(x - c.x, y - c.y) * slow; if (age > -0.012) sum += a * clamp((age + 0.012) / (soft ? 0.12 : 0.02)) * Math.exp(-Math.max(0, age) * (soft ? 7 : 9)); } return sum * (1 - ease(span(T, 1.8, 1.97))); };
    function net(T) {
      if (T < 0.99 || T > 1.97) return;
      g.globalCompositeOperation = "lighter";
      const P = light.NET;
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
        const x = i - 3.5, y = j - 3.5, a = wave(T, x, y) * lerp(0.35, 1, clamp((Math.hypot(x - home.x, y - home.y) - 0.5) / 1.6)); // quieter around the stone
        if (a < 0.04) continue;
        g.globalAlpha = clamp(a); frame(x, y, 0);
        g.drawImage(light.net, i * P, j * P, P, P, -50, -50, 100.6, 100.6);
      }
      g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    }
    // the enemy king: he lights up in check, otherwise only when the net reaches him
    const hit = (T) => (king ? (!checkers.length && T < 1.5 ? 0 : 1) * (soft ? 0.5 * ease(span(T, 1.1, 1.35)) : T < 1.2 ? 0 : 0.55 + 0.45 * Math.exp(-(T - 1.2) * 9) + (T >= 1.5 ? 0.7 * Math.exp(-(T - 1.5) * 7) : 0)) * (1 - ease(span(T, 1.7, 1.93))) : 0);
    function toKing(T) {
      if (!checkers.length || T < 1 || T > 1.95) return;
      g.globalCompositeOperation = "lighter";
      const k = soft ? 1 : outCubic(span(T, 1.02, 1.2)), power = (soft ? 0.6 * ease(span(T, 1, 1.25)) : 0.8 + 0.5 * Math.exp(-(((T - 1.5) / 0.07) ** 2))) * (1 - ease(span(T, 1.68, 1.9)));
      for (const c of checkers) { beam(c, crown, 0, k, power, 1, T); if (!soft) beam(c, crown, 0, k, power, 0.6, T + 0.35); }
      const h = hit(T);
      if (h > 0.02) { g.globalAlpha = clamp(h); frame(crown.x, crown.y, 0); g.drawImage(light.field, -50, -50, 100, 100); spark(crown.x, crown.y, 0.95, h * 0.9, T * 0.2); }
      g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    }
    // light contour around a piece, drawn below it
    function contour(p, x, y, z, size, alpha) {
      if (alpha < 0.02) return;
      g.globalAlpha = clamp(alpha);
      frame(x, y, z + 0.14, 0, size * 0.9); g.drawImage(light.halo[p.color + p.type], -70, -70, 140, 140);
      g.globalAlpha = 1;
    }
    function lights(T) {
      if (T < 1 || T > 1.97) return;
      const power = lit(T);
      g.globalCompositeOperation = "lighter";
      const p = place(T);
      g.globalAlpha = clamp(power * (1 - ease(span(T, 1.55, 1.84)))); // what the stone throws around itself
      frame(p.x, p.y, 0, (T - 1) * 0.35, soft ? 1.18 : 1.22 + 0.5 * outCubic(span(T, 1, 1.09)) * (1 - ease(span(T, 1.1, 1.4))));
      g.drawImage(light.pool, -100, -100, 200, 200);
      for (const l of lanes) for (let i = 1; i <= l.reach; i++) {
        const off = 1 - ease(span(T, 1.5 + Math.max(0, 4 - i) * 0.05, 1.62 + Math.max(0, 4 - i) * 0.05));
        let part = soft ? 1 : span(T, 1 + (i - 1) * 0.035, 1 + i * 0.035), a = power * off * Math.max(0.34, 1 - (i - 1) * 0.16);
        const glide = Math.exp(-(((T - 1.25 - i * 0.03) / 0.05) ** 2)) * (soft ? 0.3 : 1);
        if (victim.type === "R") {
          if (i > 1) part = soft ? 1 : span(T, 1.25 + (i - 2) * 0.03, 1.25 + (i - 1) * 0.03), a *= soft ? ease(span(T, 1.25, 1.45)) : 1;
          a += glide * 0.4 * off;
        } else if (victim.type === "Q") a = a * (T > 1.25 && l.n % 2 ? lerp(1, 0.55, span(T, 1.25, 1.33)) : 1) + (l.n % 2 ? 0 : glide * 0.7);
        else a = a * 0.8 + glide;
        const tip = (part < 1 || i === l.reach || T < 1 + i * 0.035);
        strip(light[victim.type], l, i, part, a, T, tip);
        if (!soft) strip(light[victim.type], l, i, part, (T < 1.25 ? Math.exp(-(T - 1) * 7) : Math.max(0, a - 1)) * off, T + 0.4, tip);
      }
      if (victim.type === "N") jumps.forEach((c, i) => {
        const one = T - 1 - i * 0.03, two = T - 1.25 - (jumps.length - 1 - i) * 0.03, off = 1 - ease(span(T, 1.5 + (i % 4) * 0.03, 1.66 + (i % 4) * 0.03));
        const a = soft ? 0.42 * ease(one / 0.25) : one < 0 ? 0 : clamp(one / 0.03) * (0.55 + 0.45 * Math.exp(-one * 8)) + (two < 0 ? 0 : 0.35 * Math.exp(-two * 11));
        if (a * off < 0.02) return;
        g.globalAlpha = clamp(a * off);
        frame(c.x, c.y, 0, (i % 4) * Math.PI / 2);
        g.drawImage(light.field, -50, -50, 100, 100);
      });
      g.globalCompositeOperation = "source-over";
      const fade = T > 1.8 ? 0 : power * (1 - ease(span(T, 1.5, 1.8)));
      for (const n of near) {
        const a = fade * clamp(1.15 - n.d * 0.27) * clamp((T - 1 - n.d * 0.03) / 0.03) + 0.8 * wave(T, n.p.x, n.p.y);
        if (a < 0.07) continue;
        g.globalAlpha = clamp(a);
        frame(n.p.x + n.dx * 0.035, n.p.y + n.dy * 0.035, 0.14, 0, 0.9 * 1.02);
        stamp(light.edge[n.p.color + n.p.type]);
      }
      g.globalAlpha = 1;
    }

    // ---- facet on its way to the corner of the target square
    function flight(T) {
      const k = span(T, 1.5, 1.75), e = k * k * (1.6 - 0.6 * k), p = place(1.5), s = size(1.5) * 0.9 * 1.12;
      const a = project(p.x + (S[0] - 0.5) * s, p.y + (S[1] - 0.5) * s, p.z + 0.14), b = project(spot.x, spot.y);
      const far = Math.hypot(b.x - a.x, b.y - a.y), cx = (a.x + b.x) / 2 - (b.y - a.y) * 0.12, cy = Math.min(a.y, b.y) - a.k * 0.45 - far * 0.16, i = 1 - e;
      return { x: i * i * a.x + 2 * i * e * cx + e * e * b.x, y: i * i * a.y + 2 * i * e * cy + e * e * b.y, r: lerp(SHAPE[victim.type][2] * s * a.k, b.k * spot.r, ease(k)) * (1 + 0.75 * Math.sin(k * Math.PI)), k };
    }

    function onBoard(draw) { // light ends with the board, beside it the threads would look like scratches
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath();
      for (const [a, b] of [[-4, -4], [4, -4], [4, 4], [-4, 4]]) { const q = project(a, b); g.lineTo(q.x, q.y); }
      g.clip(); draw(); g.restore();
    }
    let cast_ = false;
    return {
      len: beats.end, hides: [victim, ...takers.map((t) => t.p)],
      before(T) { // camera as a function of T, the stage must not add its own easing
        const back = 1 - ease(span(T, 1.5, 2)), in_ = ease(T / 0.7), kick_ = 0.012 * Math.min(W, H) / UNIT * jolt(T);
        cam.pitch = goal.pitch = HOME.pitch + (soft ? 0 : 0.08 * in_ * back);
        cam.zoom = goal.zoom = 1 + (soft ? 0 : 0.012 * back * Math.exp(-Math.max(0, T - 1) * 6) * (T >= 1 ? 1 : 0));
        const drift = soft ? 0 : 0.05 * ease(T / 1.5) * back;
        cam.x = goal.x = home.x / 4 * drift + aim.x * kick_;
        cam.y = goal.y = home.y / 4 * drift + aim.y * kick_;
        cam.roll = goal.roll = 0;
        return false;
      },
      post(T, post) {
        const k = ease(T / 0.7) * (1 - ease(span(T, 1.5, 2))), p = project(home.x, home.y);
        post.vig = lerp(0.28, soft ? 0.34 : 0.45, k);
        if (!soft && T >= 1) post.blur = 0.032 * clamp(1 - (T - 1) / 0.034);
        post.focus = [p.x / W, 1 - p.y / H];
      },
      under(T) {
        const d = dim(T), quiet = ease(T / 0.2) * (1 - ease(span(T, 1.5, 2)));
        if (check) { // the red check light rests while the effect runs
          g.globalAlpha = quiet;
          const cells = []; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) cells.push([check.x + a, check.y + b]);
          for (const [x, y] of cells) if (!free(x, y)) quad(x - 0.5, y - 0.5, 1.012, 1.012, "#12101a");
          g.beginPath(); for (const h of [4.12, 4]) { [[-h, -h], [h, -h], [h, h], [-h, h]].forEach(([a, b], i) => { const p = project(a, b); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }); g.closePath(); }
          g.save(); g.clip("evenodd"); for (const [x, y] of cells) if (!free(x, y)) quad(x - 0.5, y - 0.5, 1.012, 1.012, "#00000050"); g.restore();
          for (const [x, y] of cells) { if (free(x, y)) quad(x - 0.5, y - 0.5, 1.012, 1.012, ["#ebecd0", "#739552"][Math.round(x + y + 7) % 2]); }
        }
        // the squares of the move carry the class colour from the first frame to the last, the dusk spares them
        g.globalAlpha = 0.5 * ease(T / 0.03); for (const c of [start, goalSq]) quad(c.x - 0.5, c.y - 0.5, 1, 1, MINT);
        if (d > 0.003) {
          g.globalAlpha = d; g.fillStyle = "#040a0c"; g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath();
          for (const [x, y, h] of [[0, 0, 4.13], [start.x, start.y, 0.5], [goalSq.x, goalSq.y, 0.5]]) { [[-h, -h], [h, -h], [h, h], [-h, h]].forEach(([a, b], i) => { const p = project(x + a, y + b); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }); g.closePath(); }
          g.fill("evenodd");
          g.globalAlpha = d * 0.55; for (const c of [start, goalSq]) quad(c.x - 0.5, c.y - 0.5, 1, 1, "#04201b");
        }
        g.globalAlpha = 1;
        net(T); guide(T);
        cast_ = castShadow(T);
        if (cast_) layShadow(T, soft ? 0.7 : 0.94);
        if (T >= 1) onBoard(() => { toKing(T); lights(T); });
        // whose move it was: the moved piece keeps a mint contour, on the drop the king gets one too
        if (apart) contour(mover, goalSq.x, goalSq.y, 0, 1, ease(T / 0.04) * (1 - ease(span(T, 1.85, 1.98))));
        if (king && !takers.some((t) => t.p === king)) contour(king, crown.x, crown.y, 0, 1, hit(T));
        if (!soft && T >= 1 && T < 1.06) { const p = place(T); contour(victim, p.x, p.y, p.z, size(T), 1 - span(T, 1.03, 1.06)); }
        if (T >= 1 && T < 1.85) { // the stone floats
          const p = place(T); g.globalAlpha = 0.5 * clamp(p.z / 0.2);
          frame(p.x + 0.05, p.y + 0.06, 0, 0, size(T) * 0.9); stamp(art.shadow); g.globalAlpha = 1;
        }
      },
      over(T) {
        if (cast_) layShadow(T, soft ? 0.25 : 0.42); // it falls over the other pieces too, they stay readable
        for (const t of takers) {
          if (t.p === king) contour(king, crown.x, crown.y, 0, 1, hit(T));
          const lean = ease(span(T, 0.25, 0.5)) * (1 - ease(span(T, 1, 1.12))), back = soft || T < 1 ? 0 : 0.06 * Math.exp(-(T - 1) * 7) * clamp((T - 1) / 0.02);
          drawPiece({ ...t.p, x: t.a.x - t.dx * back, y: t.a.y - t.dy * back }, 0, { spin: 0.07 * lean * (Math.abs(t.dx) > 0.1 ? Math.sign(t.dx) : 0.6), size: 1 + 0.03 * lean });
        }
        const p = place(T), s = size(T);
        if (T < 1) { // swallowed by the shadow, but its bright contour stays: still our piece
          contour(victim, p.x, p.y, p.z, s, (apart ? ease(span(T, 0.44, 0.52)) : ease(T / 0.04)));
          drawPiece({ ...victim, x: p.x, y: p.y }, p.z, { size: s });
        } else if (T > 1.7) drawPiece({ ...victim, x: p.x, y: p.y }, p.z, { size: s });
        if (T > 0.6 && T < 1) {
          g.globalAlpha = 0.68 * ease(span(T, 0.6, 0.75)); frame(p.x, p.y, p.z + 0.14, 0, s * 0.9 * 0.97); stamp(art.shade);
          if (T > 0.965 && !soft) { // one point of light on the upper edge
            const q = project(p.x - 0.1, p.y - 0.4 * s, p.z + 0.14), k = span(T, 0.96, 1);
            g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; glow(GLOW.white, q.x, q.y, q.k * lerp(0.05, 0.14, k), 1); g.fillStyle = "#f2fffb"; g.beginPath(); g.ellipse(q.x, q.y, q.k * 0.035, q.k * 0.02, -0.5, 0, 7); g.fill();
          }
          g.globalAlpha = 1;
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
        if (T > 1.5 && T < 1.8) { // thin tail behind the flying facet
          const n = 7, pts = Array.from({ length: n }, (_, i) => flight(Math.max(1.5, Math.min(T, 1.75) - i * 0.016)));
          g.globalAlpha = 0.55 * (1 - span(T, 1.75, 1.8)); g.fillStyle = "#8ff0da"; g.beginPath();
          const side_ = (i, s_) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], L = Math.hypot(b.x - a.x, b.y - a.y) || 1, w = pts[0].r * 0.5 * (1 - i / (n - 1)) * s_; return [pts[i].x - (b.y - a.y) / L * w, pts[i].y + (b.x - a.x) / L * w]; };
          for (let i = 0; i < n; i++) g.lineTo(...side_(i, 1));
          for (let i = n - 1; i >= 0; i--) g.lineTo(...side_(i, -1));
          g.fill(); g.globalAlpha = 1;
        }
        if (T >= 1.75) {
          const b = project(spot.x, spot.y), r = b.k * spot.r * 1.12 * (1 + (soft ? 0.5 : 0.95) * outCubic(span(T, 1.75, 1.8)) * (1 - ease(span(T, 1.87, 1.985)))), k = lerp(0.45, 1, outBack(span(T, 1.75, 1.84)));
          g.drawImage(disc, b.x - r, b.y - r, r * 2, r * 2);
          g.drawImage(sign, b.x - r * k, b.y - r * k, r * 2 * k, r * 2 * k);
        }
      },
      after(T) {
        if (T >= 1 && T < 1.985) {
          const p = place(T), turn = (soft ? 0 : 0.7 * ease(span(T, 1.22, 1.6)) + 0.15 * span(T, 1, 1.25)), az = 2.25 - turn;
          drawStone(key, p.x, p.y, p.z + 0.14, size(T), {
            light: [Math.cos(az) * 0.8, Math.sin(az) * 0.8, 0.78], on: soft ? 1 : 0.12 + (T - 1) / 0.037, fade: soft ? ease(span(T, 1, 1.25)) : 1,
            cut: lerp(-0.12, 1.1, span(T, 1.75, 1.98)), hole: span(T, 1.5, 1.53) * (1 - ease(span(T, 1.58, 1.72))), ring: victim.type === "Q" ? 0.38 * 4 * outBack(span(T, 1.25, 1.36)) : 0, gleam: soft ? 0.25 : 1, seen: 1, T });
        }
        if (T >= 1.5 && T < 1.785) {
          const f = flight(T), m = ease(span(T, 1.725, 1.76)), flip = Math.cos(f.k * TAU), R_ = victim.type;
          const wide = R_ === "R" ? 0.62 : R_ === "B" ? 0.66 : 1, tall = R_ === "B" ? 1.15 : 1;
          drawFacet(key, f.x, f.y, f.r * lerp(1, 1, m), lerp(-0.5, 0, f.k) * (1 - f.k), lerp(Math.max(0.42, Math.abs(flip)) * wide, 1, m), lerp(tall, 1, m), m, 1 - span(T, 1.75, 1.768));
        }
      },
    };
  }

  return {
    tracks: ["brilliant-queen", "brilliant-rook", "brilliant-minor"],
    pick: ({ offered }) => (ready && offered ? { 5: "brilliant-queen", 4: "brilliant-rook", 3: "brilliant-minor", 2: "brilliant-minor" }[offered.piece] || null : null),
    init, make,
  };
})();
