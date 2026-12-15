// Vista 3D da corrida (onboard e perseguição) sobre o traçado real.
// Também calcula o perfil de velocidade de cada pista, usado pelo mapa 2D e pelo 3D.
// CAR_K: escala dos carros na corrida; CAR_EDGE: quanto o centro do carro fica para dentro da linha branca no limite (rodas em cima da zebra)
const O3 = { CAR_K: 1.12, CAR_EDGE: 0.45, mode: '2d', ready: false, loading: false, failed: false, trackId: null, cars: {}, lat: {}, camPos: null, camLook: null };
// three.js r128: cópia local em vendor/ (funciona sem internet); a CDN fica de reserva
O3.LIB = ['vendor/three/three.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'];
O3.STREET = ['mon', 'sgp', 'aze', 'lvg', 'sau', 'mia', 'mad', 'can'];

// ---------- Perfil de velocidade (curvatura → velocidade, com frenagem e aceleração limitadas) ----------
O3._prof = {};
O3.samplePath = function (tid, n) {
  if (!O3._svg) {
    const ns = 'http://www.w3.org/2000/svg';
    O3._svg = document.createElementNS(ns, 'svg'); O3._svg.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden');
    O3._pathEl = document.createElementNS(ns, 'path'); O3._svg.appendChild(O3._pathEl); document.body.appendChild(O3._svg);
  }
  O3._pathEl.setAttribute('d', DATA.CIRCUITS[tid].d);
  const len = O3._pathEl.getTotalLength(); const pts = [];
  for (let i = 0; i < n; i++) { const p = O3._pathEl.getPointAtLength(len * i / n); pts.push([p.x, p.y]); }
  return { pts, len };
};
// Curvatura com sinal ao longo de uma polilinha fechada, suavizada (gaussiana) para representar o arco
// que o carro faz na curva — e não os vértices do traçado de origem.
O3.curvature = function (pts, ds, sigmaM) {
  const N = pts.length; const d = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N], c = pts[(i + 2) % N];
    const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]), h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let x = h2 - h1; while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI;
    d[(i + 1) % N] = x / ds;
  }
  const sg = Math.max(1, sigmaM / ds); const R = Math.ceil(sg * 3); const wts = []; let ws = 0;
  for (let k = -R; k <= R; k++) { const w = Math.exp(-(k * k) / (2 * sg * sg)); wts.push(w); ws += w; }
  const out = new Float64Array(N);
  for (let i = 0; i < N; i++) { let acc = 0; for (let k = -R; k <= R; k++) acc += d[(i + k + N) % N] * wts[k + R]; out[i] = acc / ws; }
  return out; // >0: curva para o lado da normal (-tz, tx)
};
// trajetória de menor curvatura (como o piloto faz: abre na entrada, toca a zebra de dentro no ápice e abre na saída):
// "elástico" puxado entre vizinhos cada vez mais próximos, preso entre as bordas lo..hi (desvio lateral, + = direita)
O3.minCurv = function (P, tang, lo, hi, ds) {
  const N = P.length; const n = new Float64Array(N); const X = P.map((p) => [p[0], p[1]]);
  for (const m of [120, 60, 30, 15, 8, 4]) { const s = Math.max(1, Math.round(m / ds));
    for (let it = 0; it < 30; it++) for (let j = 0; j < N; j++) { const a = X[(j - s + N) % N], b = X[(j + s) % N]; const nx = -tang[j][1], nz = tang[j][0];
      const v = U.clamp(((a[0] + b[0]) / 2 - P[j][0]) * nx + ((a[1] + b[1]) / 2 - P[j][1]) * nz, lo[j], hi[j]); n[j] = v; X[j][0] = P[j][0] + nx * v; X[j][1] = P[j][1] + nz * v; } }
  return n;
};
// aderência e potência de um F1 em função da velocidade (m/s): curva com mais carga aerodinâmica quanto mais rápido;
// freada de ~2,5 g nas lentas a ~5 g a 300 km/h; aceleração limitada pela tração em baixa e pela potência e arrasto em alta
O3.vCorner = (k) => { k = Math.abs(k); return k <= 0.0061 ? 95 : Math.min(95, Math.sqrt(26 / (k - 0.006))); }; // a lateral = 26 + 0,006·v² (3 g a 100 km/h, 4,5 g a 200)
O3.aBrake = (v) => 22 + 0.0045 * v * v;
O3.aAcc = (v) => Math.max(0.3, Math.min(11, 940 / Math.max(v, 1)) - 0.00135 * v * v);
O3.profile = function (tid) {
  if (O3._prof[tid]) return O3._prof[tid];
  const tr = DATA.TRACKS.find((t) => t.id === tid) || { km: 5 };
  const N = 1000; const { pts, len } = O3.samplePath(tid, N);
  const k = tr.km * 1000 / len; const ds = tr.km * 1000 / N;
  const P = pts.map(([x, y]) => [x * k, y * k]);
  const kap = O3.curvature(P, ds, 16);
  // vGeo: perfil antigo, só para o cenário (onde há curva, zebra, escape), para não mudar a cara das pistas
  const vGeo = new Float64Array(N);
  for (let i = 0; i < N; i++) vGeo[i] = Math.max(16, Math.min(93, Math.sqrt(40 / Math.max(1e-6, Math.abs(kap[i])))));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < N * 2; i++) { const j = i % N, p = (i - 1) % N; vGeo[j] = Math.min(vGeo[j], Math.sqrt(vGeo[p] * vGeo[p] + 2 * 11 * ds)); }
    for (let i = N * 2; i > 0; i--) { const j = i % N, nx = (i + 1) % N; vGeo[j] = Math.min(vGeo[j], Math.sqrt(vGeo[nx] * vGeo[nx] + 2 * 42 * ds)); }
  }
  // v: velocidade dos carros, na curvatura da trajetória ideal (largura real de cada pista) e com freada/aceleração de F1
  const tg = P.map((_, i) => { const a = P[(i - 1 + N) % N], b = P[(i + 1) % N]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  const circ = DATA.CIRCUITS[tid] || {}; const nV = circ.wl ? circ.wl.length : 0; const wv = (arr, i) => (nV ? U.clamp(arr[Math.floor((i / N) * nV) % nV], 3.6, 9.5) : 6) - O3.CAR_EDGE;
  const nl = O3.minCurv(P, tg, Array.from({ length: N }, (_, i) => -wv(circ.wl, i)), Array.from({ length: N }, (_, i) => wv(circ.wr, i)), ds);
  const kapL = O3.curvature(P.map((p, i) => [p[0] - tg[i][1] * nl[i], p[1] + tg[i][0] * nl[i]]), ds, 12);
  const v = new Float64Array(N);
  for (let i = 0; i < N; i++) v[i] = Math.max(16, O3.vCorner(kapL[i]));
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < N * 2; i++) { const j = i % N, p = (i - 1) % N; v[j] = Math.min(v[j], Math.sqrt(v[p] * v[p] + 2 * O3.aAcc(v[p]) * ds)); }
    for (let i = N * 2; i > 0; i--) { const j = i % N, nx = (i + 1) % N; v[j] = Math.min(v[j], Math.sqrt(v[nx] * v[nx] + 2 * O3.aBrake(v[nx]) * ds)); }
  }
  const tau = new Float64Array(N + 1); let t = 0;
  for (let i = 0; i < N; i++) { tau[i] = t; t += ds / v[i]; }
  tau[N] = t;
  for (let i = 0; i <= N; i++) tau[i] /= t;
  // entrada dos boxes: início do trecho reto antes da linha (entre 150 e 400 m antes)
  let back = 0; const maxB = Math.round(400 / ds), minB = Math.round(150 / ds);
  while (back < maxB && Math.abs(kap[(N - back - 1) % N]) < 1 / 300) back++;
  back = Math.max(back, minB);
  const pitInD = 1 - back / N, pitInT = tau[N - back];
  return (O3._prof[tid] = { N, v, vGeo, tau, lapTime: t, len: tr.km * 1000, pitInD, pitInT });
};
// fração de tempo da volta → fração de distância
O3.toDist = function (prof, f) {
  f = ((f % 1) + 1) % 1;
  let lo = 0, hi = prof.N;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (prof.tau[mid] <= f) lo = mid; else hi = mid; }
  const span = prof.tau[lo + 1] - prof.tau[lo];
  return (lo + (span > 0 ? (f - prof.tau[lo]) / span : 0)) / prof.N;
};
O3.speedAt = (prof, d) => prof.v[Math.floor((((d % 1) + 1) % 1) * prof.N) % prof.N];

// ---------- Carregamento ----------

// Estado do safety car (compartilhado entre o mapa 2D e o 3D). Tempo em segundos de corrida.
O3.sc = { phase: 'park', d: 0, gap: 150, k: 0 };
O3.scUpdate = function (dists, prof, R, dtSim) {
  const st = O3.sc; const L = prof.L || (W.track().km * 1000); const wrap = (x) => ((x % 1) + 1) % 1;
  const lead = R.order.map((id) => R.cars.find((c) => c.id === id)).find((c) => c && !c.dnf && !c._inPit) || R.cars[0];
  if (R.lap === 0) { st.phase = 'park'; return st; }
  const ld = dists[lead.id]; if (ld === undefined) return st;
  const deployed = !!(R.sc && R.sc.type === 'SC') && !R.finished;
  const pitIn = prof.pitInD, span = 1 - prof.pitInD;
  if (deployed && (st.phase === 'park' || st.phase === 'pit')) { st.phase = 'out'; st.gap = 160; st.d = wrap(ld + st.gap / L); }
  if (st.phase === 'out') {
    if (!deployed) st.phase = 'in';
    st.gap += (60 - st.gap) * (1 - Math.exp(-0.12 * dtSim)); st.d = wrap(ld + st.gap / L);
  } else if (st.phase === 'in') { // apaga as luzes, abre distância e entra no pit lane na próxima passagem
    const before = st.d; st.gap += 22 * dtSim; const nd = wrap(ld + st.gap / L);
    if (wrap(nd - pitIn) < wrap(before - pitIn) && wrap(before - pitIn) > 0.5) { st.phase = 'pit'; st.k = 0; st.d = pitIn; } else st.d = nd;
  } else if (st.phase === 'pit') {
    st.k += (20 * dtSim) / Math.max(50, span * L); st.d = pitIn + span * Math.min(0.93, st.k);
    if (st.k >= 0.93) st.phase = 'park';
  }
  return st;
};

O3.FX_BASE = ['vendor/three/examples/js/', 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/'];
O3.FX_LIBS = ['shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'shaders/FXAAShader.js', 'shaders/GammaCorrectionShader.js',
  'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/ShaderPass.js', 'postprocessing/UnrealBloomPass.js'];
O3.script = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.head.appendChild(s); });
// tenta cada endereço em ordem (cópia local primeiro, depois a CDN)
O3.scriptAny = (srcs) => srcs.reduce((p, src) => p.catch(() => O3.script(src)), Promise.reject(new Error('start')));
O3.load = function () {
  if (window.THREE && O3._fxTried) return Promise.resolve();
  if (O3._loadP) return O3._loadP;
  O3._loadP = (window.THREE ? Promise.resolve() : O3.scriptAny(O3.LIB)).then(async () => {
    // efeitos de imagem (brilho das luzes e antisserrilhado); sem eles o 3D funciona do mesmo jeito
    try { for (const f of O3.FX_LIBS) await O3.scriptAny(O3.FX_BASE.map((b) => b + f)); O3.fx = !!(THREE.EffectComposer && THREE.UnrealBloomPass); } catch (e) { O3.fx = false; }
    O3._fxTried = true;
  });
  return O3._loadP;
};
// ---------- Relevo real ----------
// js/terrain/<pista>.js: altura da pista a cada ~10 m (telemetria da F1) e terreno ao redor (DEM), em dm.
// Carrega só quando o 3D da pista abre; se falhar, a pista fica plana como antes.
O3._terr = {};
O3.terrainLoaded = function (tid) {
  if ((DATA.TERRAIN && DATA.TERRAIN[tid]) || O3._terr[tid] === 'fail') return true;
  if (!O3._terr[tid]) { O3._terr[tid] = 'loading'; O3.script('js/terrain/' + tid + '.js').catch(() => { O3._terr[tid] = 'fail'; }); }
  return false;
};
O3.terrainData = function (tid) {
  const raw = DATA.TERRAIN && DATA.TERRAIN[tid]; if (!raw) return null;
  if (raw._dec) return raw._dec;
  const dec = (b) => { const s = atob(b); const a = new Int16Array(s.length / 2); for (let i = 0; i < a.length; i++) { const v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8); a[i] = v > 32767 ? v - 65536 : v; } return Float32Array.from(a, (v) => v / 10); };
  const grid = (g) => ({ ...g, h: dec(g.h) });
  const i16 = (b) => { if (!b) return new Int16Array(0); const s = atob(b); const a = new Int16Array(s.length / 2); for (let i = 0; i < a.length; i++) { const v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8); a[i] = v > 32767 ? v - 65536 : v; } return a; };
  // polígonos: [nAnéis, valor, (n, x, z, ...)*] com coordenadas em 0,5 m
  const polysOf = (a) => { const out = []; let i = 0; while (i < a.length) { const nr = a[i++], val = a[i++]; const rings = []; for (let r = 0; r < nr; r++) { const n = a[i++]; const ring = []; for (let k = 0; k < n; k++) { ring.push([a[i] / 2, a[i + 1] / 2]); i += 2; } rings.push(ring); } out.push({ val, rings }); } return out; };
  const bld = []; { const a = i16(raw.bld); let i = 0; while (i < a.length) { const n = a[i], h = a[i + 1] / 10, col = a[i + 2], rc = a[i + 3], kind = a[i + 4]; i += 5; const pts = []; for (let k = 0; k < n; k++) { pts.push([a[i] / 2, a[i + 1] / 2]); i += 2; } let ar = 0, cx = 0, cz = 0; for (let k = 0; k < n; k++) { const [x1, z1] = pts[k], [x2, z2] = pts[(k + 1) % n]; ar += x1 * z2 - x2 * z1; cx += x1; cz += z1; } bld.push({ h, col, rc, shape: (kind >> 4) - 1, sty: kind & 15, pts, area: Math.abs(ar) / 2, cx: cx / n, cz: cz / n }); } }
  const tp = i16(raw.trees);
  // arquibancadas reais: [n, altura dm, x, z, ...]
  const gst = []; { const a = i16(raw.gst); let i = 0; while (i < a.length) { const n = a[i], h = a[i + 1] / 10; i += 2; const pts = []; for (let k = 0; k < n; k++) { pts.push([a[i] / 2, a[i + 1] / 2]); i += 2; } gst.push({ h, pts }); } }
  bld.forEach((b) => { if (b.h < 0) { b.h = -b.h; b.over = true; } }); // altura negativa = prédio em cima de túnel
  return (raw._dec = { track: dec(raw.track), inner: grid(raw.inner), outer: grid(raw.outer), sea: raw.sea, gst,
    walls: raw.wal ? (() => { const a = i16(raw.wal), M = a.length / 4; return { M, w: [a.subarray(0, M), a.subarray(M, 2 * M)], f: [a.subarray(2 * M, 3 * M), a.subarray(3 * M)] }; })() : null,
    tun: raw.tun || [], over: raw.over || [], sand: polysOf(i16(raw.sand)).map((f) => ({ kind: f.val, rings: f.rings })),
    bld, water: polysOf(i16(raw.water)).map((w) => ({ level: w.val / 10, rings: w.rings })), forest: polysOf(i16(raw.forest)).map((f) => ({ kind: f.val, rings: f.rings })), trees: Float32Array.from(tp, (v) => v / 2) });
};
// altura bilinear numa grade regular (null fora dela)
O3.gridAt = (g, x, z) => {
  const fx = (x - g.x0) / g.step, fz = (z - g.z0) / g.step; if (fx < 0 || fz < 0 || fx > g.nx - 1 || fz > g.nz - 1) return null;
  const ix = Math.min(g.nx - 2, Math.floor(fx)), iz = Math.min(g.nz - 2, Math.floor(fz)), u = fx - ix, v = fz - iz, h = g.h, n = g.nx;
  return (h[iz * n + ix] * (1 - u) + h[iz * n + ix + 1] * u) * (1 - v) + (h[(iz + 1) * n + ix] * (1 - u) + h[(iz + 1) * n + ix + 1] * u) * v;
};
O3.demAt = (TR, x, z) => { const a = O3.gridAt(TR.inner, x, z); if (a !== null) return a; const o = TR.outer; const b = O3.gridAt(o, U.clamp(x, o.x0, o.x0 + (o.nx - 1) * o.step), U.clamp(z, o.z0, o.z0 + (o.nz - 1) * o.step)); return b; };
// marca as células de uma grade regular que ficam dentro de um polígono (com buracos)
O3.raster = function (g, rings, fn) {
  let zmin = 1e9, zmax = -1e9; for (const r of rings) for (const [, z] of r) { zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
  const i0 = Math.max(0, Math.ceil((zmin - g.z0) / g.step)), i1 = Math.min(g.nz - 1, Math.floor((zmax - g.z0) / g.step));
  for (let iz = i0; iz <= i1; iz++) {
    const z = g.z0 + iz * g.step; const xs = [];
    for (const r of rings) for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xa, za] = r[a], [xb, zb] = r[b]; if ((za > z) !== (zb > z)) xs.push(xa + (z - za) / (zb - za) * (xb - xa)); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) { const a = Math.max(0, Math.ceil((xs[k] - g.x0) / g.step)), b = Math.min(g.nx - 1, Math.floor((xs[k + 1] - g.x0) / g.step)); for (let ix = a; ix <= b; ix++) fn(iz * g.nx + ix); }
  }
};
// Campo de alturas do chão: até 45 m da pista segue a altura da pista; de 45 a 200 m passa para o terreno real.
// Distância à pista por transformada de distância em duas passadas (vizinho mais próximo propagado).
O3.heightField = function (TR, P, trY, N, step, margin) {
  let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; for (const [x, z] of P) { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); }
  const x0 = mnx - margin, z0 = mnz - margin; const nx = Math.ceil((mxx - mnx + 2 * margin) / step) + 1, nz = Math.ceil((mxz - mnz + 2 * margin) / step) + 1;
  const near = new Int32Array(nx * nz).fill(-1), dist = new Float32Array(nx * nz).fill(1e9);
  const tryC = (c, ix, iz, j) => { const d = Math.hypot(x0 + ix * step - P[j][0], z0 + iz * step - P[j][1]); if (d < dist[c]) { dist[c] = d; near[c] = j; } };
  for (let j = 0; j < N; j++) { const ix = Math.round((P[j][0] - x0) / step), iz = Math.round((P[j][1] - z0) / step); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const X = ix + a, Z = iz + b; if (X >= 0 && Z >= 0 && X < nx && Z < nz) tryC(Z * nx + X, X, Z, j); } }
  const pass = (nb, rev) => { for (let s = 0; s < nx * nz; s++) { const c = rev ? nx * nz - 1 - s : s; const ix = c % nx, iz = (c - ix) / nx;
    for (const [a, b] of nb) { const X = ix + a, Z = iz + b; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; const j = near[Z * nx + X]; if (j >= 0) tryC(c, ix, iz, j); } } };
  pass([[-1, 0], [0, -1], [-1, -1], [1, -1]], false); pass([[1, 0], [0, 1], [1, 1], [-1, 1]], true);
  // cruzamentos em níveis diferentes (ponte de Suzuka): perto do trecho de baixo, o chão fica na altura dele
  const r = Math.ceil(12 / step), far = Math.max(20, Math.round(N * 0.03));
  for (let j = 0; j < N; j++) { const ix = Math.round((P[j][0] - x0) / step), iz = Math.round((P[j][1] - z0) / step);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const X = ix + a, Z = iz + b; if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue; const c = Z * nx + X; const s = near[c]; if (s < 0) continue;
      let di = Math.abs(s - j); di = Math.min(di, N - di); const d = Math.hypot(x0 + X * step - P[j][0], z0 + Z * step - P[j][1]);
      if (di > far && d < 12 && trY[j] < trY[s] - 1) { near[c] = j; dist[c] = d; } } }
  const sstep = (a, b, x) => { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const h = new Float32Array(nx * nz);
  for (let c = 0; c < nx * nz; c++) { const ix = c % nx, iz = (c - ix) / nx; const ht = trY[near[c]]; const w = sstep(45, 200, dist[c]); h[c] = ht + (O3.demAt(TR, x0 + ix * step, z0 + iz * step) - ht) * w; }
  const g = { x0, z0, step, nx, nz, h, dist };
  const wat = new Uint8Array(nx * nz), og = TR.outer, owat = new Uint8Array(og.nx * og.nz);
  for (const w of TR.water) {
    O3.raster(g, w.rings, (c) => { if (dist[c] > 30) { wat[c] = 1; h[c] = Math.min(h[c], w.level - 1.5); } });
    O3.raster(og, w.rings, (c) => { owat[c] = 1; og.h[c] = Math.min(og.h[c], w.level - 1.5); });
    O3.raster(TR.inner, w.rings, (c) => { TR.inner.h[c] = Math.min(TR.inner.h[c], w.level - 1.5); });
  }
  const cellOf = (gg, x, z) => { const ix = Math.round((x - gg.x0) / gg.step), iz = Math.round((z - gg.z0) / gg.step); return ix < 0 || iz < 0 || ix >= gg.nx || iz >= gg.nz ? -1 : iz * gg.nx + ix; };
  const waterAt = (x, z) => { const c = cellOf(g, x, z); if (c >= 0) return !!wat[c]; const o = cellOf(og, x, z); return o >= 0 && !!owat[o]; };
  return { g, waterAt, cellOf, H: (x, z) => { const v = O3.gridAt(g, x, z); return v !== null ? v : O3.demAt(TR, x, z); } };
};
// Assenta no relevo tudo o que foi montado no plano (prédios, arquibancadas, árvores, placas...):
// cada vértice sobe a altura do chão no seu (x, z), então paredes continuam na vertical.
O3.elevate = function (T, objs, H) {
  const done = new Set(), v = new T.Vector3(), inv = new T.Matrix4(), m = new T.Matrix4();
  for (const root of objs) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (o.userData.noElev) return;
      if (o.isInstancedMesh) { for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const e = m.elements; e[13] += H(e[12], e[14]); o.setMatrixAt(i, m); } o.instanceMatrix.needsUpdate = true; return; }
      if (!o.isMesh) return;
      if (done.has(o.geometry)) o.geometry = o.geometry.clone();
      done.add(o.geometry); inv.copy(o.matrixWorld).invert();
      const pa = o.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); v.y += H(v.x, v.z); v.applyMatrix4(inv); pa.setXYZ(i, v.x, v.y, v.z); }
      pa.needsUpdate = true; o.geometry.computeBoundingSphere(); o.geometry.computeBoundingBox();
    });
  }
};
// materiais iguais criados separados (uma placa, um poste...) contam como um só na hora de juntar malhas
O3.matKey = (m) => (m.isShaderMaterial ? m.uuid
  : [m.type, m.color && m.color.getHex(), m.emissive && m.emissive.getHex(), m.emissiveIntensity, m.map && m.map.uuid, m.bumpMap && m.bumpMap.uuid, m.roughnessMap && m.roughnessMap.uuid, m.normalMap && m.normalMap.uuid, m.alphaMap && m.alphaMap.uuid,
    m.side, m.transparent, m.opacity, m.alphaTest, m.vertexColors, m.depthWrite, m.depthTest, m.fog, m.flatShading, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.roughness, m.metalness, m.envMapIntensity, m.shininess, m.blending, m.toneMapped].join('|'));
// junta as malhas paradas do cenário (placas, postes, arquibancadas, prédios...) em poucas malhas por
// material e por quadrante de 600 m: centenas de chamadas de desenho viram dezenas, sem mudar nada na imagem
O3.bake = function (T, scene, objs, keep) {
  const groups = new Map(), drop = [];
  for (const root of objs) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || keep.has(o) || Array.isArray(o.material) || !o.visible) return;
      const g = o.geometry, pa = g.attributes.position; if (!pa || pa.count > 6000 || g.morphAttributes.position) return;
      if (o.material.transparent) { if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox.clone().applyMatrix4(o.matrixWorld); if (bb.max.y - bb.min.y > 0.5) return; } // transparente só se for plano (lagos, manchas no chão): não há o que ordenar
      const sig = Object.keys(g.attributes).sort().map((n) => n + g.attributes[n].itemSize).join(',');
      if (!g.boundingSphere) g.computeBoundingSphere(); (O3._bv || (O3._bv = new T.Vector3())).copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld); // centro real (há malhas montadas já em coordenadas do mundo)
      const key = [O3.matKey(o.material), o.castShadow, o.receiveShadow, o.renderOrder, sig, Math.floor(O3._bv.x / 600), Math.floor(O3._bv.z / 600)].join('|');
      if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o);
    });
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const gs = list.map((o) => { let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
      if (o.matrixWorld.determinant() < 0) { const n = g.attributes.position.count; for (const a of Object.values(g.attributes)) { const s = a.itemSize, arr = a.array; for (let i = 0; i < n; i += 3) for (let c = 0; c < s; c++) { const t = arr[(i + 1) * s + c]; arr[(i + 1) * s + c] = arr[(i + 2) * s + c]; arr[(i + 2) * s + c] = t; } } }
      return g; });
    const out = new T.BufferGeometry(); let n = 0; gs.forEach((g) => (n += g.attributes.position.count));
    for (const name of Object.keys(gs[0].attributes)) { const s = gs[0].attributes[name].itemSize, arr = new Float32Array(n * s); let o = 0; for (const g of gs) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; } out.setAttribute(name, new T.BufferAttribute(arr, s)); }
    gs.forEach((g) => g.dispose()); out.computeBoundingSphere();
    const a = list[0]; const m = new T.Mesh(out, a.material); m.castShadow = a.castShadow; m.receiveShadow = a.receiveShadow; m.renderOrder = a.renderOrder; m.userData.noElev = true; scene.add(m);
    drop.push(...list);
  }
  for (const o of drop) { o.parent.remove(o); o.geometry.dispose(); }
  // grupos que ficaram vazios saem da cena (menos nós para percorrer a cada quadro)
  const empty = (o) => o.children.length === 0 && !o.isMesh && !o.isLight && !o.isPoints && !o.isSprite && !o.isLine && !o.isCamera;
  for (const root of objs) if (root.parent && empty(root)) root.parent.remove(root); else root.traverse((o) => { o.children.filter(empty).forEach((c) => o.remove(c)); });
};
// divide cada grupo de instâncias (árvores, postes, arquibancadas...) em blocos de 500 m: o three.js só descarta
// uma InstancedMesh inteira, então sem isso as 6000 árvores eram desenhadas sempre, inclusive na passada de sombra
O3.chunkInstances = function (T, scene) {
  const m = new T.Matrix4(), v = new T.Vector3(), out = [];
  for (const o of scene.children.slice()) {
    if (!o.isInstancedMesh || o.count < 64 || !o.matrix.equals(m.identity())) continue;
    const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const r0 = g.boundingSphere.radius + g.boundingSphere.center.length();
    const cells = new Map();
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const k = Math.floor(m.elements[12] / 500) + ',' + Math.floor(m.elements[14] / 500); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
    if (cells.size < 2) continue;
    for (const ids of cells.values()) {
      const view = (src) => { const g2 = new T.BufferGeometry(); g2.setIndex(src.index); for (const n in src.attributes) g2.setAttribute(n, src.attributes[n]); g2.groups = src.groups; return g2; };
      const g2 = view(g), lo = o.userData.lowGeo ? view(o.userData.lowGeo) : null;
      const c = new T.InstancedMesh(g2, o.material, ids.length); const box = new T.Box3(); let sc = 1;
      ids.forEach((id, k) => { o.getMatrixAt(id, m); c.setMatrixAt(k, m); box.expandByPoint(v.setFromMatrixPosition(m)); sc = Math.max(sc, m.getMaxScaleOnAxis()); if (o.instanceColor) { c.setColorAt(k, new T.Color().fromArray(o.instanceColor.array, id * 3)); } });
      g2.boundingSphere = box.getBoundingSphere(new T.Sphere()); g2.boundingSphere.radius += r0 * sc; if (lo) lo.boundingSphere = g2.boundingSphere;
      Object.assign(c, { castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder }); c.userData = {}; scene.add(c);
      out.push({ m: c, hi: g2, lo, hide: !!o.userData.farHide, ctr: g2.boundingSphere.center, r: g2.boundingSphere.radius, maxD: !lo && r0 * sc < 6 ? 800 : 1e9 }); // peças miúdas (postes, placas) somem de longe
    }
    scene.remove(o);
  }
  return out;
};
// a cada quadro: bloco longe da câmera usa a versão simples (copa com menos faces, sem tronco); além da névoa, nem desenha
O3.chunkLod = function (chunks, cam, fogFar) {
  for (const k of chunks) { const d = Math.max(0, Math.hypot(k.ctr.x - cam.x, k.ctr.z - cam.z) - k.r);
    const far = d > 250; k.m.visible = d < Math.min(fogFar, k.maxD) && !(far && k.hide); if (k.lo) k.m.geometry = far ? k.lo : k.hi; }
};
// qualidade gráfica: 'alta' (reflexos, brilho, sombras suaves) ou 'leve'
O3.quality = (() => { try { return localStorage.getItem('f1sim-gfx') || 'alta'; } catch (e) { return 'alta'; } })();
O3.setQuality = (q) => { O3.quality = q; try { localStorage.setItem('f1sim-gfx', q); } catch (e) { /* sem armazenamento */ } O3.trackId = null; };

O3.setMode = function (mode) {
  O3.mode = mode;
  if (mode === '2d') return;
  if (!window.THREE || !O3._fxTried) {
    O3.loading = true;
    O3.load().then(() => { O3.loading = false; UI.render(); }).catch(() => { O3.loading = false; O3.failed = true; O3.mode = '2d'; UI.flash('Não foi possível carregar o 3D (sem internet?).', 'warn'); });
  }
};

// ---------- Utilidades de construção ----------
O3.LIVERY = {
  mer: ['#27f4d2', '#101214'], fer: ['#e8002d', '#ffd400'], rbr: ['#1b2550', '#e8002d'], mcl: ['#ff8000', '#16181b'],
  rb: ['#eef0f5', '#2b4bd6'], alp: ['#ff87bc', '#0a5ac8'], haa: ['#eceeef', '#d71920'], aud: ['#a7adb4', '#ff2d00'],
  wil: ['#0d2c6c', '#64c4ff'], amr: ['#0b5e46', '#cedc00'], cad: ['#16171a', '#f2f2f2'],
};
O3.TYRE_COLOR = { S: 0xff2a2a, M: 0xffd23b, H: 0xf2f2f2, I: 0x2fd16a, W: 0x2f7dff };

