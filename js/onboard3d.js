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
O3.profile = function (tid) {
  if (O3._prof[tid]) return O3._prof[tid];
  const tr = DATA.TRACKS.find((t) => t.id === tid) || { km: 5 };
  const N = 1000; const { pts, len } = O3.samplePath(tid, N);
  const k = tr.km * 1000 / len; const ds = tr.km * 1000 / N; const m = 3;
  const v = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = pts[(i - m + N) % N], b = pts[i], c = pts[(i + m) % N];
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]) * k, bc = Math.hypot(c[0] - b[0], c[1] - b[1]) * k, ca = Math.hypot(a[0] - c[0], a[1] - c[1]) * k;
    const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) * k * k;
    const R = area2 < 1e-6 ? 1e9 : (ab * bc * ca) / (2 * area2);
    v[i] = Math.min(93, Math.sqrt(42 * R)); // ~4,3 g lateral, máx. ~335 km/h
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < N * 2; i++) { const j = i % N, p = (i - 1) % N; v[j] = Math.min(v[j], Math.sqrt(v[p] * v[p] + 2 * 11 * ds)); }  // aceleração
    for (let i = N * 2; i > 0; i--) { const j = i % N, nx = (i + 1) % N; v[j] = Math.min(v[j], Math.sqrt(v[nx] * v[nx] + 2 * 42 * ds)); } // frenagem
  }
  const tau = new Float64Array(N + 1); let t = 0;
  for (let i = 0; i < N; i++) { tau[i] = t; t += ds / v[i]; }
  tau[N] = t;
  for (let i = 0; i <= N; i++) tau[i] /= t;
  return (O3._prof[tid] = { N, v, tau, lapTime: t, len: tr.km * 1000 });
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

