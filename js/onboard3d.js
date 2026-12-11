// Vista 3D da corrida (onboard e perseguição) sobre o traçado real.
// Também calcula o perfil de velocidade de cada pista, usado pelo mapa 2D e pelo 3D.
const O3 = { mode: '2d', ready: false, loading: false, failed: false, trackId: null, cars: {}, lat: {}, camPos: null, camLook: null };
O3.LIB = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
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
O3.profile = function (tid) {
  if (O3._prof[tid]) return O3._prof[tid];
  const tr = DATA.TRACKS.find((t) => t.id === tid) || { km: 5 };
  const N = 1000; const { pts, len } = O3.samplePath(tid, N);
  const k = tr.km * 1000 / len; const ds = tr.km * 1000 / N;
  const P = pts.map(([x, y]) => [x * k, y * k]);
  const kap = O3.curvature(P, ds, 16);
  const v = new Float64Array(N);
  for (let i = 0; i < N; i++) v[i] = Math.max(16, Math.min(93, Math.sqrt(40 / Math.max(1e-6, Math.abs(kap[i]))))); // ~4,7 g lateral; 58–335 km/h
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < N * 2; i++) { const j = i % N, p = (i - 1) % N; v[j] = Math.min(v[j], Math.sqrt(v[p] * v[p] + 2 * 11 * ds)); }  // aceleração
    for (let i = N * 2; i > 0; i--) { const j = i % N, nx = (i + 1) % N; v[j] = Math.min(v[j], Math.sqrt(v[nx] * v[nx] + 2 * 42 * ds)); } // frenagem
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
  return (O3._prof[tid] = { N, v, tau, lapTime: t, len: tr.km * 1000, pitInD, pitInT });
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
O3.load = function () {
  if (window.THREE) return Promise.resolve();
  if (O3._loadP) return O3._loadP;
  O3._loadP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = O3.LIB; s.onload = res; s.onerror = () => rej(new Error('three.js indisponível'));
    document.head.appendChild(s);
  });
  return O3._loadP;
};