O3.canvasTex = function (w, h, draw, repeat = true) {
  const T = THREE; const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; }
  t.anisotropy = 8; t.encoding = T.sRGBEncoding; return t;
};
O3.noise = (g, w, h, base, amp, n) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = (Math.random() - 0.5) * amp; g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
};
O3.textures = function (th) {
  const T = THREE; const night = th.time === 'night';
  const tex = {};
  tex.asphalt = O3.canvasTex(512, 512, (g, w, h) => {
    O3.noise(g, w, h, '#36383d', 0.26, 42000);
    for (let i = 0; i < 2600; i++) { const v = Math.random(); g.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.12 + Math.random() * 0.2})` : `rgba(210,210,215,${0.05 + Math.random() * 0.1})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5 + Math.random() * 2.5, 1.5 + Math.random() * 2.5); }
    // remendos e emendas do asfalto
    for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '90,92,98'},.07)`; g.fillRect(Math.random() * w, Math.random() * h, 40 + Math.random() * 120, 30 + Math.random() * 90); }
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, h * 0.62); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.62 + (Math.random() - 0.5) * 3); g.stroke();
  });
  tex.asphalt.repeat.set(1.45, 1); // a faixa tem ~13 m de largura e o ladrilho 9 m de comprimento: grão sem esticar
  if (O3.quality === 'alta') { // relevo do agregado (bump) e brilho irregular (rugosidade): pedrinhas que pegam luz
    const grain = (g, w, h, base, amp) => { O3.noise(g, w, h, base, amp, 60000); for (let i = 0; i < 3500; i++) { const r = 0.6 + Math.random() * 1.1; g.fillStyle = `rgba(255,255,255,${0.1 + Math.random() * 0.25})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, r, 0, 6.3); g.fill(); } };
    tex.asphaltBump = O3.canvasTex(512, 512, (g, w, h) => grain(g, w, h, '#707070', 0.5));
    tex.asphaltRough = O3.canvasTex(512, 512, (g, w, h) => { grain(g, w, h, '#d4d4d4', 0.25); for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 60 + Math.random() * 160, 40 + Math.random() * 120); } });
    for (const t of [tex.asphaltBump, tex.asphaltRough]) { t.encoding = T.LinearEncoding; t.repeat.copy(tex.asphalt.repeat); }
  }
  // borracha da trajetória (faixa escura) e marcas de pneu nas freadas
  tex.rubber = O3.canvasTex(64, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(10,10,12,0)'); gr.addColorStop(0.3, 'rgba(10,10,12,.5)'); gr.addColorStop(0.7, 'rgba(10,10,12,.5)'); gr.addColorStop(1, 'rgba(10,10,12,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; g.fillRect(8 + Math.random() * (w - 16), Math.random() * h, 1.5, 20 + Math.random() * 60); }
  });
  // barreira Tecpro: blocos encaixados, alternando duas cores
  tex.tecpro = O3.canvasTex(256, 64, (g, w, h) => {
    const cols = th.tecpro || ['#d71920', '#f2f2f2'];
    for (let i = 0; i < 8; i++) { g.fillStyle = cols[i % 2]; g.fillRect(i * w / 8, 0, w / 8, h); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(i * w / 8, 0, 2, h); }
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  tex.concrete = O3.canvasTex(128, 32, (g, w, h) => { O3.noise(g, w, h, '#b9bcc0', 0.18, 1500); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 3, w, 3); });
  const kc = th.kerb || ['#d6121a', '#f4f4f4'];
  const kerbTex = (cols, rect) => O3.canvasTex(64, 128, (g, w, h) => {
    if (rect) { let y = 0, k = 0; const seq = [10, 22, 14, 30, 12, 18, 22]; while (y < h) { const l = seq[k % seq.length]; g.fillStyle = cols[k % cols.length]; g.fillRect(0, y, w, l); y += l; k++; } }
    else { const n = cols.length; cols.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, (i * h) / n, w, h / n); }); }
    for (let y = 0; y < h; y += 8) { g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(0, y + 2, w, 1); } g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(w - 6, 0, 6, h); });
  tex.kerbExit = th.kerbExit ? kerbTex(th.kerbExit) : null;
  tex.sausage = O3.canvasTex(32, 64, (g, w, h) => { const c = th.sausage || ['#ffd400', '#1a1a1a']; g.fillStyle = c[0]; g.fillRect(0, 0, w, h); g.fillStyle = c[1]; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 4); });
  tex.kerb = kerbTex(kc, th.kerbRect);
  const gc = th.grass || [th.ground, th.ground];
  tex.grass = O3.canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = gc[0]; g.fillRect(0, 0, w, h); g.globalAlpha = 0.55; for (let i = 1; i < 8; i += 2) { g.fillStyle = gc[1]; g.fillRect(0, i * h / 8, w, h / 8); } g.globalAlpha = 1;
    g.fillStyle = 'rgba(20,30,10,.22)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,200'},${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 2); }
    if (night) { g.fillStyle = 'rgba(0,0,20,.45)'; g.fillRect(0, 0, w, h); }
  });
  tex.ground = O3.canvasTex(256, 256, (g, w, h) => { O3.noise(g, w, h, th.ground || '#5a8a40', 0.2, 12000); if (night) { g.fillStyle = 'rgba(0,0,20,.35)'; g.fillRect(0, 0, w, h); } });
  tex.gravel = O3.canvasTex(128, 128, (g, w, h) => O3.noise(g, w, h, '#cdb894', 0.35, 6000));
  tex.runoff = O3.canvasTex(128, 128, (g, w, h) => O3.noise(g, w, h, th.runoffColor || '#5d6066', th.runoffColor ? 0.1 : 0.18, 3000));
  if (th.stripes) tex.stripes = O3.canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = th.stripes[1]; g.fillRect(0, 0, w, h); g.fillStyle = th.stripes[0];
    for (let i = -h; i < w + h; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + h, h); g.lineTo(i + h, h); g.fill(); }
    O3.noise(g, 0, 0, 'rgba(0,0,0,0)', 0, 0);
  });
  tex.wall = O3.canvasTex(1024, 64, (g, w, h) => {
    const ads = th.wallAds || [['#1c3faa', '#fff', 'PADDOCK MANAGER'], ['#f4f4f4', '#d6121a', 'TEMPORADA 2027'], ['#111', '#ffb020', 'GRANDE PRÊMIO'], ['#d6121a', '#fff', 'PIT WALL']]; const n = ads.length;
    for (let i = 0; i < n; i++) { const [bg, fg, word] = ads[i]; g.fillStyle = bg; g.fillRect(i * w / n, 0, w / n, h); g.fillStyle = fg; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, i * w / n + w / n / 2, h / 2); }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h - 5, w, 5);
  });
  tex.sandstone = O3.canvasTex(256, 128, (g, w, h) => {
    O3.noise(g, w, h, '#cdb37f', 0.25, 5000); g.strokeStyle = 'rgba(90,70,40,.35)'; g.lineWidth = 2;
    for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke(); } }
    g.clearRect(0, 0, 0, 0);
  });
  tex.fence = O3.canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = th.fenceAll ? 'rgba(150,156,162,.5)' : 'rgba(200,205,210,.35)'; g.lineWidth = th.fenceAll ? 1 : 1.5;
    g.beginPath(); for (let i = -h; i < w + h; i += th.fenceAll ? 8 : 16) { g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i + h, 0); g.lineTo(i, h); } g.stroke();
  });
  const pal = (th.crowd || ['#e8002d', '#ffffff', '#ff8000', '#27f4d2', '#1b2550', '#ffd400']).concat(['#3a3f47', '#9aa1aa', '#c9ced5']);
  tex.crowd = O3.canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#2a2d33'; g.fillRect(0, 0, w, h);
    for (let y = 2; y < h; y += 8) { g.fillStyle = '#1b1e22'; g.fillRect(0, y + 5, w, 2); for (let x = 1; x < w; x += 4) { g.fillStyle = pal[Math.floor(Math.random() * pal.length)]; g.fillRect(x, y + Math.random() * 1.5, 3, 4); } }
  });
  tex.building = O3.canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#d9dde2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#20262e'; for (let x = 6; x < w; x += 22) { g.fillRect(x, 14, 16, 40); g.fillRect(x, 74, 16, 40); }
    g.fillStyle = 'rgba(120,180,255,.25)'; for (let x = 6; x < w; x += 22) g.fillRect(x, 14, 16, 12);
  });
  tex.garage = O3.canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#c9ced5'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b3038'; g.fillRect(8, 14, w - 16, h - 14); g.fillStyle = '#ffb020'; g.fillRect(0, 0, w, 8); });
  // janelas de prédios (claras de dia, acesas à noite; neon em Las Vegas)
  tex.windows = O3.canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = night ? '#0d1118' : '#ffffff'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 8) for (let x = 3; x < w; x += 8) {
      const lit = night ? Math.random() < 0.55 : false;
      g.fillStyle = night ? (lit ? (th.city && th.city.neon && Math.random() < 0.3 ? ['#ff2fb0', '#ffd400', '#3af'][Math.floor(Math.random() * 3)] : '#ffd98a') : '#141a24') : 'rgba(40,60,90,.55)';
      g.fillRect(x, y, 5, 5);
    }
  });
  // fachadas por tipo de prédio: casa (2 andares, janelas com moldura), vidro (painéis e montantes), galpão (chapa nervurada)
  const litW = () => (night && Math.random() < 0.5 ? '#ffd98a' : night ? '#141a24' : null);
  tex.house = O3.canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = night ? '#121620' : '#ffffff'; g.fillRect(0, 0, w, h);
    for (const y of [8, 40]) for (const x of [8, 40]) { g.fillStyle = night ? '#2a2f38' : '#e9e4da'; g.fillRect(x - 2, y - 2, 20, 22); g.fillStyle = litW() || 'rgba(35,50,70,.75)'; g.fillRect(x, y, 16, 18); g.fillStyle = night ? '#2a2f38' : '#d8d2c6'; g.fillRect(x + 7, y, 2, 18); }
  });
  tex.glass = O3.canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = night ? '#0c1017' : '#d8e2ea'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { g.fillStyle = litW() || (Math.random() < 0.5 ? 'rgba(40,70,100,.85)' : 'rgba(70,100,130,.8)'); g.fillRect(x + 1, y + 1, 14, 13); }
  });
  tex.panel = O3.canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = night ? '#1a1d22' : '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = night ? '#121418' : 'rgba(0,0,0,.10)'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1.5, h);
    g.fillStyle = night ? '#101215' : 'rgba(0,0,0,.18)'; g.fillRect(0, h - 4, w, 4);
  });
  tex.sky = O3.canvasTex(4, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    const stops = { night: ['#02040b', '#0c1630', '#2a3550'], dusk: ['#1c1f4a', '#c85a54', '#f2b66b'], overcast: ['#8b949e', '#b7bec6', '#d9dde1'], day: ['#2f6fb8', '#8fbfe8', '#dbe9f3'] }[th.time || 'day'];
    gr.addColorStop(0, stops[0]); gr.addColorStop(0.55, stops[1]); gr.addColorStop(1, stops[2]);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
  tex.board = (txt) => O3.canvasTex(128, 96, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#111'; g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 3);
  }, false);
  return tex;
};

O3.merge = function (parts) {
  const T = THREE; const byMat = new Map();
  for (const p of parts) {
    let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    g.applyMatrix4(p.matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!byMat.has(p.mat)) byMat.set(p.mat, []);
    byMat.get(p.mat).push(g);
  }
  const out = [];
  for (const [mat, gs] of byMat) {
    let n = 0; gs.forEach((g) => (n += g.attributes.position.count));
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0; const hasUv = !!mat.map;
    for (const g of gs) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); if (hasUv && g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    if (hasUv) geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.push(new T.Mesh(geo, mat));
  }
  return out;
};


// Céu em domo (degradê, sol e névoa no horizonte), nuvens ou estrelas, e o mapa de ambiente que dá
// reflexos realistas à pintura, ao carbono e ao metal dos carros
O3.SKY = {
  day: { top: 0x2a64b8, mid: 0x7fb2e6, hor: 0xdbe8f2, sun: 0xfff2d6, sunI: 1.0, sunDir: [0.35, 0.62, 0.7] },
  overcast: { top: 0x7d8792, mid: 0xa9b1ba, hor: 0xd2d7dc, sun: 0xffffff, sunI: 0.15, sunDir: [0.3, 0.7, 0.6] },
  dusk: { top: 0x1a1c48, mid: 0xb04a5a, hor: 0xf6a35e, sun: 0xffb070, sunI: 1.0, sunDir: [-0.8, 0.12, 0.55] },
  night: { top: 0x01030a, mid: 0x08132c, hor: 0x24304e, sun: 0xbcd0ff, sunI: 0.0, sunDir: [0.2, 0.8, 0.4] },
};
O3.atmos = function (T, renderer, scene, th) {
  const k = Object.assign({}, O3.SKY[th.time] || O3.SKY.day, th.sky); const sd = new T.Vector3(...k.sunDir).normalize(); // th.sky: cores próprias (céu enevoado de Suzuka)
  const mat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color(k.top) }, mid: { value: new T.Color(k.mid) }, hor: { value: new T.Color(k.hor) }, sunC: { value: new T.Color(k.sun) }, sunD: { value: sd }, sunI: { value: k.sunI } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 top, mid, hor, sunC, sunD; uniform float sunI; varying vec3 vD;
      void main(){ float h = clamp(vD.y, -0.2, 1.0);
        vec3 c = h < 0.12 ? mix(hor, mid, smoothstep(-0.05, 0.12, h)) : mix(mid, top, smoothstep(0.12, 0.75, h));
        float sd = max(dot(normalize(vD), sunD), 0.0);
        c += sunC * sunI * (pow(sd, 900.0) * 6.0 + pow(sd, 24.0) * 0.35 + pow(sd, 4.0) * 0.12);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const dome = new T.Mesh(new T.SphereGeometry(4000, 48, 24), mat); dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome); scene.background = null;
  // nuvens (dia/nublado/entardecer) ou estrelas (noite)
  if (th.time === 'night' && !th.noStars) { // noStars: céu sem estrelas (luz dos refletores, como em Sakhir)
    const n = 1600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 * Math.PI, v = 0.08 + Math.random() * 0.9; const r = 3800; pos[i * 3] = Math.cos(u) * Math.sqrt(1 - v * v) * r; pos[i * 3 + 1] = v * r; pos[i * 3 + 2] = Math.sin(u) * Math.sqrt(1 - v * v) * r; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    const stars = new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false, depthWrite: false })); stars.frustumCulled = false; scene.add(stars);
  } else {
    const ct = O3.canvasTex(256, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) { const x = 30 + Math.random() * (w - 60), y = 40 + Math.random() * 50, r = 14 + Math.random() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); }
    }, false);
    const tint = th.time === 'dusk' ? 0xffc2a0 : th.time === 'overcast' ? 0xd8dde2 : 0xffffff;
    const cm = new T.SpriteMaterial({ map: ct, color: tint, transparent: true, depthWrite: false, fog: false, opacity: th.time === 'overcast' ? 0.95 : 0.8 });
    const nC = th.clouds != null ? th.clouds : th.time === 'overcast' ? 60 : 26;
    for (let i = 0; i < nC; i++) { const sp = new T.Sprite(cm); const a = Math.random() * 6.28, r = 1800 + Math.random() * 1600; sp.position.set(Math.cos(a) * r, 300 + Math.random() * 520, Math.sin(a) * r); const sc = 700 + Math.random() * 900; sp.scale.set(sc, sc * 0.42, 1); sp.renderOrder = -9; scene.add(sp); }
  }
  // mapa de ambiente para reflexos (gerado uma vez a partir do próprio céu e de um "chão" da cor do lugar)
  if (O3.quality === 'alta') {
    try {
      const es = new T.Scene(); const sg = new T.SphereGeometry(60, 32, 16); const cols = []; const cT = new T.Color(k.top), cM = new T.Color(k.mid), cH = new T.Color(k.hor);
      const pa = sg.attributes.position; for (let i = 0; i < pa.count; i++) { const h = pa.getY(i) / 60; const c = h < 0.12 ? cH.clone().lerp(cM, U.clamp((h + 0.05) / 0.17, 0, 1)) : cM.clone().lerp(cT, U.clamp((h - 0.12) / 0.63, 0, 1)); cols.push(c.r, c.g, c.b); }
      sg.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      es.add(new T.Mesh(sg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      if (k.sunI > 0.3) { const sunM = new T.Mesh(new T.SphereGeometry(4, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(k.sun).multiplyScalar(6) })); sunM.position.copy(sd).multiplyScalar(50); es.add(sunM); }
      const gnd = new T.Mesh(new T.CircleGeometry(95, 24), new T.MeshBasicMaterial({ color: new T.Color(0x34353a).lerp(new T.Color(th.ground || '#5a6a4a'), 0.2).multiplyScalar(th.time === 'night' ? 0.25 : 0.7) })); gnd.rotation.x = -Math.PI / 2; gnd.position.y = -2; gnd.scale.setScalar(0.6); es.add(gnd);
      if (th.time === 'night') for (let i = 0; i < 10; i++) { const l = new T.Mesh(new T.PlaneGeometry(14, 4), new T.MeshBasicMaterial({ color: 0xfff1d0, side: T.DoubleSide })); const a = i / 10 * 6.28; l.position.set(Math.cos(a) * 60, 22, Math.sin(a) * 60); l.lookAt(0, 0, 0); es.add(l); }
      const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.02, 0.1, 200).texture; pm.dispose();
    } catch (e) { scene.environment = null; }
  }
  return { dome, sunDir: sd };
};

// Pós-processamento: brilho das luzes (bloom), antisserrilhado e correção de cor
O3.makeComposer = function (T, renderer, scene, camera, th) {
  if (!O3.fx || O3.quality !== 'alta') return null;
  try {
    const comp = new T.EffectComposer(renderer);
    comp.addPass(new T.RenderPass(scene, camera));
    const night = th.time === 'night';
    const bloom = new T.UnrealBloomPass(new T.Vector2(512, 512), night ? 0.7 : 0.3, night ? 0.5 : 0.35, night ? 0.86 : 0.92);
    comp.addPass(bloom);
    const fxaa = new T.ShaderPass(T.FXAAShader); comp.addPass(fxaa);
    comp.addPass(new T.ShaderPass(T.GammaCorrectionShader));
    return { comp, fxaa, bloom };
  } catch (e) { return null; }
};