// ---------- Construção da cena ----------
O3.build = function (tid) {
  const T = THREE; const tr = W.track();
  O3.dispose();
  const night = O3.NIGHT.includes(tid); const street = O3.STREET.includes(tid);
  let renderer;
  try { renderer = new T.WebGLRenderer({ antialias: true }); } catch (e) { O3.failed = true; O3.mode = '2d'; UI.flash('Seu navegador não liberou WebGL para o 3D.', 'warn'); return; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new T.Scene();
  const sky = night ? 0x0b1224 : 0x9cc6ea;
  scene.background = new T.Color(sky); scene.fog = new T.Fog(sky, 150, night ? 650 : 900);
  scene.add(new T.HemisphereLight(night ? 0x8899cc : 0xffffff, night ? 0x202418 : 0x4a6a3a, night ? 0.75 : 0.85));
  const sun = new T.DirectionalLight(night ? 0xfff2d8 : 0xffffff, night ? 0.6 : 0.9); sun.position.set(300, 500, 200); scene.add(sun);
  const camera = new T.PerspectiveCamera(70, 16 / 9, 0.1, 2500);
  // amostras do traçado em metros
  const L = tr.km * 1000; const N = Math.min(2600, Math.round(L / 2.5));
  const { pts, len } = O3.samplePath(tid, N); const k = L / len;
  const P = pts.map(([x, y]) => [x * k, y * k]);
  const tang = P.map((p, i) => { const a = P[(i - 2 + N) % N], b = P[(i + 2) % N]; const dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; });
  const prof = O3.profile(tid);
  const slowAt = (i) => O3.speedAt(prof, i / N) < 70;
  // faixa (vértices: posição + cor)
  const strip = (inner, outer, y0, y1, colorFn) => {
    const pos = [], col = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const j = i % N; const [x, z] = P[j]; const [tx, tz] = tang[j]; const nx = -tz, nz = tx;
      pos.push(x + nx * inner, y0, z + nz * inner, x + nx * outer, y1, z + nz * outer);
      const c = colorFn(j); col.push(...c, ...c);
      if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const mesh = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
    scene.add(mesh); return mesh;
  };
  const W2 = 7.2;
  strip(-W2, W2, 0.02, 0.02, (j) => { const v = 0.23 + ((j * 7) % 5) * 0.004; return [v, v, v + 0.01]; });
  // linhas brancas da borda
  strip(W2 - 0.35, W2 - 0.15, 0.03, 0.03, () => [0.85, 0.85, 0.85]);
  strip(-W2 + 0.15, -W2 + 0.35, 0.03, 0.03, () => [0.85, 0.85, 0.85]);
  // zebras nas curvas
  const kerb = (j) => (slowAt(j) || slowAt((j + 6) % N) ? (Math.floor(j / 2) % 2 ? [0.85, 0.1, 0.1] : [0.95, 0.95, 0.95]) : [0.2, 0.42, 0.2]);
  strip(W2, W2 + 1.4, 0.04, 0.04, kerb); strip(-W2 - 1.4, -W2, 0.04, 0.04, kerb);
  // área de escape / grama
  const runoff = street ? 2.2 : 9;
  strip(W2 + 1.4, W2 + runoff, 0.01, 0.01, () => (street ? [0.3, 0.3, 0.32] : [0.24, 0.45, 0.22]));
  strip(-W2 - runoff, -W2 - 1.4, 0.01, 0.01, () => (street ? [0.3, 0.3, 0.32] : [0.24, 0.45, 0.22]));
  // muros/barreiras com faixas (dão noção de velocidade)
  const wallC = (j) => (Math.floor(j / 4) % 2 ? [0.92, 0.92, 0.92] : street ? [0.25, 0.35, 0.75] : [0.8, 0.15, 0.15]);
  const wd = W2 + runoff;
  strip(wd, wd, 0, 1.1, wallC); strip(-wd, -wd, 1.1, 0, wallC);
  // chão
  const ground = new T.Mesh(new T.PlaneGeometry(6000, 6000), new T.MeshLambertMaterial({ color: night ? 0x1d2a1c : street ? 0x5a5d62 : 0x3f7a3a }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05;
  let cx = 0, cz = 0; P.forEach(([x, z]) => { cx += x; cz += z; }); cx /= N; cz /= N; ground.position.x = cx; ground.position.z = cz; scene.add(ground);
  // linha de largada quadriculada
  { const [x, z] = P[0]; const [tx, tz] = tang[0]; const g = new T.Group();
    for (let a = 0; a < 12; a++) for (let b = 0; b < 2; b++) { const m = new T.Mesh(new T.PlaneGeometry(1.2, 0.6), new T.MeshBasicMaterial({ color: (a + b) % 2 ? 0x111111 : 0xffffff })); m.rotation.x = -Math.PI / 2; m.position.set(-6.6 + a * 1.2, 0.05, b * 0.6); g.add(m); }
    g.position.set(x, 0, z); g.rotation.y = Math.atan2(tx, tz) + Math.PI; scene.add(g);
    // pórtico de largada
    const gm = new T.MeshLambertMaterial({ color: 0x222222 });
    const post1 = new T.Mesh(new T.BoxGeometry(0.4, 7, 0.4), gm), post2 = post1.clone(), beam = new T.Mesh(new T.BoxGeometry(17, 0.8, 0.6), gm);
    post1.position.set(-8.5, 3.5, 0); post2.position.set(8.5, 3.5, 0); beam.position.set(0, 7, 0);
    const gantry = new T.Group(); gantry.add(post1, post2, beam); gantry.position.set(x, 0, z); gantry.rotation.y = Math.atan2(tx, tz); scene.add(gantry);
  }
  // árvores / postes de iluminação fora da pista (referência visual de velocidade)
  const grid = new Set(); P.forEach(([x, z]) => grid.add(Math.round(x / 20) + ',' + Math.round(z / 20)));
  const near = (x, z) => { const gx = Math.round(x / 20), gz = Math.round(z / 20); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (grid.has((gx + a) + ',' + (gz + b))) return true; return false; };
  const count = 700; const geo = night ? new T.CylinderGeometry(0.25, 0.25, 14, 6) : new T.ConeGeometry(3, 10, 7);
  const inst = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ color: night ? 0xcfd6e0 : 0x2d5a2a }), count);
  const mtx = new T.Matrix4(); let placed = 0; let tries = 0;
  while (placed < count && tries++ < count * 20) {
    const j = Math.floor(Math.random() * N); const [x, z] = P[j]; const [tx, tz] = tang[j]; const side = Math.random() < 0.5 ? -1 : 1; const d = wd + 6 + Math.random() * 90;
    const px = x - tz * d * side, pz = z + tx * d * side;
    if (near(px, pz) && d > wd + 30) continue;
    const s = 0.7 + Math.random() * 0.8; mtx.makeScale(s, s, s); mtx.setPosition(px, (night ? 7 : 5) * s, pz); inst.setMatrixAt(placed++, mtx);
  }
  inst.count = placed; scene.add(inst);
  if (night) { const lamp = new T.PointLight(0xfff0d0, 0.0); scene.add(lamp); }
  O3.r = { renderer, scene, camera, P, tang, N, k, L, prof };
  O3.trackId = tid; O3.cars = {}; O3.lat = {}; O3.camPos = null; O3.camLook = null;
  O3.ready = true;
};