O3.setMode = function (mode) {
  O3.mode = mode;
  if (mode === '2d') return;
  if (!window.THREE) {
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
  tex.asphalt = O3.canvasTex(256, 256, (g, w, h) => {
    O3.noise(g, w, h, '#3b3d42', 0.22, 9000);
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.22)'); gr.addColorStop(0.7, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const kc = th.kerb || ['#d6121a', '#f4f4f4'];
  tex.kerb = O3.canvasTex(64, 128, (g, w, h) => { g.fillStyle = kc[0]; g.fillRect(0, 0, w, h / 2); g.fillStyle = kc[1]; g.fillRect(0, h / 2, w, h / 2); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(w - 6, 0, 6, h); });
  const gc = th.grass || [th.ground, th.ground];
  tex.grass = O3.canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = gc[0]; g.fillRect(0, 0, w, h); g.globalAlpha = 0.55; for (let i = 1; i < 8; i += 2) { g.fillStyle = gc[1]; g.fillRect(0, i * h / 8, w, h / 8); } g.globalAlpha = 1;
    g.fillStyle = 'rgba(20,30,10,.22)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,200'},${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 2); }
    if (night) { g.fillStyle = 'rgba(0,0,20,.45)'; g.fillRect(0, 0, w, h); }
  });
  tex.ground = O3.canvasTex(256, 256, (g, w, h) => { O3.noise(g, w, h, th.ground || '#5a8a40', 0.2, 12000); if (night) { g.fillStyle = 'rgba(0,0,20,.35)'; g.fillRect(0, 0, w, h); } });
  tex.gravel = O3.canvasTex(128, 128, (g, w, h) => O3.noise(g, w, h, '#cdb894', 0.35, 6000));
  tex.runoff = O3.canvasTex(128, 128, (g, w, h) => O3.noise(g, w, h, '#5d6066', 0.18, 3000));
  if (th.stripes) tex.stripes = O3.canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = th.stripes[1]; g.fillRect(0, 0, w, h); g.fillStyle = th.stripes[0];
    for (let i = -h; i < w + h; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 16 + h, h); g.lineTo(i + h, h); g.fill(); }
    O3.noise(g, 0, 0, 'rgba(0,0,0,0)', 0, 0);
  });
  tex.wall = O3.canvasTex(1024, 64, (g, w, h) => {
    const cols = [['#1c3faa', '#fff'], ['#f4f4f4', '#d6121a'], ['#111', '#ffb020'], ['#d6121a', '#fff']];
    const words = ['PADDOCK MANAGER', 'TEMPORADA 2027', 'GRANDE PRÊMIO', 'PIT WALL'];
    for (let i = 0; i < 4; i++) { const [bg, fg] = cols[i]; g.fillStyle = bg; g.fillRect(i * w / 4, 0, w / 4, h); g.fillStyle = fg; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(words[i], i * w / 4 + w / 8, h / 2); }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h - 5, w, 5);
  });
  tex.sandstone = O3.canvasTex(256, 128, (g, w, h) => {
    O3.noise(g, w, h, '#cdb37f', 0.25, 5000); g.strokeStyle = 'rgba(90,70,40,.35)'; g.lineWidth = 2;
    for (let y = 0; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let x = (y / 16) % 2 ? 0 : 16; x < w; x += 32) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 16); g.stroke(); } }
    g.clearRect(0, 0, 0, 0);
  });
  tex.fence = O3.canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(200,205,210,.35)'; g.lineWidth = 1.5;
    g.beginPath(); for (let i = -h; i < w + h; i += 16) { g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i + h, 0); g.lineTo(i, h); } g.stroke();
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
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
    for (const g of gs) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
    out.push(new T.Mesh(geo, mat));
  }
  return out;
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
  try { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch (e) { O3.failed = true; O3.mode = '2d'; UI.flash('Seu navegador não liberou WebGL para o 3D.', 'warn'); return; }
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = night ? 1.15 : dusk ? 1.05 : 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const tex = O3.textures(th);
  const scene = new T.Scene();
  scene.background = tex.sky;
  const fogC = { night: 0x0c1630, dusk: 0xd08a6a, overcast: 0xb7bec6, day: 0xc6dcec }[th.time] || 0xc6dcec;
  scene.fog = new T.Fog(fogC, night ? 260 : 320, night ? 1400 : overcast ? 1300 : 2200);
  scene.add(new T.HemisphereLight(night ? 0x9fb3e0 : dusk ? 0xffc6a0 : 0xdfefff, night ? 0x1a2216 : 0x4c6a3c, night ? 0.9 : overcast ? 0.95 : 0.75));
  const sun = new T.DirectionalLight(night ? 0xfff1d6 : dusk ? 0xffa36b : 0xfff6e8, night ? 0.75 : overcast ? 0.55 : dusk ? 1.0 : 1.25);
  sun.castShadow = !overcast; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 400 }); sun.shadow.bias = -0.0004;
  scene.add(sun); scene.add(sun.target);
  const camera = new T.PerspectiveCamera(70, 16 / 9, 0.05, 6000);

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
  const tang = P.map((p, i) => { const a = P[(i - win + N) % N], b = P[(i + win) % N]; const dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; });
  const kap3 = O3.curvature(P, ds3, 4);
  const offs = (j, lat) => { const kk = kap3[j]; if (kk * lat <= 0) return lat; const lim = 0.8 / Math.abs(kk); return Math.sign(lat) * Math.min(Math.abs(lat), lim); };
  // larguras reais (dados por satélite) quando existem; senão, largura típica
  const circ = DATA.CIRCUITS[tid]; const nV = circ.wl ? circ.wl.length : 0; const Wc = street ? 6.2 : 7.5;
  const wAt = (arr, j) => { const f = (j / N) * nV; const a = Math.floor(f) % nV, b = (a + 1) % nV, u = f - Math.floor(f); return arr[a] + (arr[b] - arr[a]) * u; };
  const wsm = (arr) => { if (!nV) return null; const out = new Float32Array(N); for (let j = 0; j < N; j++) out[j] = U.clamp(wAt(arr, j), 3.6, 9.5); return out; };
  const WRa = wsm(circ.wr), WLa = wsm(circ.wl);
  const wR = (j) => (WRa ? WRa[j] : Wc), wL = (j) => (WLa ? WLa[j] : Wc);
  const W2 = nV ? U.avg(circ.wl.concat(circ.wr)) : Wc;
  const prof = O3.profile(tid);
  const vAt = (i) => O3.speedAt(prof, i / N);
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
  const farFromTrack = (x, z, m) => clearance(x, z, null, Math.ceil(m / cell) + 1) >= m;
  const ribbon = (inner, outer, y0, y1, mat, vScale, from = 0, to = 1, opts = {}) => {
    const pos = [], uv = [], idx = [];
    const n0 = Math.floor(from * N), n1 = Math.ceil(to * N); const steps = n1 - n0;
    if (steps < 1) return null;
    for (let s = 0; s <= steps; s++) {
      const j = ((n0 + s) % N + N) % N; const [x, z] = P[j]; const [tx, tz] = tang[j]; const nx = -tz, nz = tx;
      const io = offs(j, typeof inner === 'function' ? inner(j) : inner), oo = offs(j, typeof outer === 'function' ? outer(j) : outer);
      const ya = typeof y0 === 'function' ? y0(j) : y0, yb = typeof y1 === 'function' ? y1(j) : y1;
      pos.push(x + nx * io, ya, z + nz * io, x + nx * oo, yb, z + nz * oo);
      const v = (n0 + s) * L / N / vScale; uv.push(0, v, 1, v);
      if (s < steps) { const b = s * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, mat); m.receiveShadow = opts.shadow !== false; scene.add(m); return m;
  };
  // trechos contínuos onde pred(j) é verdadeiro -> chama fn(from, to)
  const runs = (pred, fn) => { let run = null; for (let i = 0; i <= N; i++) { const c = i < N && pred(i); if (c && run === null) run = i; if (!c && run !== null) { fn(run / N, i / N); run = null; } } };
  const lam = (o) => new T.MeshLambertMaterial(o);
  const isCorner = (i) => vAt(i) < 72 || vAt((i + 8) % N) < 72 || vAt((i - 8 + N) % N) < 72;
  const outerSide = (i) => { let a = 0; for (let d = -10; d <= 10; d += 2) a += kap3[(i + d + N) % N]; return a > 0 ? -1 : 1; }; // lado de fora da curva

  // asfalto (largura real), linhas e zebras
  ribbon((j) => -wL(j), wR, 0.02, 0.02, lam({ map: tex.asphalt, side: T.DoubleSide }), 14);
  const white = lam({ color: 0xf0f0f0, side: T.DoubleSide });
  ribbon((j) => wR(j) - 0.4, (j) => wR(j) - 0.15, 0.03, 0.03, white, 50); ribbon((j) => -wL(j) + 0.15, (j) => -wL(j) + 0.4, 0.03, 0.03, white, 50);
  const kerbMat = lam({ map: tex.kerb, side: T.DoubleSide });
  runs(isCorner, (a, b) => { ribbon(wR, (j) => wR(j) + 1.5, 0.05, 0.08, kerbMat, 4, a, b); ribbon((j) => -wL(j) - 1.5, (j) => -wL(j), 0.08, 0.05, kerbMat, 4, a, b); });

  // muros: recuam onde outro trecho da pista passa perto
  const runoff = street ? 2.6 : 12;
  const wd = W2 + runoff;
  const near = (j, span) => (i) => { let dd = Math.abs(i - j); dd = Math.min(dd, N - dd); return dd < span; };
  const spanS = Math.ceil((wd * 3 + 25) / ds3);
  const allow = { 1: new Float32Array(N), '-1': new Float32Array(N) };
  for (const sd of [1, -1]) {
    const arr = allow[sd];
    for (let j = 0; j < N; j++) {
      const base = (sd > 0 ? wR(j) : wL(j)); let l = base + runoff; const skip = near(j, spanS); const minL = base + 1.8;
      while (l > minL) { const q = at(j / N, sd * l); if (clearance(q.x, q.z, skip) >= W2 + 3) break; l -= 1.2; }
      arr[j] = Math.max(minL, l);
    }
    const tmp = Float32Array.from(arr); const ew = Math.ceil(12 / ds3);
    for (let j = 0; j < N; j++) { let m = 1e9; for (let d = -ew; d <= ew; d++) m = Math.min(m, tmp[(j + d + N) % N]); arr[j] = m; }
    const tmp2 = Float32Array.from(arr); const sw = Math.ceil(8 / ds3);
    for (let j = 0; j < N; j++) { let a = 0; for (let d = -sw; d <= sw; d++) a += tmp2[(j + d + N) % N]; arr[j] = a / (2 * sw + 1); }
  }
  const wallP = (j) => allow[1][j], wallN = (j) => -allow[-1][j];
  // escape: asfalto (com faixas pintadas, se houver) ou brita do lado de fora das curvas
  const asphRun = lam({ map: th.stripes ? tex.stripes : tex.runoff, side: T.DoubleSide });
  const gravelMat = lam({ map: tex.gravel, side: T.DoubleSide });
  const edgeMat = street ? lam({ map: tex.runoff, side: T.DoubleSide }) : lam({ map: tex.grass, side: T.DoubleSide });
  if (street) { ribbon(wR, wallP, 0.015, 0.015, edgeMat, 8); ribbon(wallN, (j) => -wL(j), 0.015, 0.015, edgeMat, 8); }
  else {
    const cornerMat = th.runoff === 'gravel' ? gravelMat : asphRun;
    runs((i) => isCorner(i) && outerSide(i) > 0, (a, b) => ribbon((j) => wR(j) + 1.5, wallP, 0.015, 0.015, cornerMat, 6, a, b));
    runs((i) => isCorner(i) && outerSide(i) < 0, (a, b) => ribbon(wallN, (j) => -wL(j) - 1.5, 0.015, 0.015, cornerMat, 6, a, b));
    // faixa de asfalto de escape também do lado de dentro, mais estreita
    runs(isCorner, (a, b) => { ribbon((j) => wR(j) + 1.5, (j) => Math.min(wallP(j), wR(j) + 4), 0.012, 0.012, asphRun, 6, a, b); ribbon((j) => Math.max(wallN(j), -wL(j) - 4), (j) => -wL(j) - 1.5, 0.012, 0.012, asphRun, 6, a, b); });
  }
  // muros (arenito na seção do castelo de Baku)
  const wallMat = lam({ map: tex.wall, side: T.DoubleSide });
  const stoneMat = lam({ map: tex.sandstone, side: T.DoubleSide });
  const inCastle = (i) => th.castle && i / N >= th.castle[0] && i / N <= th.castle[1];
  runs((i) => !inCastle(i), (a, b) => { ribbon(wallP, wallP, 0, 1.15, wallMat, 60, a, b); ribbon(wallN, wallN, 1.15, 0, wallMat, 60, a, b); });
  if (th.castle) runs(inCastle, (a, b) => { ribbon(wallP, wallP, 0, 7, stoneMat, 8, a, b); ribbon(wallN, wallN, 7, 0, stoneMat, 8, a, b); });
  // alambrado: em circuito de rua em toda parte; em circuito permanente só do lado de fora das curvas
  const fenceMat = new T.MeshBasicMaterial({ map: tex.fence, transparent: true, side: T.DoubleSide, depthWrite: false });
  if (street) { ribbon((j) => wallP(j) + 0.3, (j) => wallP(j) + 0.3, 1.15, 4.2, fenceMat, 3, 0, 1, { shadow: false }); ribbon((j) => wallN(j) - 0.3, (j) => wallN(j) - 0.3, 4.2, 1.15, fenceMat, 3, 0, 1, { shadow: false }); }
  else {
    runs((i) => isCorner(i) && outerSide(i) > 0, (a, b) => ribbon((j) => wallP(j) + 0.3, (j) => wallP(j) + 0.3, 1.15, 3.8, fenceMat, 3, a, b, { shadow: false }));
    runs((i) => isCorner(i) && outerSide(i) < 0, (a, b) => ribbon((j) => wallN(j) - 0.3, (j) => wallN(j) - 0.3, 3.8, 1.15, fenceMat, 3, a, b, { shadow: false }));
  }
  // chão
  let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; P.forEach(([x, z]) => { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); });
  const cxm = (mnx + mxx) / 2, czm = (mnz + mxz) / 2;
  const size = Math.max(mxx - mnx, mxz - mnz) + 9000;
  const gTex = th.grass ? tex.grass : tex.ground; gTex.repeat.set(size / (th.grass ? 40 : 25), size / (th.grass ? 40 : 25));
  const ground = new T.Mesh(new T.PlaneGeometry(size, size), lam({ map: gTex, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cxm, -0.12, czm); ground.receiveShadow = true; scene.add(ground);
  // água: mar de um lado, lago dentro do traçado
  const waterMat = new T.MeshPhongMaterial({ color: night ? 0x0b2236 : th.time === 'overcast' ? 0x3f5f73 : 0x2f6f96, shininess: 120, specular: 0x88aacc });
  // mar: semiplano além do ponto mais extremo do traçado na direção indicada (aceita diagonais)
  const SEA_DIR = { N: [0, -1], S: [0, 1], L: [1, 0], O: [-1, 0], NE: [0.707, -0.707], SE: [0.707, 0.707], SO: [-0.707, 0.707], NO: [-0.707, -0.707] };
  const seaU = th.sea ? SEA_DIR[th.sea] : null; let seaEdge = 0;
  if (seaU) {
    seaEdge = Math.max(...P.map(([x, z]) => x * seaU[0] + z * seaU[1])) + (th.seaMargin == null ? 90 : th.seaMargin);
    const big = 20000; const sea = new T.Mesh(new T.PlaneGeometry(big, big), waterMat); sea.rotation.x = -Math.PI / 2;
    const sh = seaEdge + big / 2 - (cxm * seaU[0] + czm * seaU[1]); sea.position.set(cxm + seaU[0] * sh, -0.05, czm + seaU[1] * sh);
    sea.rotation.z = Math.atan2(seaU[1], seaU[0]); scene.add(sea);
  }
  const lakePts = [];
  if (th.lake) {
    const inward = W.ccw(tid) ? -1 : 1; const off = 70; const sh = new T.Shape();
    for (let j = 0; j < N; j += 6) { const p = rawAt(j / N, inward * off); lakePts.push([p.x, p.z]); j ? sh.lineTo(p.x, -p.z) : sh.moveTo(p.x, -p.z); }
    const lg = new T.ShapeGeometry(sh); lg.rotateX(-Math.PI / 2);
    const lake = new T.Mesh(lg, waterMat); lake.position.y = 0.009; scene.add(lake);
  }

  const inWater = (x, z) => {
    if (seaU && x * seaU[0] + z * seaU[1] > seaEdge - 10) return true;
    if (!lakePts.length) return false; let ins = false;
    for (let i = 0, j = lakePts.length - 1; i < lakePts.length; j = i++) { const [xi, zi] = lakePts[i], [xj, zj] = lakePts[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ins = !ins; }
    return ins;
  };
  // pit lane no trecho reto antes da linha
  const pitIn = prof.pitInD; const span = 1 - pitIn;
  const nearStart = (i) => { const d = i / N; return ((d - pitIn + 1) % 1) < span + 0.03 || ((pitIn - d + 1) % 1) < 0.03; };
  let side = 1, best = 1e9;
  for (const sd of [1, -1]) { let bad = 0; for (let q = 0; q <= 20; q++) { const p = at(pitIn + span * q / 20, sd * (wd + 14)); if (clearance(p.x, p.z, nearStart) < 20) bad++; } if (bad < best) { best = bad; side = sd; } }
  const pitLat = side * (wd + 10);
  const asphaltMat = lam({ map: tex.asphalt, side: T.DoubleSide });
  const pitBlend = (j) => { const d = j / N; const a = ((d - pitIn + 1) % 1) / span; const ramp = Math.min(1, a / 0.15, (1 - a) / 0.15); return pitLat * Math.max(0, Math.min(1, ramp)); };
  ribbon((j) => pitBlend(j) - 4 * side, (j) => pitBlend(j) + 4 * side, 0.018, 0.018, asphaltMat, 14, pitIn, 1);
  ribbon(side * (wd + 0.2), side * (wd + 0.2), 0, 1.15, wallMat, 60, pitIn + span * 0.15, pitIn + span * 0.85);
  const garMat = lam({ map: tex.garage }); const bldMat = lam({ map: tex.building });
  for (let q = 0.18; q < 0.82; q += 0.05) {
    const p = at(pitIn + span * q, pitLat + side * 9);
    const g = new T.Mesh(new T.BoxGeometry(10, 5, 9), garMat); g.position.set(p.x, 2.5, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); g.castShadow = true; g.receiveShadow = true; scene.add(g);
  }
  { const p = at(pitIn + span * 0.5, pitLat + side * 22); const lenB = span * L * 0.62;
    if (th.wingPits) { // Silverstone: prédio "Wing", branco, com cobertura curva
      const gb = new T.Group();
      const wt = tex.building.clone(); wt.needsUpdate = true; wt.repeat.set(Math.max(1, lenB / 30), 1); const body = new T.Mesh(new T.BoxGeometry(18, 14, lenB), [lam({ map: wt }), lam({ map: wt }), lam({ color: 0xe0e4e8 }), lam({ color: 0x9aa1aa }), lam({ map: tex.building }), lam({ map: tex.building })]); body.position.y = 7; gb.add(body);
      const roofG = new T.CylinderGeometry(14, 14, lenB * 1.04, 24, 1, true, 0, Math.PI); roofG.rotateZ(Math.PI / 2); roofG.rotateY(Math.PI / 2);
      const roof = new T.Mesh(roofG, lam({ color: 0xf2f4f6, side: T.DoubleSide })); roof.scale.set(1, 0.45, 1); roof.position.y = 14; gb.add(roof);
      gb.position.set(p.x, 0, p.z); gb.rotation.y = Math.atan2(p.tx, p.tz); gb.children.forEach((m) => (m.castShadow = true)); scene.add(gb);
    } else { const bt = tex.building.clone(); bt.needsUpdate = true; bt.repeat.set(Math.max(1, lenB / 40), 1); const b = new T.Mesh(new T.BoxGeometry(14, 16, lenB), [lam({ map: bt }), lam({ map: bt }), lam({ color: 0xcfd4da }), lam({ color: 0x9aa1aa }), lam({ map: tex.building }), lam({ map: tex.building })]); b.position.set(p.x, 8, p.z); b.rotation.y = Math.atan2(p.tx, p.tz); b.castShadow = true; scene.add(b); }
  }
  // arquibancadas: reta principal e curvas lentas mais conhecidas
  const crowdMat = lam({ map: tex.crowd }); const standMat = lam({ color: 0x8b929c });
  const stand = (d, sd, lenM) => {
    const p = at(d, sd * (Math.max(allow[sd > 0 ? 1 : -1][at(d).j], wd) + 14)); if (clearance(p.x, p.z) < W2 + 14) return;
    const g = new T.Group();
    for (let r = 0; r < 4; r++) { const step = new T.Mesh(new T.BoxGeometry(lenM, 1.6, 4), r === 3 ? standMat : crowdMat); step.position.set(0, 0.8 + r * 1.6, -r * 3.4); g.add(step); }
    const roof = new T.Mesh(new T.BoxGeometry(lenM, 0.4, 16), standMat); roof.position.set(0, 9, -5); g.add(roof);
    g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(p.tx, p.tz) + (sd > 0 ? -Math.PI / 2 : Math.PI / 2); g.children.forEach((m) => { m.castShadow = true; m.receiveShadow = true; }); scene.add(g);
  };
  for (let q = -0.012; q < 0.03; q += 0.006) stand(q, -side, L * 0.0058);
  { const mins = []; for (let i = 0; i < prof.N; i++) { const v = prof.v[i]; if (v <= prof.v[(i + 6) % prof.N] && v <= prof.v[(i - 6 + prof.N) % prof.N] && v < 35) mins.push(i / prof.N); }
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
  const tv = []; for (let dd = 0; dd < L; dd += 190) { const sd = (tv.length % 2 ? 1 : -1); const p = at(dd / L, sd * (wd + 12)); if (clearance(p.x, p.z) > W2 + 8) tv.push({ d: dd / L, x: p.x, z: p.z }); }
  const nearTV = (x, z) => tv.some((t) => Math.hypot(t.x - x, t.z - z) < 70);
  // vegetação conforme o lugar
  O3.vegetation(T, scene, th, { N, at, clearance, wd, W2, nearTV, night, rawAt, inWater });
  // cidade, relevo e marcos do lugar
  O3.scenery(T, scene, th, tex, { tid, N, L, at, rawAt, clearance, farFromTrack, wd, W2, night, bbox: [mnx, mxx, mnz, mxz], waterMat, allow, inWater, seaU, seaEdge });
  O3.r = { renderer, scene, camera, sun, P, tang, N, k, L, prof, at, pitIn, pitSpan: span, pitLat, wd, wallIn: street ? wd : W2 + 6, allow, wR, wL, tv, tex };
  O3.trackId = tid; O3.cars = {}; O3.lat = {}; O3.tvIdx = null; O3.scCar = null;
  O3.ready = true;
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
  const count = Math.round(1100 * dens);
  let trunkGeo, crownGeo, trunkCol = 0x5a4030, crownCols, crownY, trunkY, extra = null;
  if (kind === 'pine') { trunkGeo = new T.CylinderGeometry(0.22, 0.32, 3, 6); crownGeo = new T.ConeGeometry(2.4, 9, 7); trunkY = 1.5; crownY = 6.5; crownCols = [0x1f4d2a, 0x24572f, 0x2b5e34]; }
  else if (kind === 'palm') { trunkGeo = new T.CylinderGeometry(0.18, 0.3, 9, 6); crownGeo = new T.ConeGeometry(3.4, 1.6, 7); trunkY = 4.5; crownY = 9.2; trunkCol = 0x8a7350; crownCols = [0x3f7a2e, 0x4b8a35]; }
  else if (kind === 'shrub') { trunkGeo = new T.CylinderGeometry(0.15, 0.2, 0.8, 5); crownGeo = new T.IcosahedronGeometry(1.5, 0); trunkY = 0.4; crownY = 1.4; crownCols = [0x5f7a3a, 0x6c8640, 0x4f6a33]; }
  else if (kind === 'dunes') { trunkGeo = null; crownGeo = new T.SphereGeometry(6, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2); crownY = 0; crownCols = [0xd6c08e, 0xc9b27e, 0x9aa560]; }
  else { trunkGeo = new T.CylinderGeometry(0.25, 0.35, 3, 6); crownGeo = new T.IcosahedronGeometry(2.8, 1); trunkY = 1.5; crownY = 5; crownCols = [0x2f6b2a, 0x3a7a30, 0x2a5f27, 0x4a8236]; }
  const trunk = trunkGeo ? new T.InstancedMesh(trunkGeo, lam({ color: shade(trunkCol) }), count) : null;
  const crown = new T.InstancedMesh(crownGeo, lam({ color: 0xffffff, flatShading: true }), count);
  let placed = 0, tries = 0; const col = new T.Color();
  while (placed < count && tries++ < count * 25) {
    const j = Math.floor(Math.random() * N); const far = Math.random() < 0.35;
    const p = at(j / N, (Math.random() < 0.5 ? -1 : 1) * (wd + 10 + Math.random() * (far ? 350 : 110)));
    if (clearance(p.x, p.z) < wd + 14 || nearTV(p.x, p.z) || (c.inWater && c.inWater(p.x, p.z))) continue;
    const s = 0.75 + Math.random() * 0.7; q.setFromAxisAngle(up, Math.random() * 6.28);
    sc.set(s, s * (kind === 'dunes' ? 0.25 + Math.random() * 0.3 : 1 + Math.random() * 0.5), s * (kind === 'dunes' ? 1.5 : 1));
    if (trunk) { ps.set(p.x, trunkY * sc.y, p.z); mtx.compose(ps, q, sc); trunk.setMatrixAt(placed, mtx); }
    ps.set(p.x, crownY * sc.y, p.z); mtx.compose(ps, q, sc); crown.setMatrixAt(placed, mtx);
    col.copy(shade(crownCols[Math.floor(Math.random() * crownCols.length)])); crown.setColorAt(placed, col); placed++;
  }
  crown.count = placed; crown.castShadow = !night; scene.add(crown); if (crown.instanceColor) crown.instanceColor.needsUpdate = true;
  if (trunk) { trunk.count = placed; trunk.castShadow = !night; scene.add(trunk); }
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
  // ---- cidade ----
  if (th.city) {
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
    const geo = new T.ConeGeometry(1, 1, 9, 1); geo.translate(0, 0.5, 0); const im = new T.InstancedMesh(geo, lam({ color: colHex, flatShading: true }), n);
    const caps = snow ? new T.InstancedMesh(geo, lam({ color: 0xf4f6f8, flatShading: true }), n) : null;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + Math.random() * 0.3; const r = half + rMin + Math.random() * (rMax - rMin); const h = hMin + Math.random() * (hMax - hMin); const w = h * (2.2 + Math.random() * 1.5);
      q.setFromAxisAngle(up, Math.random() * 6); sc.set(w, h, w * (0.8 + Math.random() * 0.4)); ps.set(cx + Math.cos(a) * r, -2, cz + Math.sin(a) * r); mtx.compose(ps, q, sc); im.setMatrixAt(i, mtx);
      if (caps) { sc.multiplyScalar(0.28); ps.y = -2 + h * 0.72; mtx.compose(ps, q, sc); caps.setMatrixAt(i, mtx); }
    }
    scene.add(im); if (caps) scene.add(caps);
  };
  if (th.mountains) ring(26, 1200, 2600, 450, 1100, night ? 0x2a3340 : 0x5d7062, true);
  if (th.hills) ring(30, 500, 1600, 60, 220, night ? 0x1f2a22 : new T.Color(th.hillColor || (th.grass ? th.grass[0] : th.ground)).multiplyScalar(0.85).getHex(), false);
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
      q.setFromAxisAngle(up, -ang); sc.set(s, s, s); ps.set(x, 0, z); mtx.compose(ps, q, sc); im.setMatrixAt(k++, mtx);
    }
    im.count = k; scene.add(im);
  }
  // ---- marcos ----
  for (const m of th.marks || []) {
    const { x, z, ry } = posOf(m); const g = new T.Group();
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
      add(g, x, 40, z); // sobre a colina
      const hill = new T.Mesh(new T.ConeGeometry(320, 40, 16), lam({ color: 0xa89c84, flatShading: true })); hill.position.set(x, 20, z); scene.add(hill);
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
O3.mat = function (key, make) { return O3._mats[key] || (O3._mats[key] = make()); };
O3.makeCar = function (teamId, colorOverride) {
  const T = THREE;
  const liv = O3.LIVERY[teamId] || [colorOverride || (G.team(teamId) || {}).color || '#888', '#16181b'];
  const paint = O3.mat('p' + liv[0], () => new T.MeshPhongMaterial({ color: new T.Color(liv[0]).convertSRGBToLinear(), shininess: 90, specular: 0x666666 }));
  const accent = O3.mat('a' + liv[1], () => new T.MeshPhongMaterial({ color: new T.Color(liv[1]).convertSRGBToLinear(), shininess: 90, specular: 0x555555 }));
  const carbon = O3.mat('carbon', () => new T.MeshPhongMaterial({ color: 0x15171b, shininess: 40, specular: 0x333333 }));
  const dark = O3.mat('dark', () => new T.MeshPhongMaterial({ color: 0x050607, shininess: 100, specular: 0x888888 }));
  const tyreM = O3.mat('tyre', () => new T.MeshLambertMaterial({ color: 0x141414 }));
  const rimM = O3.mat('rim', () => new T.MeshPhongMaterial({ color: 0x3a3e44, shininess: 120, specular: 0xaaaaaa }));
  const parts = [];
  const push = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new T.Object3D(); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.updateMatrix(); parts.push({ geo, mat, matrix: m.matrix }); };
  const box = (w, h, d, mat, x, y, z, rx, ry, rz) => push(new T.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
  // perfil lateral (z,y) extrudado na largura -> peça esculpida
  const side = (pts, width, mat, x = 0, bevel = 0.035) => {
    const sh = new T.Shape(); pts.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y))); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(0.01, width - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(Math.PI / 2); push(g, mat, x, 0, 0);
  };
  side([[-2.95, 0.15], [-2.95, 0.24], [-2.3, 0.33], [-1.6, 0.46], [-1.6, 0.2], [-2.3, 0.15]], 0.28, paint);            // bico
  side([[-1.65, 0.14], [-1.65, 0.5], [-0.85, 0.64], [-0.82, 0.58], [0.05, 0.58], [0.05, 0.12]], 0.72, paint);          // monocoque
  side([[0.0, 0.3], [0.0, 0.58], [0.12, 1.0], [0.45, 1.05], [1.2, 0.74], [2.25, 0.5], [2.25, 0.3]], 0.52, paint);       // capa do motor
  side([[0.55, 1.0], [1.9, 0.78], [1.9, 0.66], [0.5, 0.92]], 0.03, accent, 0, 0.005);                                  // barbatana
  side([[-0.55, 0.22], [-0.55, 0.58], [-0.3, 0.63], [0.6, 0.55], [1.55, 0.36], [1.55, 0.2]], 0.42, paint, -0.56);      // sidepods
  side([[-0.55, 0.22], [-0.55, 0.58], [-0.3, 0.63], [0.6, 0.55], [1.55, 0.36], [1.55, 0.2]], 0.42, paint, 0.56);
  box(0.36, 0.3, 0.05, dark, -0.56, 0.42, -0.58); box(0.36, 0.3, 0.05, dark, 0.56, 0.42, -0.58);                      // entradas de ar
  box(0.24, 0.16, 0.06, dark, 0, 0.93, 0.08);                                                                         // tomada de ar
  box(0.48, 0.03, 0.8, dark, 0, 0.585, -0.42);                                                                        // abertura do cockpit
  box(0.54, 0.05, 1.6, accent, 0, 0.84, 1.15, -0.2);                                                                  // faixa da pintura
  box(1.62, 0.035, 3.4, carbon, 0, 0.075, 0.1); box(1.66, 0.02, 3.2, accent, 0, 0.06, 0.15);                          // assoalho
  box(1.0, 0.2, 0.4, carbon, 0, 0.17, 2.3, 0.35);                                                                     // difusor
  // asa dianteira
  box(1.96, 0.035, 0.38, carbon, 0, 0.1, -2.78); box(1.84, 0.025, 0.18, paint, 0, 0.16, -2.64, -0.35); box(1.66, 0.02, 0.13, accent, 0, 0.21, -2.56, -0.6);
  box(0.03, 0.25, 0.5, paint, -0.98, 0.18, -2.72); box(0.03, 0.25, 0.5, paint, 0.98, 0.18, -2.72);
  // asa traseira
  box(1.02, 0.045, 0.3, carbon, 0, 0.86, 2.5); box(1.02, 0.03, 0.2, accent, 0, 0.99, 2.62, 0.4);
  box(0.035, 0.52, 0.72, paint, -0.52, 0.82, 2.52); box(0.035, 0.52, 0.72, paint, 0.52, 0.82, 2.52);
  box(0.92, 0.03, 0.16, carbon, 0, 0.44, 2.45); box(0.05, 0.42, 0.12, carbon, 0, 0.65, 2.38);
  // halo
  const halo = new T.TubeGeometry(new T.CatmullRomCurve3([[-0.34, 0.6, 0.02], [-0.31, 0.82, -0.22], [-0.18, 0.9, -0.52], [0, 0.91, -0.64], [0.18, 0.9, -0.52], [0.31, 0.82, -0.22], [0.34, 0.6, 0.02]].map((a) => new T.Vector3(...a))), 24, 0.03, 8, false);
  push(halo, carbon, 0, 0, 0);
  push(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(0, 0.91, -0.64), new T.Vector3(0, 0.8, -0.8), new T.Vector3(0, 0.62, -0.92)]), 8, 0.032, 8, false), carbon, 0, 0, 0);
  // retrovisores
  box(0.15, 0.07, 0.05, paint, -0.5, 0.71, -0.62); box(0.15, 0.07, 0.05, paint, 0.5, 0.71, -0.62);
  box(0.12, 0.02, 0.02, carbon, -0.42, 0.68, -0.6); box(0.12, 0.02, 0.02, carbon, 0.42, 0.68, -0.6);
  // suspensão
  const arm = (x0, y0, z0, x1, y1, z1) => { const a = new T.Vector3(x0, y0, z0), b = new T.Vector3(x1, y1, z1); const len = a.distanceTo(b); const g = new T.CylinderGeometry(0.016, 0.016, len, 5); g.translate(0, len / 2, 0); const o = new T.Object3D(); o.position.copy(a); o.lookAt(b); o.rotateX(Math.PI / 2); o.updateMatrix(); parts.push({ geo: g, mat: carbon, matrix: o.matrix }); };
  for (const sx of [-1, 1]) { arm(sx * 0.3, 0.42, -1.75, sx * 0.72, 0.42, -1.85); arm(sx * 0.3, 0.26, -1.95, sx * 0.72, 0.3, -1.85); arm(sx * 0.45, 0.4, 1.6, sx * 0.68, 0.42, 1.75); arm(sx * 0.45, 0.24, 1.85, sx * 0.68, 0.3, 1.75); }
  const g = new T.Group();
  O3.merge(parts).forEach((m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); });
  // capacete (separado: some na câmera do cockpit)
  const helmet = new T.Group();
  const hm = new T.Mesh(new T.SphereGeometry(0.135, 16, 12), accent); hm.position.set(0, 0.79, -0.36); hm.scale.set(1, 1, 1.12);
  const visor = new T.Mesh(new T.SphereGeometry(0.137, 16, 8, -0.9, 1.8, 1.1, 0.6), dark); visor.position.copy(hm.position); visor.rotation.y = Math.PI; visor.scale.copy(hm.scale);
  helmet.add(hm, visor); g.add(helmet);
  // rodas (giram e esterçam); faixa colorida do composto no flanco
  const wheels = [];
  for (const [x, y, z, r, w, front] of [[-0.8, 0.36, -1.85, 0.36, 0.3, 1], [0.8, 0.36, -1.85, 0.36, 0.3, 1], [-0.78, 0.37, 1.75, 0.37, 0.38, 0], [0.78, 0.37, 1.75, 0.37, 0.38, 0]]) {
    const steer = new T.Group(); steer.position.set(x, y, z);
    const spin = new T.Group(); steer.add(spin);
    const ty = new T.Mesh(new T.CylinderGeometry(r, r, w, 28), tyreM); ty.rotation.z = Math.PI / 2; ty.castShadow = true; spin.add(ty);
    const rim = new T.Mesh(new T.CylinderGeometry(r * 0.62, r * 0.62, w + 0.012, 18), rimM); rim.rotation.z = Math.PI / 2; spin.add(rim);
    const ringMat = new T.MeshBasicMaterial({ color: 0xffd23b });
    const ring = new T.Mesh(new T.TorusGeometry(r * 0.8, 0.014, 6, 32), ringMat); ring.rotation.y = Math.PI / 2; ring.position.x = Math.sign(x) * (w / 2 + 0.004); spin.add(ring);
    const spoke = new T.Mesh(new T.BoxGeometry(w + 0.016, 0.04, r * 1.1), rimM); spin.add(spoke);
    g.add(steer); wheels.push({ steer, spin, ring: ringMat, r, front });
  }
  g.userData = { wheels, helmet, tyre: null, roll: 0 };
  return g;
};