// ---------- Construção da cena ----------
// ---------- Construção da cena ----------
O3.THEME_DEFAULT = { time: 'day', ground: '#4e8a3a', grass: ['#4f8f3b', '#5a9a43'], runoff: 'asphalt', trees: 'decid', treeDensity: 0.6 };
O3.build = function (tid) {
  const T = THREE; const tr = W.track();
  O3.dispose();
  const th = Object.assign({}, O3.THEME_DEFAULT, (DATA.THEMES || {})[tid] || {});
  const night = th.time === 'night', dusk = th.time === 'dusk', overcast = th.time === 'overcast';
  const street = O3.STREET.includes(tid);
  let renderer;
  try { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true }); /* evita o pisca-pisca entre asfalto, zebra e escape ao longe */ } catch (e) { O3.failed = true; O3.mode = '2d'; UI.flash('Seu navegador não liberou WebGL para o 3D.', 'warn'); return; }
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = night ? 1.15 : dusk ? 1.05 : 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const tex = O3.textures(th);
  const scene = new T.Scene();
  const atm = O3.atmos(T, renderer, scene, th);
  const fogC = { night: 0x0c1630, dusk: 0xd08a6a, overcast: 0xb7bec6, day: 0xc6dcec }[th.time] || 0xc6dcec;
  scene.fog = new T.Fog(fogC, night ? 260 : 320, th.fogFar || (night ? 1400 : overcast ? 1300 : 2200));
  scene.fog.color.setHex((th.sky && th.sky.hor) || (O3.SKY[th.time] || O3.SKY.day).hor);
  scene.add(new T.HemisphereLight(night ? 0x9fb3e0 : dusk ? 0xffc6a0 : 0xdfefff, night ? 0x1a2216 : 0x4c6a3c, night ? 0.9 : overcast ? 0.95 : 0.75));
  const sun = new T.DirectionalLight(night ? 0xfff1d6 : dusk ? 0xffa36b : 0xfff6e8, night ? 0.75 : overcast ? 0.55 : dusk ? 1.0 : 1.25);
  sun.castShadow = !overcast; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 400 }); sun.shadow.bias = -0.0004;
  scene.add(sun); scene.add(sun.target);
  const preTrack = new Set(scene.children);
  const camera = new T.PerspectiveCamera(70, 16 / 9, 0.05, 9000);
  const fx = O3.makeComposer(T, renderer, scene, camera, th);
  if (O3.quality !== 'alta') { renderer.shadowMap.type = T.PCFShadowMap; renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio || 1)); }

  // amostras do traçado em metros
  const L = tr.km * 1000; const N = Math.min(3000, Math.round(L / 2.2));
  const { pts, len } = O3.samplePath(tid, N); const k = L / len;
  let P = pts.map(([x, y]) => [x * k, y * k]);
  { const dsq = L / N; // arredonda só vértices muito fechados (raio < 11 m)
    for (let it = 0; it < 80; it++) {
      const kp = O3.curvature(P, dsq, 3); const bad = []; for (let i = 0; i < N; i++) if (Math.abs(kp[i]) > 1 / 11) bad.push(i);
      if (!bad.length) break;
      const Q = P.map((q) => q.slice()); const mark = new Uint8Array(N);
      for (const i of bad) for (let d = -4; d <= 4; d++) mark[(i + d + N) % N] = 1;
      for (let i = 0; i < N; i++) if (mark[i]) { const a = P[(i - 1 + N) % N], b = P[(i + 1) % N]; Q[i] = [(a[0] + 2 * P[i][0] + b[0]) / 4, (a[1] + 2 * P[i][1] + b[1]) / 4]; }
      P = Q;
    } }
  const ds3 = L / N; const win = Math.max(2, Math.round(10 / ds3));
  // relevo real: altura da pista em cada estação (telemetria da F1) e terreno ao redor; sem dados, plana
  const TR = O3.terrainData(tid); const trY = new Float32Array(N); let xing = null; // xing: { up, lo } estações do cruzamento em desnível
  if (TR) { const M = TR.track.length; for (let j = 0; j < N; j++) { const f = (j / N) * M, a = Math.floor(f) % M, b = (a + 1) % M; trY[j] = TR.track[a] + (TR.track[b] - TR.track[a]) * (f - Math.floor(f)); }
    if (th.elevScale) { const m = trY.reduce((q, v) => q + v, 0) / N; for (let j = 0; j < N; j++) trY[j] = m + (trY[j] - m) * th.elevScale; } // elevScale: realça o sobe e desce (a telemetria suavizada achata as rampas)
    // cruzamento em desnível (ponte de Suzuka): a telemetria suavizada achata o pico; garante ~7 m de vão livre
    const far = Math.round(N * 0.05); let bi = -1, bj = -1, bd = 8;
    for (let i = 0; i < N; i += 2) for (let j = i + far; j < Math.min(N, i + N - far); j += 2) { const d = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]); if (d < bd) { bd = d; bi = i; bj = j; } }
    if (bi >= 0) { const [up, lo] = trY[bi] > trY[bj] ? [bi, bj] : [bj, bi]; xing = { up, lo }; const need = 7 - (trY[up] - trY[lo]);
      if (need > 0) { const r = Math.round(150 / (L / N)); for (let d = -r; d <= r; d++) trY[(up + d + N) % N] += need * 0.5 * (1 + Math.cos(Math.PI * d / r)); } } }
  // túneis reais (trechos da volta, do mapa): Mônaco, Madri, Singapura
  const tunR = TR ? TR.tun : []; const inTunF = (f) => tunR.some(([a, b]) => f >= a && f <= b); const inTun = (i) => inTunF(i / N);
  const tang = P.map((p, i) => { const a = P[(i - win + N) % N], b = P[(i + win) % N]; const dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; });
  const kap3 = O3.curvature(P, ds3, 4);
  const offs = (j, lat) => { const kk = kap3[j]; if (kk * lat <= 0) return lat; const lim = 0.8 / Math.abs(kk); return Math.sign(lat) * Math.min(Math.abs(lat), lim); };
  // larguras reais (dados por satélite) quando existem; senão, largura típica
  const circ = DATA.CIRCUITS[tid]; const nV = circ.wl ? circ.wl.length : 0; const Wc = street ? 6.2 : 7.5;
  const wAt = (arr, j) => { const f = (j / N) * nV; const a = Math.floor(f) % nV, b = (a + 1) % nV, u = f - Math.floor(f); return arr[a] + (arr[b] - arr[a]) * u; };
  const wsm = (arr) => { const out = new Float32Array(N); for (let j = 0; j < N; j++) out[j] = nV ? U.clamp(wAt(arr, j), 3.6, 9.5) : Wc; return out; };
  const WRa = wsm(circ.wr), WLa = wsm(circ.wl);
  const wR = (j) => WRa[j], wL = (j) => WLa[j];
  const W2 = nV ? U.avg(circ.wl.concat(circ.wr)) : Wc;
  // onde dois trechos da pista passam muito perto (ex.: Baku, Jeddah, Singapura), estreita o asfalto do lado
  // que encosta no outro trecho, para as duas pistas nunca se sobreporem
  { const cellW = 12, gw = new Map(); P.forEach(([x, z], i) => { const key = Math.floor(x / cellW) + ',' + Math.floor(z / cellW); if (!gw.has(key)) gw.set(key, []); gw.get(key).push(i); });
    const span = Math.ceil(70 / ds3); const lim = { 1: new Float32Array(N).fill(99), '-1': new Float32Array(N).fill(99) };
    for (let j = 0; j < N; j++) {
      const [x, z] = P[j]; const gx = Math.floor(x / cellW), gz = Math.floor(z / cellW); let best = 1e9, bi = -1;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of gw.get((gx + a) + ',' + (gz + b)) || []) {
        let dd = Math.abs(i - j); dd = Math.min(dd, N - dd); if (dd < span) continue;
        const d = Math.hypot(P[i][0] - x, P[i][1] - z); if (d < best) { best = d; bi = i; } }
      if (bi < 0 || best > 26) continue;
      const nx = -tang[j][1], nz = tang[j][0]; const sd = (P[bi][0] - x) * nx + (P[bi][1] - z) * nz > 0 ? 1 : -1;
      lim[sd][j] = Math.max(2.6, best / 2 - 0.5);
    }
    for (const sd of [1, -1]) { const arr = sd > 0 ? WRa : WLa; const L0 = lim[sd]; const ew = Math.ceil(10 / ds3);
      for (let j = 0; j < N; j++) { let m = 99; for (let d = -ew; d <= ew; d++) m = Math.min(m, L0[(j + d + N) % N]); arr[j] = Math.min(arr[j], m); } } }
  // trajetória ideal: por fora antes da curva, por dentro no ápice, por fora na saída
  const line = new Float32Array(N); const lineK = circ.src === 'telemetria' ? 0.3 : 1; // a telemetria já é a trajetória dos carros
  { const lo = new Float64Array(N), hi = new Float64Array(N); for (let j = 0; j < N; j++) { lo[j] = -(wL(j) - O3.CAR_EDGE); hi[j] = wR(j) - O3.CAR_EDGE; }
    const nl = O3.minCurv(P, tang, lo, hi, ds3); for (let j = 0; j < N; j++) line[j] = nl[j] * lineK; }
  const kapL = O3.curvature(P.map((p, j) => [p[0] - tang[j][1] * line[j], p[1] + tang[j][0] * line[j]]), ds3, 6); // curva que o carro faz de fato (rolagem)
  const prof = O3.profile(tid);
  const vAt = (i) => prof.vGeo[Math.floor((i / N) * prof.N) % prof.N]; // cenário: perfil geométrico
  const at = (d, lat = 0) => {
    const f = (((d % 1) + 1) % 1) * N; const i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f);
    const x = P[i][0] + (P[j][0] - P[i][0]) * u, z = P[i][1] + (P[j][1] - P[i][1]) * u;
    const tx = tang[i][0] + (tang[j][0] - tang[i][0]) * u, tz = tang[i][1] + (tang[j][1] - tang[i][1]) * u; const tl = Math.hypot(tx, tz) || 1;
    const la = offs(i, lat);
    return { x: x - (tz / tl) * la, z: z + (tx / tl) * la, tx: tx / tl, tz: tz / tl, j: i };
  };
  const rawAt = (d, lat) => { const p = at(d, 0); return { x: p.x - p.tz * lat, z: p.z + p.tx * lat, tx: p.tx, tz: p.tz }; };
  const cell = 16; const grid = new Map();
  P.forEach(([x, z], i) => { const key = Math.floor(x / cell) + ',' + Math.floor(z / cell); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(i); });
  const clearance = (x, z, skip, rad = 2) => {
    const gx = Math.floor(x / cell), gz = Math.floor(z / cell); let best = 1e9;
    for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) for (const i of grid.get((gx + a) + ',' + (gz + b)) || []) {
      if (skip && skip(i)) continue; const d = Math.hypot(P[i][0] - x, P[i][1] - z); if (d < best) best = d;
    }
    return best;
  };
  const nearIdx = (x, z) => { const gx = Math.floor(x / cell), gz = Math.floor(z / cell); let best = 1e9, bi = -1;
    for (let rad = 2; rad <= 12 && bi < 0; rad += 5) for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) for (const i of grid.get((gx + a) + ',' + (gz + b)) || []) { const d = Math.hypot(P[i][0] - x, P[i][1] - z); if (d < best) { best = d; bi = i; } }
    return bi; };
  const farFromTrack = (x, z, m) => clearance(x, z, null, Math.ceil(m / cell) + 1) >= m;
  const ribbon = (inner, outer, y0, y1, mat, vScale, from = 0, to = 1, opts = {}) => {
    const pos = [], uv = [], idx = [];
    const n0 = Math.floor(from * N), n1 = Math.ceil(to * N); const steps = n1 - n0;
    if (steps < 1) return null;
    for (let s = 0; s <= steps; s++) {
      const j = ((n0 + s) % N + N) % N; const [x, z] = P[j]; const [tx, tz] = tang[j]; const nx = -tz, nz = tx;
      const io = offs(j, typeof inner === 'function' ? inner(j) : inner), oo = offs(j, typeof outer === 'function' ? outer(j) : outer);
      const ya = typeof y0 === 'function' ? y0(j) : y0, yb = typeof y1 === 'function' ? y1(j) : y1;
      pos.push(x + nx * io, ya + trY[j], z + nz * io, x + nx * oo, yb + trY[j], z + nz * oo);
      const v = (n0 + s) * L / N / vScale; uv.push(0, v, 1, v);
      if (s < steps) { const b = s * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, mat); m.receiveShadow = opts.shadow !== false; m.userData.noElev = true; scene.add(m); return m;
  };
  // trechos contínuos onde pred(j) é verdadeiro -> chama fn(from, to)
  const runs = (pred, fn) => { let run = null; for (let i = 0; i <= N; i++) { const c = i < N && pred(i); if (c && run === null) run = i; if (!c && run !== null) { fn(run / N, i / N); run = null; } } };
  const lam = (o) => new T.MeshLambertMaterial(o);
  const isCorner = (i) => vAt(i) < 72 || vAt((i + 8) % N) < 72 || vAt((i - 8 + N) % N) < 72;
  const outerSide = (i) => { let a = 0; for (let d = -10; d <= 10; d += 2) a += kap3[(i + d + N) % N]; return a > 0 ? -1 : 1; }; // lado de fora da curva

  // asfalto (largura real), linhas e zebras
  const asphM = O3.quality === 'alta' ? new T.MeshStandardMaterial({ map: tex.asphalt, bumpMap: tex.asphaltBump, bumpScale: 0.06, roughnessMap: tex.asphaltRough, roughness: 0.95, metalness: 0, envMapIntensity: 0.5, side: T.DoubleSide }) : lam({ map: tex.asphalt, side: T.DoubleSide });
  ribbon((j) => -wL(j), wR, 0.02, 0.02, asphM, 9);
  // borracha acumulada na trajetória ideal
  const rubM = new T.MeshBasicMaterial({ map: tex.rubber, transparent: true, depthWrite: false, opacity: night ? 0.55 : 0.75, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
  ribbon((j) => line[j] - 1.1, (j) => line[j] + 1.1, 0.024, 0.024, rubM, 18, 0, 1, { shadow: true });
  const white = lam({ color: 0xf0f0f0, side: T.DoubleSide });
  ribbon((j) => wR(j) - 0.4, (j) => wR(j) - 0.15, 0.03, 0.03, white, 50); ribbon((j) => -wL(j) + 0.15, (j) => -wL(j) + 0.4, 0.03, 0.03, white, 50);
  const kerbMat = lam({ map: tex.kerb, side: T.DoubleSide });
  const kerbSide = lam({ color: 0x2a2a2e, side: T.DoubleSide });
  // zebras como na F1: por dentro no ápice (onde a velocidade é mínima) e por fora na saída da curva;
  // nas chicanes, "salsicha" elevada atrás da zebra de dentro para ninguém cortar caminho
  const vmin = new Float32Array(N); { const wv = Math.max(2, Math.round(70 / ds3)); for (let i = 0; i < N; i++) { let m = 1e9; for (let d = -wv; d <= wv; d += 2) m = Math.min(m, vAt((i + d + N) % N)); vmin[i] = m; } }
  const apex = (i) => isCorner(i) && vAt(i) <= vmin[i] + 5;
  const exitZ = (i) => isCorner(i) && vAt((i + 4) % N) > vAt(i) && vAt(i) < vmin[i] + 22;
  const inK = (k, f) => (k.a <= k.b ? f >= k.a && f < k.b : f >= k.a || f < k.b);
  const kerbOn = th.kerbs ? (sd) => (i) => th.kerbs.some((k) => k.side === sd && inK(k, i / N)) // kerbs: zebras uma a uma, como no circuito real
    : (sd) => (i) => (apex(i) && outerSide(i) === -sd) || (exitZ(i) && outerSide(i) === sd);
  const kerbW = 1.5;
  if (th.kerbs) for (const k of th.kerbs) for (const [c, u0, u1, y] of [[k.line, 0, 0.35, 0.115], [k.band, kerbW, kerbW + 0.7, 0.03]]) if (c) { // line: filete junto à pista; band: faixa por fora
    const m = lam({ color: new T.Color(c).convertSRGBToLinear(), side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    runs((i) => inK(k, i / N), (a, b) => (k.side > 0 ? ribbon((j) => wR(j) + u0, (j) => wR(j) + u1, y, y, m, 4, a, b) : ribbon((j) => -wL(j) - u1, (j) => -wL(j) - u0, y, y, m, 4, a, b))); }
  if (th.bollards) { const bt = O3.canvasTex(16, 64, (g, w, h) => { for (let y = 0; y < 4; y++) { g.fillStyle = y % 2 ? '#f4f4f4' : '#e8401c'; g.fillRect(0, y * h / 4, w, h / 4); } }); // balizas listradas no ápice
    const bm = lam({ map: bt }); for (const [f, sd] of th.bollards) { const q = at(f, sd * ((sd > 0 ? wR : wL)(Math.floor(f * N) % N) + kerbW + 0.4)); const c = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 1.1, 8), bm); c.position.set(q.x, 0.55, q.z); scene.add(c); } }
  if (th.kerbEdge) { const ke = lam({ color: new T.Color(th.kerbEdge).convertSRGBToLinear(), side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }); // faixa clara entre a linha branca e a zebra
    runs(kerbOn(1), (a, b) => ribbon((j) => wR(j) - 0.12, (j) => wR(j) + 0.22, 0.034, 0.045, ke, 4, a, b));
    runs(kerbOn(-1), (a, b) => ribbon((j) => -wL(j) - 0.22, (j) => -wL(j) + 0.12, 0.045, 0.034, ke, 4, a, b)); }
  runs(kerbOn(1), (a, b) => { ribbon(wR, (j) => wR(j) + kerbW, 0.03, 0.1, kerbMat, 4, a, b); ribbon((j) => wR(j) + kerbW, (j) => wR(j) + kerbW, 0.1, 0.0, kerbSide, 4, a, b); });
  runs(kerbOn(-1), (a, b) => { ribbon((j) => -wL(j) - kerbW, (j) => -wL(j), 0.1, 0.03, kerbMat, 4, a, b); ribbon((j) => -wL(j) - kerbW, (j) => -wL(j) - kerbW, 0.0, 0.1, kerbSide, 4, a, b); });
  if (tex.kerbExit) { const exM = lam({ map: tex.kerbExit, side: T.DoubleSide }); // faixa extra na saída (México: amarelo fluorescente)
    runs((i) => exitZ(i) && outerSide(i) > 0, (a, b) => ribbon((j) => wR(j) + kerbW, (j) => wR(j) + kerbW + 1.5, 0.025, 0.025, exM, 4, a, b));
    runs((i) => exitZ(i) && outerSide(i) < 0, (a, b) => ribbon((j) => -wL(j) - kerbW - 1.5, (j) => -wL(j) - kerbW, 0.025, 0.025, exM, 4, a, b)); }
  { // salsichas: nas chicanes (curvas lentas para lados opostos a menos de 90 m), por dentro; na Áustria também nas saídas
    const sp = []; const near = Math.round(90 / ds3);
    for (let i = 0; i < N; i += 2) { if (!apex(i) || vAt(i) > 45) continue; const sd = -outerSide(i);
      let chic = false; for (let d = 8; d <= near && !chic; d += 4) for (const q of [(i + d) % N, (i - d + N) % N]) if (apex(q) && -outerSide(q) === -sd && vAt(q) < 50) chic = true;
      if (chic) sp.push([i, sd, sd > 0 ? wR(i) + kerbW + 0.5 : -(wL(i) + kerbW + 0.5)]);
      if (th.sausageExit) { const e = (i + Math.round(40 / ds3)) % N; const so = outerSide(e); if (exitZ(e)) sp.push([e, so, so > 0 ? wR(e) + kerbW + 0.5 : -(wL(e) + kerbW + 0.5)]); } }
    if (sp.length && !th.noSausage) { const sg = new T.CylinderGeometry(0.28, 0.28, 3.6, 10, 1, false, 0, Math.PI); sg.rotateZ(Math.PI / 2); sg.rotateY(Math.PI / 2);
      const im = new T.InstancedMesh(sg, lam({ map: tex.sausage }), sp.length * 2); const mm = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(); let n = 0;
      for (const [i, , lat] of sp) for (const off of [0, 3.8]) { const d = (i + off / ds3) / N; const p = at(d, lat); const j = Math.floor(((d % 1) + 1) % 1 * N) % N; e.set(0, Math.atan2(p.tx, p.tz), 0); q.setFromEuler(e); mm.compose(new T.Vector3(p.x, trY[j], p.z), q, new T.Vector3(1, 1, 1)); im.setMatrixAt(n++, mm); }
      im.count = n; im.userData.noElev = true; scene.add(im); } }

  // muros: recuam onde outro trecho da pista passa perto
  const gap = th.wallGap || (street ? [2.6, 2.6] : [12, 12]); const runoff = gap[0];
  // zonas do circuito (themes.js): placas, distância do muro e faixas pintadas por trecho da volta, como no onboard real
  const inZ = (z, f) => (z.a <= z.b ? f >= z.a && f < z.b : f >= z.a || f < z.b);
  const zoneOf = (j) => (th.zones ? th.zones.find((z) => inZ(z, j / N)) : null);
  const wd = W2 + runoff;
  const near = (j, span) => (i) => { let dd = Math.abs(i - j); dd = Math.min(dd, N - dd); return dd < span; };
  const spanS = Math.ceil((wd * 3 + 25) / ds3);
  const allow = { 1: new Float32Array(N), '-1': new Float32Array(N) };
  for (const sd of [1, -1]) {
    const arr = allow[sd];
    for (let j = 0; j < N; j++) {
      const zj = zoneOf(j); const zg = zj && (sd > 0 ? zj.gapR : zj.gapL); const g0 = zg != null ? zg : zj && zj.gap != null ? zj.gap : gap[0];
      const base = (sd > 0 ? wR(j) : wL(j)); let l = base + (isCorner(j) && outerSide(j) === sd ? Math.max(g0, gap[1]) : g0);
      // muro muito recuado (Xangai): por dentro das curvas fechadas não passa do raio, senão o muro dá a volta e fica de costas
      if (g0 > 15 && isCorner(j) && outerSide(j) !== sd) l = Math.min(l, Math.max(base + 2, 0.6 / Math.max(1e-4, Math.abs(kap3[j]))));
      for (const pa of th.paint || []) if (pa.kerb && pa.side === sd && inZ(pa, j / N)) l = Math.max(l, base + kerbW + pa.w + 0.6); // área pintada inteira antes do muro
      const skip = near(j, spanS); const minL = base + 1.8;
      while (l > minL) { const q = at(j / N, sd * l); if (clearance(q.x, q.z, skip) >= W2 + 3) break; l -= 1.2; }
      arr[j] = Math.max(minL, l);
    }
    const tmp = Float32Array.from(arr); const ew = Math.ceil(12 / ds3);
    for (let j = 0; j < N; j++) { let m = 1e9; for (let d = -ew; d <= ew; d++) m = Math.min(m, tmp[(j + d + N) % N]); arr[j] = m; }
    const tmp2 = Float32Array.from(arr); const sw = Math.ceil(8 / ds3);
    for (let j = 0; j < N; j++) { let a = 0; for (let d = -sw; d <= sw; d++) a += tmp2[(j + d + N) % N]; arr[j] = a / (2 * sw + 1); }
  }
  // muros, guard-rails e alambrados reais do mapa, onde existem: na distância real da pista
  const RW = TR && TR.walls; const wKind = { 1: new Uint8Array(N), '-1': new Uint8Array(N) }; const fLat = { 1: new Float32Array(N), '-1': new Float32Array(N) };
  if (RW) for (const sd of [1, -1]) { const w = RW.w[sd > 0 ? 0 : 1], f = RW.f[sd > 0 ? 0 : 1]; const arr = allow[sd];
    for (let j = 0; j < N; j++) { const m = Math.floor((j / N) * RW.M) % RW.M; const base = sd > 0 ? wR(j) : wL(j);
      if (w[m] > 0) { arr[j] = Math.max(base + 0.8, (w[m] % 10000) / 10); wKind[sd][j] = Math.floor(w[m] / 10000); }
      if (f[m] > 0) fLat[sd][j] = f[m] / 10; } }
  if (th.armco) for (const sd of [1, -1]) for (let j = 0; j < N; j++) if (!wKind[sd][j]) wKind[sd][j] = 2; // Mônaco: guard-rail por toda a volta
  const realFence = { 1: fLat[1].filter((v) => v > 0).length > N * 0.2, '-1': fLat[-1].filter((v) => v > 0).length > N * 0.2 };
  const wallP = (j) => allow[1][j], wallN = (j) => -allow[-1][j];
  const open = { 1: new Uint8Array(N), '-1': new Uint8Array(N) }; // openInside: sem muro nem tela por dentro das curvas (miolo aberto, como em Xangai)
  if (th.openInside) { const ew = Math.ceil(25 / ds3); for (let i = 0; i < N; i++) if (isCorner(i)) { const sd = -outerSide(i); for (let d = -ew; d <= ew; d++) open[sd][(i + d + N) % N] = 1; } }
  if (th.openInside) for (const sd of [1, -1]) { const o = open[sd]; const s0 = o.indexOf(1); if (s0 < 0) continue; // sem pedaços de muro soltos (< 60 m) entre duas aberturas
    for (let k = 0, run = 0; k <= N; k++) { const i = (s0 + k) % N; if (k < N && !o[i]) { run++; continue; } if (run && run * ds3 < 60) for (let r = 1; r <= run; r++) o[(i - r + N) % N] = 1; run = 0; } }
  const ubr = new Uint8Array(N); if (th.xBridge && xing) { const r = Math.ceil(24 / ds3), r2 = Math.ceil(28 / ds3); for (let d = -r2; d <= r2; d++) { if (Math.abs(d) <= r) ubr[(xing.lo + d + N) % N] = 1; ubr[(xing.up + d + N) % N] = 2; } } // sem tela atravessando a ponte (pista de baixo) nem postes de tela descendo até o chão de baixo (pista de cima)
  const wOn = (sd) => (i) => !inTun(i) && !open[sd][i] && ubr[i] !== 1; const pOn = (sd) => (i) => wOn(sd)(i) && !ubr[i]; // pOn: postes e braços (sobem pelo chão, que na ponte é o de baixo)
  // escape: asfalto (com faixas pintadas, se houver) ou brita do lado de fora das curvas
  const asphRun = lam({ map: th.stripes ? tex.stripes : tex.runoff, side: T.DoubleSide });
  const gravelMat = lam({ map: tex.gravel, side: T.DoubleSide });
  const edgeMat = street ? lam({ map: tex.runoff, side: T.DoubleSide }) : lam({ map: tex.grass, side: T.DoubleSide });
  if (street) { ribbon(wR, wallP, 0.015, 0.015, edgeMat, 8); ribbon(wallN, (j) => -wL(j), 0.015, 0.015, edgeMat, 8); }
  else {
    const realGravel = !!(TR && TR.sand.filter((q) => q.kind === 0).length >= 3);
    const cornerMat = th.runoff === 'gravel' ? (realGravel ? edgeMat : gravelMat) : asphRun;
    runs((i) => isCorner(i) && outerSide(i) > 0, (a, b) => ribbon((j) => wR(j) + 1.5, wallP, 0.015, 0.015, cornerMat, 6, a, b));
    runs((i) => isCorner(i) && outerSide(i) < 0, (a, b) => ribbon(wallN, (j) => -wL(j) - 1.5, 0.015, 0.015, cornerMat, 6, a, b));
    // faixa de asfalto de escape também do lado de dentro, mais estreita
    runs(isCorner, (a, b) => { ribbon((j) => wR(j) + 1.5, (j) => Math.min(wallP(j), wR(j) + 4), 0.012, 0.012, asphRun, 6, a, b); ribbon((j) => Math.max(wallN(j), -wL(j) - 4), (j) => -wL(j) - 1.5, 0.012, 0.012, asphRun, 6, a, b); });
  }
  if (th.paint) for (const pa of th.paint) { // { a, b, side: +1 dir / -1 esq, w (m, 99 = até o muro), col, col2 (faixa na borda), kerb: começa depois da zebra }
    const sd = pa.side, m1 = lam({ color: new T.Color(pa.col).convertSRGBToLinear(), side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }); const z = { a: pa.a, b: pa.b };
    const e0 = (j) => (sd > 0 ? wR(j) : wL(j)) + (pa.kerb ? kerbW : 0.05), e1 = (j) => Math.min(e0(j) + pa.w, (sd > 0 ? allow[1][j] : allow[-1][j]) - 0.25);
    const band = pa.col2 ? 1.2 : 0;
    runs((i) => inZ(z, i / N), (a, b) => { if (sd > 0) ribbon((j) => e0(j) + band, e1, 0.02, 0.02, m1, 6, a, b); else ribbon((j) => -e1(j), (j) => -e0(j) - band, 0.02, 0.02, m1, 6, a, b);
      if (band) { const m2 = lam({ color: new T.Color(pa.col2).convertSRGBToLinear(), side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }); if (sd > 0) ribbon(e0, (j) => e0(j) + band, 0.021, 0.021, m2, 6, a, b); else ribbon((j) => -e0(j) - band, (j) => -e0(j), 0.021, 0.021, m2, 6, a, b); } }); }
  // muros (arenito na seção do castelo de Baku)
  const wallMat = lam({ map: tex.wall, side: T.DoubleSide });
  // placas do circuito em pé, lidas de dentro da pista: textura alta (u = altura do muro, v = ao longo da pista), 4 placas a cada 20 m
  const adTex = (rot, ads = th.wallAds) => O3.canvasTex(128, 2048, (g, w, h) => { const n = ads.length;
    for (let i = 0; i < n; i++) { const [bg, fg, word] = ads[i]; g.fillStyle = bg; g.fillRect(0, i * h / n, w, h / n); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, i * h / n, w, 3);
      g.save(); g.translate(w / 2, (i + 0.5) * h / n); g.rotate(rot); g.fillStyle = fg; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, 0, 4, h / n - 40); g.restore(); }
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(rot > 0 ? 0 : w - 8, 0, 8, h); });
  const wallR = th.wallAds ? lam({ map: adTex(Math.PI / 2), side: T.DoubleSide }) : wallMat, wallL = th.wallAds ? lam({ map: adTex(-Math.PI / 2), side: T.DoubleSide }) : wallMat, wallV = th.wallAds ? 20 : 60;
  const stoneMat = lam({ map: tex.sandstone, side: T.DoubleSide });
  const inCastle = (i) => th.castle && i / N >= th.castle[0] && i / N <= th.castle[1];
  const capM = lam({ map: tex.concrete, side: T.DoubleSide });
  const zMat = new Map(); const zWall = (ads, sd) => { const key = JSON.stringify(ads) + sd; if (!zMat.has(key)) zMat.set(key, lam({ map: adTex(sd > 0 ? Math.PI / 2 : -Math.PI / 2, ads), side: T.DoubleSide })); return zMat.get(key); };
  const adsOf = (j, sd) => { const z = zoneOf(j); return z && (sd > 0 ? z.R : z.L) || null; };
  const adBack = th.adBack ? lam({ color: 0x3a3d42, side: T.DoubleSide }) : null; // adBack: verso liso atrás das placas (sem texto espelhado visto de trás)
  if (th.zones) for (const sd of [1, -1]) { const wf = sd > 0 ? wallP : wallN; // trechos com placas próprias
    for (const z of th.zones) { const ads = sd > 0 ? z.R : z.L; if (!ads) continue; const m = zWall(ads, sd); const zh = z.h || 1.15;
      runs((i) => inZ(z, i / N) && !inCastle(i) && wKind[sd][i] !== 2 && !open[sd][i], (a, b) => { ribbon(wf, wf, sd > 0 ? 0 : zh, sd > 0 ? zh : 0, m, wallV, a, b);
        if (adBack) { const wb = (j) => wf(j) + sd * 0.1; ribbon(wb, wb, sd > 0 ? 0 : zh, sd > 0 ? zh : 0, adBack, 8, a, b); } }); } } // z.h: placas altas (muro longe, duas fileiras)
  runs((i) => !inCastle(i) && wKind[1][i] !== 2 && !adsOf(i, 1) && !open[1][i], (a, b) => ribbon(wallP, wallP, 0, 1.15, wallR, wallV, a, b));
  runs((i) => !inCastle(i) && wKind[-1][i] !== 2 && !adsOf(i, -1) && !open[-1][i], (a, b) => ribbon(wallN, wallN, 1.15, 0, wallL, wallV, a, b));
  runs((i) => !inCastle(i) && wKind[1][i] !== 2 && !open[1][i], (a, b) => ribbon(wallP, (j) => wallP(j) + 0.35, 1.15, 1.15, capM, 4, a, b));
  runs((i) => !inCastle(i) && wKind[-1][i] !== 2 && !open[-1][i], (a, b) => ribbon((j) => wallN(j) - 0.35, wallN, 1.15, 1.15, capM, 4, a, b));
  { // guard-rail (lâmina de aço em dois níveis, com postes), onde o mapa diz que é guard-rail
    const armM = lam({ color: 0xc3c8ce, side: T.DoubleSide }); const posts = [];
    for (const sd of [1, -1]) { const wf = sd > 0 ? wallP : wallN;
      runs((i) => wKind[sd][i] === 2, (a, b) => { ribbon(wf, wf, 0.42, 0.75, armM, 10, a, b); ribbon(wf, wf, 0.8, 1.13, armM, 10, a, b);
        for (let d = a; d < b; d += 2 / L) { const j = Math.floor(d * N) % N; posts.push(at(d, wf(j) + sd * 0.15)); } }); }
    if (posts.length) { const im = new T.InstancedMesh(new T.BoxGeometry(0.12, 1.15, 0.12).translate(0, 0.575, 0), lam({ color: 0x8c9198 }), posts.length); const mm = new T.Matrix4();
      posts.forEach((p, i) => { mm.makeTranslation(p.x, 0, p.z); im.setMatrixAt(i, mm); }); scene.add(im); } }
  if (!street && !th.noTecpro) { // barreiras Tecpro na frente do muro, onde os carros chegariam numa escapada
    const tecM = lam({ map: tex.tecpro, side: T.DoubleSide });
    runs((i) => isCorner(i) && outerSide(i) > 0, (a, b) => { ribbon((j) => wallP(j) - 1.0, (j) => wallP(j) - 1.0, 0, 1.0, tecM, 4, a, b); ribbon((j) => wallP(j) - 1.0, wallP, 1.0, 1.0, tecM, 8, a, b); });
    runs((i) => isCorner(i) && outerSide(i) < 0, (a, b) => { ribbon((j) => wallN(j) + 1.0, (j) => wallN(j) + 1.0, 1.0, 0, tecM, 4, a, b); ribbon(wallN, (j) => wallN(j) + 1.0, 1.0, 1.0, tecM, 8, a, b); });
  }
  if (th.castle) runs(inCastle, (a, b) => { ribbon(wallP, wallP, 0, 7, stoneMat, 8, a, b); ribbon(wallN, wallN, 7, 0, stoneMat, 8, a, b); });
  // alambrado: em circuito de rua em toda parte; em circuito permanente só do lado de fora das curvas
  const fenceMat = new T.MeshBasicMaterial({ map: tex.fence, transparent: true, side: T.DoubleSide, depthWrite: false });
  const fenceAll = street || th.fenceAll;
  if (th.wallLine) { const yl = lam({ color: th.wallLine, side: T.DoubleSide }); // faixa pintada no pé do muro
    ribbon((j) => wallP(j) - 0.35, wallP, 0.028, 0.028, yl, 8); ribbon(wallN, (j) => wallN(j) + 0.35, 0.028, 0.028, yl, 8); }
  if (th.fenceAll) { // topo da tela inclinado para dentro, como em Albert Park
    runs(wOn(1), (a, b) => ribbon((j) => wallP(j) + 0.3, (j) => wallP(j) - 0.7, 4.2, 5.0, fenceMat, 3, a, b, { shadow: false })); runs(wOn(-1), (a, b) => ribbon((j) => wallN(j) + 0.7, (j) => wallN(j) - 0.3, 5.0, 4.2, fenceMat, 3, a, b, { shadow: false })); }
  if (fenceAll) { runs(wOn(1), (a, b) => ribbon((j) => wallP(j) + 0.3, (j) => wallP(j) + 0.3, 1.15, 4.2, fenceMat, 3, a, b, { shadow: false })); runs(wOn(-1), (a, b) => ribbon((j) => wallN(j) - 0.3, (j) => wallN(j) - 0.3, 4.2, 1.15, fenceMat, 3, a, b, { shadow: false })); }
  else {
    // com alambrado mapeado: só onde ele existe, na distância real (nunca antes do muro)
    const fP = (j) => Math.max(wallP(j) + 0.3, fLat[1][j]), fN = (j) => Math.min(wallN(j) - 0.3, -fLat[-1][j]);
    if (realFence[1]) runs((i) => fLat[1][i] > 0, (a, b) => ribbon(fP, fP, 0, 3.6, fenceMat, 3, a, b, { shadow: false }));
    else runs((i) => isCorner(i) && outerSide(i) > 0, (a, b) => ribbon((j) => wallP(j) + 0.3, (j) => wallP(j) + 0.3, 1.15, 3.8, fenceMat, 3, a, b, { shadow: false }));
    if (realFence[-1]) runs((i) => fLat[-1][i] > 0, (a, b) => ribbon(fN, fN, 3.6, 0, fenceMat, 3, a, b, { shadow: false }));
    else runs((i) => isCorner(i) && outerSide(i) < 0, (a, b) => ribbon((j) => wallN(j) - 0.3, (j) => wallN(j) - 0.3, 3.8, 1.15, fenceMat, 3, a, b, { shadow: false }));
  }
  { // postes do alambrado a cada ~6 m
    const pts = []; const addPosts = (latf, a, b) => { for (let d = a; d < b; d += 6 / L) { const p = at(d, latf(Math.floor(((d % 1) + 1) % 1 * N) % N)); pts.push(p); } };
    if (fenceAll) { runs(pOn(1), (a, b) => addPosts((j) => wallP(j) + 0.3, a, b)); runs(pOn(-1), (a, b) => addPosts((j) => wallN(j) - 0.3, a, b)); }
    else {
      if (realFence[1]) runs((i) => fLat[1][i] > 0, (a, b) => addPosts((j) => Math.max(wallP(j) + 0.3, fLat[1][j]), a, b)); else runs((i) => isCorner(i) && outerSide(i) > 0, (a, b) => addPosts((j) => wallP(j) + 0.3, a, b));
      if (realFence[-1]) runs((i) => fLat[-1][i] > 0, (a, b) => addPosts((j) => Math.min(wallN(j) - 0.3, -fLat[-1][j]), a, b)); else runs((i) => isCorner(i) && outerSide(i) < 0, (a, b) => addPosts((j) => wallN(j) - 0.3, a, b));
    }
    const hgt = fenceAll ? 4.2 : 3.8; const pg = new T.CylinderGeometry(0.05, 0.06, hgt, 6); pg.translate(0, hgt / 2, 0);
    const im = new T.InstancedMesh(pg, lam({ color: 0x8f959c }), Math.max(1, pts.length)); const mm = new T.Matrix4();
    pts.forEach((p, i) => { mm.makeTranslation(p.x, 0, p.z); im.setMatrixAt(i, mm); }); im.count = pts.length; scene.add(im);
  }
  const mtxC = new T.Matrix4(), qC = new T.Quaternion(), qT = new T.Quaternion(), eC = new T.Euler(), vC = new T.Vector3(), one = new T.Vector3(1, 1, 1), zAx = new T.Vector3(0, 0, 1);
  // matriz de um objeto apoiado na pista: frente ao longo do traçado (z local), x local para a direita/esquerda
  const placeM = (p, y, roll = 0) => { eC.set(0, Math.atan2(p.tx, p.tz), 0); qC.setFromEuler(eC); if (roll) { qT.setFromAxisAngle(zAx, roll); qC.multiply(qT); } return mtxC.compose(vC.set(p.x, y, p.z), qC, one); };
  if (th.fenceAll) { // braços inclinados no alto dos postes da tela
    const arms = []; for (const sd of [1, -1]) runs(pOn(sd), (a, b) => { for (let d = a; d < b; d += 6 / L) { const j = Math.floor(((d % 1) + 1) % 1 * N) % N; arms.push([at(d, sd > 0 ? wallP(j) - 0.2 : wallN(j) + 0.2), sd]); } });
    const im = new T.InstancedMesh(new T.BoxGeometry(0.07, 1.3, 0.07), lam({ color: 0x8f959c }), Math.max(1, arms.length));
    arms.forEach(([p, sd], i) => im.setMatrixAt(i, placeM(p, 4.6, -sd * 0.9))); scene.add(im);
  }
  if (th.lamps) { // postes de iluminação da via pública, atrás da tela, com o braço sobre a pista
    const lp = []; for (let d = 0; d < 1; d += 42 / L) { const j = Math.floor(d * N) % N; if (inTun(j)) continue; const p = at(d, wallP(j) + 1.8); if (clearance(p.x, p.z) < W2 + 3) continue; lp.push(p); }
    const pole = new T.InstancedMesh(new T.CylinderGeometry(0.09, 0.14, 9, 6).translate(0, 4.5, 0), lam({ color: 0x5d636b }), Math.max(1, lp.length));
    const arm = new T.InstancedMesh(new T.BoxGeometry(2.4, 0.09, 0.09).translate(1.2, 0, 0), lam({ color: 0x5d636b }), Math.max(1, lp.length));
    const head = new T.InstancedMesh(new T.BoxGeometry(0.7, 0.16, 0.32).translate(2.4, -0.05, 0), lam({ color: 0xd9dde2 }), Math.max(1, lp.length));
    lp.forEach((p, i) => { pole.setMatrixAt(i, placeM(p, 0)); arm.setMatrixAt(i, placeM(p, 9)); head.setMatrixAt(i, placeM(p, 9)); });
    scene.add(pole, arm, head);
  }
  if (th.laneDash) { // tracejado da via pública no meio da pista (fora da reta do grid)
    const dash = O3.canvasTex(8, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#ecebe6'; g.fillRect(0, 0, w, h * 0.25); });
    const dm = lam({ map: dash, transparent: true, alphaTest: 0.5, side: T.DoubleSide });
    runs((i) => { const d = i / N; return d > 0.03 && d < 0.95 && !inTun(i); }, (a, b) => ribbon(-0.06, 0.06, 0.027, 0.027, dm, 12, a, b, { shadow: false }));
    for (const ln of th.lanes || []) runs((i) => inZ(ln, i / N), (a, b) => { for (const o of ln.at) ribbon(o - 0.06, o + 0.06, 0.027, 0.027, dm, 12, a, b, { shadow: false }); }); // { a, b, at: [desvios em m] }
  }
  if (th.banners) for (const bn of th.banners) { // pórticos de patrocínio sobre a pista: { at, bg, fg, txt, sub, sub2 }
    const f = bn.at;
    const bt = O3.canvasTex(1024, 96, (g, w, h) => { g.fillStyle = bn.bg; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = bn.fg || '#ffffff'; g.font = 'bold 64px sans-serif'; g.fillText(bn.txt, w / 2, h / 2 + 4, w * 0.6);
      if (bn.sub) { g.fillStyle = bn.sub2 || '#7fd3f7'; g.font = 'bold 34px sans-serif'; g.fillText(bn.sub, w * 0.11, h / 2 + 2, w * 0.18); g.fillText(bn.sub, w * 0.89, h / 2 + 2, w * 0.18); }
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); });
    const j = Math.floor(((f % 1) + 1) % 1 * N) % N; const p = at(f), gw = bn.span || Math.max(allow[1][j], allow[-1][j]) + 0.6; const gm = lam({ color: 0x2a2d33 }); // span: meia largura do pórtico (m)
    const grp = new T.Group(); for (const x of [-gw, gw]) { const post = new T.Mesh(new T.BoxGeometry(0.45, 9.6, 0.45), gm); post.position.set(x, 4.8, 0); grp.add(post); }
    const beam = new T.Mesh(new T.BoxGeometry(gw * 2, 1.9, 0.5), [gm, gm, gm, gm, lam({ map: bt }), lam({ map: bt })]); beam.position.set(0, 8.4, 0); grp.add(beam);
    grp.position.set(p.x, 0, p.z); grp.rotation.y = Math.atan2(p.tx, p.tz); grp.children.forEach((m) => (m.castShadow = true)); scene.add(grp);
  }
  if (th.distBoards) { // placas de distância (200/150/100/50 m) dos dois lados antes das freadas: fração da tomada de curva
    const bm = {}; const mk = (n) => bm[n] || (bm[n] = lam({ map: O3.canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#f4f4f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#111111';
      g.font = 'bold 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 3); }) }));
    const bg = new T.BoxGeometry(1.3, 0.65, 0.06), pm = lam({ color: 0x2a2d33 }), pg = new T.BoxGeometry(0.07, 0.8, 0.07);
    for (const f0 of th.distBoards) for (const n of [200, 150, 100, 50]) for (const sd of [1, -1]) {
      const d = f0 - n / L; const j = Math.floor((((d % 1) + 1) % 1) * N) % N; const p = at(d, sd * ((sd > 0 ? wR(j) : wL(j)) + 3.5)); const ry = Math.atan2(p.tx, p.tz) + Math.PI;
      const b = new T.Mesh(bg.clone(), mk(n)); b.position.set(p.x, 1.15, p.z); b.rotation.y = ry; const post = new T.Mesh(pg.clone(), pm); post.position.set(p.x, 0.4, p.z); scene.add(b, post); } } // bg/pg clonados: o relevo é somado vértice a vértice
  if (th.crossLines) for (const f of th.crossLines) { // linha pintada atravessando a pista (ex.: linha do safety car na entrada dos boxes)
    const j = Math.floor(((f % 1) + 1) % 1 * N) % N; const p = at(f, (wR(j) - wL(j)) / 2); const m = new T.Mesh(new T.PlaneGeometry(wL(j) + wR(j), 0.35), lam({ color: new T.Color(0xf2c200).convertSRGBToLinear(), polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.set(-Math.PI / 2, Math.atan2(p.tx, p.tz), 0, 'YXZ'); // deitada, largura atravessando a pista
    m.position.set(p.x, trY[j] + 0.033, p.z); m.userData.noElev = true; scene.add(m);
  }
  // túneis: paredes até o teto, laje por cima, luzes no teto e asfalto na penumbra
  if (tunR.length) {
    const tW = lam({ color: 0x4a4844, side: T.DoubleSide }), tC = lam({ color: 0x262523, side: T.DoubleSide }), slab = lam({ map: tex.concrete, side: T.DoubleSide });
    const dim = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const ceil = 6.8, top = 7.8, out = 1.5;
    runs(inTun, (a, b) => {
      ribbon(wallP, wallP, 1.15, ceil, tW, 20, a, b); ribbon(wallN, wallN, ceil, 1.15, tW, 20, a, b);
      const c = ribbon(wallN, wallP, ceil, ceil, tC, 20, a, b); c.castShadow = true;
      ribbon((j) => wallN(j) - out, (j) => wallP(j) + out, top, top, slab, 8, a, b).castShadow = true;
      ribbon((j) => wallP(j) + out, (j) => wallP(j) + out, 0, top, slab, 20, a, b); ribbon((j) => wallN(j) - out, (j) => wallN(j) - out, top, 0, slab, 20, a, b);
      ribbon((j) => -wL(j) - 2, (j) => wR(j) + 2, 0.11, 0.11, dim, 20, a, b, { shadow: false });
      // frentes da laje nas duas bocas
      for (const f of [a, b]) { const j = Math.floor(f * N) % N; const p1 = at(f, wallN(j) - out), p2 = at(f, wallP(j) + out); const y = trY[j];
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([p1.x, y + ceil, p1.z, p2.x, y + ceil, p2.z, p2.x, y + top, p2.z, p1.x, y + top, p1.z], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
        const m = new T.Mesh(g, slab); m.userData.noElev = true; scene.add(m); }
      // luminárias a cada 5 m, em duas fileiras
      const lp = []; for (let d = a; d < b; d += 5 / L) { const j = Math.floor(d * N) % N; for (const lat of [-1.6, 1.6]) { const q = at(d, lat); lp.push([q.x, trY[j] + ceil - 0.06, q.z, Math.atan2(q.tx, q.tz)]); } }
      const im = new T.InstancedMesh(new T.BoxGeometry(0.25, 0.1, 1.6), new T.MeshBasicMaterial({ color: 0xffe2a8 }), Math.max(1, lp.length)); const mm = new T.Matrix4(), qq = new T.Quaternion(), e = new T.Euler();
      lp.forEach(([x, y, z, r], i) => { e.set(0, r, 0); qq.setFromEuler(e); mm.compose(new T.Vector3(x, y, z), qq, new T.Vector3(1, 1, 1)); im.setMatrixAt(i, mm); }); im.count = lp.length; im.userData.noElev = true; scene.add(im);
    });
  }
  // pontes e passarelas reais que cruzam por cima da pista: seguem o traçado da via do mapa, com vão de 6,5 m
  // sobre a pista e rampas de acesso descendo até o chão (montadas depois que o relevo existe)
  const bridges = TR ? TR.over.filter(([f]) => !inTun(Math.floor(f * N) % N)) : [];
  // chão
  let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; P.forEach(([x, z]) => { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); });
  const cxm = (mnx + mxx) / 2, czm = (mnz + mxz) / 2;
  const size = Math.max(mxx - mnx, mxz - mnz) + 9000;
  const gTex = th.grass ? tex.grass : tex.ground; gTex.repeat.set(size / (th.grass ? 40 : 25), size / (th.grass ? 40 : 25));
  const ground = new T.Mesh(new T.PlaneGeometry(size, size), lam({ map: gTex, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cxm, -0.12, czm); ground.receiveShadow = true; ground.userData.noElev = true;
  let H = () => 0, fine = null;
  if (!TR) scene.add(ground);
  else { // malha fina (8 m; 12 m na qualidade leve) perto da pista e grossa (150 m) até 6 km, com o relevo real
    fine = O3.heightField(TR, P, trY, N, O3.quality === 'alta' ? 8 : 12, 400); H = fine.H;
    const gT = gTex.clone(); gT.needsUpdate = true; gT.repeat.set(1, 1); const tile = th.grass ? 40 : 25;
    const gmat = lam({ map: gT, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
    const mesh = (g, yOf, skirt) => {
      const pos = [], uv = [], idx = []; const { nx, nz, x0, z0, step } = g;
      for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) { const x = x0 + ix * step, z = z0 + iz * step; const edge = skirt && (ix === 0 || iz === 0 || ix === nx - 1 || iz === nz - 1); pos.push(x, yOf(ix, iz, x, z) - (edge ? 25 : 0), z); uv.push(x / tile, -z / tile); }
      for (let iz = 0; iz < nz - 1; iz++) for (let ix = 0; ix < nx - 1; ix++) { const a = iz * nx + ix, b = a + 1, c = a + nx, d = c + 1; idx.push(a, c, b, b, c, d); }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      const m = new T.Mesh(geo, gmat); m.receiveShadow = true; m.userData.noElev = true; scene.add(m); return m;
    };
    const fg = fine.g; const sst = (a, b, x) => { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    // logo ao lado do asfalto o chão fica 7 cm abaixo, para nunca aparecer por cima da pista
    mesh(fg, (ix, iz) => fg.h[iz * fg.nx + ix] - 0.07 * (1 - sst(18, 30, fg.dist[iz * fg.nx + ix])), true);
    const inFine = (x, z) => x > fg.x0 && z > fg.z0 && x < fg.x0 + (fg.nx - 1) * fg.step && z < fg.z0 + (fg.nz - 1) * fg.step;
    mesh(TR.outer, (ix, iz, x, z) => O3.demAt(TR, x, z) - (inFine(x, z) ? 40 : 0), false);
  }
  if (bridges.length) {
    const deckM = lam({ map: tex.concrete, side: T.DoubleSide }), roadM = lam({ map: tex.asphalt, side: T.DoubleSide }), railM = lam({ color: 0x9aa0a8, side: T.DoubleSide });
    const strip = (rows, mat, uvL) => { // rows: [[xa, ya, za, xb, yb, zb], ...] -> faixa de quads
      const pos = [], uv = [], idx = []; let v = 0;
      rows.forEach((r, k) => { pos.push(...r); if (k) v += Math.hypot(r[0] - rows[k - 1][0], r[2] - rows[k - 1][2]) / uvL; uv.push(0, v, 1, v); if (k) { const o = (k - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; m.userData.noElev = true; scene.add(m); };
    const pm = lam({ map: tex.concrete });
    for (const [f, w, flat] of bridges) {
      const j = Math.floor(f * N) % N; const Y = trY[j] + 6.5 + 1.2; const pts = []; for (let k = 0; k + 2 < flat.length; k += 3) pts.push(flat.slice(k, k + 3)); if (pts.length < 2) continue;
      const a0 = pts[0][2], a1 = pts[pts.length - 1][2]; let first = true;
      const ys = pts.map(([x, z, sd], k) => { if (sd === 0) { first = false; return Y; } const len = first ? a0 : a1; const g = H(x, z) + 0.15; return Y + (g - Y) * U.clamp(sd / Math.max(1, len), 0, 1); });
      const L1 = [], R1 = [], rows = [], under = [], sideL = [], sideR = [], railL = [], railR = [];
      pts.forEach(([x, z], k) => { const p0 = pts[Math.max(0, k - 1)], p1 = pts[Math.min(pts.length - 1, k + 1)]; let tx = p1[0] - p0[0], tz = p1[1] - p0[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        const nx = -tz * w / 2, nz = tx * w / 2; const y = ys[k]; const deck = pts[k][2] === 0;
        rows.push([x + nx, y, z + nz, x - nx, y, z - nz]); under.push([x + nx, y - 1.2, z + nz, x - nx, y - 1.2, z - nz]);
        const via = deck || w >= 10; // via larga: viaduto sobre pilares; estreita: rampa de terra arrimada
        const bl = via ? y - 1.2 : Math.min(y - 0.3, H(x + nx, z + nz) - 0.3), br = via ? y - 1.2 : Math.min(y - 0.3, H(x - nx, z - nz) - 0.3);
        if (!deck && via && k % 4 === 0 && y - H(x, z) > 2.5) { const gy = H(x, z) - 0.5, hh = y - 1.2 - gy; const m = new T.Mesh(new T.BoxGeometry(Math.min(w * 0.6, 4), hh, 1.0), pm);
          m.position.set(x, gy + hh / 2, z); m.rotation.y = -Math.atan2(tz, tx); m.castShadow = true; m.userData.noElev = true; scene.add(m); }
        sideL.push([x + nx, y, z + nz, x + nx, bl, z + nz]); sideR.push([x - nx, br, z - nz, x - nx, y, z - nz]);
        railL.push([x + nx, y, z + nz, x + nx, y + 1.1, z + nz]); railR.push([x - nx, y + 1.1, z - nz, x - nx, y, z - nz]);
        // pilares sob o tabuleiro, fora da pista (a cada vértice do trecho elevado longe dos muros)
        if (deck && clearance(x, z) > Math.max(allow[1][j], allow[-1][j]) + 2) { const gy = H(x, z) - 0.5, hh = Math.max(0.5, y - 1.2 - gy); const m = new T.Mesh(new T.BoxGeometry(Math.min(w * 0.6, 4), hh, 1.0), pm);
          m.position.set(x, gy + hh / 2, z); m.rotation.y = -Math.atan2(tz, tx); m.castShadow = true; m.userData.noElev = true; scene.add(m); } });
      strip(rows, w >= 6 ? roadM : deckM, 9); strip(under, deckM, 9); // fundo do tabuleiro strip(sideL, deckM, 9); strip(sideR, deckM, 9); strip(railL, railM, 9); strip(railR, railM, 9);
    }
  }
  // água: mar de um lado, lago dentro do traçado
  const waterMat = new T.MeshPhongMaterial({ color: night ? 0x0b2236 : th.time === 'overcast' ? 0x3f5f73 : 0x2f6f96, shininess: 120, specular: 0x88aacc });
  // mar: semiplano além do ponto mais extremo do traçado na direção indicada (aceita diagonais)
  const SEA_DIR = { N: [0, -1], S: [0, 1], L: [1, 0], O: [-1, 0], NE: [0.707, -0.707], SE: [0.707, 0.707], SO: [-0.707, 0.707], NO: [-0.707, -0.707] };
  const seaU = th.sea ? SEA_DIR[th.sea] : null; let seaEdge = 0;
  const realWater = !!(TR && TR.water.length);
  if (realWater) O3.waterMeshes(T, scene, TR, waterMat);
  if (seaU) seaEdge = Math.max(...P.map(([x, z]) => x * seaU[0] + z * seaU[1])) + (th.seaMargin == null ? 90 : th.seaMargin);
  if (seaU && !realWater) {
    seaEdge = Math.max(...P.map(([x, z]) => x * seaU[0] + z * seaU[1])) + (th.seaMargin == null ? 90 : th.seaMargin);
    const big = 20000; const sea = new T.Mesh(new T.PlaneGeometry(big, big), waterMat); sea.rotation.x = -Math.PI / 2; sea.userData.noElev = true;
    const sh = seaEdge + big / 2 - (cxm * seaU[0] + czm * seaU[1]); sea.position.set(cxm + seaU[0] * sh, -0.05, czm + seaU[1] * sh);
    sea.rotation.z = Math.atan2(seaU[1], seaU[0]); if (TR) sea.position.set(cxm, TR.sea + 0.15, czm); scene.add(sea);
  }
  const lakePts = [];
  if (th.lake && !realWater) {
    const inward = W.ccw(tid) ? -1 : 1; const off = 70; const sh = new T.Shape();
    for (let j = 0; j < N; j += 6) { const p = rawAt(j / N, inward * off); lakePts.push([p.x, p.z]); j ? sh.lineTo(p.x, -p.z) : sh.moveTo(p.x, -p.z); }
    const lg = new T.ShapeGeometry(sh); lg.rotateX(-Math.PI / 2);
    const lake = new T.Mesh(lg, waterMat); lake.position.y = 0.009; scene.add(lake);
  }

  const inWater = (x, z) => {
    if (realWater) return fine.waterAt(x, z);
    if (seaU && (TR ? H(x, z) < TR.sea + 0.4 : x * seaU[0] + z * seaU[1] > seaEdge - 10)) return true;
    if (!lakePts.length) return false; let ins = false;
    for (let i = 0, j = lakePts.length - 1; i < lakePts.length; j = i++) { const [xi, zi] = lakePts[i], [xj, zj] = lakePts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins; }
    return ins;
  };
  // pit lane no trecho reto antes da linha
  const pitIn = prof.pitInD; const span = 1 - pitIn;
  const nearStart = (i) => { const d = i / N; return ((d - pitIn + 1) % 1) < span + 0.03 || ((pitIn - d + 1) % 1) < 0.03; };
  let side = 1, best = 1e9;
  for (const sd of [1, -1]) { let bad = 0; for (let q = 0; q <= 20; q++) { const p = at(pitIn + span * q / 20, sd * (wd + 14)); if (clearance(p.x, p.z, nearStart) < 20) bad++; } if (bad < best) { best = bad; side = sd; } }
  // prédio real dos boxes no mapa: pontos ao longo da reta dos boxes que caem dentro de prédios grandes
  const bigB = TR ? TR.bld.filter((q) => q.area > 400).map((q) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; q.pts.forEach(([x, z]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }); return { q, x0, x1, z0, z1 }; }) : [];
  const inBig = (x, z) => bigB.some(({ q, x0, x1, z0, z1 }) => { if (x < x0 || x > x1 || z < z0 || z > z1) return false; let ins = false; const r = q.pts;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins; } return ins; });
  const pitHits = (sd) => { let n = 0; for (let q = -0.4; q <= 1.4; q += 0.1) for (const off of [20, 30, 45]) { const c = at(pitIn + span * q, sd * (wd + off)); if (inBig(c.x, c.z)) { n++; break; } } return n; };
  const ph = { 1: pitHits(1), '-1': pitHits(-1) };
  if (Math.max(ph[1], ph[-1]) >= 4 && ph[1] !== ph[-1]) side = ph[1] > ph[-1] ? 1 : -1; // lado do prédio real dos boxes
  const pitLat = side * (wd + 10);
  const asphaltMat = lam({ map: tex.asphalt, side: T.DoubleSide });
  const pitBlend = (j) => { const d = j / N; const a = ((d - pitIn + 1) % 1) / span; const ramp = Math.min(1, a / 0.15, (1 - a) / 0.15); return pitLat * Math.max(0, Math.min(1, ramp)); };
  ribbon((j) => pitBlend(j) - 4 * side, (j) => pitBlend(j) + 4 * side, 0.018, 0.018, asphaltMat, 14, pitIn, 1);
  ribbon(side * (wd + 0.2), side * (wd + 0.2), side > 0 ? 0 : 1.15, side > 0 ? 1.15 : 0, (() => { const z = adsOf(Math.floor((pitIn + span * 0.5) % 1 * N), side); return z ? zWall(z, side) : side > 0 ? wallR : wallL; })(), wallV, pitIn + span * 0.15, pitIn + span * 0.85);
  const garMat = lam({ map: tex.garage }); const bldMat = lam({ map: tex.building });
  // prédio dos boxes real no mapa (grande, junto à reta dos boxes): não desenha o genérico
  const realPit = ph[side] >= 4;
  if (!realPit) for (let q = 0.18; q < 0.82; q += 0.05) {
    const p = at(pitIn + span * q, pitLat + side * 9);
    const g = new T.Mesh(new T.BoxGeometry(10, 5, 9), garMat); g.position.set(p.x, 2.5, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); g.castShadow = true; g.receiveShadow = true; scene.add(g);
  }
  if (!realPit) { const p = at(pitIn + span * 0.5, pitLat + side * 22); const lenB = span * L * 0.62;
    if (th.wingPits) { // Silverstone: prédio "Wing", branco, com cobertura curva
      const gb = new T.Group();
      const wt = tex.building.clone(); wt.needsUpdate = true; wt.repeat.set(Math.max(1, lenB / 30), 1); const body = new T.Mesh(new T.BoxGeometry(18, 14, lenB), [lam({ map: wt }), lam({ map: wt }), lam({ color: 0xe0e4e8 }), lam({ color: 0x9aa1aa }), lam({ map: tex.building }), lam({ map: tex.building })]); body.position.y = 7; gb.add(body);
      const roofG = new T.CylinderGeometry(14, 14, lenB * 1.04, 24, 1, true, 0, Math.PI); roofG.rotateZ(Math.PI / 2); roofG.rotateY(Math.PI / 2);
      const roof = new T.Mesh(roofG, lam({ color: 0xf2f4f6, side: T.DoubleSide })); roof.scale.set(1, 0.45, 1); roof.position.y = 14; gb.add(roof);
      gb.position.set(p.x, 0, p.z); gb.rotation.y = Math.atan2(p.tx, p.tz); gb.children.forEach((m) => (m.castShadow = true)); scene.add(gb);
    } else { const bt = tex.building.clone(); bt.needsUpdate = true; bt.repeat.set(Math.max(1, lenB / 40), 1); const b = new T.Mesh(new T.BoxGeometry(14, 16, lenB), [lam({ map: bt }), lam({ map: bt }), lam({ color: 0xcfd4da }), lam({ color: 0x9aa1aa }), lam({ map: tex.building }), lam({ map: tex.building })]); b.position.set(p.x, 8, p.z); b.rotation.y = Math.atan2(p.tx, p.tz); b.castShadow = true; scene.add(b); }
  }
  if (th.xBridge && xing) { // ponte de concreto do cruzamento em desnível (Suzuka), com a faixa do patrocinador nas duas faces
    const { up, lo } = xing; const bx = th.xBridge; const pu = at(up / N), pl = at(lo / N);
    const wU = allow[1][up] + allow[-1][up] + 1.2, sinA = Math.max(0.3, Math.abs(pu.tx * pl.tz - pu.tz * pl.tx));
    const span = (allow[1][lo] + allow[-1][lo] + 6) / sinA + 16, dh = 2.2, yTop = trY[up] - 0.03;
    const ft = O3.canvasTex(1024, 128, (g, w, h) => { g.fillStyle = bx.bg; g.fillRect(0, 0, w, h); g.fillStyle = bx.fg || '#ffffff'; g.font = 'bold 70px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const x of [0.25, 0.75]) g.fillText(bx.txt, w * x, h / 2 + 4, w * 0.45); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, 0, w, 4); });
    ft.wrapS = T.RepeatWrapping; ft.repeat.set(Math.max(1, Math.round(span / 24)), 1);
    const cm = lam({ map: tex.concrete }), fm = lam({ map: ft });
    const um = lam({ map: tex.concrete, emissive: 0x3a3e44 }); const deck = new T.Mesh(new T.BoxGeometry(wU, dh, span), [fm, fm, cm, um, cm, cm]); // x = transversal à pista de cima: as faces ±x ficam de frente para quem passa por baixo
    deck.position.set(pu.x, yTop - dh / 2, pu.z); deck.rotation.y = Math.atan2(pu.tx, pu.tz); deck.userData.noElev = true; deck.castShadow = true; scene.add(deck);
    for (const sd of [1, -1]) { const q = at(lo / N, sd * (allow[sd][lo] + 1.5)); const y0 = trY[lo] - 1, hh = yTop - dh - y0; // encontros dos dois lados da pista de baixo
      const ab = new T.Mesh(new T.BoxGeometry(1.2, hh, wU / sinA + 6), cm); ab.position.set(q.x, y0 + hh / 2, q.z); ab.rotation.y = Math.atan2(pl.tx, pl.tz); ab.userData.noElev = true; ab.castShadow = true; scene.add(ab); }
  }
  // bldStands: prédios do mapa que na verdade são arquibancadas cobertas: [índice, altura m, cobertura]
  if (th.bldStands && TR && !TR._bs) { TR._bs = true; for (const [id, h, roof] of th.bldStands) { const b = TR.bld[id]; if (b) { b.skip = true; TR.gst.push({ h, pts: b.pts, roof }); } } }
  // arquibancadas: reta principal e curvas lentas mais conhecidas
  const crowdMat = lam({ map: tex.crowd }); const standMat = lam({ color: 0x8b929c }); const standRoof = th.standRoof ? lam({ color: th.standRoof }) : standMat; const bigCM = new Map(); const bigCrowd = (len) => { const k = Math.round(len / 10); if (!bigCM.has(k)) { const t = tex.crowd.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(Math.max(1, len / 40), 0.15); bigCM.set(k, lam({ map: t })); } return bigCM.get(k); }; // público em escala real
  const bigRoof = lam({ color: th.standRoof || 0xdfe3e8, emissive: 0x4a4f56 }); // por baixo fica claro, sem o reflexo verde do chão
  const stand = (d, sd, lenM, rows) => { // rows (standsAt): grande arquibancada fixa, subindo para longe da pista a partir de logo atrás do muro
    const big = rows > 0, nr = rows || 4, dz = big ? 3.4 : -3.4;
    const p = at(d, sd * (Math.max(allow[sd > 0 ? 1 : -1][at(d).j], wd) + (big ? 8 : 14))); if (clearance(p.x, p.z) < W2 + (big ? 7 : 14)) return;
    if (big) { const q = at(d); const ox = sd * -q.tz, oz = sd * q.tx; // a área inteira da arquibancada precisa ficar longe da pista
      for (let u = -lenM / 2; u <= lenM / 2; u += 10) for (let v = 0; v <= nr * 3.4; v += 6) if (clearance(p.x + q.tx * u + ox * v, p.z + q.tz * u + oz * v, null, 3) < W2 + 5) return; }
    const g = new T.Group();
    const cm = big ? bigCrowd(lenM) : crowdMat;
    for (let r = 0; r < nr; r++) { const step = new T.Mesh(new T.BoxGeometry(lenM, 1.6, 4), r === nr - 1 ? standMat : cm); step.position.set(0, 0.8 + r * 1.6, r * dz); g.add(step); }
    if (big) { const back = new T.Mesh(new T.BoxGeometry(lenM, nr * 1.6 + 3, 0.6), standMat); back.position.set(0, (nr * 1.6 + 3) / 2, nr * dz); g.add(back); }
    const roof = new T.Mesh(new T.BoxGeometry(lenM, 0.4, big ? nr * 3.4 + 2 : 16), big ? bigRoof : standRoof); roof.position.set(0, big ? nr * 1.6 + 3 : 9, big ? nr * 1.7 - 1 : -5); g.add(roof);
    g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(p.tx, p.tz) + (sd > 0 ? -Math.PI / 2 : Math.PI / 2); g.children.forEach((m) => { m.castShadow = true; m.receiveShadow = true; }); scene.add(g);
  };
  const realStands = !!(TR && TR.gst.length >= 3);
  // stands: arquibancadas temporárias (montadas só para a corrida, fora do mapa) mesmo havendo outras reais
  if (th.standsAt) for (const [d, sd, len, rows] of th.standsAt) stand(d, sd, len, rows); // [fração, lado, comprimento m, degraus]
  if (!realStands || th.stands) for (let q = -0.012; q < 0.03; q += 0.006) stand(q, -side, L * 0.0058);
  if (!realStands || th.stands) { const mins = []; for (let i = 0; i < prof.N; i++) { const v = prof.v[i]; if (v <= prof.v[(i + 6) % prof.N] && v <= prof.v[(i - 6 + prof.N) % prof.N] && v < 35) mins.push(i / prof.N); }
    mins.slice(0, 6).forEach((d) => { const j = Math.floor(d * N); stand(d, outerSide(j), 60); }); }
  // linha de largada e pórtico
  { const p = at(0); const g = new T.Group();
    for (let a = 0; a < 15; a++) for (let b = 0; b < 2; b++) { const m = new T.Mesh(new T.PlaneGeometry(1, 0.6), new T.MeshLambertMaterial({ color: (a + b) % 2 ? 0x111111 : 0xffffff })); m.rotation.x = -Math.PI / 2; m.position.set(-7 + a * 1, 0.05, b * 0.6); g.add(m); }
    g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(-p.tx, -p.tz); scene.add(g);
    const gm = lam({ color: 0x1f2328 }); const gantry = new T.Group(); const gw = Math.max(allow[1][0], allow[-1][0]);
    const post1 = new T.Mesh(new T.BoxGeometry(0.5, 7.5, 0.5), gm), post2 = post1.clone(); post1.position.set(-gw, 3.75, 0); post2.position.set(gw, 3.75, 0);
    const beam = new T.Mesh(new T.BoxGeometry(gw * 2 + 0.5, 1.2, 0.8), gm); beam.position.set(0, 7.5, 0);
    const lightsG = new T.Group(); for (let a = 0; a < 5; a++) { const l = new T.Mesh(new T.CircleGeometry(0.22, 16), new T.MeshBasicMaterial({ color: 0x330808 })); l.position.set(-1.2 + a * 0.6, 7.5, 0.42); lightsG.add(l); }
    gantry.add(post1, post2, beam, lightsG); gantry.position.set(p.x, 0, p.z); gantry.rotation.y = Math.atan2(-p.tx, -p.tz); gantry.children.forEach((m) => (m.castShadow = true)); scene.add(gantry);
    O3.startLights = lightsG.children; }
  // placas de distância antes das freadas fortes
  const boardMats = { 100: lam({ map: tex.board('100') }), 200: lam({ map: tex.board('200') }), 300: lam({ map: tex.board('300') }) };
  const postMat = lam({ color: 0x2a2e34 }); const NP = prof.N; const dsP = L / NP;
  for (let i = 0; i < NP; i++) {
    const v0 = prof.v[i], v1 = prof.v[(i + 1) % NP], vp = prof.v[(i - 1 + NP) % NP];
    if (!(v1 < v0 - 0.05 && vp <= v0 + 1e-6)) continue;
    let j = i, steps = 0; while (prof.v[(j + 1) % NP] < prof.v[j % NP] && steps < 200) { j++; steps++; }
    if (v0 - prof.v[j % NP] < 25) continue;
    const sd = outerSide(Math.floor((j / NP) * N) % N);
    for (const [lbl, back] of [[100, 0], [200, 100], [300, 200]]) {
      const d = (i * dsP - back) / L; const jj = at(d).j; const p = at(d, sd * ((sd > 0 ? wR(jj) : wL(jj)) + 3.2));
      if (clearance(p.x, p.z, (q) => Math.abs(q / N - ((d % 1) + 1) % 1) < 0.02) < 9) continue;
      const brd = new T.Mesh(new T.PlaneGeometry(1.4, 1.05), boardMats[lbl]); const post = new T.Mesh(new T.BoxGeometry(0.12, 1.4, 0.12), postMat);
      const g = new T.Group(); brd.position.y = 1.9; post.position.y = 0.7; g.add(brd, post); g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(-p.tx, -p.tz) + Math.PI; scene.add(g);
    }
  }
  // câmeras de TV (antes da vegetação, para nada ficar na frente delas)
  const tv = []; for (let dd = 0; dd < L; dd += 190) { const sd = (tv.length % 2 ? 1 : -1); const p = at(dd / L, sd * (wd + 12)); if (clearance(p.x, p.z) > W2 + 8 && !inTunF(dd / L)) tv.push({ d: dd / L, x: p.x, z: p.z }); }
  const nearTV = (x, z) => tv.some((t) => Math.hypot(t.x - x, t.z - z) < 70);
  // vegetação conforme o lugar
  O3.vegetation(T, scene, th, { N, at, clearance, wd, W2, nearTV, night, rawAt, inWater, TR, fine });
  const realCity = !!(TR && TR.bld.length > 30);
  // cidade, relevo e marcos do lugar
  O3.scenery(T, scene, th, tex, { real: !!TR, realCity, bld: realCity ? TR.bld : null, seaY: TR ? TR.sea : 0, tid, N, L, at, rawAt, clearance, farFromTrack, wd, W2, night, bbox: [mnx, mxx, mnz, mxz], waterMat, allow, inWater, seaU, seaEdge });
  const roofAt = (x, z) => { const i = nearIdx(x, z); if (i < 0 || !inTun(i)) return null; return Math.hypot(P[i][0] - x, P[i][1] - z) < Math.max(allow[1][i], allow[-1][i]) + 3 ? trY[i] + 7.8 : null; };
  if (realCity) O3.buildings(T, scene, th, tex, TR, H, night, (x, z) => clearance(x, z) < W2 + 1.5, roofAt, tid);
  if (realStands) O3.realStands(T, scene, TR, tex, H, nearIdx, P, tang, (x, z) => clearance(x, z) < W2 + 2);
  if (TR && TR.sand.length) O3.sandMeshes(T, scene, TR, H, gravelMat, lam({ color: 0xd9c9a2, side: T.DoubleSide }));
  if (TR) O3.elevate(T, scene.children.filter((o) => !preTrack.has(o)), H);
  O3.bake(T, scene, scene.children.filter((o) => !preTrack.has(o)), new Set(O3.startLights || []));
  const chunks = O3.chunkInstances(T, scene);
  const yAt = (d) => { const f = (((d % 1) + 1) % 1) * N; const a = Math.floor(f) % N, b = (a + 1) % N; return trY[a] + (trY[b] - trY[a]) * (f - Math.floor(f)); };
  O3.r = { renderer, fx, atm, scene, camera, sun, P, tang, N, k, L, prof, at, pitIn, pitSpan: span, pitLat, wd, wallIn: street ? wd : W2 + 6, allow, wR, wL, line, kap: kap3, kapL, chunks, tv, tex, H, yAt, inTun: (d) => inTunF(((d % 1) + 1) % 1) };
  O3.trackId = tid; O3.cars = {}; O3.lat = {}; O3.tvIdx = null; O3.scCar = null;
  O3.ready = true;
};

// Água real (mar, baías, lagos, rios largos e piscinas do mapa), cada polígono no seu nível
O3.waterMeshes = function (T, scene, TR, mat) {
  for (const w of TR.water) {
    const sh = new T.Shape(w.rings[0].map(([x, z]) => new T.Vector2(x, -z)));
    for (const r of w.rings.slice(1)) sh.holes.push(new T.Path(r.map(([x, z]) => new T.Vector2(x, -z))));
    const g = new T.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
    const m = new T.Mesh(g, mat); m.position.y = w.level + 0.05; m.userData.noElev = true; m.receiveShadow = true; scene.add(m);
  }
};
// Lugares para árvores: as mapeadas uma a uma (e fileiras) primeiro, depois pontos sorteados dentro das matas
O3.treeSpots = function (TR, fine, count) {
  const out = []; const t = TR.trees;
  for (let i = 0; i + 1 < t.length; i += 2) out.push({ x: t[i], z: t[i + 1] });
  if (fine && TR.forest.length) {
    const g = fine.g; const cells = [];
    for (const f of TR.forest) O3.raster(g, f.rings, (c) => cells.push(c));
    for (let k = 0; k < count * 2 && cells.length; k++) { const c = cells[Math.floor(Math.random() * cells.length)]; const ix = c % g.nx, iz = (c - ix) / g.nx; out.push({ x: g.x0 + (ix + Math.random() - 0.5) * g.step, z: g.z0 + (iz + Math.random() - 0.5) * g.step }); }
  }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
// Prédios reais (contorno e altura do mapa), extrudados sobre o relevo; fachada conforme o tipo, telhado conforme o mapa
// ou o costume do lugar (telha nas casas europeias e americanas; laje plana no Oriente Médio e nas cidades de prédios)
O3.ROOFS = { tile: ['mon', 'esp', 'ita', 'bra', 'aus', 'mad', 'hun', 'aut', 'mia'], slate: ['gbr', 'bel', 'ned', 'can', 'jpn', 'usa', 'chn'] };
O3.buildings = function (T, scene, th, tex, TR, H, night, onTrack, roofAt, tid) {
  const max = O3.quality === 'alta' ? 6000 : 2200; const pal = (th.city && th.city.colors) || ['#d8d2c6', '#c9c2b4', '#e4dfd5', '#bfb8ab', '#d0cbc2'];
  const roofDef = O3.ROOFS.tile.includes(tid) ? ['#b0563a', '#a14b33', '#bd6445'] : O3.ROOFS.slate.includes(tid) ? ['#4d5157', '#5b5f66', '#6a5a50'] : null;
  // grupos por textura: [textura, largura do ladrilho em m, altura em m]
  const G = { win: [tex.windows, 24, 48], house: [tex.house, 6, 6], glass: [tex.glass, 6, 6], panel: [tex.panel, 8, 8] };
  const buf = {}; for (const k in G) buf[k] = { pos: [], nor: [], uvs: [], cols: [], idx: [] };
  const roof = { pos: [], cols: [] }; const col = new T.Color(), rcol = new T.Color();
  const c565 = (v, c) => { v &= 0xffff; c.setRGB(((v >> 11) & 31) / 31, ((v >> 5) & 63) / 63, (v & 31) / 31); };
  const tri = (a, b, c, cl) => { roof.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let k = 0; k < 3; k++) roof.cols.push(cl.r, cl.g, cl.b); };
  for (const b of TR.bld.filter((q, i) => i < max || (i >= 6000 && q.h >= 35))) {
    const pts = b.pts; const n = pts.length; if (b.skip || n < 3 || (!b.over && pts.some(([x, z]) => onTrack(x, z)))) continue;
    let lo = 1e9, hi = -1e9; for (const [x, z] of pts) { const y = H(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const y0 = lo - 0.4; const seed = Math.abs(Math.round(pts[0][0] * 7 + pts[0][1] * 13));
    const bot = b.over ? (x, z) => { const r = roofAt(x, z); return r === null ? y0 : r; } : null;
    // formato do telhado: o do mapa; senão telhado inclinado em casas e prédios baixos onde é costume
    let shape = b.shape; if (shape < 0) shape = roofDef && (b.sty === 1 || b.sty === 4 || ((b.sty === 0 || b.sty === 5 || b.sty === 7) && b.area < 260 && b.h <= 12)) ? (n === 4 ? 1 : 2) : 0;
    // altura do telhado ~ 40% do lado menor (até 6 m), descontada da altura total
    let short = 1e9; for (let a = 0; a < n; a++) { const [xa, za] = pts[a], [xc, zc] = pts[(a + 1) % n]; short = Math.min(short, Math.max(3, Math.hypot(xc - xa, zc - za))); }
    const rh = shape === 0 ? 0 : shape === 4 ? Math.min(12, Math.sqrt(b.area) * 0.45) : Math.min(6, short * 0.4, b.h * 0.45);
    const y1 = hi + Math.max(2.5, b.h - rh);
    if (b.col !== -1) c565(b.col, col); else col.set(pal[seed % pal.length]);
    const kind = b.sty === 2 ? 'glass' : b.sty === 3 || b.sty === 4 ? 'panel' : b.sty === 1 || (b.h <= 9 && b.sty !== 6) ? 'house' : 'win';
    if (kind === 'glass' && b.col === -1) col.set(['#9fb4c6', '#8ea6ba', '#b3c3cf'][seed % 3]);
    const B = buf[kind]; const [, tw, th2] = G[kind]; let u = 0;
    for (let a = 0; a < n; a++) {
      const [xa, za] = pts[a], [xb, zb] = pts[(a + 1) % n]; const len = Math.hypot(xb - xa, zb - za); if (len < 0.01) continue;
      const nx = (zb - za) / len, nz = -(xb - xa) / len; const parts = bot ? Math.ceil(len / 2) : 1;
      for (let q = 0; q < parts; q++) {
        const t0 = q / parts, t1 = (q + 1) / parts; const xa2 = xa + (xb - xa) * t0, za2 = za + (zb - za) * t0, xb2 = xa + (xb - xa) * t1, zb2 = za + (zb - za) * t1;
        const yb = bot ? bot((xa2 + xb2) / 2, (za2 + zb2) / 2) : y0; const o = B.pos.length / 3; const l2 = len / parts;
        B.pos.push(xa2, yb, za2, xb2, yb, zb2, xb2, y1, zb2, xa2, y1, za2);
        for (let k = 0; k < 4; k++) { B.nor.push(nx, 0, nz); B.cols.push(col.r, col.g, col.b); }
        const v0 = (yb - hi) / th2, v1 = (y1 - hi) / th2; B.uvs.push(u / tw, v0, (u + l2) / tw, v0, (u + l2) / tw, v1, u / tw, v1); u += l2;
        B.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      }
    }
    // telhado
    if (b.rc !== -1) c565(b.rc, rcol); else if (shape > 0 && roofDef) rcol.set(roofDef[seed % roofDef.length]); else rcol.copy(col).multiplyScalar(0.8);
    let cx = 0, cz = 0; pts.forEach(([x, z]) => { cx += x / n; cz += z / n; });
    if (shape === 0) { const f = T.ShapeUtils.triangulateShape(pts.map(([x, z]) => new T.Vector2(x, z)), []); for (const [i, j, k] of f) tri([pts[i][0], y1, pts[i][1]], [pts[k][0], y1, pts[k][1]], [pts[j][0], y1, pts[j][1]], rcol); }
    else if (shape === 1 && n === 4) { // duas águas: cumeeira ao longo do lado maior, oitões nos lados menores
      const e = [0, 1, 2, 3].map((a) => Math.hypot(pts[(a + 1) % 4][0] - pts[a][0], pts[(a + 1) % 4][1] - pts[a][1]));
      const s0 = e[0] + e[2] < e[1] + e[3] ? 0 : 1; // lados s0 e s0+2 são os menores (oitões)
      const mid = (a) => [(pts[a][0] + pts[(a + 1) % 4][0]) / 2, (pts[a][1] + pts[(a + 1) % 4][1]) / 2];
      const r1 = mid(s0), r2 = mid(s0 + 2); const R1 = [r1[0], y1 + rh, r1[1]], R2 = [r2[0], y1 + rh, r2[1]];
      const P3 = pts.map(([x, z]) => [x, y1, z]); const A = s0, Bi = (s0 + 1) % 4, C = (s0 + 2) % 4, D = (s0 + 3) % 4;
      tri(P3[A], R1, P3[Bi], col); tri(P3[C], R2, P3[D], col); // oitões, na cor da parede
      tri(P3[Bi], R1, R2, rcol); tri(P3[Bi], R2, P3[C], rcol); tri(P3[D], R2, R1, rcol); tri(P3[D], R1, P3[A], rcol);
    } else { // quatro águas / pirâmide / cúpula: faces até o centro
      const rings = shape === 4 ? [[0.75, 0.45], [0.45, 0.8]] : [];
      let prev = pts.map(([x, z]) => [x, y1, z]);
      for (const [sc, hf] of rings) { const nxt = pts.map(([x, z]) => [cx + (x - cx) * sc, y1 + rh * hf, cz + (z - cz) * sc]); for (let a = 0; a < n; a++) { const c2 = (a + 1) % n; tri(prev[a], nxt[a], prev[c2], rcol); tri(prev[c2], nxt[a], nxt[c2], rcol); } prev = nxt; }
      const apex = [cx, y1 + rh, cz]; for (let a = 0; a < n; a++) tri(prev[a], apex, prev[(a + 1) % n], rcol);
    }
  }
  for (const k in G) { const B = buf[k]; if (!B.idx.length) continue;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(B.pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(B.nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(B.uvs, 2)); g.setAttribute('color', new T.Float32BufferAttribute(B.cols, 3)); g.setIndex(B.idx);
    const t = G[k][0]; const glow = night && k !== 'panel';
    const mat = new T.MeshLambertMaterial({ map: t, vertexColors: true, side: T.DoubleSide, ...(glow ? { emissiveMap: t, emissive: new T.Color(0xffffff), emissiveIntensity: 0.9 } : {}) });
    const m = new T.Mesh(g, mat); m.receiveShadow = true; m.castShadow = O3.quality === 'alta' && !night; m.userData.noElev = true; scene.add(m); }
  if (roof.pos.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(roof.pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(roof.cols, 3)); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })); m.receiveShadow = true; m.castShadow = O3.quality === 'alta' && !night; m.userData.noElev = true; scene.add(m); }
};
// Arquibancadas reais (contorno do mapa): degraus com torcida subindo para longe da pista, paredes de concreto
O3.realStands = function (T, scene, TR, tex, H, nearIdx, P, tang, onTrack) {
  const pos = [], uvs = [], idx = [], wpos = [], widx = [], rpos = [], ridx = [];
  for (const s of TR.gst) {
    const pts = s.pts; const n = pts.length; if (n < 3 || pts.some(([x, z]) => onTrack(x, z))) continue;
    let cx = 0, cz = 0; pts.forEach(([x, z]) => { cx += x / n; cz += z / n; }); const j = nearIdx(cx, cz); if (j < 0) continue;
    const [tx, tz] = tang[j]; const nx = -tz, nz = tx; const side = (cx - P[j][0]) * nx + (cz - P[j][1]) * nz > 0 ? 1 : -1;
    const dl = pts.map(([x, z]) => ((x - P[j][0]) * nx + (z - P[j][1]) * nz) * side); const d0 = Math.min(...dl), d1 = Math.max(...dl);
    let lo = 1e9; pts.forEach(([x, z]) => { lo = Math.min(lo, H(x, z)); });
    const yOf = (k) => lo + 1.2 + (s.h - 1.2) * U.clamp((dl[k] - d0) / Math.max(4, d1 - d0), 0, 1);
    // topo inclinado com a torcida (fileiras paralelas à pista)
    const tri = T.ShapeUtils.triangulateShape(pts.map(([x, z]) => new T.Vector2(x, z)), []); const o = pos.length / 3;
    pts.forEach(([x, z], k) => { pos.push(x, yOf(k), z); uvs.push((x * tx + z * tz) / 35, dl[k] / 13.6); });
    for (const f of tri) idx.push(o + f[0], o + f[2], o + f[1]);
    const ry = lo + s.h + 3.5, back = (k) => s.roof && dl[k] > (d0 + d1) / 2; // roof: cobertura e paredes do fundo até ela
    for (let a = 0; a < n; a++) { const b = (a + 1) % n; const [xa, za] = pts[a], [xb, zb] = pts[b]; const w = wpos.length / 3; const top = (k) => (back(a) && back(b) ? ry : yOf(k));
      wpos.push(xa, lo - 0.4, za, xb, lo - 0.4, zb, xb, top(b), zb, xa, top(a), za); widx.push(w, w + 1, w + 2, w, w + 2, w + 3); }
    if (s.roof) { const r0 = rpos.length / 3; pts.forEach(([x, z]) => rpos.push(x, ry, z)); for (const f of tri) ridx.push(r0 + f[0], r0 + f[2], r0 + f[1]); }
  }
  if (!idx.length) return;
  const mk = (p, i, mat, uv) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(i); g.computeVertexNormals();
    const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; m.userData.noElev = true; scene.add(m); };
  const ct = tex.crowd.clone(); ct.needsUpdate = true; ct.repeat.set(1, 1);
  mk(pos, idx, new T.MeshLambertMaterial({ map: ct, side: T.DoubleSide }), uvs);
  mk(wpos, widx, new T.MeshLambertMaterial({ color: 0x9ea3aa, side: T.DoubleSide }));
  if (ridx.length) mk(rpos, ridx, new T.MeshLambertMaterial({ color: 0xe4e7ea, emissive: 0x3a3e44, side: T.DoubleSide }));
};
// Brita (caixas de areia do mapa) e praias: polígono subdividido em triângulos de até ~6 m, assentado no relevo
O3.sandMeshes = function (T, scene, TR, H, gravel, beach) {
  for (const kind of [0, 1]) {
    // em blocos de 300 m (a câmera descarta o que está fora da vista) e triângulos de até 10 m acompanhando o relevo
    const cells = new Map(); let pos, uvs;
    const put = (x, z) => { pos.push(x, H(x, z) + 0.08, z); uvs.push(x / 6, z / 6); };
    const tri = (a, b, c, dep) => { const l = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
      if (l > 10 && dep < 9) { const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const ab = m(a, b), bc = m(b, c), ca = m(c, a); tri(a, ab, ca, dep + 1); tri(ab, b, bc, dep + 1); tri(ca, bc, c, dep + 1); tri(ab, bc, ca, dep + 1); return; }
      const key = Math.floor((a[0] + b[0] + c[0]) / 900) + ',' + Math.floor((a[1] + b[1] + c[1]) / 900); if (!cells.has(key)) cells.set(key, [[], []]); [pos, uvs] = cells.get(key);
      put(a[0], a[1]); put(c[0], c[1]); put(b[0], b[1]); };
    for (const q of TR.sand) { if (q.kind !== kind) continue;
      const outer = q.rings[0], holes = q.rings.slice(1); const all = outer.concat(...holes);
      const f = T.ShapeUtils.triangulateShape(outer.map(([x, z]) => new T.Vector2(x, z)), holes.map((h) => h.map(([x, z]) => new T.Vector2(x, z))));
      for (const [a, b, c] of f) tri(all[a], all[b], all[c], 0); }
    if (!cells.size) continue;
    const mat = (kind ? beach : gravel).clone(); mat.polygonOffset = true; mat.polygonOffsetFactor = -1; if (mat.map) { mat.map = mat.map.clone(); mat.map.needsUpdate = true; mat.map.repeat.set(1, 1); }
    for (const [ps, us] of cells.values()) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(ps, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(us, 2)); g.computeVertexNormals();
      const m = new T.Mesh(g, mat); m.receiveShadow = true; m.userData.noElev = true; scene.add(m); }
  }
};
// Vegetação típica de cada lugar (instanciada para pesar pouco)
O3.vegetation = function (T, scene, th, c) {
  const { N, at, clearance, wd, W2, nearTV, night } = c;
  const lam = (o) => new T.MeshLambertMaterial(o);
  const kind = th.trees; const dens = th.treeDensity == null ? 0.6 : th.treeDensity;
  const mtx = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), ps = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const shade = (hex) => { const col = new T.Color(hex); if (night) col.multiplyScalar(0.45); return col; };
  // postes de iluminação (corridas noturnas)
  if (night) {
    const n = 240; const pole = new T.InstancedMesh(new T.CylinderGeometry(0.3, 0.4, 22, 6), lam({ color: 0x9aa3ad }), n);
    const lamp = new T.InstancedMesh(new T.BoxGeometry(3.2, 1.2, 0.6), new T.MeshBasicMaterial({ color: 0xfff6dd }), n); let k = 0;
    for (let i = 0; i < N && k < n; i += Math.max(1, Math.floor(N / n))) {
      const sd = k % 2 ? 1 : -1; const p = at(i / N, sd * (wd + 6 + Math.random() * 6)); if (clearance(p.x, p.z) < W2 + 9 || nearTV(p.x, p.z)) continue;
      q.setFromAxisAngle(up, Math.atan2(p.tx, p.tz)); sc.set(1, 1, 1);
      ps.set(p.x, 11, p.z); mtx.compose(ps, q, sc); pole.setMatrixAt(k, mtx); ps.set(p.x, 22, p.z); mtx.compose(ps, q, sc); lamp.setMatrixAt(k, mtx); k++;
    }
    pole.count = lamp.count = k; scene.add(pole, lamp);
  }
  if (!kind || kind === 'none' || dens <= 0) return;
  const count = c.TR && (c.TR.trees.length || c.TR.forest.length) ? (O3.quality === 'alta' ? 6000 : 2500) : Math.round(1100 * dens);
  let trunkGeo, crownGeo, trunkCol = 0x5a4030, crownCols, crownY, trunkY, extra = null;
  if (kind === 'pine') { trunkGeo = new T.CylinderGeometry(0.22, 0.32, 3, 6); crownGeo = new T.ConeGeometry(2.4, 9, 7); trunkY = 1.5; crownY = 6.5; crownCols = [0x1f4d2a, 0x24572f, 0x2b5e34]; }
  else if (kind === 'palm') { trunkGeo = new T.CylinderGeometry(0.18, 0.3, 9, 6); crownGeo = new T.ConeGeometry(3.4, 1.6, 7); trunkY = 4.5; crownY = 9.2; trunkCol = 0x8a7350; crownCols = [0x3f7a2e, 0x4b8a35]; }
  else if (kind === 'shrub') { trunkGeo = new T.CylinderGeometry(0.15, 0.2, 0.8, 5); crownGeo = new T.IcosahedronGeometry(1.5, 0); trunkY = 0.4; crownY = 1.4; crownCols = [0x5f7a3a, 0x6c8640, 0x4f6a33]; }
  else if (kind === 'dunes') { trunkGeo = null; crownGeo = new T.SphereGeometry(6, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2); crownY = 0; crownCols = [0xd6c08e, 0xc9b27e, 0x9aa560]; }
  else { trunkGeo = new T.CylinderGeometry(0.25, 0.35, 3, 6); crownGeo = new T.IcosahedronGeometry(2.8, 1); trunkY = 1.5; crownY = 5; crownCols = [0x2f6b2a, 0x3a7a30, 0x2a5f27, 0x4a8236]; }
  const trunk = trunkGeo ? new T.InstancedMesh(trunkGeo, lam({ color: shade(trunkCol) }), count) : null;
  const crown = new T.InstancedMesh(crownGeo, lam({ color: 0xffffff }), count);
  if (trunk) trunk.userData.farHide = true; // de longe o tronco some sob a copa
  crown.userData.lowGeo = crownGeo.type === 'IcosahedronGeometry' ? new T.IcosahedronGeometry(crownGeo.parameters.radius, 0) : crownGeo.type === 'ConeGeometry' ? new T.ConeGeometry(crownGeo.parameters.radius, crownGeo.parameters.height, 4) : null;
  let placed = 0, tries = 0; const col = new T.Color();
  // palmeiras-das-canárias na beira da água (Albert Park: Lakeside Drive): tronco grosso, copa de folhas arqueadas
  let palm = null, np = 0; const PW = th.palmWater;
  if (PW && c.inWater) { const fp = []; for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283 + (k % 2) * 0.2, ca = Math.cos(a), sa = Math.sin(a), r = k % 2 ? 4.2 : 3.6;
      const m = [ca * r * 0.55, 0.9, sa * r * 0.55], t = [ca * r, -1.4 - (k % 3) * 0.3, sa * r], w = [-sa * 0.55, 0, ca * 0.55];
      fp.push(0, 0, 0, m[0] + w[0], m[1], m[2] + w[2], m[0] - w[0], m[1], m[2] - w[2], m[0] + w[0], m[1], m[2] + w[2], t[0], t[1], t[2], m[0] - w[0], m[1], m[2] - w[2]); }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(fp, 3)); fg.computeVertexNormals();
    palm = [new T.InstancedMesh(new T.CylinderGeometry(0.38, 0.5, 10, 7), lam({ color: shade(0x7d6748) }), count), new T.InstancedMesh(fg, lam({ color: shade(0x4f7f33), side: T.DoubleSide }), count)]; }
  const nearW = (x, z) => { for (let a = 0; a < 6.28; a += 0.785) if (c.inWater(x + Math.cos(a) * PW, z + Math.sin(a) * PW)) return true; return false; };
  const real = c.TR && (c.TR.trees.length || c.TR.forest.length) ? O3.treeSpots(c.TR, c.fine, count) : null;
  while (placed < count && tries++ < count * 25) {
    let p;
    if (real) { if (!real.length) break; p = real.pop(); if (clearance(p.x, p.z) < W2 + 5 || nearTV(p.x, p.z) || c.inWater(p.x, p.z)) continue; }
    else { const j = Math.floor(Math.random() * N); const far = Math.random() < 0.35;
      p = at(j / N, (Math.random() < 0.5 ? -1 : 1) * (wd + 10 + Math.random() * (far ? 350 : 110)));
      if (clearance(p.x, p.z) < wd + 14 || nearTV(p.x, p.z) || (c.inWater && c.inWater(p.x, p.z))) continue; }
    if (palm && nearW(p.x, p.z)) { const s = 0.8 + Math.random() * 0.35; q.setFromAxisAngle(up, Math.random() * 6.28); sc.set(s, s, s);
      ps.set(p.x, 5 * s, p.z); mtx.compose(ps, q, sc); palm[0].setMatrixAt(np, mtx); ps.set(p.x, 10 * s, p.z); mtx.compose(ps, q, sc); palm[1].setMatrixAt(np++, mtx); continue; }
    const s = (0.75 + Math.random() * 0.7) * (th.treeScale || 1); q.setFromAxisAngle(up, Math.random() * 6.28);
    sc.set(s, s * (kind === 'dunes' ? 0.25 + Math.random() * 0.3 : 1 + Math.random() * 0.5), s * (kind === 'dunes' ? 1.5 : 1));
    if (trunk) { ps.set(p.x, trunkY * sc.y, p.z); mtx.compose(ps, q, sc); trunk.setMatrixAt(placed, mtx); }
    ps.set(p.x, crownY * sc.y, p.z); mtx.compose(ps, q, sc); crown.setMatrixAt(placed, mtx);
    col.copy(shade(crownCols[Math.floor(Math.random() * crownCols.length)])); crown.setColorAt(placed, col); placed++;
  }
  crown.count = placed; crown.castShadow = !night; scene.add(crown); if (crown.instanceColor) crown.instanceColor.needsUpdate = true;
  if (trunk) { trunk.count = placed; trunk.castShadow = !night; scene.add(trunk); }
  if (palm) for (const m of palm) { m.count = np; m.castShadow = !night; scene.add(m); }
};

// Cidade ao redor, relevo distante e marcos conhecidos de cada lugar
O3.scenery = function (T, scene, th, tex, c) {
  const { N, L, at, rawAt, clearance, farFromTrack, wd, W2, night, bbox, waterMat } = c;
  const [mnx, mxx, mnz, mxz] = bbox; const cx = (mnx + mxx) / 2, cz = (mnz + mxz) / 2; const half = Math.max(mxx - mnx, mxz - mnz) / 2;
  const lam = (o) => new T.MeshLambertMaterial(o);
  const glow = (hex, i = 1) => (night ? { emissive: new T.Color(hex), emissiveIntensity: i } : {});
  const mtx = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), ps = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const dirAng = { L: 0, S: Math.PI / 2, O: Math.PI, N: -Math.PI / 2 }; // +x = leste, +z = sul
  const add = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = !night; m.receiveShadow = true; scene.add(m); return m; };
  const posOf = (m) => {
    if (m.center) return { x: cx, z: cz, ry: 0 };
    if (m.north) return { x: cx, z: cz - m.north, ry: 0 };
    const p = m.side ? rawAt(m.at, m.side * (m.off || 0)) : at(m.at, 0); return { x: p.x, z: p.z, ry: Math.atan2(p.tx, p.tz), p };
  };
  // ---- cidade (sem os prédios reais do mapa) ----
  if (th.city && (!c.realCity || th.city.always)) { // always: horizonte que o mapa não tem (alturas faltando no Overture)
    // cada prédio vira uma caixa com UV proporcional ao tamanho (janelas de ~3 m), tudo numa geometria só
    const ci = th.city; const n = ci.count; const pos = [], nor = [], uvs = [], cols = [], idx = []; const col = new T.Color(); let tries = 0, k = 0;
    const base = new T.BoxGeometry(1, 1, 1); base.translate(0, 0.5, 0);
    const bp = base.attributes.position.array, bn = base.attributes.normal.array, bu = base.attributes.uv.array, bi = base.index.array;
    while (k < n && tries++ < n * 40) {
      let x, z;
      if (ci.dist < 1000) { x = mnx - ci.dist + Math.random() * (mxx - mnx + 2 * ci.dist); z = mnz - ci.dist + Math.random() * (mxz - mnz + 2 * ci.dist); }
      else { const a = (ci.dir ? dirAng[ci.dir] : Math.random() * 6.28) + (ci.dir ? (Math.random() - 0.5) * 1.6 : 0); const r = half + ci.dist * (0.8 + Math.random() * 0.6); x = cx + Math.cos(a) * r; z = cz + Math.sin(a) * r; }
      const w = 18 + Math.random() * 30, d = 18 + Math.random() * 30;
      if (!farFromTrack(x, z, wd + 18 + Math.max(w, d) / 2) || (c.inWater && c.inWater(x, z))) continue;
      const h = ci.h[0] + Math.pow(Math.random(), 2) * (ci.h[1] - ci.h[0]); const rot = Math.random() < 0.6 ? 0 : Math.random() * 3.14; const cr = Math.cos(rot), sr = Math.sin(rot);
      col.set(ci.colors[Math.floor(Math.random() * ci.colors.length)]); const off = pos.length / 3;
      for (let v = 0; v < bp.length / 3; v++) {
        const lx = bp[v * 3] * w, ly = bp[v * 3 + 1] * h, lz = bp[v * 3 + 2] * d;
        pos.push(x + lx * cr - lz * sr, ly, z + lx * sr + lz * cr);
        const nx = bn[v * 3], ny = bn[v * 3 + 1], nz = bn[v * 3 + 2]; nor.push(nx * cr - nz * sr, ny, nx * sr + nz * cr);
        const fw = Math.abs(nx) > 0.5 ? d : w; const top = Math.abs(ny) > 0.5;
        uvs.push(top ? 0.02 : bu[v * 2] * fw / 24, top ? 0.02 : bu[v * 2 + 1] * h / 48);
        cols.push(col.r, col.g, col.b);
      }
      for (const q of bi) idx.push(q + off); k++;
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); g.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); g.setIndex(idx);
    const mat = lam({ map: tex.windows, vertexColors: true, ...(night ? { emissiveMap: tex.windows, emissive: new T.Color(0xffffff), emissiveIntensity: 0.9 } : {}) });
    const mesh = new T.Mesh(g, mat); mesh.receiveShadow = true; scene.add(mesh);
  }
  // ---- relevo distante ----
  const ring = (n, rMin, rMax, hMin, hMax, colHex, snow) => {
    const geo = new T.ConeGeometry(1, 1, 9, 1); geo.translate(0, 0.5, 0); const im = new T.InstancedMesh(geo, lam({ color: colHex }), n);
    const caps = snow ? new T.InstancedMesh(geo, lam({ color: 0xf4f6f8 }), n) : null;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + Math.random() * 0.3; const r = half + rMin + Math.random() * (rMax - rMin); const h = hMin + Math.random() * (hMax - hMin); const w = h * (2.2 + Math.random() * 1.5);
      q.setFromAxisAngle(up, Math.random() * 6); sc.set(w, h, w * (0.8 + Math.random() * 0.4)); ps.set(cx + Math.cos(a) * r, -2, cz + Math.sin(a) * r); mtx.compose(ps, q, sc); im.setMatrixAt(i, mtx);
      if (caps) { sc.multiplyScalar(0.28); ps.y = -2 + h * 0.72; mtx.compose(ps, q, sc); caps.setMatrixAt(i, mtx); }
    }
    scene.add(im); if (caps) scene.add(caps);
  };
  if (th.mountains && !c.real) ring(26, 1200, 2600, 450, 1100, night ? 0x2a3340 : 0x5d7062, true);
  if (th.hills && !c.real) ring(30, 500, 1600, 60, 220, night ? 0x1f2a22 : new T.Color(th.hillColor || (th.grass ? th.grass[0] : th.ground)).multiplyScalar(0.85).getHex(), false);
  // ---- iates ----
  if (th.yachts) {
    const n = 40; const hull = new T.BoxGeometry(5, 2.2, 22); hull.translate(0, 1.1, 0); const im = new T.InstancedMesh(hull, lam({ color: 0xf4f6f8 }), n);
    let base, ang;
    if (c.seaU) { const u = c.seaU; const sh = c.seaEdge + 45 - (cx * u[0] + cz * u[1]); base = { x: cx + u[0] * sh, z: cz + u[1] * sh }; ang = Math.atan2(u[1], u[0]) + Math.PI / 2; }
    else { const p = rawAt(0.9, -60); base = { x: p.x, z: p.z }; ang = Math.atan2(p.tx, p.tz);
      const pool = new T.Mesh(new T.PlaneGeometry(260, 90), waterMat); pool.rotation.x = -Math.PI / 2; pool.rotation.z = ang; pool.position.set(p.x, 0.011, p.z); scene.add(pool); }
    let k = 0; for (let i = 0; i < n; i++) {
      const along = (i % 20 - 10) * 12, row = Math.floor(i / 20) * 30; const x = base.x + Math.cos(ang) * along + Math.cos(ang + Math.PI / 2) * row, z = base.z + Math.sin(ang) * along + Math.sin(ang + Math.PI / 2) * row;
      if (!farFromTrack(x, z, wd + 12)) continue; const s = 0.7 + Math.random() * 0.8;
      if (c.real && c.inWater && !c.inWater(x, z)) continue;
      q.setFromAxisAngle(up, -ang); sc.set(s, s, s); ps.set(x, c.seaY, z); mtx.compose(ps, q, sc); im.setMatrixAt(k++, mtx);
    }
    im.count = k; im.userData.noElev = c.real; scene.add(im);
  }
  // ---- marcos ----
  for (const m of th.marks || []) {
    let { x, z, ry } = posOf(m); const g = new T.Group();
    // posição aproximada -> o prédio real (maior área a até 700 m), que sai da lista para não aparecer duas vezes
    const snapR = { sphere: 70, mbs: 140, stadium: (m.r || 120) + 25, dome: 50, redroof: 190, flames: 130 }[m.type];
    if (snapR && c.bld) {
      let best = null; for (const b of c.bld) if (!b.skip && Math.hypot(b.cx - x, b.cz - z) < 700 && (!best || b.area > best.area)) best = b;
      if (best && best.area > 1500) { x = best.cx; z = best.cz; for (const b of c.bld) if (Math.hypot(b.cx - x, b.cz - z) < snapR) b.skip = true; }
    }
    if (m.type === 'ferris') {
      const R = (m.h || 90) / 2; const mat = lam({ color: 0xe8ecf0, ...glow(0x88ccff, 0.8) });
      const rim = new T.Mesh(new T.TorusGeometry(R, 0.8, 6, 64), mat); rim.position.y = R + 8; g.add(rim);
      for (let i = 0; i < 16; i++) { const sp = new T.Mesh(new T.BoxGeometry(0.4, R * 2, 0.4), mat); sp.position.y = R + 8; sp.rotation.z = (i / 16) * Math.PI; g.add(sp); }
      for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.28; const cab = new T.Mesh(new T.BoxGeometry(3, 3, 3), lam({ color: 0xffffff, ...glow(0xffffff, 0.6) })); cab.position.set(Math.cos(a) * R, R + 8 + Math.sin(a) * R, 0); g.add(cab); }
      for (const s of [-1, 1]) { const leg = new T.Mesh(new T.BoxGeometry(1.2, R + 10, 1.2), mat); leg.position.set(s * R * 0.35, (R + 8) / 2, 0); leg.rotation.z = s * 0.33; g.add(leg); }
      add(g, x, 0, z, ry + Math.PI / 2);
    } else if (m.type === 'tower') {
      const h = m.h || 60; const mat = lam({ color: m.color || '#d9d4c6', ...glow(m.color || '#ffffff', 0.25) });
      const shaft = new T.Mesh(new T.CylinderGeometry(2.2, 3.4, h, 12), mat); shaft.position.y = h / 2; g.add(shaft);
      const top = new T.Mesh(new T.CylinderGeometry(9, 6, 5, 16), lam({ color: 0xe8e8e8, ...glow(0xffffff, 0.5) })); top.position.y = h; g.add(top);
      if (m.canopy) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28; const ln = new T.Mesh(new T.BoxGeometry(0.5, h * 0.9, 0.5), lam({ color: 0xc8102e })); ln.position.set(Math.cos(a) * 14, h * 0.5, Math.sin(a) * 14); ln.lookAt(0, h, 0); ln.rotateX(Math.PI / 2); g.add(ln); }
      add(g, x, 0, z, ry);
    } else if (m.type === 'stadium') {
      const r = m.r || 120; const ct = tex.crowd.clone(); ct.needsUpdate = true; ct.repeat.set(Math.round(r / 6), 3);
      const bowl = new T.Mesh(new T.CylinderGeometry(r, r * 0.8, 28, 48, 1, true), lam({ map: ct, side: T.DoubleSide })); bowl.position.y = 14; g.add(bowl);
      const rim = new T.Mesh(new T.TorusGeometry(r, 2, 6, 48), lam({ color: 0xdadde2 })); rim.rotation.x = Math.PI / 2; rim.position.y = 28; g.add(rim);
      const field = new T.Mesh(new T.CircleGeometry(r * 0.8, 48), lam({ color: 0x4f9a3b })); field.rotation.x = -Math.PI / 2; field.position.y = 0.05; g.add(field);
      let sx = x, sz = z; if (!m.center && !farFromTrack(x, z, r + wd + 10)) { const p = rawAt(m.at, (m.side || 1) * (r + wd + 30)); sx = p.x; sz = p.z; }
      if (farFromTrack(sx, sz, r * 0.8)) add(g, sx, 0, sz);
      else { // no Hermanos Rodríguez a pista passa por dentro do estádio: só arquibancadas em arco
        const stands = new T.Mesh(new T.CylinderGeometry(r, r * 0.8, 24, 48, 1, true, 0, Math.PI * 1.1), lam({ map: ct, side: T.DoubleSide })); stands.position.y = 12; add(stands, sx, 12, sz);
      }
    } else if (m.type === 'dome') {
      const r = 38; const d = new T.Mesh(new T.SphereGeometry(r, 20, 14, 0, 6.28, 0, Math.PI * 0.62), lam({ color: 0xdfe6ee, transparent: true, opacity: 0.35, side: T.DoubleSide }));
      const wire = new T.Mesh(new T.SphereGeometry(r + 0.2, 20, 14, 0, 6.28, 0, Math.PI * 0.62), new T.MeshBasicMaterial({ color: 0xc9d1da, wireframe: true }));
      d.position.y = r * 0.6; wire.position.y = r * 0.6; g.add(d, wire); add(g, x, 0, z);
    } else if (m.type === 'flames') {
      const mat = lam({ color: 0x3a6ea8, ...glow(0xff7a1a, 0.9) });
      [[-60, 0, 182], [0, -40, 190], [60, 0, 160]].forEach(([dx, dz, h]) => {
        const fl = new T.Mesh(new T.CylinderGeometry(4, 22, h, 12), mat); fl.scale.z = 0.7; fl.position.set(dx, h / 2, dz); fl.rotation.z = dx * 0.0015; g.add(fl);
      });
      if (c.real) add(g, x, 0, z); // o relevo real já tem a colina
      else { add(g, x, 40, z); const hill = new T.Mesh(new T.ConeGeometry(320, 40, 16), lam({ color: 0xa89c84 })); hill.position.set(x, 20, z); scene.add(hill); }
    } else if (m.type === 'mbs') {
      const mat = lam({ color: 0xc9d4de, ...glow(0xfff0cc, 0.6) });
      for (let i = 0; i < 3; i++) { const tw = new T.Mesh(new T.BoxGeometry(24, 190, 34), mat); tw.position.set((i - 1) * 50, 95, 0); g.add(tw); }
      const deck = new T.Mesh(new T.BoxGeometry(220, 6, 38), lam({ color: 0xe6ecf2, ...glow(0xffffff, 0.5) })); deck.position.set(20, 194, 0); g.add(deck);
      add(g, x, 0, z, ry);
    } else if (m.type === 'sphere') {
      const r = m.r || 55; const st = O3.canvasTex(256, 128, (gg, w, h) => { const gr = gg.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#ff2fb0'); gr.addColorStop(0.35, '#ffd400'); gr.addColorStop(0.65, '#27c2ff'); gr.addColorStop(1, '#7a2bff'); gg.fillStyle = gr; gg.fillRect(0, 0, w, h); gg.fillStyle = 'rgba(255,255,255,.9)'; gg.beginPath(); gg.arc(w * 0.3, h * 0.45, 18, 0, 6.28); gg.arc(w * 0.7, h * 0.45, 18, 0, 6.28); gg.fill(); gg.fillStyle = '#111'; gg.beginPath(); gg.arc(w * 0.3, h * 0.47, 8, 0, 6.28); gg.arc(w * 0.7, h * 0.47, 8, 0, 6.28); gg.fill(); });
      const s = new T.Mesh(new T.SphereGeometry(r, 40, 28), new T.MeshBasicMaterial({ map: st })); s.position.y = r * 0.9; g.add(s); add(g, x, 0, z, ry);
    } else if (m.type === 'canopy') {
      // Yas: hotel sobre a pista com a cobertura em grelha iluminada
      const p0 = at(m.at, 0); const span = 2 * (wd + 40);
      const shellT = O3.canvasTex(128, 128, (gg, w, h) => { gg.clearRect(0, 0, w, h); gg.strokeStyle = 'rgba(210,225,255,.85)'; gg.lineWidth = 2; for (let i = 0; i < w; i += 16) { gg.beginPath(); gg.moveTo(i, 0); gg.lineTo(i + 8, h); gg.stroke(); gg.beginPath(); gg.moveTo(0, i); gg.lineTo(w, i + 8); gg.stroke(); } });
      shellT.repeat.set(10, 4);
      const shellG = new T.CylinderGeometry(span / 2, span / 2, 220, 32, 1, true, -Math.PI / 2, Math.PI); shellG.rotateZ(Math.PI / 2);
      const shell = new T.Mesh(shellG, new T.MeshBasicMaterial({ map: shellT, transparent: true, side: T.DoubleSide, depthWrite: false, color: 0x9fb6ff }));
      shell.scale.set(1, 0.32, 1); shell.position.y = 30; g.add(shell);
      for (const s of [-1, 1]) { const h = new T.Mesh(new T.BoxGeometry(26, 32, 200), lam({ map: tex.windows, ...glow(0xffffff, 0.4) })); h.position.set(s * (wd + 22), 16, 0); g.add(h); }
      const bridge = new T.Mesh(new T.BoxGeometry(span, 4, 14), lam({ color: 0xdfe4ea })); bridge.position.set(0, 24, 0); g.add(bridge);
      g.position.set(p0.x, 0, p0.z); g.rotation.y = Math.atan2(p0.tx, p0.tz); scene.add(g);
    } else if (m.type === 'redroof') {
      const roof = new T.Mesh(new T.SphereGeometry(1, 32, 12, 0, 6.28, 0, Math.PI / 2), lam({ color: 0xc8102e })); roof.scale.set(200, 22, 130); g.add(roof); add(g, x, 0, z, ry);
    } else if (m.type === 'wings') {
      // Xangai: os dois "pavilhões-asa" ligados por cima da reta principal
      const p0 = at(m.at, 0); const w = 2 * (wd + 30); const mat = lam({ color: 0xe8eaee });
      for (const s of [-1, 1]) { const btx = tex.building.clone(); btx.needsUpdate = true; btx.repeat.set(3, 3); const tw = new T.Mesh(new T.BoxGeometry(22, 48, 60), lam({ map: btx })); tw.position.set(s * (w / 2 + 6), 24, 0); g.add(tw); }
      const wingG = new T.CylinderGeometry(w * 0.7, w * 0.7, 70, 32, 1, true, -0.8, 1.6); wingG.rotateZ(Math.PI / 2); wingG.rotateY(Math.PI / 2);
      const wing = new T.Mesh(wingG, new T.MeshLambertMaterial({ color: 0xe8eaee, side: T.DoubleSide })); wing.position.y = 48 - w * 0.7 * Math.cos(0.8) + 6; g.add(wing);
      const deck = new T.Mesh(new T.BoxGeometry(w + 30, 4, 50), mat); deck.position.y = 46; g.add(deck);
      g.position.set(p0.x, 0, p0.z); g.rotation.y = Math.atan2(p0.tx, p0.tz); g.children.forEach((o) => (o.castShadow = true)); scene.add(g);
    }
  }
};

O3.dispose = function () {
  if (!O3.r) return;
  O3.r.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); });
  O3.r.renderer.dispose(); if (O3.r.renderer.domElement.parentNode) O3.r.renderer.domElement.remove();
  O3.r = null; O3.ready = false; O3.trackId = null; O3.cock = null;
};

// ---------- Carro ----------
O3._mats = {};
O3.mat = function (key, make) { key = O3.quality + ':' + key; return O3._mats[key] || (O3._mats[key] = make()); };
// materiais físicos (reflexos do ambiente, verniz na pintura) na qualidade alta; Phong na leve
O3.pbr = function (kind, o = {}) {
  const T = THREE; const hi = O3.quality === 'alta';
  if (!hi) return new T.MeshPhongMaterial(Object.assign({ shininess: kind === 'tyre' ? 8 : kind === 'carbon' ? 55 : 95, specular: kind === 'tyre' ? 0x111111 : 0x666666 }, o));
  if (kind === 'paint') return new T.MeshPhysicalMaterial(Object.assign({ roughness: 0.36, metalness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.85 }, o));
  if (kind === 'carbon') return new T.MeshPhysicalMaterial(Object.assign({ roughness: 0.5, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 0.55, map: O3.carbonTex() }, o));
  if (kind === 'metal') return new T.MeshStandardMaterial(Object.assign({ roughness: 0.25, metalness: 1 }, o));
  if (kind === 'tyre') return new T.MeshStandardMaterial(Object.assign({ roughness: 0.88, metalness: 0 }, o));
  if (kind === 'glass') return new T.MeshPhysicalMaterial(Object.assign({ roughness: 0.04, metalness: 0.5, clearcoat: 1 }, o));
  return new T.MeshStandardMaterial(Object.assign({ roughness: 0.55, metalness: 0.1 }, o));
};
// trama de fibra de carbono (sarja 2x2)
O3.carbonTex = function () {
  if (O3._carbon) return O3._carbon;
  const t = O3.canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#1b1d21'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { const on = ((x + y) / 8) % 4 < 2; const gr = g.createLinearGradient(x, y, x + 8, y + 8); gr.addColorStop(0, on ? '#2c2f35' : '#141518'); gr.addColorStop(1, on ? '#1a1c20' : '#24262b'); g.fillStyle = gr; g.fillRect(x, y, 8, 8); }
  });
  t.repeat.set(18, 18); O3._carbon = t; return t;
};
// ---------- Carro (inspirado no regulamento de 2026: 3,4 m de entre-eixos, 1,9 m de largura, rodas de 18") ----------
// Desenho da pintura de cada equipe: textura "desenrolada" da carroceria.
// x da textura = comprimento do carro (bico -> traseira); y = volta em torno da seção (0 embaixo, 0,5 em cima, 1 embaixo de novo)
O3.CAR_Z0 = -2.95; O3.CAR_Z1 = 2.45;
// Pinturas inspiradas nas de 2026 (cores e desenho geral; sem marcas de patrocinadores).
// P.band(z0, z1, a0, a1, cor): faixa entre z0 e z1 (m, bico -> traseira) e a0..a1 da volta (0 embaixo, 0,5 em cima),
// espelhada nos dois lados; P.side('R'|'L', ...) pinta só um lado (o Cadillac é assimétrico).
// part: 'body' (bico, cockpit, capa do motor) ou 'pod' (laterais)
O3.LIVERY_ART = {
  // Mercedes W17: prata na frente e sobre as laterais, preto na traseira, detalhes verde-água
  mer: (P, part) => { P.base('#0f1113'); P.fade(-3, 0.35, 1.25, 0, 0.5, '#a9aeb4'); P.band(-3, 3, 0, 0.13, '#0f1113');
    if (part === 'pod') { P.band(-0.7, 0.5, 0.12, 0.5, '#a9aeb4'); P.band(-0.7, 1.5, 0.12, 0.16, '#00d2be'); } else { P.band(0.3, 2.3, 0.44, 0.47, '#00d2be'); P.band(-2.95, -2.75, 0, 0.5, '#0f1113'); } },
  // Ferrari SF-26: vermelho, branco ao redor do cockpit e da tomada de ar descendo pela capa do motor
  fer: (P, part) => { P.base('#d0001c'); P.band(-3, 3, 0, 0.12, '#1a1a1c');
    if (part === 'body') { P.band(-1.0, 2.35, 0.43, 0.5, '#f4f4f2'); P.band(-0.95, -0.7, 0.3, 0.5, '#f4f4f2'); P.band(-2.95, -2.8, 0.3, 0.5, '#f4f4f2'); }
    else P.band(0.9, 1.5, 0.3, 0.5, '#f4f4f2'); },
  // Red Bull RB22: azul brilhante (mais claro que antes), vermelho e amarelo
  rbr: (P, part) => { P.base('#1e3b8f'); P.band(-3, 3, 0, 0.12, '#141e44');
    if (part === 'pod') { P.para(-0.55, 0.9, 0.2, 0.36, 0.35, '#d6001c'); P.band(-0.6, -0.4, 0.38, 0.5, '#ffcc00'); }
    else { P.band(-2.95, -2.65, 0, 0.5, '#ffcc00'); P.para(0.6, 2.0, 0.3, 0.42, 0.3, '#d6001c'); P.band(-2.6, -1.9, 0.47, 0.5, '#d6001c'); } },
  // McLaren MCL40: papaia em cima (bordas do bico, metade das laterais, da tomada de ar às laterais), grafite embaixo
  mcl: (P, part) => { P.base('#ff8000'); P.band(-3, 3, 0, 0.26, '#2a2c30');
    if (part === 'body') { P.band(-2.6, -1.4, 0.46, 0.5, '#2a2c30'); P.band(0.9, 2.4, 0.45, 0.5, '#2a2c30'); } else P.band(-0.7, 1.6, 0, 0.3, '#2a2c30'); },
  // Racing Bulls VCARB 03: branco com paralelogramos azul-metálico e carbono aparente
  rb: (P, part) => { P.base('#f3f5f9'); P.band(-3, 3, 0, 0.12, '#17191d');
    if (part === 'pod') { P.para(-0.6, 0.5, 0.16, 0.42, 0.5, '#2e4fd8'); P.para(0.55, 1.5, 0.16, 0.3, 0.5, '#17191d'); }
    else { P.para(-2.5, -1.4, 0.3, 0.5, 0.4, '#2e4fd8'); P.para(0.3, 1.8, 0.32, 0.46, 0.4, '#2e4fd8'); P.band(1.8, 2.4, 0.2, 0.5, '#17191d'); } },
  // Alpine A526: rosa e azul, com a ponta do bico e as laterais azuis
  alp: (P, part) => { P.base('#ff87bc'); P.band(-3, 3, 0, 0.12, '#0c1526');
    if (part === 'pod') { P.base('#0a5ac8'); P.band(-3, 3, 0, 0.12, '#0c1526'); P.band(0.7, 1.6, 0.3, 0.5, '#ff87bc'); }
    else { P.band(-2.95, -2.5, 0, 0.5, '#0a5ac8'); P.band(-0.9, 0.3, 0.12, 0.32, '#0a5ac8'); P.fade(0.6, 1.4, 2.4, 0.12, 0.5, '#0a5ac8'); } },
  // Haas VF-26: branco e preto com detalhes vermelhos
  haa: (P, part) => { P.base('#eceeef'); P.band(-3, 3, 0, 0.24, '#151618');
    if (part === 'pod') { P.para(-0.6, 1.4, 0.24, 0.3, 0.3, '#d71920'); } else { P.band(-2.95, -2.7, 0.3, 0.5, '#d71920'); P.band(0.3, 2.3, 0.46, 0.5, '#d71920'); } },
  // Audi R26: titânio na frente até a tomada de ar, laterais vermelhas, carbono preto na traseira
  aud: (P, part) => { P.base('#a9adb1'); P.band(-3, 3, 0, 0.12, '#141518');
    if (part === 'pod') { P.base('#e2001a'); P.band(0.7, 3, 0, 0.5, '#141518'); P.para(0.3, 0.9, 0.12, 0.5, 0.5, '#141518'); }
    else { P.band(0.15, 3, 0, 0.5, '#141518'); P.para(-0.1, 0.5, 0.25, 0.5, -0.4, '#e2001a'); } },
  // Williams FW48: azul royal brilhante, em tons de azul
  wil: (P, part) => { P.base('#1546b8'); P.band(-3, 3, 0, 0.13, '#0a1f55');
    if (part === 'pod') { P.para(-0.4, 1.4, 0.18, 0.28, 0.4, '#00a3e0'); } else { P.fade(0.4, 1.2, 2.4, 0.3, 0.5, '#0a2a78'); P.band(-2.95, -2.75, 0.3, 0.5, '#00a3e0'); } },
  // Aston Martin AMR26: verde britânico com uma faixa larga verde-limão
  amr: (P, part) => { P.base('#0a4d3a'); P.band(-3, 3, 0, 0.13, '#062e23');
    if (part === 'pod') { P.band(-0.7, 1.6, 0.27, 0.34, '#cedc00'); } else { P.band(-2.95, 2.3, 0.33, 0.37, '#cedc00'); P.band(-2.95, -2.75, 0.3, 0.5, '#cedc00'); } },
  // Cadillac: lado esquerdo branco-acinzentado, lado direito preto; esfumado branco no fim da lateral e da capa do lado preto
  cad: (P, part) => {
    P.side('R', -3, 3, 0, 0.5, '#121315'); P.side('L', -3, 3, 0.5, 1, '#e8e9eb');
    P.sideFade('R', 0.7, 1.5, 2.4, 0.15, 0.5, '#dadcde'); P.chevrons('R', '#1d1f22'); P.chevrons('L', '#d6d8db');
  },
};
// cores das asas, placas laterais e halo de cada equipe: [principal dianteiro, flap 1, flap 2, placa dianteira, asa traseira, flap traseiro, placa traseira, halo]
O3.KIT = {
  mer: ['#16181b', '#0f1113', '#00d2be', '#16181b', '#16181b', '#0f1113', '#0f1113', '#16181b'],
  fer: ['#16181b', '#16181b', '#d0001c', '#16181b', '#16181b', '#16181b', '#d0001c', '#d0001c'],
  rbr: ['#16181b', '#1e3b8f', '#d6001c', '#1e3b8f', '#16181b', '#1e3b8f', '#1e3b8f', '#1e3b8f'],
  mcl: ['#16181b', '#ff8000', '#2a2c30', '#2a2c30', '#16181b', '#ff8000', '#ff8000', '#2a2c30'],
  rb: ['#16181b', '#f3f5f9', '#2e4fd8', '#17191d', '#16181b', '#f3f5f9', '#2e4fd8', '#17191d'],
  alp: ['#16181b', '#ff87bc', '#0a5ac8', '#0a5ac8', '#16181b', '#ff87bc', '#0a5ac8', '#16181b'],
  haa: ['#16181b', '#eceeef', '#d71920', '#16181b', '#16181b', '#eceeef', '#16181b', '#16181b'],
  aud: ['#16181b', '#a9adb1', '#e2001a', '#141518', '#16181b', '#141518', '#e2001a', '#141518'],
  wil: ['#16181b', '#1546b8', '#00a3e0', '#0a1f55', '#16181b', '#1546b8', '#1546b8', '#16181b'],
  amr: ['#16181b', '#0a4d3a', '#cedc00', '#0a4d3a', '#16181b', '#0a4d3a', '#0a4d3a', '#0b0c0d'],
  cad: ['#16181b', '#e8e9eb', '#121315', '#121315', '#16181b', '#121315', '#e8e9eb', 'chrome'],
};
// números (2026) por piloto; o campeão da temporada anterior usa o 1
O3.NUMBERS = { 'Kimi Antonelli': 12, 'George Russell': 63, 'Charles Leclerc': 16, 'Lewis Hamilton': 44, 'Max Verstappen': 3, 'Isack Hadjar': 6, 'Lando Norris': 4, 'Oscar Piastri': 81,
  'Liam Lawson': 30, 'Arvid Lindblad': 41, 'Pierre Gasly': 10, 'Franco Colapinto': 43, 'Oliver Bearman': 87, 'Nico Hülkenberg': 27, 'Gabriel Bortoleto': 5, 'Alexander Albon': 23,
  'Carlos Sainz': 55, 'Fernando Alonso': 14, 'Lance Stroll': 18, 'Sergio Pérez': 11, 'Valtteri Bottas': 77, 'Yuki Tsunoda': 22, 'Esteban Ocon': 31, 'Jack Doohan': 7 };
O3.carNumber = function (name) {
  const last = S && S.results && S.results[S.results.length - 1]; if (last && last.champion === name) return 1;
  if (O3.NUMBERS[name]) return O3.NUMBERS[name];
  let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 997; return 20 + (h % 79);
};
O3.liveryTex = function (teamId, color, part = 'body', number = null) {
  const W2 = 512, H2 = 256; const Z0 = O3.CAR_Z0, Z1 = O3.CAR_Z1; const zx = (z) => U.clamp(((z - Z0) / (Z1 - Z0)) * W2, 0, W2);
  return O3.canvasTex(W2, H2, (g) => {
    const both = (a0, a1, fn) => { fn(a0 * H2, a1 * H2); fn((1 - a1) * H2, (1 - a0) * H2); };
    const poly = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
    const P = {
      base: (c) => { g.fillStyle = c; g.fillRect(0, 0, W2, H2); },
      band: (z0, z1, a0, a1, c) => { g.fillStyle = c; both(a0, a1, (y0, y1) => g.fillRect(zx(z0), y0, zx(z1) - zx(z0), y1 - y0)); },
      side: (sd, z0, z1, a0, a1, c) => { g.fillStyle = c; g.fillRect(zx(z0), a0 * H2, zx(z1) - zx(z0), (a1 - a0) * H2); },
      // degradê ao longo do carro: sólido de z0 a z1, some até z2
      fade: (z0, z1, z2, a0, a1, c) => { const gr = g.createLinearGradient(zx(z1), 0, zx(z2), 0); gr.addColorStop(0, c); gr.addColorStop(1, c + '00'); g.fillStyle = c; both(a0, a1, (y0, y1) => g.fillRect(zx(z0), y0, zx(z1) - zx(z0), y1 - y0)); g.fillStyle = gr; both(a0, a1, (y0, y1) => g.fillRect(zx(z1), y0, zx(z2) - zx(z1), y1 - y0)); },
      sideFade: (sd, z0, z1, z2, a0, a1, c) => { const gr = g.createLinearGradient(zx(z0), 0, zx(z2), 0); gr.addColorStop(0, c + '00'); gr.addColorStop((z1 - z0) / (z2 - z0), c + 'cc'); gr.addColorStop(1, c + '00'); g.fillStyle = gr; const [y0, y1] = sd === 'R' ? [a0 * H2, a1 * H2] : [(1 - a1) * H2, (1 - a0) * H2]; g.fillRect(zx(z0), y0, zx(z2) - zx(z0), y1 - y0); },
      // paralelogramo inclinado (cortes geométricos)
      para: (z0, z1, a0, a1, sk, c) => both(a0, a1, (y0, y1) => { const dx = (zx(z1) - zx(z0)) * sk * 0.5; poly([[zx(z0) + dx, y0], [zx(z1) + dx, y0], [zx(z1) - dx, y1], [zx(z0) - dx, y1]], c); }),
      chevrons: (sd, c) => { g.strokeStyle = c; g.lineWidth = 3; const [y0, y1] = sd === 'R' ? [0.14 * H2, 0.45 * H2] : [0.55 * H2, 0.86 * H2]; for (let z = -0.8; z < 1.6; z += 0.28) { const x = zx(z); g.beginPath(); g.moveTo(x, y0); g.lineTo(x + 14, (y0 + y1) / 2); g.lineTo(x, y1); g.stroke(); } },
    };
    (O3.LIVERY_ART[teamId] || ((Q) => { Q.base(color); Q.band(-3, 3, 0, 0.2, '#16181b'); Q.band(-0.5, 1.6, 0.3, 0.34, '#f2f2f2'); }))(P, part);
    // linhas de painel e sujeira de borracha embaixo
    g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 1; for (const z of [-1.62, -0.85, 0.08, 1.3]) { g.beginPath(); g.moveTo(zx(z), 0); g.lineTo(zx(z), H2); g.stroke(); }
    const gr = g.createLinearGradient(0, 0, 0, H2 * 0.12); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W2, H2 * 0.12);
    // número do piloto: em cima do bico (lido de frente) e nas laterais da capa do motor
    if (number != null && part === 'body') {
      g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const ink = (x, y, rot) => { g.save(); g.translate(x, y); g.rotate(rot); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(String(number), 0, 0); g.fillStyle = '#ffffff'; g.fillText(String(number), 0, 0); g.restore(); };
      ink(zx(-2.25), 0.5 * H2, Math.PI / 2);
      g.font = 'bold 26px sans-serif'; ink(zx(1.35), 0.36 * H2, 0); ink(zx(1.35), 0.64 * H2, Math.PI);
    }
  }, false);
};
// corpo "loft": seções superelípticas interpoladas (Catmull-Rom) ao longo do comprimento
// keys: [z, meia-largura, topo, base, expoente, centro x]
O3.loft = function (keys, M = 24, perSeg = 6) {
  const T = THREE; const Z0 = O3.CAR_Z0, Z1 = O3.CAR_Z1;
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  const secs = []; const nk = keys.length;
  for (let i = 0; i < nk - 1; i++) for (let s = 0; s < perSeg; s++) {
    const t = s / perSeg; const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(nk - 1, i + 2)];
    secs.push(k1.map((_, f) => (f === 4 ? k1[4] + (k2[4] - k1[4]) * t : cr(k0[f] ?? 0, k1[f] ?? 0, k2[f] ?? 0, k3[f] ?? 0, t))));
  }
  secs.push(keys[nk - 1].slice());
  const pos = [], uv = [], idx = [];
  const sp = (v, n) => Math.sign(v) * Math.pow(Math.abs(v), 2 / n);
  for (const [z, w, top, bot, n, cx = 0] of secs) for (let j = 0; j <= M; j++) {
    const th = (j / M) * Math.PI * 2; pos.push(cx + Math.max(0.002, w) * sp(Math.sin(th), n), (top + bot) / 2 + ((top - bot) / 2) * sp(-Math.cos(th), n), z);
    uv.push((z - Z0) / (Z1 - Z0), j / M);
  }
  const R = M + 1;
  for (let i = 0; i < secs.length - 1; i++) for (let j = 0; j < M; j++) { const a = i * R + j, b = (i + 1) * R + j; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [si, front] of [[0, true], [secs.length - 1, false]]) { // tampas
    const [z, , top, bot, , cx = 0] = secs[si]; const c = pos.length / 3; pos.push(cx, (top + bot) / 2, z); uv.push((z - Z0) / (Z1 - Z0), 0.5);
    for (let j = 0; j < M; j++) { const a = si * R + j; front ? idx.push(c, a + 1, a) : idx.push(c, a, a + 1); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
};
// perfil de asa invertida (gera pressão para baixo): bordo de fuga mais alto que o de ataque
O3.airfoil = function (chord, thick, angle, camber = 0.05) {
  const up = [], lo = []; const n = 12;
  for (let i = 0; i <= n; i++) {
    const x = (1 - Math.cos((i / n) * Math.PI)) / 2; // pontos mais densos nos bordos
    const t = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4); const cm = -camber * 4 * x * (1 - x);
    up.push([x, cm + t]); lo.push([x, cm - t]);
  }
  const ca = Math.cos(angle), sa = Math.sin(angle);
  return up.concat(lo.reverse()).map(([x, y]) => [x * chord * ca - y * chord * sa, x * chord * sa + y * chord * ca]);
};
O3.makeCar = function (teamId, colorOverride, opts = {}) {
  const T = THREE;
  const liv = O3.LIVERY[teamId] || [colorOverride || (G.team(teamId) || {}).color || '#888', '#16181b'];
  const matte = false; // em 2026 as pinturas voltaram a ser brilhantes (a Red Bull inclusive)
  const kit = (O3.KIT[teamId] || ['#16181b', liv[0], liv[1], liv[1], '#16181b', liv[0], liv[1], '#16181b']);
  const solid = (c, sh = 90) => O3.mat('s' + c + sh, () => (c === 'chrome' ? O3.pbr('metal', { color: 0xe6e9ee, roughness: 0.12 }) : c === '#16181b' ? O3.pbr('carbon') : O3.pbr('paint', { color: new T.Color(c).convertSRGBToLinear(), roughness: sh < 60 ? 0.5 : 0.36 })));
  const num = opts.number;
  const bodyM = O3.mat('body' + teamId + liv[0] + '#' + num, () => O3.pbr('paint', { map: O3.liveryTex(teamId, liv[0], 'body', num) }));
  const podM = O3.mat('pod' + teamId + liv[0], () => O3.pbr('paint', { map: O3.liveryTex(teamId, liv[0], 'pod') }));
  const paint = O3.mat('p' + liv[0] + matte, () => O3.pbr('paint', { color: new T.Color(liv[0]).convertSRGBToLinear() }));
  const accent = O3.mat('a' + liv[1], () => O3.pbr('paint', { color: new T.Color(liv[1]).convertSRGBToLinear() }));
  const carbon = O3.mat('carbon', () => O3.pbr('carbon', O3.quality === 'alta' ? {} : { color: 0x17191d }));
  const dark = O3.mat('dark', () => O3.pbr('glass', { color: 0x060708 }));
  const metal = O3.mat('metal', () => O3.pbr('metal', { color: 0xb5bac2 }));
  const redL = O3.mat('rainlight', () => new T.MeshBasicMaterial({ color: 0xff1a1a }));
  const tcamM = O3.mat('tcam' + (opts.tcam || 'k'), () => O3.pbr('paint', { color: opts.tcam ? 0xffe100 : 0x0b0c0e }));
  const parts = [];
  const loft = (k, M, ps) => { const g = O3.loft(k, M, ps); g.userData.low = O3.loft(k, 12, 3); return g; }; // .low: versão leve para o carro distante
  const push = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new T.Object3D(); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.updateMatrix(); parts.push({ geo, mat, matrix: m.matrix }); };
  const box = (w, h, d, mat, x, y, z, rx, ry, rz) => push(new T.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
  // perfil (z, y) extrudado na largura x
  const prof = (pts, width, mat, x = 0, bevel = 0.006, rz = 0) => {
    const sh = new T.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y))); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(0.004, width - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
    g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(Math.PI / 2); push(g, mat, x, 0, 0, 0, 0, rz);
  };
  const wing = (zLE, y, chord, thick, ang, span, mat, x = 0, camber = 0.05) => prof(O3.airfoil(chord, thick, ang, camber).map(([dz, dy]) => [zLE + dz, y + dy]), span, mat, x, 0.003);
  // ---- carroceria ----
  // bico + célula de sobrevivência + capa do motor
  push(loft([
    [-2.9, 0.045, 0.2, 0.15, 2.4], [-2.6, 0.08, 0.255, 0.145, 2.6], [-2.2, 0.13, 0.33, 0.15, 2.8], [-1.78, 0.19, 0.44, 0.16, 3],
    [-1.3, 0.27, 0.54, 0.13, 3.2], [-0.85, 0.36, 0.6, 0.1, 3.4], [-0.3, 0.4, 0.58, 0.085, 3.4], [0.08, 0.41, 0.6, 0.085, 3.2],
    [0.55, 0.36, 0.76, 0.1, 3], [1.05, 0.27, 0.68, 0.12, 2.8], [1.6, 0.16, 0.55, 0.17, 2.6], [2.1, 0.09, 0.46, 0.23, 2.4], [2.32, 0.05, 0.42, 0.29, 2.2],
  ], O3.quality === 'alta' ? 44 : 28, O3.quality === 'alta' ? 10 : 5), bodyM);
  // tomada de ar sobre a cabeça do piloto (santantônio), descendo até a capa do motor
  push(loft([[-0.02, 0.1, 0.96, 0.66, 2.6], [0.18, 0.135, 1.03, 0.62, 2.8], [0.6, 0.12, 0.92, 0.6, 2.8], [1.15, 0.07, 0.76, 0.6, 2.6], [1.5, 0.03, 0.64, 0.58, 2.4]], 20, 5), bodyM);
  push(new T.CircleGeometry(1, 20), dark, 0, 0.84, -0.035, 0, Math.PI, 0); parts[parts.length - 1].matrix.multiply(new T.Matrix4().makeScale(0.085, 0.095, 1));
  // laterais (sidepods) com rampa descendente e entrada de ar
  for (const sx of [-1, 1]) {
    push(loft([
      [-0.62, 0.13, 0.57, 0.3, 4, sx * 0.56], [-0.48, 0.19, 0.6, 0.22, 4, sx * 0.56], [-0.1, 0.22, 0.59, 0.15, 3.6, sx * 0.55], [0.45, 0.19, 0.5, 0.12, 3.2, sx * 0.5],
      [0.95, 0.13, 0.38, 0.12, 3, sx * 0.42], [1.4, 0.06, 0.27, 0.14, 2.6, sx * 0.33],
    ], O3.quality === 'alta' ? 32 : 20, O3.quality === 'alta' ? 9 : 5), podM);
    box(0.24, 0.22, 0.02, dark, sx * 0.56, 0.44, -0.63);                       // boca da entrada de ar
    prof([[-0.45, 0.13], [-0.45, 0.6], [-0.4, 0.62], [-0.4, 0.13]], 0.02, carbon, sx * 0.79);  // defletor vertical
  }
  // abertura do cockpit e encosto de cabeça
  push(loft([[-0.82, 0.2, 0.615, 0.57, 2.2], [-0.5, 0.245, 0.62, 0.56, 2.4], [-0.1, 0.23, 0.625, 0.56, 2.2], [0.02, 0.12, 0.63, 0.58, 2]], 16, 4), dark);
  box(0.03, 0.12, 0.6, accent, 0, 0.92, 1.0, -0.35);                         // barbatana
  box(0.07, 0.045, 0.13, tcamM, 0, 1.06, 0.12);                              // T-cam (preta no 1º carro, amarela no 2º)
  // assoalho, borda e difusor
  const fl = new T.Shape(); [[-0.3, -1.3], [-0.72, -0.62], [-0.76, 1.05], [-0.57, 1.2], [-0.55, 2.0], [0.55, 2.0], [0.57, 1.2], [0.76, 1.05], [0.72, -0.62], [0.3, -1.3]].forEach(([x, z], i) => (i ? fl.lineTo(x, -z) : fl.moveTo(x, -z)));
  const flg = new T.ExtrudeGeometry(fl, { depth: 0.03, bevelEnabled: false }); flg.rotateX(-Math.PI / 2); push(flg, carbon, 0, 0.045, 0);
  for (const sx of [-1, 1]) { prof([[-0.6, 0.075], [-0.6, 0.11], [1.0, 0.1], [1.0, 0.075]], 0.012, carbon, sx * 0.75); prof([[-1.25, 0.04], [-1.25, 0.07], [-0.6, 0.075], [-0.6, 0.04]], 0.01, carbon, sx * 0.42, 0.003); }
  box(1.1, 0.012, 0.5, carbon, 0, 0.19, 2.2, -0.42);                         // rampa do difusor
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) prof([[1.95, 0.07], [2.42, 0.33], [2.42, 0.07]], 0.012, carbon, x, 0.002);
  // ---- asa dianteira (3 elementos, com placas laterais) ----
  wing(-2.98, 0.085, 0.34, 0.09, 0.05, 1.8, solid(kit[0], 50), 0, 0.06);
  wing(-2.73, 0.135, 0.22, 0.08, 0.28, 1.76, solid(kit[1]), 0, 0.05);
  wing(-2.58, 0.19, 0.16, 0.08, 0.55, 1.68, solid(kit[2]), 0, 0.04);
  for (const sx of [-1, 1]) {
    prof([[-3.0, 0.045], [-3.0, 0.17], [-2.78, 0.26], [-2.48, 0.27], [-2.44, 0.16], [-2.56, 0.045]], 0.016, solid(kit[3]), sx * 0.905); box(0.02, 0.03, 0.42, solid(kit[2]), sx * 0.905, 0.22, -2.72, -0.12);
    box(0.02, 0.08, 0.22, carbon, sx * 0.1, 0.14, -2.68, 0.2);              // suportes do bico
  }
  // ---- asa traseira, beam wing e luz de chuva ----
  wing(2.2, 0.82, 0.34, 0.1, 0.16, 1.0, solid(kit[4], 50), 0, 0.07);
  wing(2.5, 0.95, 0.22, 0.1, 0.55, 1.0, solid(kit[5]), 0, 0.05);
  for (const sx of [-1, 1]) { prof([[2.14, 0.52], [2.14, 0.88], [2.24, 1.03], [2.74, 1.05], [2.76, 0.64], [2.55, 0.46]], 0.018, solid(kit[6]), sx * 0.51); prof([[2.14, 0.52], [2.14, 0.62], [2.55, 0.5], [2.55, 0.46]], 0.022, carbon, sx * 0.51, 0.003); }
  prof([[2.05, 0.45], [2.4, 0.86], [2.48, 0.86], [2.18, 0.45]], 0.03, carbon);   // pilone ("pescoço de cisne")
  box(0.12, 0.05, 0.03, redL, 0, 0.32, 2.44);
  // ---- halo, retrovisores, suspensão ----
  const halo = new T.TubeGeometry(new T.CatmullRomCurve3([[-0.33, 0.6, 0.0], [-0.31, 0.83, -0.22], [-0.18, 0.9, -0.5], [0, 0.915, -0.6], [0.18, 0.9, -0.5], [0.31, 0.83, -0.22], [0.33, 0.6, 0.0]].map((a) => new T.Vector3(...a))), 28, 0.03, 8, false);
  push(halo, solid(kit[7])); push(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(0, 0.915, -0.6), new T.Vector3(0, 0.83, -0.76), new T.Vector3(0, 0.6, -0.9)]), 10, 0.032, 8, false), solid(kit[7]));
  for (const sx of [-1, 1]) {
    prof([[-0.66, 0.68], [-0.66, 0.75], [-0.56, 0.76], [-0.56, 0.68]], 0.17, paint, sx * 0.5, 0.01);
    box(0.13, 0.055, 0.004, metal, sx * 0.5, 0.715, -0.556); box(0.03, 0.12, 0.05, carbon, sx * 0.42, 0.64, -0.6, 0, 0, sx * 0.5);
  }
  const arm = (a0, a1, r = 0.017, flat = 2.2) => { const a = new T.Vector3(...a0), b = new T.Vector3(...a1); const len = a.distanceTo(b); const g = new T.CylinderGeometry(r, r, len, 6); g.scale(flat, 1, 1); g.translate(0, len / 2, 0); const o = new T.Object3D(); o.position.copy(a); o.lookAt(b); o.rotateX(Math.PI / 2); o.updateMatrix(); parts.push({ geo: g, mat: carbon, matrix: o.matrix }); };
  for (const sx of [-1, 1]) {
    arm([sx * 0.2, 0.43, -1.6], [sx * 0.64, 0.45, -1.8]); arm([sx * 0.2, 0.42, -2.0], [sx * 0.64, 0.45, -1.8]);   // braço superior dianteiro
    arm([sx * 0.18, 0.22, -1.55], [sx * 0.66, 0.24, -1.8]); arm([sx * 0.18, 0.22, -2.05], [sx * 0.66, 0.24, -1.8]); // inferior
    arm([sx * 0.2, 0.5, -1.7], [sx * 0.62, 0.25, -1.78], 0.015, 1);                                            // pushrod
    arm([sx * 0.62, 0.32, -1.98], [sx * 0.08, 0.3, -2.05], 0.012, 1);                                         // barra de direção
    arm([sx * 0.38, 0.42, 1.45], [sx * 0.62, 0.46, 1.6]); arm([sx * 0.38, 0.4, 1.85], [sx * 0.62, 0.46, 1.6]);
    arm([sx * 0.36, 0.2, 1.4], [sx * 0.64, 0.22, 1.6]); arm([sx * 0.36, 0.2, 1.9], [sx * 0.64, 0.22, 1.6]);
  }
  const g = new T.Group(); const body = new T.Group(); g.add(body);
  O3.merge(parts).forEach((m) => { m.castShadow = true; m.receiveShadow = true; body.add(m); });
  // capacete (separado: some na câmera do cockpit)
  const helmet = new T.Group();
  const hm = new T.Mesh(new T.SphereGeometry(0.135, 18, 14), accent); hm.position.set(0, 0.8, -0.35); hm.scale.set(1, 1, 1.12);
  const stripe = new T.Mesh(new T.SphereGeometry(0.1365, 18, 6, 0, Math.PI * 2, 1.15, 0.22), paint); stripe.position.copy(hm.position); stripe.scale.copy(hm.scale);
  const visor = new T.Mesh(new T.SphereGeometry(0.138, 16, 8, -0.9, 1.8, 1.1, 0.55), dark); visor.position.copy(hm.position); visor.rotation.y = Math.PI; visor.scale.copy(hm.scale);
  helmet.add(hm, stripe, visor); body.add(helmet);
  // rodas: pneu com flanco arredondado, aro de 18", faixa do composto
  const wheels = [];
  const tyreM = O3.mat('tyre2', () => O3.pbr('tyre', { color: new T.Color(0x1b1b1e).convertSRGBToLinear() }));
  const rimM = O3.mat('rim2', () => O3.pbr('metal', { color: new T.Color(0x30343a).convertSRGBToLinear(), roughness: 0.32 }));
  const tyreGeo = (r, w) => { const pts = [[0.235, -w / 2], [0.3, -w / 2], [r - 0.012, -w / 2 + 0.01], [r, -w / 2 + 0.045], [r, w / 2 - 0.045], [r - 0.012, w / 2 - 0.01], [0.3, w / 2], [0.235, w / 2]].map(([a, b]) => new T.Vector2(a, b)); const gg = new T.LatheGeometry(pts, O3.quality === 'alta' ? 56 : 32); gg.rotateZ(Math.PI / 2); return gg; };
  for (const [x, z, w, front] of [[-0.79, -1.8, 0.29, 1], [0.79, -1.8, 0.29, 1], [-0.765, 1.6, 0.37, 0], [0.765, 1.6, 0.37, 0]]) {
    const r = 0.36; const steer = new T.Group(); steer.position.set(x, r, z); const spin = new T.Group(); steer.add(spin);
    const ty = new T.Mesh(tyreGeo(r, w), tyreM); ty.castShadow = true; spin.add(ty);
    const wp = [];
    const rimG = new T.CylinderGeometry(0.235, 0.235, w - 0.02, 24, 1, true); rimG.rotateZ(Math.PI / 2); wp.push({ geo: rimG, mat: rimM, matrix: new T.Matrix4() });
    const face = new T.CircleGeometry(0.235, 24); face.rotateY(Math.sign(x) * Math.PI / 2); face.translate(Math.sign(x) * (w / 2 - 0.05), 0, 0); wp.push({ geo: face, mat: dark, matrix: new T.Matrix4() });
    for (let i = 0; i < 10; i++) { const sg = new T.BoxGeometry(0.02, 0.2, 0.03); sg.translate(0, 0.12, 0); sg.rotateX((i / 10) * Math.PI * 2); sg.translate(Math.sign(x) * (w / 2 - 0.035), 0, 0); wp.push({ geo: sg, mat: rimM, matrix: new T.Matrix4() }); }
    const hub = new T.CylinderGeometry(0.05, 0.05, 0.05, 12); hub.rotateZ(Math.PI / 2); hub.translate(Math.sign(x) * (w / 2 - 0.02), 0, 0); wp.push({ geo: hub, mat: metal, matrix: new T.Matrix4() });
    O3.merge(wp).forEach((m) => spin.add(m));
    const ringMat = new T.MeshBasicMaterial({ color: 0xffd23b });
    // faixas do composto dos dois lados numa malha só (são círculos: não precisam girar com a roda)
    const rp = [-1, 1].map((sd) => ({ geo: new T.RingGeometry(0.29, 0.305, 36), mat: ringMat, matrix: new T.Matrix4().makeRotationY(sd * Math.PI / 2).setPosition(sd * (w / 2 + 0.002), 0, 0) }));
    O3.merge(rp).forEach((m) => steer.add(m));
    // duto de freio e anteparo acima da roda dianteira (mesmo material: uma malha só)
    const dp = [{ geo: new T.CylinderGeometry(0.16, 0.16, 0.08, 14), mat: carbon, matrix: new T.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-Math.sign(x) * (w / 2 + 0.02), 0, 0) }];
    if (front) dp.push({ geo: new T.TorusGeometry(0.42, 0.008, 4, 16, 1.4), mat: carbon, matrix: new T.Matrix4().makeRotationFromEuler(new T.Euler(0, Math.PI / 2, 0.85)) });
    O3.merge(dp).forEach((m) => steer.add(m));
    g.add(steer); wheels.push({ steer, spin, ring: ringMat, r, front });
  }
  // versão distante: o carro inteiro numa malha só, com as cores dos materiais nos vértices (1 chamada de desenho em vez de ~48)
  const lp = parts.map((q) => (q.geo.userData.low ? Object.assign({}, q, { geo: q.geo.userData.low }) : q)).concat([{ geo: new T.SphereGeometry(0.135, 8, 6), mat: accent, matrix: new T.Matrix4().compose(hm.position, hm.quaternion, hm.scale) }]);
  for (const [x, z, w] of [[-0.79, -1.8, 0.29], [0.79, -1.8, 0.29], [-0.765, 1.6, 0.37], [0.765, 1.6, 0.37]]) lp.push({ geo: new T.CylinderGeometry(0.36, 0.36, w, 12).rotateZ(Math.PI / 2), mat: tyreM, matrix: new T.Matrix4().makeTranslation(x, 0.36, z) });
  const lo = new T.Mesh(O3.mergeColored(lp, new T.Color(liv[0]).convertSRGBToLinear()), O3.mat('lod', () => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15 })));
  lo.visible = false; lo.castShadow = true; body.add(lo);
  // sombra de contato: fora do alcance do mapa de sombras (carros longe do foco) o carro não fica "flutuando"
  const blob = new T.Mesh(O3._blobG || (O3._blobG = new T.PlaneGeometry(2.3, 6.2).rotateX(-Math.PI / 2)), O3.mat('blob', () => new T.MeshBasicMaterial({ map: O3.canvasTex(64, 128, (gx, w, h) => { const gr = gx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(0,0,0,.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); gx.setTransform(1, 0, 0, 2, 0, -h / 2); gx.fillStyle = gr; gx.fillRect(0, 0, w, h * 2); }, false), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
  blob.position.y = 0.03; blob.visible = false; g.add(blob);
  g.userData = { wheels, helmet, body, lo, blob, tyre: null, roll: 0 };
  return g;
};
// junta peças de materiais diferentes numa geometria só, guardando a cor de cada material nos vértices
O3.mergeColored = function (parts, mapColor) {
  const T = THREE; const gs = []; let n = 0;
  for (const p of parts) { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); g.applyMatrix4(p.matrix); if (!g.attributes.normal) g.computeVertexNormals();
    const c = p.mat.map ? mapColor : p.mat.color || new T.Color(0x222222); gs.push([g, c]); n += g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const [g, c] of gs) { const k = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); for (let i = 0; i < k; i++) col.set([c.r, c.g, c.b], (o + i) * 3); o += k; g.dispose(); }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3)); return geo;
};