O3.dispose = function () {
  if (!O3.r) return;
  O3.r.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); });
  O3.r.renderer.dispose(); O3.r = null; O3.ready = false; O3.trackId = null;
};

O3.makeCar = function (color) {
  const T = THREE; const g = new T.Group();
  const body = new T.MeshLambertMaterial({ color: new T.Color(color) });
  const dark = new T.MeshLambertMaterial({ color: 0x15171a });
  const tyre = new T.MeshLambertMaterial({ color: 0x0c0c0c });
  const add = (geo, mat, x, y, z) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  add(new T.BoxGeometry(0.8, 0.5, 3.6), body, 0, 0.42, -0.2);       // monocoque
  add(new T.BoxGeometry(1.7, 0.42, 1.7), body, 0, 0.38, 0.4);        // sidepods
  add(new T.BoxGeometry(0.34, 0.24, 1.5), body, 0, 0.32, -2.6);      // bico
  add(new T.BoxGeometry(1.9, 0.06, 0.55), dark, 0, 0.16, -3.25);     // asa dianteira
  add(new T.BoxGeometry(0.5, 0.55, 1.2), body, 0, 0.85, 0.6);        // tomada de ar / cobertura do motor
  add(new T.BoxGeometry(0.95, 0.38, 0.1), dark, 0, 1.0, 2.25);       // asa traseira
  add(new T.BoxGeometry(0.06, 0.65, 0.6), dark, -0.48, 0.85, 2.2);   // placas laterais
  add(new T.BoxGeometry(0.06, 0.65, 0.6), dark, 0.48, 0.85, 2.2);
  add(new T.BoxGeometry(0.62, 0.08, 0.6), dark, 0, 0.82, -0.55);     // halo
  add(new T.BoxGeometry(0.4, 0.3, 0.5), dark, 0, 0.78, -0.25);       // capacete
  const wgeo = new T.CylinderGeometry(0.36, 0.36, 0.38, 14);
  for (const [x, z] of [[-0.85, -1.75], [0.85, -1.75], [-0.85, 1.65], [0.85, 1.65]]) { const w = add(wgeo, tyre, x, 0.36, z); w.rotation.z = Math.PI / 2; }
  return g;
};

