// Vista 3D da corrida (onboard e perseguição) sobre o traçado real.
// Também calcula o perfil de velocidade de cada pista, usado pelo mapa 2D e pelo 3D.
const O3 = { mode: '2d', ready: false, loading: false, failed: false, trackId: null, cars: {}, lat: {}, camPos: null, camLook: null };
O3.LIB = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
O3.NIGHT = ['sgp', 'lvg', 'bhr', 'qat', 'abu', 'sau'];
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
O3.textures = function (night) {
  const T = THREE;
  const tex = {};
  tex.asphalt = O3.canvasTex(256, 256, (g, w, h) => {
    O3.noise(g, w, h, '#3b3d42', 0.22, 9000);
    // traçado emborrachado no centro, mais escuro
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.22)'); gr.addColorStop(0.7, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  tex.kerb = O3.canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#d6121a'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#f4f4f4'; g.fillRect(0, h / 2, w, h / 2);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(w - 6, 0, 6, h);
  });
  tex.grass = O3.canvasTex(512, 512, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? (night ? '#1f3a1f' : '#3f7d35') : (night ? '#24421f' : '#4a8c3c'); g.fillRect(0, i * h / 8, w, h / 8); }
    for (let i = 0; i < 16000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,200'},${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 2); }
  });
  tex.runoff = O3.canvasTex(128, 128, (g, w, h) => O3.noise(g, w, h, '#5d6066', 0.18, 3000));
  tex.wall = O3.canvasTex(1024, 64, (g, w, h) => {
    const cols = [['#1c3faa', '#fff'], ['#f4f4f4', '#d6121a'], ['#111', '#ffb020'], ['#d6121a', '#fff']];
    const words = ['PADDOCK MANAGER', 'TEMPORADA 2027', 'GRANDE PRÊMIO', 'PIT WALL'];
    for (let i = 0; i < 4; i++) { const [bg, fg] = cols[i]; g.fillStyle = bg; g.fillRect(i * w / 4, 0, w / 4, h); g.fillStyle = fg; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(words[i], i * w / 4 + w / 8, h / 2); }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, h - 5, w, 5);
  });
  tex.fence = O3.canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(200,205,210,.55)'; g.lineWidth = 2;
    g.beginPath(); for (let i = -h; i < w + h; i += 16) { g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i + h, 0); g.lineTo(i, h); } g.stroke();
  });
  tex.crowd = O3.canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#2a2d33'; g.fillRect(0, 0, w, h);
    const pal = ['#e8002d', '#ffffff', '#ff8000', '#27f4d2', '#1b2550', '#ffd400', '#3a3f47', '#9aa1aa'];
    for (let y = 2; y < h; y += 8) { g.fillStyle = '#1b1e22'; g.fillRect(0, y + 5, w, 2); for (let x = 1; x < w; x += 4) { g.fillStyle = pal[Math.floor(Math.random() * pal.length)]; g.fillRect(x, y + Math.random() * 1.5, 3, 4); } }
  });
  tex.building = O3.canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#d9dde2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#20262e'; for (let x = 6; x < w; x += 22) { g.fillRect(x, 14, 16, 40); g.fillRect(x, 74, 16, 40); }
    g.fillStyle = 'rgba(120,180,255,.25)'; for (let x = 6; x < w; x += 22) g.fillRect(x, 14, 16, 12);
  });
  tex.garage = O3.canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#c9ced5'; g.fillRect(0, 0, w, h); g.fillStyle = '#2b3038'; g.fillRect(8, 14, w - 16, h - 14);
    g.fillStyle = '#ffb020'; g.fillRect(0, 0, w, 8);
  });
  tex.sky = O3.canvasTex(4, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (night) { gr.addColorStop(0, '#02040b'); gr.addColorStop(0.55, '#0c1630'); gr.addColorStop(1, '#2a3550'); }
    else { gr.addColorStop(0, '#2f6fb8'); gr.addColorStop(0.55, '#8fbfe8'); gr.addColorStop(1, '#dbe9f3'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
  tex.board = (txt) => O3.canvasTex(128, 96, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#111'; g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 3);
  }, false);
  return tex;
};

// Junta várias geometrias (já posicionadas) por material, para o carro ter poucas chamadas de desenho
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
O3.build = function (tid) {
  const T = THREE; const tr = W.track();
  O3.dispose();
  const night = O3.NIGHT.includes(tid); const street = O3.STREET.includes(tid);
  let renderer;
  try { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch (e) { O3.failed = true; O3.mode = '2d'; UI.flash('Seu navegador não liberou WebGL para o 3D.', 'warn'); return; }
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = night ? 1.15 : 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const tex = O3.textures(night);
  const scene = new T.Scene();
  scene.background = tex.sky;
  scene.fog = new T.Fog(night ? 0x0c1630 : 0xc6dcec, 220, night ? 700 : 1100);
  scene.add(new T.HemisphereLight(night ? 0x9fb3e0 : 0xdfefff, night ? 0x1a2216 : 0x4c6a3c, night ? 0.9 : 0.75));
  const sun = new T.DirectionalLight(night ? 0xfff1d6 : 0xfff6e8, night ? 0.75 : 1.25);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 400 }); sun.shadow.bias = -0.0004;
  scene.add(sun); scene.add(sun.target);
  const camera = new T.PerspectiveCamera(70, 16 / 9, 0.05, 3000);

  // amostras do traçado em metros
  const L = tr.km * 1000; const N = Math.min(3000, Math.round(L / 2.2));
  const { pts, len } = O3.samplePath(tid, N); const k = L / len;
  let P = pts.map(([x, y]) => [x * k, y * k]);
  // arredonda só os vértices muito fechados dos dados de origem (raio mínimo ~11 m), para a pista de 15 m
  // de largura não dar nó na curva; o resto do traçado fica intacto
  { const dsq = L / N;
    for (let it = 0; it < 80; it++) {
      const kp = O3.curvature(P, dsq, 3); const bad = []; for (let i = 0; i < N; i++) if (Math.abs(kp[i]) > 1 / 11) bad.push(i);
      if (!bad.length) break;
      const Q = P.map((q) => q.slice()); const mark = new Uint8Array(N);
      for (const i of bad) for (let d = -4; d <= 4; d++) mark[(i + d + N) % N] = 1;
      for (let i = 0; i < N; i++) if (mark[i]) { const a = P[(i - 1 + N) % N], b = P[(i + 1) % N]; Q[i] = [(a[0] + 2 * P[i][0] + b[0]) / 4, (a[1] + 2 * P[i][1] + b[1]) / 4]; }
      P = Q;
    } }
  // tangente suavizada (janela de ~20 m) e curvatura com sinal: evita serrilhado nos vértices do traçado de origem
  const ds3 = L / N; const win = Math.max(2, Math.round(10 / ds3));
  const tang = P.map((p, i) => { const a = P[(i - win + N) % N], b = P[(i + win) % N]; const dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; });
  const kap3 = O3.curvature(P, ds3, 4);
  // deslocamento lateral limitado pelo raio da curva: no lado de dentro de um grampo, muro/zebra/escape
  // não podem passar do centro da curva (senão a faixa dobra sobre si mesma)
  const offs = (j, lat) => { const kk = kap3[j]; if (kk * lat <= 0) return lat; const lim = 0.8 / Math.abs(kk); return Math.sign(lat) * Math.min(Math.abs(lat), lim); };
  const prof = O3.profile(tid);
  const vAt = (i) => O3.speedAt(prof, i / N);
  const at = (d, lat = 0) => {
    const f = (((d % 1) + 1) % 1) * N; const i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f);
    const x = P[i][0] + (P[j][0] - P[i][0]) * u, z = P[i][1] + (P[j][1] - P[i][1]) * u;
    const tx = tang[i][0] + (tang[j][0] - tang[i][0]) * u, tz = tang[i][1] + (tang[j][1] - tang[i][1]) * u; const tl = Math.hypot(tx, tz) || 1;
    const la = offs(i, lat);
    return { x: x - (tz / tl) * la, z: z + (tx / tl) * la, tx: tx / tl, tz: tz / tl };
  };
  // grade espacial para checar se uma construção invade outro trecho da pista
  const cell = 16; const grid = new Map();
  P.forEach(([x, z], i) => { const key = Math.floor(x / cell) + ',' + Math.floor(z / cell); if (!grid.has(key)) grid.set(key, []); grid.get(key).push(i); });
  const clearance = (x, z, skip) => {
    const gx = Math.floor(x / cell), gz = Math.floor(z / cell); let best = 1e9;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of grid.get((gx + a) + ',' + (gz + b)) || []) {
      if (skip && skip(i)) continue; const d = Math.hypot(P[i][0] - x, P[i][1] - z); if (d < best) best = d;
    }
    return best;
  };
  // faixa ao longo da pista: inner/outer = deslocamento lateral, y0/y1 = alturas, vScale = metros por repetição da textura
  const ribbon = (inner, outer, y0, y1, mat, vScale, from = 0, to = 1, opts = {}) => {
    const pos = [], uv = [], idx = [];
    const n0 = Math.floor(from * N), n1 = Math.ceil(to * N); const steps = n1 - n0;
    for (let s = 0; s <= steps; s++) {
      const j = ((n0 + s) % N + N) % N; const [x, z] = P[j]; const [tx, tz] = tang[j]; const nx = -tz, nz = tx;
      const io = offs(j, typeof inner === 'function' ? inner(j) : inner), oo = offs(j, typeof outer === 'function' ? outer(j) : outer);
      pos.push(x + nx * io, y0, z + nz * io, x + nx * oo, y1, z + nz * oo);
      const v = (n0 + s) * L / N / vScale; uv.push(0, v, 1, v);
      if (s < steps) { const b = s * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, mat); m.receiveShadow = opts.shadow !== false; scene.add(m); return m;
  };
  const W2 = street ? 6.2 : 7.5; // circuitos de rua são mais estreitos
  const lam = (o) => new T.MeshLambertMaterial(o);
  // asfalto, linhas, zebras
  ribbon(-W2, W2, 0.02, 0.02, lam({ map: tex.asphalt, side: T.DoubleSide }), 14);
  const white = lam({ color: 0xf0f0f0, side: T.DoubleSide });
  ribbon(W2 - 0.4, W2 - 0.15, 0.03, 0.03, white, 50); ribbon(-W2 + 0.15, -W2 + 0.4, 0.03, 0.03, white, 50);
  // zebras só onde o carro está freando ou contornando (velocidade baixa no perfil)
  const isCorner = (i) => vAt(i) < 72 || vAt((i + 8) % N) < 72 || vAt((i - 8 + N) % N) < 72;
  const kerbMat = lam({ map: tex.kerb, side: T.DoubleSide });
  let run = null;
  for (let i = 0; i <= N; i++) {
    const c = i < N && isCorner(i);
    if (c && run === null) run = i;
    if (!c && run !== null) { ribbon(W2, W2 + 1.5, 0.05, 0.08, kerbMat, 4, run / N, i / N); ribbon(-W2 - 1.5, -W2, 0.08, 0.05, kerbMat, 4, run / N, i / N); run = null; }
  }
  // escape e muros
  const runoff = street ? 2.6 : 11;
  const wd = W2 + runoff;
  const wallMat = lam({ map: tex.wall, side: T.DoubleSide });
  // muro de cada lado recua onde outro trecho da pista passa perto (ex.: curvas que voltam sobre si)
  const near = (j, span) => (i) => { let dd = Math.abs(i - j); dd = Math.min(dd, N - dd); return dd < span; };
  const spanS = Math.ceil((wd * 3 + 25) / ds3);
  const allow = { 1: new Float32Array(N), '-1': new Float32Array(N) };
  for (const sd of [1, -1]) {
    const arr = allow[sd];
    for (let j = 0; j < N; j++) {
      let l = wd; const skip = near(j, spanS);
      while (l > W2 + 1.8) { const q = at(j / N, sd * l); if (clearance(q.x, q.z, skip) >= W2 + 3) break; l -= 1.2; }
      arr[j] = Math.max(W2 + 1.8, l);
    }
    // erosão + suavização para o muro não ficar serrilhado
    const tmp = Float32Array.from(arr); const ew = Math.ceil(12 / ds3);
    for (let j = 0; j < N; j++) { let m = 1e9; for (let d = -ew; d <= ew; d++) m = Math.min(m, tmp[(j + d + N) % N]); arr[j] = m; }
    const tmp2 = Float32Array.from(arr); const sw = Math.ceil(8 / ds3);
    for (let j = 0; j < N; j++) { let a = 0; for (let d = -sw; d <= sw; d++) a += tmp2[(j + d + N) % N]; arr[j] = a / (2 * sw + 1); }
  }
  const wallP = (j) => allow[1][j], wallN = (j) => -allow[-1][j];
  ribbon(wallP, wallP, 0, 1.15, wallMat, 60); ribbon(wallN, wallN, 1.15, 0, wallMat, 60);
  const runMat = street ? lam({ map: tex.runoff, side: T.DoubleSide }) : lam({ color: 0x6b6e74, side: T.DoubleSide });
  if (street) { ribbon(W2, wallP, 0.015, 0.015, runMat, 8); ribbon(wallN, -W2, 0.015, 0.015, runMat, 8); }
  else { // faixa de asfalto de escape nas curvas, grama no resto
    ribbon(W2 + 1.5, (i) => (isCorner(i) ? wallP(i) : W2 + 1.6), 0.015, 0.015, runMat, 8);
    ribbon((i) => (isCorner(i) ? wallN(i) : -W2 - 1.6), -W2 - 1.5, 0.015, 0.015, runMat, 8);
  }
  const fenceMat = new T.MeshBasicMaterial({ map: tex.fence, transparent: true, side: T.DoubleSide, depthWrite: false });
  tex.fence.repeat.set(1, 1);
  ribbon((j) => wallP(j) + 0.3, (j) => wallP(j) + 0.3, 1.15, 4.2, fenceMat, 3, 0, 1, { shadow: false }); ribbon((j) => wallN(j) - 0.3, (j) => wallN(j) - 0.3, 4.2, 1.15, fenceMat, 3, 0, 1, { shadow: false });
  // chão
  let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; P.forEach(([x, z]) => { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); });
  const size = Math.max(mxx - mnx, mxz - mnz) + 1600;
  tex.grass.repeat.set(size / 40, size / 40);
  const ground = new T.Mesh(new T.PlaneGeometry(size, size), lam({ map: street ? tex.runoff : tex.grass }));
  if (street) tex.runoff.repeat.set(size / 10, size / 10);
  ground.rotation.x = -Math.PI / 2; ground.position.set((mnx + mxx) / 2, 0, (mnz + mxz) / 2); ground.receiveShadow = true; scene.add(ground);

  // pit lane: escolhe o lado da reta principal que não invade outro trecho
  // pit lane no trecho reto antes da linha de chegada; o carro sai dos boxes na linha
  const pitIn = prof.pitInD;
  const span = 1 - pitIn;
  const nearStart = (i) => { const d = i / N; return ((d - pitIn + 1) % 1) < span + 0.03 || ((pitIn - d + 1) % 1) < 0.03; };
  let side = 1, best = 1e9;
  for (const sd of [1, -1]) { let bad = 0; for (let q = 0; q <= 20; q++) { const p = at(pitIn + span * q / 20, sd * (wd + 14)); if (clearance(p.x, p.z, nearStart) < 20) bad++; } if (bad < best) { best = bad; side = sd; } }
  const pitLat = side * (wd + 10);
  const asphaltMat = lam({ map: tex.asphalt, side: T.DoubleSide });
  const pitBlend = (j) => { const d = j / N; const a = ((d - pitIn + 1) % 1) / span; const ramp = Math.min(1, a / 0.15, (1 - a) / 0.15); return pitLat * Math.max(0, Math.min(1, ramp)); };
  ribbon((j) => pitBlend(j) - 4 * side, (j) => pitBlend(j) + 4 * side, 0.018, 0.018, asphaltMat, 14, pitIn, 1);
  // muro dos boxes
  ribbon(side * (wd + 0.2), side * (wd + 0.2), 0, 1.15, wallMat, 60, pitIn + span * 0.15, pitIn + span * 0.85);
  // garagens e prédio dos boxes
  const garMat = lam({ map: tex.garage }); const bldMat = lam({ map: tex.building });
  for (let q = 0.18; q < 0.82; q += 0.05) {
    const p = at(pitIn + span * q, pitLat + side * 9);
    const g = new T.Mesh(new T.BoxGeometry(10, 5, 9), garMat); g.position.set(p.x, 2.5, p.z); g.rotation.y = Math.atan2(p.tx, p.tz); g.castShadow = true; g.receiveShadow = true; scene.add(g);
  }
  { const p = at(pitIn + span * 0.5, pitLat + side * 22); const lenB = span * L * 0.62;
    const b = new T.Mesh(new T.BoxGeometry(14, 16, lenB), bldMat); b.position.set(p.x, 8, p.z); b.rotation.y = Math.atan2(p.tx, p.tz); b.castShadow = true; scene.add(b);
    tex.building.repeat.set(1, 1); }
  // arquibancadas do outro lado da reta
  const crowdMat = lam({ map: tex.crowd }); const standMat = lam({ color: 0x8b929c });
  for (let q = -0.012; q < 0.03; q += 0.006) {
    const p = at(q, -side * (wd + 16)); if (clearance(p.x, p.z, nearStart) < 22) continue;
    const g = new T.Group();
    for (let r = 0; r < 4; r++) { const step = new T.Mesh(new T.BoxGeometry(L * 0.006, 1.6, 4), r === 3 ? standMat : crowdMat); step.position.set(0, 0.8 + r * 1.6, side * r * -3.4); g.add(step); }
    const roof = new T.Mesh(new T.BoxGeometry(L * 0.006, 0.4, 16), standMat); roof.position.set(0, 9, side * -5); g.add(roof);
    g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI / 2; g.children.forEach((m) => { m.castShadow = true; m.receiveShadow = true; }); scene.add(g);
  }
  // linha de largada e pórtico
  { const p = at(0); const g = new T.Group();
    for (let a = 0; a < 15; a++) for (let b = 0; b < 2; b++) { const m = new T.Mesh(new T.PlaneGeometry(1, 0.6), new T.MeshLambertMaterial({ color: (a + b) % 2 ? 0x111111 : 0xffffff })); m.rotation.x = -Math.PI / 2; m.position.set(-7 + a * 1, 0.05, b * 0.6); g.add(m); }
    g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(-p.tx, -p.tz); scene.add(g);
    const gm = lam({ color: 0x1f2328 }); const gantry = new T.Group();
    const post1 = new T.Mesh(new T.BoxGeometry(0.5, 7.5, 0.5), gm), post2 = post1.clone(); post1.position.set(-wd, 3.75, 0); post2.position.set(wd, 3.75, 0);
    const beam = new T.Mesh(new T.BoxGeometry(wd * 2 + 0.5, 1.2, 0.8), gm); beam.position.set(0, 7.5, 0);
    const lightsG = new T.Group(); for (let a = 0; a < 5; a++) { const l = new T.Mesh(new T.CircleGeometry(0.22, 16), new T.MeshBasicMaterial({ color: 0x330808 })); l.position.set(-1.2 + a * 0.6, 7.5, 0.42); lightsG.add(l); }
    gantry.add(post1, post2, beam, lightsG); gantry.position.set(p.x, 0, p.z); gantry.rotation.y = Math.atan2(-p.tx, -p.tz); gantry.children.forEach((m) => (m.castShadow = true)); scene.add(gantry);
    O3.startLights = lightsG.children; }
  // placas de distância antes das freadas fortes
  const boardMats = { 100: lam({ map: tex.board('100') }), 200: lam({ map: tex.board('200') }), 300: lam({ map: tex.board('300') }) };
  const postMat = lam({ color: 0x2a2e34 });
  const NP = prof.N; const ds = L / NP;
  for (let i = 0; i < NP; i++) {
    const v0 = prof.v[i], v1 = prof.v[(i + 1) % NP], vp = prof.v[(i - 1 + NP) % NP];
    if (!(v1 < v0 - 0.05 && vp <= v0 + 1e-6)) continue; // início de frenagem
    let j = i, steps = 0; while (prof.v[(j + 1) % NP] < prof.v[j % NP] && steps < 200) { j++; steps++; }
    if (v0 - prof.v[j % NP] < 25) continue; // só freadas fortes
    // lado de fora da curva seguinte
    const a = at(j / NP), b = at((j + 12) / NP); const turnRight = a.tx * b.tz - a.tz * b.tx > 0; const sd = turnRight ? -1 : 1;
    for (const [lbl, back] of [[100, 0], [200, 100], [300, 200]]) {
      const d = (i * ds - back) / L; const p = at(d, sd * (W2 + 3.2)); if (clearance(p.x, p.z, (q) => Math.abs(q / N - ((d % 1) + 1) % 1) < 0.02) < 9) continue;
      const brd = new T.Mesh(new T.PlaneGeometry(1.4, 1.05), boardMats[lbl]); const post = new T.Mesh(new T.BoxGeometry(0.12, 1.4, 0.12), postMat);
      const g = new T.Group(); brd.position.y = 1.9; post.position.y = 0.7; g.add(brd, post); g.position.set(p.x, 0, p.z); g.rotation.y = Math.atan2(-p.tx, -p.tz) + Math.PI; scene.add(g);
    }
  }
  // câmeras de TV na beira da pista (antes das árvores, para nada ficar na frente delas)
  const tv = []; for (let dd = 0; dd < L; dd += 190) { const sd = (tv.length % 2 ? 1 : -1); const p = at(dd / L, sd * (wd + 12)); if (clearance(p.x, p.z) > wd + 6) tv.push({ d: dd / L, x: p.x, z: p.z }); }
  const nearTV = (x, z) => tv.some((t) => Math.hypot(t.x - x, t.z - z) < 70);
  // árvores (dia) ou torres de iluminação (noite), fora da pista
  const count = night ? 260 : 900;
  const trunkGeo = night ? new T.CylinderGeometry(0.3, 0.4, 22, 6) : new T.CylinderGeometry(0.25, 0.35, 3, 6);
  const crownGeo = night ? new T.BoxGeometry(3.2, 1.2, 0.6) : new T.IcosahedronGeometry(2.6, 0);
  const trunk = new T.InstancedMesh(trunkGeo, lam({ color: night ? 0x9aa3ad : 0x5a4030 }), count);
  const crown = new T.InstancedMesh(crownGeo, night ? new T.MeshBasicMaterial({ color: 0xfff6dd }) : lam({ color: 0x2f6b2a }), count);
  const mtx = new T.Matrix4(), q = new T.Quaternion(), sc = new T.Vector3(), ps = new T.Vector3(); let placed = 0, tries = 0;
  while (placed < count && tries++ < count * 25) {
    const j = Math.floor(Math.random() * N); const p = at(j / N, (Math.random() < 0.5 ? -1 : 1) * (wd + (night ? 6 : 10) + Math.random() * (night ? 40 : 120)));
    if (clearance(p.x, p.z) < wd + 14 || nearTV(p.x, p.z)) continue;
    const s = 0.75 + Math.random() * 0.7; q.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(p.tx, p.tz)); sc.set(s, s * (night ? 1 : 1 + Math.random() * 0.6), s);
    ps.set(p.x, (night ? 11 : 1.5) * sc.y, p.z); mtx.compose(ps, q, sc); trunk.setMatrixAt(placed, mtx);
    ps.set(p.x, (night ? 22 : 4.8) * sc.y, p.z); mtx.compose(ps, q, sc); crown.setMatrixAt(placed, mtx); placed++;
  }
  trunk.count = crown.count = placed; trunk.castShadow = crown.castShadow = !night; scene.add(trunk, crown);
  O3.r = { renderer, scene, camera, sun, P, tang, N, k, L, prof, at, pitIn, pitSpan: span, pitLat, wd, wallIn: street ? wd : W2 + 6, allow, tv, tex };
  O3.trackId = tid; O3.cars = {}; O3.lat = {}; O3.tvIdx = null;
  O3.ready = true;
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