// Safety car: um GT de rua (não um carro de F1), com a barra de luzes no teto
O3.makeSafetyCar = function () {
  const T = THREE; const g = new T.Group(); const body = new T.Group(); g.add(body);
  const paintM = O3.pbr('paint', { color: 0xa9aeb4, metalness: 0.55, roughness: 0.3 });
  const glass = O3.pbr('glass', { color: 0x0b0e12 });
  const parts = []; const push = (geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Matrix4().makeTranslation(x, y, z); parts.push({ geo, mat, matrix: m }); };
  push(O3.loft([[-2.3, 0.7, 0.62, 0.2, 3], [-2.0, 0.92, 0.72, 0.16, 4], [-0.9, 0.98, 0.82, 0.15, 5], [0.6, 0.98, 0.86, 0.15, 5], [1.9, 0.95, 0.85, 0.17, 4], [2.3, 0.82, 0.8, 0.22, 3]], 28, 5), paintM);
  push(O3.loft([[-0.95, 0.6, 0.86, 0.8, 3], [-0.6, 0.72, 1.2, 0.8, 4], [0.3, 0.72, 1.22, 0.8, 4], [1.25, 0.6, 0.95, 0.82, 3]], 24, 5), glass);
  push(new T.BoxGeometry(1.8, 0.06, 0.3), paintM, 0, 0.86, 2.2);
  const merged = O3.merge(parts); merged.forEach((m) => { m.castShadow = true; body.add(m); });
  const tyre = O3.pbr('tyre', { color: new T.Color(0x151517).convertSRGBToLinear() }); const rim = O3.pbr('metal', { color: 0xc0c4c8 });
  const wls = [];
  for (const [x, z] of [[-0.88, -1.45], [0.88, -1.45], [-0.88, 1.4], [0.88, 1.4]]) {
    const wg = new T.Group(); wg.position.set(x, 0.34, z); g.add(wg); wls.push(wg);
    const w = new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 0.28, 24), tyre); w.rotation.z = Math.PI / 2; wg.add(w);
    const r = new T.Mesh(new T.CircleGeometry(0.24, 20), rim); r.rotation.y = Math.sign(x) * Math.PI / 2; r.position.x = Math.sign(x) * 0.145; wg.add(r);
    const sp = new T.Mesh(new T.BoxGeometry(0.02, 0.44, 0.05), new T.MeshPhongMaterial({ color: 0x2a2d32 })); sp.position.x = Math.sign(x) * 0.15; wg.add(sp);
  }
  g.userData.wheels = wls;
  const bar = new T.Mesh(new T.BoxGeometry(1.15, 0.09, 0.22), new T.MeshPhongMaterial({ color: 0x1a1a1a })); bar.position.set(0, 1.27, -0.15); g.add(bar);
  const barL = new T.Mesh(new T.BoxGeometry(0.42, 0.1, 0.18), new T.MeshBasicMaterial({ color: 0x2a2a2a })); barL.position.set(-0.32, 1.3, -0.15); g.add(barL);
  const barR = new T.Mesh(new T.BoxGeometry(0.42, 0.1, 0.18), new T.MeshBasicMaterial({ color: 0x2a2a2a })); barR.position.set(0.32, 1.3, -0.15); g.add(barR);
  const green = new T.Mesh(new T.BoxGeometry(0.16, 0.1, 0.18), new T.MeshBasicMaterial({ color: 0x0a1a0f })); green.position.set(0, 1.3, -0.15); g.add(green);
  g.userData = { body, wheels: g.userData.wheels || [], barL, barR, green };
  return g;
};