// ---------- Quadro ----------
O3.frame = function (dists, focusId) {
  const host = document.getElementById('o3wrap');
  if (O3.mode === '2d' || !host || !window.THREE || O3.failed) return;
  const R = S.wk.race; const tid = W.track().id;
  if (!O3.ready || O3.trackId !== tid) O3.build(tid);
  if (!O3.ready) return;
  const { renderer, scene, camera, P, tang, N, L, prof } = O3.r;
  const now = performance.now(); const dt = Math.min(0.25, (now - (O3._t || now)) / 1000); O3._t = now;
  const ease = (rate) => 1 - Math.exp(-rate * dt); // suavização por tempo, igual em qualquer taxa de quadros
  if (renderer.domElement.parentNode !== host) host.appendChild(renderer.domElement);
  const w = host.clientWidth, hgt = host.clientHeight;
  if (w && hgt && (renderer.domElement.width !== Math.round(w * renderer.getPixelRatio()) || renderer.domElement.height !== Math.round(hgt * renderer.getPixelRatio()))) {
    renderer.setSize(w, hgt, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / hgt; camera.updateProjectionMatrix();
  }
  const at = (d, lat = 0, up = 0) => {
    const f = (((d % 1) + 1) % 1) * N; const i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f);
    const x = P[i][0] + (P[j][0] - P[i][0]) * u, z = P[i][1] + (P[j][1] - P[i][1]) * u;
    const tx = tang[i][0] + (tang[j][0] - tang[i][0]) * u, tz = tang[i][1] + (tang[j][1] - tang[i][1]) * u; const tl = Math.hypot(tx, tz) || 1;
    return { x: x - (tz / tl) * lat, y: up, z: z + (tx / tl) * lat, tx: tx / tl, tz: tz / tl };
  };
  // pelotão: carros muito próximos se espalham em faixas, com distância mínima entre quem está na mesma faixa
  const live = R.cars.map((c) => ({ c, d: dists[c.id] })).filter((o) => o.d !== undefined).sort((a, b) => b.d - a.d);
  const lanes = [0, -1, 1]; const lastInLane = {}; let prevD = null, lane = 0, li = 0;
  for (const o of live) {
    if (prevD !== null && (prevD - o.d) * L < 10) { li = (li + 1) % 3; lane = lanes[li]; } else { li = 0; lane = 0; }
    if (lastInLane[lane] !== undefined) o.d = Math.min(o.d, lastInLane[lane] - 5.6 / L);
    lastInLane[lane] = o.d; prevD = o.d;
    const target = lane * 2.6;
    O3.lat[o.c.id] = (O3.lat[o.c.id] || 0) + (target - (O3.lat[o.c.id] || 0)) * ease(3);
    dists[o.c.id] = o.d;
  }
  for (const o of live) {
    const c = o.c;
    if (!O3.cars[c.id]) { O3.cars[c.id] = O3.makeCar(G.team(c.team).color); scene.add(O3.cars[c.id]); }
    const m = O3.cars[c.id]; const p = at(o.d, O3.lat[c.id] || 0);
    m.position.set(p.x, 0, p.z); m.rotation.y = Math.atan2(-p.tx, -p.tz);
    m.visible = !(c.dnf && (R.lap - c.laps > 1)) || true;
  }
  // câmera
  const fd = dists[focusId];
  if (fd !== undefined) {
    const lat = O3.lat[focusId] || 0;
    let pos, look;
    if (O3.mode === 'onboard') {
      // câmera T-cam: logo atrás do capacete, acima da tomada de ar, olhando ~40 m à frente
      const p = at(fd, lat); const a = at(fd + 40 / L, lat * 0.5);
      pos = { x: p.x + p.tx * 0.15, y: 1.22, z: p.z + p.tz * 0.15 }; look = { x: a.x, y: 0.95, z: a.z };
      if (O3.cars[focusId]) O3.cars[focusId].visible = true;
    } else {
      const b = at(fd - 9 / L, lat); const a = at(fd + 10 / L, lat);
      pos = { x: b.x, y: 3.6, z: b.z }; look = { x: a.x, y: 0.9, z: a.z };
    }
    // câmera presa ao carro (o movimento do carro já é contínuo; suavizar a posição faria a câmera ficar para trás)
    camera.position.set(pos.x, pos.y, pos.z); camera.lookAt(look.x, look.y, look.z);
  }
  renderer.render(scene, camera);
  // HUD
  const hud = document.getElementById('o3hud'); const c = R.cars.find((x) => x.id === focusId);
  if (hud && c) {
    const alive = R.order.map((id) => R.cars.find((x) => x.id === id));
    const pos = alive.indexOf(c) + 1; const ahead = alive[pos - 2], behind = alive[pos];
    const kmh = c.dnf ? 0 : Math.round(O3.speedAt(prof, fd) * 3.6 * (c.last && R.lap > 0 ? prof.lapTime / c.last : R.lap === 0 ? 0 : 1));
    const d = G.driver(c.id);
    hud.innerHTML = `<div class="hud-l"><b style="border-color:${G.team(c.team).color}">P${pos}</b><span>${U.esc(d.name)}</span><small>${G.team(c.team).name}</small></div>
      <div class="hud-c"><b>${kmh}</b><small>km/h</small></div>
      <div class="hud-r">${h.tyre(c.tyre, c.age)}<small>${ahead && !c.dnf ? `à frente ${G.code(G.driver(ahead.id))} ${(c.total - ahead.total).toFixed(1)}s` : c.dnf ? c.dnf : 'líder'}</small><small>${behind && !behind.dnf && !c.dnf ? `atrás ${G.code(G.driver(behind.id))} ${(behind.total - c.total).toFixed(1)}s` : ''}</small></div>`;
  }
};