// Rig do cockpit: volante com display, luzes de troca de marcha e luvas
O3.makeCockpit = function (teamId) {
  const T = THREE; const liv = O3.LIVERY[teamId] || [(G.team(teamId) || {}).color || '#888', '#16181b'];
  const g = new T.Group();
  const carbon = new T.MeshPhongMaterial({ color: 0x0d0e10, shininess: 60, specular: 0x3a3a3a });
  const rubber = new T.MeshLambertMaterial({ color: 0x1b1c1f });
  const glove = new T.MeshPhongMaterial({ color: new T.Color(liv[0]).convertSRGBToLinear(), shininess: 30 });
  const wheel = new T.Group(); wheel.position.set(0, 0.655, -0.62); wheel.rotation.x = -0.3; wheel.scale.setScalar(0.9); g.add(wheel);
  const spinW = new T.Group(); wheel.add(spinW);
  const body = new T.Mesh(new T.BoxGeometry(0.27, 0.15, 0.035), carbon); spinW.add(body);
  const top = new T.Mesh(new T.BoxGeometry(0.2, 0.03, 0.035), carbon); top.position.y = 0.09; spinW.add(top);
  for (const sx of [-1, 1]) {
    const grip = new T.Mesh(new T.BoxGeometry(0.06, 0.17, 0.06), rubber); grip.position.set(sx * 0.165, -0.005, 0.005); grip.rotation.z = sx * 0.08; spinW.add(grip);
    const hand = new T.Mesh(new T.BoxGeometry(0.075, 0.1, 0.07), glove); hand.position.set(sx * 0.17, 0.01, 0.03); spinW.add(hand);
    const thumb = new T.Mesh(new T.BoxGeometry(0.03, 0.03, 0.05), glove); thumb.position.set(sx * 0.135, 0.045, 0.045); spinW.add(thumb);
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
  if (O3.mode === '2d' || !host || !window.THREE || O3.failed) return;
  const R = S.wk.race; const tid = W.track().id;
  if (!O3.ready || O3.trackId !== tid) O3.build(tid);
  if (!O3.ready) return;
  const T = THREE;
  const { renderer, scene, camera, sun, L, prof, at, pitIn, pitSpan, pitLat } = O3.r;
  const now = performance.now(); const dt = Math.min(0.25, (now - (O3._t || now)) / 1000); O3._t = now;
  const ease = (rate) => 1 - Math.exp(-rate * dt);
  if (renderer.domElement.parentNode !== host) host.appendChild(renderer.domElement);
  const w = host.clientWidth, hgt = host.clientHeight;
  if (w && hgt && (O3._w !== w || O3._h !== hgt)) { O3._w = w; O3._h = hgt; renderer.setSize(w, hgt, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / hgt; camera.updateProjectionMatrix(); }
  // luzes do pórtico
  const lightsOn = R.lap === 0 ? Math.min(5, Math.floor((now - W_UI.lights) / 650)) : 0;
  (O3.startLights || []).forEach((m, i) => m.material.color.setHex(i < lightsOn && now - W_UI.lights < W_UI.LIGHTS_MS - 350 ? 0xff2010 : 0x330808));
  // posição na pista (com pit lane) e faixas no pelotão
  const live = R.cars.map((c) => ({ c, d: dists[c.id], pit: c._inPit })).filter((o) => o.d !== undefined);
  for (const o of live) {
    if (o.pit) {
      const k = o.c._pitK || 0; const box = 0.6;
      const prog = k < 0.55 ? box * k / 0.55 : k < 0.66 ? box : box + (1 - box) * (k - 0.66) / 0.34;
      o.d = pitIn + pitSpan * prog; o.pitLat = pitLat * Math.max(0, Math.min(1, prog / 0.15, (1 - prog) / 0.15));
    }
  }
  const onTrack = live.filter((o) => !o.pit).sort((a, b) => b.d - a.d);
  // carros colados (menos de ~6 m) vão para o lado, como numa disputa; ninguém é empurrado para trás
  // até 5 carros lado a lado (largura toda da pista): no mesmo "trilho" sempre há 5 carros de distância
  const LANES = [0, 1, -1, 2, -2]; const laneW = (W.track().id && O3.STREET.includes(tid) ? 2.0 : 2.5);
  let prevD = null, kk = 0;
  for (const o of onTrack) {
    if (prevD !== null && (prevD - o.d) * L < 6.5) kk++; else kk = 0;
    prevD = o.d;
    let target = LANES[kk % 5] * laneW;
    if (R.lap === 0) target = (o.c.grid % 2 ? -1.8 : 1.8); // grid escalonado
    if (O3.r.wR) { const jj = at(o.d).j; target = U.clamp(target, -(O3.r.wL(jj) - 1.3), O3.r.wR(jj) - 1.3); } // largura real da pista ali
    const cur = O3.lat[o.c.id];
    O3.lat[o.c.id] = cur === undefined || R.lap === 0 ? target : cur + (target - cur) * ease(Math.min(40, 1.1 * Math.max(2, UI.speed || 0)));
  }
  for (const o of live) if (o.pit) O3.lat[o.c.id] = o.pitLat;
  // carros
  const camPos = camera.position;
  for (const o of live) {
    const c = o.c;
    if (!O3.cars[c.id]) { O3.cars[c.id] = O3.makeCar(c.team, G.team(c.team).color); scene.add(O3.cars[c.id]); }
    const m = O3.cars[c.id]; const p = at(o.d, O3.lat[c.id] || 0);
    const prevD = m.userData.lastD;
    m.position.set(p.x, 0, p.z); m.rotation.y = Math.atan2(-p.tx, -p.tz);
    m.visible = !(c.dnf && R.lap - c.laps > 1);
    // rodas: giro, esterço e cor do composto
    const ud = m.userData; let travel = prevD === undefined ? 0 : ((o.d - prevD + 1.5) % 1 - 0.5) * L;
    if (Math.abs(travel) > 200) travel = 0;
    ud.lastD = o.d;
    const a = at(o.d + 8 / L), b = at(o.d + 20 / L); const steer = U.clamp(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) * 2.2, -0.6, 0.6);
    ud.steer = (ud.steer || 0) + (steer - (ud.steer || 0)) * ease(10);
    for (const wh of ud.wheels) { wh.spin.rotation.x -= travel / wh.r; if (wh.front) wh.steer.rotation.y = -ud.steer * 0.5; }
    if (ud.tyre !== c.tyre) { ud.tyre = c.tyre; ud.wheels.forEach((wh) => wh.ring.color.setHex(O3.TYRE_COLOR[c.tyre] || 0xffffff)); }
    const far = Math.hypot(p.x - camPos.x, p.z - camPos.z) > 90;
    m.children.forEach((ch) => { if (ch.isMesh) ch.castShadow = !far; });
  }
  // safety car à frente do líder
  const sc = R.sc && R.sc.type === 'SC';
  if (sc && !O3.scCar) {
    O3.scCar = O3.makeCar('sc', '#c8ccd2');
    const bar = new T.Mesh(new T.BoxGeometry(0.9, 0.1, 0.2), new T.MeshBasicMaterial({ color: 0xffa000 })); bar.position.set(0, 1.12, 0.2); O3.scCar.add(bar); O3.scCar.userData.bar = bar; scene.add(O3.scCar);
  }
  if (O3.scCar) {
    O3.scCar.visible = !!sc;
    if (sc) { const lead = live.find((o) => o.c.id === R.order[0]); if (lead) { const p = at(lead.d + 90 / L); O3.scCar.position.set(p.x, 0, p.z); O3.scCar.rotation.y = Math.atan2(-p.tx, -p.tz); O3.scCar.userData.bar.material.color.setHex(Math.floor(now / 250) % 2 ? 0xffa000 : 0x402000); } }
  }
  // câmera
  const focus = live.find((o) => o.c.id === focusId);
  const car = O3.cars[focusId];
  Object.values(O3.cars).forEach((m) => (m.userData.helmet.visible = true));
  if (focus && car) {
    const mode = O3.mode;
    const fwd = new T.Vector3(); car.getWorldDirection(fwd); fwd.negate(); // frente do carro (-Z local)
    if (mode === 'onboard') {
      if (!O3.cock || O3.cock.team !== focus.c.team || O3.cock.parent !== car) {
        if (O3.cock && O3.cock.parent) O3.cock.parent.remove(O3.cock.rig.group);
        const rig = O3.makeCockpit(focus.c.team); car.add(rig.group); O3.cock = { rig, team: focus.c.team, parent: car };
      }
      O3.cock.rig.group.visible = true; car.userData.helmet.visible = false;
      const eye = new T.Vector3(0, 0.845, -0.29); car.localToWorld(eye);
      const v = O3.speedAt(prof, focus.d) * (focus.c.last && R.lap > 0 ? prof.lapTime / focus.c.last : 0);
      eye.y += Math.sin(now / 23) * 0.0025 * Math.min(1, v / 60);
      camera.position.copy(eye); camera.quaternion.copy(car.quaternion);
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
      } else if (mode === 'chase') {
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
        camera.position.set(cx, 2.9, cz);
        camera.lookAt(car.position.x - sy * 7, 1.0, car.position.z - cy * 7); camera.fov = 64;
      } else if (mode === 'tv') {
        const tv = O3.r.tv; let cur = O3.tvIdx !== null ? tv[O3.tvIdx] : null;
        const rel = (st) => ((st.d - focus.d + 1.5) % 1 - 0.5) * L; // >0: câmera à frente do carro
        if (!cur || rel(cur) < -45 || rel(cur) > 320) {
          let bi = 0, bd = 1e9; tv.forEach((st, i) => { const r = rel(st); if (r > 20 && r < bd) { bd = r; bi = i; } }); O3.tvIdx = bi; cur = tv[bi];
        }
        const dist = Math.hypot(cur.x - car.position.x, cur.z - car.position.z);
        camera.position.set(cur.x, 12, cur.z); camera.lookAt(car.position.x, 0.8, car.position.z);
        camera.fov = U.clamp(2 * Math.atan(11 / Math.max(1, dist)) * 180 / Math.PI, 6, 55);
      }
    }
    camera.updateProjectionMatrix();
    // sombra acompanha o carro em foco
    sun.position.set(car.position.x + 60, 120, car.position.z + 40); sun.target.position.copy(car.position); sun.target.updateMatrixWorld();
  }
  renderer.render(scene, camera);
  // HUD
  const hud = document.getElementById('o3hud'); const c = R.cars.find((x) => x.id === focusId);
  if (hud && c && focus) {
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