// Rig do cockpit: volante com display, luzes de troca de marcha e luvas
O3.makeCockpit = function (teamId) {
  const T = THREE; const liv = O3.LIVERY[teamId] || [(G.team(teamId) || {}).color || '#888', '#16181b'];
  const g = new T.Group();
  const carbon = new T.MeshPhongMaterial({ color: 0x0d0e10, shininess: 60, specular: 0x3a3a3a });
  const rubber = new T.MeshLambertMaterial({ color: 0x1b1c1f });
  const glove = new T.MeshPhongMaterial({ color: new T.Color(liv[0]).convertSRGBToLinear(), shininess: 25 }); const gloveD = new T.MeshPhongMaterial({ color: 0x1a1b1e, shininess: 20 });
  const wheel = new T.Group(); wheel.position.set(0, 0.655, -0.62); wheel.rotation.x = -0.3; wheel.scale.setScalar(0.9); g.add(wheel);
  const spinW = new T.Group(); wheel.add(spinW);
  const body = new T.Mesh(new T.BoxGeometry(0.27, 0.15, 0.035), carbon); spinW.add(body);
  const top = new T.Mesh(new T.BoxGeometry(0.2, 0.03, 0.035), carbon); top.position.y = 0.09; spinW.add(top);
  for (const sx of [-1, 1]) {
    const grip = new T.Mesh(new T.BoxGeometry(0.06, 0.17, 0.06), rubber); grip.position.set(sx * 0.165, -0.005, 0.005); grip.rotation.z = sx * 0.08; spinW.add(grip);
    const hand = new T.Mesh(new T.SphereGeometry(0.04, 14, 10), glove); hand.scale.set(0.95, 1.35, 1.05); hand.position.set(sx * 0.168, 0.0, 0.03); spinW.add(hand);
    const cuff = new T.Mesh(new T.CylinderGeometry(0.036, 0.04, 0.06, 12), gloveD); cuff.rotation.x = Math.PI / 2; cuff.position.set(sx * 0.17, -0.005, 0.075); spinW.add(cuff);
    const thumb = new T.Mesh(new T.CylinderGeometry(0.012, 0.013, 0.045, 8), glove); thumb.position.set(sx * 0.142, 0.038, 0.02); thumb.rotation.x = Math.PI / 2; spinW.add(thumb);
    const paddle = new T.Mesh(new T.BoxGeometry(0.06, 0.08, 0.008), carbon); paddle.position.set(sx * 0.1, 0.02, -0.03); spinW.add(paddle);
  }
  // display
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const dtex = new T.CanvasTexture(cv); dtex.encoding = T.sRGBEncoding;
  const disp = new T.Mesh(new T.PlaneGeometry(0.12, 0.06), new T.MeshBasicMaterial({ map: dtex })); disp.position.set(0, 0.005, 0.019); spinW.add(disp);
  // botões
  const btnCols = [0xff3030, 0x30a0ff, 0xffd400, 0x30ff70, 0xffffff, 0xff8000];
  btnCols.forEach((c, i) => { const b = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 0.01, 10), new T.MeshBasicMaterial({ color: c })); b.rotation.x = Math.PI / 2; b.position.set((i % 2 ? 1 : -1) * (0.085 + (i % 3) * 0.0), -0.045 + Math.floor(i / 2) * 0.025, 0.02); spinW.add(b); });
  // luzes de troca de marcha
  const leds = [];
  for (let i = 0; i < 15; i++) { const m = new T.MeshBasicMaterial({ color: 0x111111 }); const l = new T.Mesh(new T.BoxGeometry(0.008, 0.006, 0.004), m); l.position.set(-0.084 + i * 0.012, 0.09, 0.02); spinW.add(l); leds.push(m); }
  // bordas do cockpit e painel à frente
  const paint = new T.MeshPhongMaterial({ color: new T.Color(liv[0]).convertSRGBToLinear(), shininess: 80 });
  // borda do cockpit: fina, com acabamento escuro por dentro
  const trim = new T.MeshLambertMaterial({ color: 0x121316 });
  for (const sx of [-1, 1]) {
    const rim = new T.Mesh(new T.BoxGeometry(0.045, 0.05, 0.85), paint); rim.position.set(sx * 0.3, 0.6, -0.42); g.add(rim);
    const inner = new T.Mesh(new T.BoxGeometry(0.02, 0.07, 0.85), trim); inner.position.set(sx * 0.275, 0.575, -0.42); g.add(inner);
  }
  const cowl = new T.Mesh(new T.BoxGeometry(0.5, 0.04, 0.12), paint); cowl.position.set(0, 0.61, -0.86); g.add(cowl);
  return { group: g, spinW, leds, disp: { cv, tex: dtex, last: 0 } };
};

// ---------- Quadro ----------
O3.frame = function (dists, focusId) {
  const host = document.getElementById('o3wrap');
  if (O3.mode === '2d' || !host || !window.THREE || !O3._fxTried || O3.failed) return;
  const R = O3.ctxR || S.wk.race; const tid = W.track().id;
  if (!O3.terrainLoaded(tid)) return; // o relevo da pista chega em seguida
  if (!O3.ready || O3.trackId !== tid) O3.build(tid);
  if (!O3.ready) return;
  const T = THREE;
  const { renderer, scene, camera, sun, L, prof, at, pitIn, pitSpan, pitLat, yAt } = O3.r;
  const now = performance.now(); const dt = Math.min(0.25, (now - (O3._t || now)) / 1000); O3._t = now;
  const ease = (rate) => 1 - Math.exp(-rate * dt);
  if (renderer.domElement.parentNode !== host) host.appendChild(renderer.domElement);
  // resolução adaptativa: se o quadro passa de ~24 ms (menos de 40 fps), desenha com menos pixels; se sobra folga, volta a subir
  { const a = O3._adapt || (O3._adapt = { ema: 16, t: now, max: renderer.getPixelRatio() }); if (O3._adapt.r !== renderer) Object.assign(a, { r: renderer, max: renderer.getPixelRatio(), t: now, ema: 16 });
    if (dt < 0.2) a.ema += (dt * 1000 - a.ema) * 0.05; // ignora travadas isoladas (montagem da cena, aba escondida)
    if (now - a.t > 1500) { a.t = now; const pr = renderer.getPixelRatio(); const nx = a.ema > 24 ? Math.max(0.6, pr - 0.15) : a.ema < 18 ? Math.min(a.max, pr + 0.1) : pr;
      if (Math.abs(nx - pr) > 0.01) { renderer.setPixelRatio(nx); if (O3.r.fx) O3.r.fx.comp.setPixelRatio(nx); O3._w = 0; } } }
  const w = host.clientWidth, hgt = host.clientHeight;
  if (w && hgt && (O3._w !== w || O3._h !== hgt)) { O3._w = w; O3._h = hgt; renderer.setSize(w, hgt, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / hgt; camera.updateProjectionMatrix();
    if (O3.r.fx) { const pr = renderer.getPixelRatio(); O3.r.fx.comp.setSize(w, hgt); O3.r.fx.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (hgt * pr)); O3.r.fx.bloom.resolution.set(w / 2, hgt / 2); } }
  // luzes do pórtico
  const lightsOn = R.lap === 0 ? Math.min(5, Math.floor((now - W_UI.lights) / 650)) : 0;
  (O3.startLights || []).forEach((m, i) => m.material.color.setHex(i < lightsOn && now - W_UI.lights < W_UI.LIGHTS_MS - 350 ? 0xff2010 : 0x330808));
  // posição na pista (com pit lane) e faixas no pelotão
  const live = R.cars.map((c) => ({ c, d: dists[c.id], pit: c._inPit })).filter((o) => o.d !== undefined);
  { const ids = new Set(live.map((o) => o.c.id)); for (const [id, m] of Object.entries(O3.cars)) if (!ids.has(id)) m.visible = false; }
  for (const o of live) {
    if (o.pit) {
      const k = o.c._pitK || 0; const ti = Math.max(0, S.teams.findIndex((t) => t.id === o.c.team)); const box = 0.3 + 0.5 * ti / Math.max(1, S.teams.length - 1); // cada equipe na sua garagem
      const prog = k < 0.55 ? box * k / 0.55 : k < 0.66 ? box : box + (1 - box) * (k - 0.66) / 0.34;
      o.d = pitIn + pitSpan * prog; o.pitLat = pitLat * Math.max(0, Math.min(1, prog / 0.15, (1 - prog) / 0.15));
    }
  }
  const onTrack = live.filter((o) => !o.pit);
  // ---- posição lateral com "física" de contato ----
  // cada carro segue a trajetória ideal (por fora na entrada, ápice por dentro, abre na saída) com um
  // desvio pessoal; quando dois carros se aproximam, um vai para o lado do outro de forma progressiva
  // (sai do vácuo), e nunca ocupam o mesmo espaço: se não couber lado a lado, o de trás fica atrás.
  const { wR, wL, line } = O3.r;
  const dtSim = dt * (UI.speed || 0);
  O3.pers = O3.pers || {}; O3.side = O3.side || {};
  const bound = (o, lat) => (o.pit ? o.pitLat : U.clamp(lat, -(wL(o.j) - O3.CAR_EDGE), wR(o.j) - O3.CAR_EDGE));
  for (const o of live) if (o.pit) { o.j = at(o.d).j; o.lat = o.pitLat; }
  for (const o of onTrack) {
    o.j = at(o.d).j; const id = o.c.id;
    if (O3.pers[id] === undefined) O3.pers[id] = (Math.random() - 0.5) * 0.5;
    let target = line[o.j] + O3.pers[id]; // trajetória ideal, com pequena variação de cada piloto
    if (R.lap === 0) target = (o.c.grid % 2 ? -1.8 : 1.8); // grid escalonado
    if (o.c.dnf) target = (O3.lat[id] || 0) >= 0 ? 99 : -99; // carro quebrado encosta no canto
    const cur = O3.lat[id];
    o.lat = bound(o, cur === undefined ? target : cur + (target - cur) * (1 - Math.exp(-(o.c.dnf ? 0.8 : 1.4) * dtSim)));
  }
  const K = O3.CAR_K, CW = 2.35 * K, LEN = 6.0 * K, FAR = 14 * K; // largura do carro + folga; comprimento; distância em que começa a abrir
  const smooth = (x) => { const t = U.clamp((x - LEN) / (FAR - LEN), 0, 1); return 1 - t * t * (3 - 2 * t); };
  // distância real entre os dois: por dentro da curva o caminho é mais curto
  const wpos = (d, lat) => { const q = at(d, 0); return [q.x - q.tz * lat, q.z + q.tx * lat]; };
  const arc = (A, B) => { // medida real no mundo (na linha média dos dois), não ao longo do eixo da pista
    if (A.pit || B.pit) return 1; const dd = Math.abs(((((A.d - B.d) % 1) + 1.5) % 1) - 0.5) * L; if (dd < 0.3) return 1;
    const lt = (A.lat + B.lat) / 2, a = wpos(A.d, lt), b = wpos(B.d, lt); return U.clamp(Math.hypot(a[0] - b[0], a[1] - b[1]) / dd, 0.1, 2); };
  const all = live.filter((o) => o.lat !== undefined && !(o.c.dnf && R.lap - o.c.laps > 1));
  const sides = {}; const sgap = (A, B) => ((((A.d - B.d) % 1) + 1.5) % 1 - 0.5) * L * arc(A, B);
  for (let pass = 0; pass < 3; pass++) {
    const pairs = [];
    for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) {
      let A = all[i], B = all[k]; if (A.c.id > B.c.id) [A, B] = [B, A];
      const ds = sgap(A, B); if (Math.abs(ds) >= FAR) continue;
      const key = A.c.id + '|' + B.c.id; const diff = B.lat - A.lat; let sd = sides[key] ?? O3.side[key];
      // lado de cada um: só fica "travado" enquanto um está encostado no outro; antes disso vale a posição real
      if (sd === undefined || (Math.abs(ds) >= LEN && Math.abs(diff) > 0.25)) {
        const back = ds > 0 ? B : A, front = ds > 0 ? A : B; // quem vem atrás escolhe o lado com mais espaço
        sd = Math.abs(diff) > 0.25 ? Math.sign(diff) : (back === B ? 1 : -1) * (wR(front.j) - front.lat > wL(front.j) + front.lat ? 1 : -1);
      }
      sides[key] = sd; pairs.push({ A, B, ds, sd, req: CW * smooth(Math.abs(ds)) });
    }
    for (let it = 0; it < 6; it++) for (const q of pairs) {
      const gap = (q.B.lat - q.A.lat) * q.sd; if (gap >= q.req) continue;
      const wa = q.A.pit ? 0 : q.A.c.dnf ? 0.1 : 1, wb = q.B.pit ? 0 : q.B.c.dnf ? 0.1 : 1; if (!wa && !wb) continue; const need = q.req - gap;
      q.A.lat = bound(q.A, q.A.lat - q.sd * need * wa / (wa + wb)); q.B.lat = bound(q.B, q.B.lat + q.sd * need * wb / (wa + wb));
    }
    for (const q of pairs.sort((x, y) => Math.abs(x.ds) - Math.abs(y.ds))) { // sem espaço lateral: o de trás segura atrás
      const ds = sgap(q.A, q.B);
      if (Math.abs(q.B.lat - q.A.lat) >= CW - 0.08 || Math.abs(ds) >= LEN) continue;
      let back = ds > 0 ? q.B : q.A; if (back.pit && !(q.A.pit && q.B.pit)) back = back === q.A ? q.B : q.A;
      back.d -= (LEN + 0.05 - Math.abs(ds)) / (L * arc(q.A, q.B));
    }
  }
  // varredura final da frente para trás: quem não cabe ao lado fica atrás de quem está na frente (resolve filas inteiras)
  { const trk = all.filter((o) => !o.pit); const ds0 = trk.map((o) => o.d).sort((x, y) => x - y); let ref = 0, big = -1;
    for (let i = 0; i < ds0.length; i++) { const nx = ds0[(i + 1) % ds0.length], g = (nx - ds0[i] + 1) % 1 || 1; if (g > big) { big = g; ref = nx; } }
    const key = (o) => (o.d - ref + 2) % 1; trk.sort((x, y) => key(y) - key(x));
    for (let i = 1; i < trk.length; i++) { const o = trk[i];
      for (let j = 0; j < i; j++) { const f = trk[j]; const sc0 = arc(f, o); const gm = (key(f) - key(o)) * L * sc0;
        if (gm >= 0 && gm < LEN && Math.abs(f.lat - o.lat) < CW - 0.08) o.d -= (LEN + 0.05 - gm) / (L * sc0); } }
    // conferência final no mundo (retângulos girados, vale para curvas de 90° e grampos): se ainda encosta, recua
    const rect = (o) => { const q = at(o.d, 0); return { x: q.x - q.tz * o.lat, z: q.z + q.tx * o.lat, u: [q.tx, q.tz], v: [-q.tz, q.tx] }; };
    const hit = (A, B) => { const a = rect(A), b = rect(B); if (Math.hypot(a.x - b.x, a.z - b.z) > 7) return false;
      for (const ax of [a.u, a.v, b.u, b.v]) { const pr = (r) => (Math.abs(r.u[0] * ax[0] + r.u[1] * ax[1]) * 2.75 + Math.abs(r.v[0] * ax[0] + r.v[1] * ax[1]) * 1.0) * K;
        if (Math.abs((b.x - a.x) * ax[0] + (b.z - a.z) * ax[1]) > pr(a) + pr(b)) return false; } return true; };
    for (let i = 1; i < trk.length; i++) for (let j = 0; j < i; j++) { let n = 0; while (n++ < 25 && hit(trk[j], trk[i])) trk[i].d -= 0.4 / L; } }
  O3.side = sides;
  for (const o of onTrack) O3.lat[o.c.id] = o.lat;
  for (const o of live) if (o.pit) O3.lat[o.c.id] = o.pitLat;
  // carros
  const camPos = camera.position;
  for (const o of live) {
    const c = o.c;
    if (!O3.cars[c.id]) { const mates = R.cars.filter((x) => x.team === c.team).map((x) => String(x.id)).sort(); O3.cars[c.id] = O3.makeCar(c.team, G.team(c.team).color, { tcam: mates.indexOf(String(c.id)) === 1, number: O3.carNumber(G.driver(c.id).name) }); O3.cars[c.id].scale.setScalar(O3.CAR_K); scene.add(O3.cars[c.id]); }
    const m = O3.cars[c.id]; const lat = O3.lat[c.id] || 0; const p0 = at(o.d, 0); const p = { x: p0.x - p0.tz * lat, z: p0.z + p0.tx * lat, tx: p0.tx, tz: p0.tz };
    const prevD = m.userData.lastD;
    // guinada: o carro aponta para onde está indo (inclui a troca de faixa)
    { const ud0 = m.userData; const tr0 = prevD === undefined ? 0 : ((o.d - prevD + 1.5) % 1 - 0.5) * L;
      if (tr0 > 0.3 && tr0 < 200 && ud0.lastLat !== undefined) ud0.slip = (ud0.slip || 0) + (U.clamp((lat - ud0.lastLat) / tr0, -0.08, 0.08) - (ud0.slip || 0)) * ease(8);
      ud0.lastLat = lat; const k = ud0.slip || 0;
      m.position.set(p.x, yAt(o.d), p.z); m.rotation.order = 'YXZ'; m.rotation.y = Math.atan2(-(p.tx - p.tz * k), -(p.tz + p.tx * k));
      m.rotation.x = Math.atan((yAt(o.d + 2.5 / L) - yAt(o.d - 2.5 / L)) / 5); // sobe e desce com a pista
      // arfagem (freada abaixa o bico) e rolagem (carroceria inclina para fora da curva)
      const vv = (dd) => O3.speedAt(prof, dd); const v0 = vv(o.d); const acc = (vv(o.d + 6 / L) ** 2 - vv(o.d - 6 / L) ** 2) / 24;
      const lat_g = v0 * v0 * O3.r.kapL[p0.j]; const moving = R.lap > 0 && !c.dnf && !o.pit;
      ud0.pitch = (ud0.pitch || 0) + ((moving ? U.clamp(acc, -50, 15) * 0.00045 : 0) - (ud0.pitch || 0)) * ease(6);
      ud0.roll = (ud0.roll || 0) + ((moving ? U.clamp(lat_g, -50, 50) * 0.0004 : 0) - (ud0.roll || 0)) * ease(6);
      // em cima da zebra o carro trepida; em alta o downforce assenta o carro no asfalto
      const onKerb = moving && UI.speed && (lat > wR(p0.j) - 0.9 || lat < -(wL(p0.j) - 0.9));
      const shake = onKerb ? Math.sin(now * 0.11 + (O3.pers[c.id] || 0) * 40) * 0.012 * Math.min(1, v0 / 40) : 0;
      if (ud0.body) { ud0.body.rotation.x = ud0.pitch; ud0.body.rotation.z = ud0.roll + shake * 0.6; ud0.body.position.y = -Math.abs(ud0.roll) * 0.3 - (moving ? 0.03 * Math.min(1, (v0 / 85) ** 2) : 0) + shake; } }
    m.visible = !c._hidden && !(c.dnf && R.lap - c.laps > 1);
    // rodas: giro, esterço e cor do composto
    const ud = m.userData; let travel = prevD === undefined ? 0 : ((o.d - prevD + 1.5) % 1 - 0.5) * L;
    if (Math.abs(travel) > 200) travel = 0;
    ud.lastD = o.d;
    const a = at(o.d + 8 / L), b = at(o.d + 20 / L); const steer = U.clamp(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) * 2.2, -0.6, 0.6);
    ud.steer = (ud.steer || 0) + (steer - (ud.steer || 0)) * ease(10);
    for (const wh of ud.wheels) { wh.spin.rotation.x -= travel / wh.r; if (wh.front) wh.steer.rotation.y = -ud.steer * 0.5; }
    if (ud.tyre !== c.tyre) { ud.tyre = c.tyre; ud.wheels.forEach((wh) => wh.ring.color.setHex(O3.TYRE_COLOR[c.tyre] || 0xffffff)); }
    // longe da câmera vale a versão simplificada (o carro em foco é sempre o completo)
    const lod = c.id !== focusId && Math.hypot(p.x - camPos.x, p.z - camPos.z) > 50;
    ud.blob.visible = m.visible && Math.hypot(p.x - sun.target.position.x, p.z - sun.target.position.z) > 38; // fora do mapa de sombras (±45 m do foco)
    if (ud.lodOn !== lod) { ud.lodOn = lod; ud.body.children.forEach((ch) => { if (ch.isMesh) ch.visible = ch === ud.lo ? lod : !lod; }); ud.wheels.forEach((wh) => (wh.steer.visible = !lod)); }
  }
  // safety car: estacionado no fim do pit lane; sai quando é acionado, segura o pelotão e volta aos boxes
  if (!O3.scCar) {
    O3.scCar = O3.makeSafetyCar(); scene.add(O3.scCar);
  }
  { const st = O3.sc; const m = O3.scCar; const ud = m.userData;
    const lat = st.phase === 'park' ? pitLat : st.phase === 'pit' ? pitLat * Math.max(0, Math.min(1, st.k / 0.15)) : 0;
    const d = st.phase === 'park' ? pitIn + pitSpan * 0.93 : st.d;
    const q = at(d, 0); m.position.set(q.x - q.tz * lat, yAt(d), q.z + q.tx * lat); m.rotation.order = 'YXZ'; m.rotation.y = Math.atan2(-q.tx, -q.tz); m.rotation.x = Math.atan((yAt(d + 2.5 / L) - yAt(d - 2.5 / L)) / 5);
    const on = st.phase === 'out' || st.phase === 'in';
    const blink = Math.floor(now / 230) % 2;
    ud.barL.material.color.setHex(on ? (blink ? 0xffb000 : 0x3a2200) : 0x2a2a2a); ud.barR.material.color.setHex(on ? (blink ? 0x3a2200 : 0xffb000) : 0x2a2a2a);
    if (ud.green) ud.green.material.color.setHex(st.phase === 'in' ? (blink ? 0x22ff55 : 0x0a3315) : 0x0a1a0f);
    const travel = ud.lastD === undefined ? 0 : (((d - ud.lastD + 1.5) % 1) - 0.5) * L; ud.lastD = d;
    if (Math.abs(travel) < 100) ud.wheels.forEach((w) => (w.rotation.x -= travel / 0.34));
  }
  // câmera
  const focus = live.find((o) => o.c.id === focusId);
  const car = O3.cars[focusId];
  Object.values(O3.cars).forEach((m) => (m.userData.helmet.visible = !m.userData.lodOn));
  if (focus && car) {
    const mode = O3.mode;
    const fwd = new T.Vector3(); car.getWorldDirection(fwd); fwd.negate(); // frente do carro (-Z local)
    if (mode === 'onboard') {
      if (!O3.cock || O3.cock.team !== focus.c.team || O3.cock.parent !== car) {
        if (O3.cock && O3.cock.rig.group.parent) O3.cock.rig.group.parent.remove(O3.cock.rig.group);
        const rig = O3.makeCockpit(focus.c.team); (car.userData.body || car).add(rig.group); O3.cock = { rig, team: focus.c.team, parent: car };
      }
      O3.cock.rig.group.visible = true; car.userData.helmet.visible = false;
      const B = car.userData.body || car; B.updateMatrixWorld(); const eye = new T.Vector3(0, 0.845, -0.29); B.localToWorld(eye);
      const v = O3.speedAt(prof, focus.d) * (focus.c.last && R.lap > 0 ? prof.lapTime / focus.c.last : 0);
      eye.y += Math.sin(now / 23) * 0.0025 * Math.min(1, v / 60);
      camera.position.copy(eye); B.getWorldQuaternion(camera.quaternion);
      camera.rotateY(-(car.userData.steer || 0) * 0.45); camera.rotateX(-0.11); camera.fov = 72;
      // volante e luzes
      const rig = O3.cock.rig; rig.spinW.rotation.z = -(car.userData.steer || 0) * 2.4;
      const kmh = focus.pit ? 80 * (focus.c._pitK > 0.55 && focus.c._pitK < 0.66 ? 0 : 1) : Math.round(v * 3.6);
      const gears = [0, 95, 130, 165, 200, 235, 268, 300, 999]; let gear = 1; while (gear < 8 && kmh > gears[gear]) gear++;
      const rpm = U.clamp((kmh - gears[gear - 1]) / (gears[gear] - gears[gear - 1]), 0, 1);
      const lit = Math.round(rpm * 15);
      rig.leds.forEach((m, i) => m.color.setHex(i < lit ? (i < 5 ? 0x22ff44 : i < 10 ? 0xff2222 : 0x3a6bff) : 0x111111));
      if (now - rig.disp.last > 120) {
        rig.disp.last = now; const gx = rig.disp.cv.getContext('2d'); const pos = R.order.indexOf(focus.c.id) + 1;
        gx.fillStyle = '#000'; gx.fillRect(0, 0, 256, 128); gx.fillStyle = '#ffffff'; gx.textAlign = 'center'; gx.textBaseline = 'middle';
        gx.font = 'bold 84px sans-serif'; gx.fillText(focus.pit ? 'N' : kmh < 5 ? 'N' : String(gear), 128, 62);
        gx.font = 'bold 26px sans-serif'; gx.fillStyle = '#ffd400'; gx.textAlign = 'left'; gx.fillText(String(kmh), 10, 28);
        gx.fillStyle = '#9fe870'; gx.textAlign = 'right'; gx.fillText('P' + pos, 246, 28);
        gx.fillStyle = '#ffffff'; gx.font = 'bold 20px sans-serif'; gx.textAlign = 'left'; gx.fillText('V' + Math.max(1, R.lap), 10, 108);
        gx.textAlign = 'right'; gx.fillText(COMP[focus.c.tyre] ? COMP[focus.c.tyre].short + ' ' + focus.c.age : '', 246, 108);
        rig.disp.tex.needsUpdate = true;
      }
    } else {
      if (O3.cock) O3.cock.rig.group.visible = false;
      if (mode === 'tcam') {
        const eye = new T.Vector3(0, 1.5, 0.75); car.localToWorld(eye); camera.position.copy(eye); camera.quaternion.copy(car.quaternion); camera.rotateX(-0.1); camera.fov = 64;
      } else if (mode === 'chase' || (mode === 'tv' && O3.r.inTun(focus.d))) { // dentro do túnel a câmera de TV não enxerga
        // atrás do carro, na direção dele (não ao longo da pista): numa curva fechada a câmera gira junto
        // com um pequeno atraso, como nos jogos, e nunca vai parar do outro lado do muro
        const yaw = car.rotation.y;
        if (O3.chaseYaw === undefined || O3.chaseFor !== focusId) { O3.chaseYaw = yaw; O3.chaseFor = focusId; }
        let dy = yaw - O3.chaseYaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        O3.chaseYaw += dy * ease(Math.min(60, 2.4 * Math.max(2, UI.speed || 0))); // atraso medido em tempo de corrida
        const dist = 7.2, sy = Math.sin(O3.chaseYaw), cy = Math.cos(O3.chaseYaw);
        let cx = car.position.x + sy * dist, cz = car.position.z + cy * dist;
        // mantém a câmera dentro do corredor da pista (entre os muros)
        const ref = at(focus.d - dist / L); const nx = -ref.tz, nz = ref.tx;
        const lat = (cx - ref.x) * nx + (cz - ref.z) * nz;
        const jr = Math.floor((((focus.d - dist / L) % 1 + 1) % 1) * O3.r.N) % O3.r.N;
        const lim = Math.min(O3.r.wallIn, O3.r.allow[lat >= 0 ? 1 : -1][jr]) - 1.6; // muro real naquele trecho
        if (!focus.pit && Math.abs(lat) > lim) { const fix = Math.sign(lat) * lim - lat; cx += nx * fix; cz += nz * fix; }
        camera.position.set(cx, yAt(focus.d - dist / L) + 2.9, cz);
        camera.lookAt(car.position.x - sy * 7, yAt(focus.d + 7 / L) + 1.0, car.position.z - cy * 7); camera.fov = 64;
      } else if (mode === 'tv') {
        const tv = O3.r.tv; let cur = O3.tvIdx !== null ? tv[O3.tvIdx] : null;
        const rel = (st) => ((st.d - focus.d + 1.5) % 1 - 0.5) * L; // >0: câmera à frente do carro
        if (!cur || rel(cur) < -45 || rel(cur) > 320) {
          let bi = 0, bd = 1e9; tv.forEach((st, i) => { const r = rel(st); if (r > 20 && r < bd) { bd = r; bi = i; } }); O3.tvIdx = bi; cur = tv[bi];
        }
        const dist = Math.hypot(cur.x - car.position.x, cur.z - car.position.z);
        camera.position.set(cur.x, O3.r.H(cur.x, cur.z) + 12, cur.z); camera.lookAt(car.position.x, car.position.y + 0.8, car.position.z);
        camera.fov = U.clamp(2 * Math.atan(11 / Math.max(1, dist)) * 180 / Math.PI, 6, 55);
      }
    }
    camera.updateProjectionMatrix();
    // sombra acompanha o carro em foco
    { const sdv = O3.r.atm.sunDir; sun.position.set(car.position.x + sdv.x * 160, car.position.y + Math.max(60, sdv.y * 160), car.position.z + sdv.z * 160); } sun.target.position.copy(car.position); sun.target.updateMatrixWorld();
  }
  O3.chunkLod(O3.r.chunks, camera.position, scene.fog.far);
  if (O3.r.fx) O3.r.fx.comp.render(); else renderer.render(scene, camera);
  // HUD
  const hud = document.getElementById('o3hud'); const c = R.cars.find((x) => x.id === focusId);
  if (hud && c && focus && R.quali) {
    const pos = R.order.indexOf(c.id) + 1; const d = G.driver(c.id);
    const v = O3.speedAt(prof, focus.d) * (c.last ? prof.lapTime / c.last : 0);
    const kmh = focus.pit ? (c._pitK > 0.55 && c._pitK < 0.66 ? 0 : 80) : Math.round(v * 3.6);
    hud.innerHTML = `<div class="hud-l"><b style="border-color:${G.team(c.team).color}">P${pos}</b><span>${U.esc(d.name)}</span><small>${G.team(c.team).name}</small></div>
      <div class="hud-c"><b>${kmh}</b><small>km/h</small></div><div class="hud-r"><b class="qlap">${c.qHud || ''}</b></div>`;
  } else if (hud && c && focus) {
    const alive = R.order.map((id) => R.cars.find((x) => x.id === id));
    const pos = alive.indexOf(c) + 1; const ahead = alive[pos - 2], behind = alive[pos];
    const v = O3.speedAt(prof, focus.d) * (c.last && R.lap > 0 ? prof.lapTime / c.last : 0);
    const kmh = c.dnf ? 0 : focus.pit ? (c._pitK > 0.55 && c._pitK < 0.66 ? 0 : 80) : Math.round(v * 3.6);
    const d = G.driver(c.id);
    hud.innerHTML = `<div class="hud-l"><b style="border-color:${G.team(c.team).color}">P${pos}</b><span>${U.esc(d.name)}</span><small>${focus.pit ? '<span class="pitb">PIT</span>' : G.team(c.team).name}</small></div>
      <div class="hud-c"><b>${kmh}</b><small>km/h</small></div>
      <div class="hud-r">${h.tyre(c.tyre, c.age)}<small>${ahead && !c.dnf ? `à frente ${G.code(G.driver(ahead.id))} ${(c.total - ahead.total).toFixed(1)}s` : c.dnf ? c.dnf : 'líder'}</small><small>${behind && !behind.dnf && !c.dnf ? `atrás ${G.code(G.driver(behind.id))} ${(behind.total - c.total).toFixed(1)}s` : ''}</small></div>`;
  }
};

// ---------- Estúdio: foto do carro da equipe para as telas do jogo ----------
O3._shots = {};
O3.studio = function (teamId, color, number) {
  const key = [teamId, color, number, O3.quality].join('|');
  if (O3._shots[key]) return Promise.resolve(O3._shots[key]);
  return O3.load().then(() => {
    const T = THREE; const W0 = 1200, H0 = 560;
    let r = O3._studioR;
    if (!r) { r = O3._studioR = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; }
    r.setPixelRatio(1); r.setSize(W0, H0, false);
    const scene = new T.Scene();
    // ambiente de estúdio: fundo escuro com painéis de luz (dão os reflexos longos na pintura)
    const es = new T.Scene(); es.add(new T.Mesh(new T.SphereGeometry(50, 24, 12), new T.MeshBasicMaterial({ color: 0x0b0b10, side: T.BackSide })));
    [[0, 30, 0, 40, 12, 0xffffff, 3.2], [-30, 12, 10, 8, 30, 0xffffff, 1.6], [30, 10, -10, 8, 24, 0xff3b30, 1.4], [0, 8, -34, 40, 6, 0xffffff, 1.2]].forEach(([x, y, z, w, h, c, i]) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); });
    const pm = new T.PMREMGenerator(r); scene.environment = pm.fromScene(es, 0.03, 0.1, 200).texture; pm.dispose();
    // piso invisível que só recebe a sombra, e um brilho suave embaixo do carro
    const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({ opacity: 0.55 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const gt = O3.canvasTex(256, 256, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false);
    const glow = new T.Mesh(new T.PlaneGeometry(9, 6), new T.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; scene.add(glow);
    scene.add(new T.HemisphereLight(0xffffff, 0x202028, 0.55));
    const spot = new T.SpotLight(0xffffff, 1.6, 40, 0.7, 0.7); spot.position.set(3, 12, 4); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.0004; scene.add(spot);
    const rim = new T.DirectionalLight(0xff4a3d, 0.9); rim.position.set(-8, 3, -6); scene.add(rim);
    const fill = new T.DirectionalLight(0xbfd4ff, 0.5); fill.position.set(-6, 4, 8); scene.add(fill);
    const car = O3.makeCar(teamId, color, { number, tcam: false }); car.userData.helmet.visible = true;
    car.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    car.rotation.y = -1.22; scene.add(car);
    const cam = new T.PerspectiveCamera(26, W0 / H0, 0.1, 100); cam.position.set(4.6, 1.55, -6.9); cam.lookAt(0.15, 0.4, 0.15);
    r.render(scene, cam);
    const url = r.domElement.toDataURL('image/png');
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    O3._shots[key] = url; return url;
  });
};
