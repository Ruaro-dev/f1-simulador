// Classificação ao vivo: Q1, Q2 e Q3 com relógio da sessão, voltas de saída, voltas rápidas e de
// desaceleração, setores (roxo = melhor da sessão, verde = melhor pessoal, amarelo = mais lento),
// zona de eliminação e as mesmas câmeras da corrida (mapa 2D e 3D).
// Os tempos vêm do mesmo cálculo da classificação rápida (W.runQualiSeg); aqui eles são distribuídos
// pela sessão como nas tentativas reais.
const Q = { live: null };
Q.DUR = [1080, 900, 720]; // 18, 15 e 12 minutos
Q.NAMES = ['Q1', 'Q2', 'Q3'];
Q.PIT = 18; // segundos do box até a linha (e da entrada dos boxes até a garagem)

Q.rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// Começa a sessão: calcula os resultados (como na classificação rápida) e monta as tentativas de cada piloto
Q.start = function () {
  const wk = S.wk; const seg = wk.qualiSeg;
  W.runQualiSeg();
  const res = wk.quali[seg]; const tr = W.track(); const prof = O3.profile(tr.id);
  const dur = Q.DUR[seg]; const rnd = Q.rng(1 + seg * 7919 + wk.trackIdx * 104729);
  const sf = [1, 2].map((k) => prof.tau[Math.round(prof.N * k / 3)] / prof.lapTime); // fração de tempo no fim dos setores 1 e 2
  const ref = Math.min(...res.filter((r) => isFinite(r.t)).map((r) => r.t));
  const plan = {};
  for (const r of res) {
    const laps = (r.laps && r.laps.length ? r.laps : [r.t]);
    const runs = [];
    laps.forEach((t, i) => {
      const fly = isFinite(t) ? t : ref * (1.01 + rnd() * 0.02);
      const out = fly * (1.32 + rnd() * 0.1), inl = fly * (1.4 + rnd() * 0.1);
      const len = Q.PIT + out + fly + inl + Q.PIT;
      let t0;
      if (i === laps.length - 1) t0 = dur - (Q.PIT + out + fly) - (8 + rnd() * 95);
      else t0 = dur * (0.04 + rnd() * 0.42);
      // setores desta volta, com variação pequena e soma igual ao tempo da volta
      const raw = [sf[0], sf[1] - sf[0], 1 - sf[1]].map((x) => x * (1 + (rnd() - 0.5) * 0.012));
      const sum = raw[0] + raw[1] + raw[2];
      runs.push({ t0, out, fly, inl, len, lap: t, sec: raw.map((x) => (x / sum) * fly) });
    });
    // primeira tentativa sempre termina antes da segunda começar
    if (runs.length === 2 && runs[0].t0 + runs[0].len + 60 > runs[1].t0) runs[0].t0 = Math.max(10, runs[1].t0 - runs[0].len - 60 - rnd() * 60);
    plan[r.id] = runs;
  }
  const end = Math.max(...Object.values(plan).flat().map((u) => u.t0 + u.len));
  const keep = seg === 0 ? W.qKeep(1) : seg === 1 ? W.qKeep(2) : 99;
  const cars = res.map((r, i) => {
    const d = G.driver(r.id);
    return { id: r.id, team: r.team, grid: i + 1, dnf: '', laps: 1, tyre: 'S', age: 0, last: prof.lapTime, total: 0, me: r.team === S.myTeam, seat: d.seat };
  });
  Q.live = { seg, T: 0, dur, end, plan, res, keep, cars, sf, prev: null, done: false, lastUi: 0, msgs: [] };
  Q.R = { quali: true, lap: 1, cars, order: cars.map((c) => c.id), sc: null, finished: false };
  O3.sc = { phase: 'park', d: 0, gap: 150, k: 0 };
  W_UI.cam = null; W_UI.vb = null; UI.speed = 15;
  Q.state();
};

// Situação de um piloto no instante T
Q.carAt = function (id, T) {
  const L = Q.live; const runs = L.plan[id] || [];
  if (L.done) return { ph: 'garage' };
  for (const u of runs) {
    let e = T - u.t0; if (e < 0 || e > u.len) continue;
    if (e < Q.PIT) return { ph: 'pitout', k: 0.66 + 0.34 * (e / Q.PIT), u };
    e -= Q.PIT; if (e < u.out) return { ph: 'out', f: e / u.out, lapT: u.out, u };
    e -= u.out; if (e < u.fly) return { ph: 'fly', f: e / u.fly, el: e, lapT: u.fly, u };
    e -= u.fly; if (e < u.inl) return { ph: 'in', f: e / u.inl, lapT: u.inl, u };
    e -= u.inl; return { ph: 'pitin', k: 0.55 * Math.min(1, e / Q.PIT), u };
  }
  return { ph: 'garage' };
};

// Tabela de tempos no instante T: melhores voltas, setores e quem está na pista
Q.state = function () {
  const L = Q.live; const T = L.T;
  const rows = []; const bestSec = [Infinity, Infinity, Infinity];
  for (const r of L.res) {
    const st = Q.carAt(r.id, T); let best = Infinity, last = null, deleted = false; const pb = [Infinity, Infinity, Infinity]; let cur = null;
    for (const u of L.plan[r.id]) {
      const fly0 = u.t0 + Q.PIT + u.out; const e = T - fly0; if (e < 0) continue;
      const done = e >= u.fly;
      const secs = []; let acc = 0;
      for (let k = 0; k < 3; k++) { acc += u.sec[k]; if (e >= acc) secs.push(u.sec[k]); }
      const valid = isFinite(u.lap);
      if (valid) secs.forEach((x, k) => { pb[k] = Math.min(pb[k], x); bestSec[k] = Math.min(bestSec[k], x); });
      if (done) { if (valid) { best = Math.min(best, u.lap); last = u.lap; } else { last = Infinity; deleted = true; } }
      else cur = { el: e, secs, valid };
    }
    rows.push({ id: r.id, team: r.team, best, last, deleted, pb, cur, st });
  }
  rows.sort((a, b) => a.best - b.best || a.id.localeCompare(b.id));
  L.rows = rows; L.bestSec = bestSec;
  L.pole = rows[0] && isFinite(rows[0].best) ? rows[0].best : null;
  Q.R.order = rows.map((r) => r.id);
};

Q.secCls = (x, k, row) => { const L = Q.live; if (x === undefined) return ''; if (x <= L.bestSec[k] + 1e-9) return 'sp'; if (x <= row.pb[k] + 1e-9) return 'sg'; return 'sy'; };

Q.fmtClock = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

Q.towerHtml = function () {
  const L = Q.live; const pole = L.pole;
  return L.rows.map((r, i) => {
    const d = G.driver(r.id); const t = G.team(r.team); const me = r.team === S.myTeam;
    const out = i >= L.keep && L.keep < 99;
    let timeTxt = '';
    if (isFinite(r.best)) timeTxt = i === 0 ? U.lap(r.best) : '+' + (r.best - pole).toFixed(3);
    else if (r.deleted) timeTxt = '<span class="del">DELETADA</span>';
    else timeTxt = '<span class="mut">sem tempo</span>';
    const ph = r.st.ph;
    const status = ph === 'fly' ? `<span class="st fly">${U.lap(r.cur ? r.cur.el : 0)}</span>` : ph === 'out' || ph === 'pitout' ? '<span class="st out">SAÍDA</span>' : ph === 'in' || ph === 'pitin' ? '<span class="st in">ENTRADA</span>' : '<span class="st pit">BOX</span>';
    const secRow = (r.cur ? r.cur.secs : []).concat([]);
    const shown = r.cur ? r.cur.secs : r.pb.map((x) => (isFinite(x) ? x : undefined));
    const secs = [0, 1, 2].map((k) => { const x = shown[k]; return `<i class="sec ${x !== undefined && isFinite(x) ? Q.secCls(x, k, r) : ''}"></i>`; }).join('');
    void secRow;
    return `<div class="trow ${me ? 'me' : ''} ${out ? 'elim' : ''} ${W_UI.cam === r.id ? 'fol' : ''}" data-act="follow" data-id="${r.id}">
      <b class="pos">${i + 1}</b><i class="tc" style="background:${t.color}"></i><span class="cd">${G.code(d)}</span><span class="nm">${U.esc(d.name.split(' ').slice(-1)[0])}</span>
      <span class="secs">${secs}</span><span class="tm">${timeTxt}</span>${status}</div>`;
  }).join('');
};

Q.headHtml = function () {
  const L = Q.live; const left = L.dur - L.T;
  const flag = L.done ? '<span class="qflag chk"><i></i>Sessão encerrada</span>' : left <= 0 ? '<span class="qflag chk"><i></i>Bandeira quadriculada</span>' : '<span class="qflag grn">Pista aberta</span>';
  const onTrack = L.rows.filter((r) => r.st.ph !== 'garage').length;
  return `<div class="qseg">${Q.NAMES[L.seg]}</div><div class="qclock">${Q.fmtClock(left)}</div>${flag}<div class="qinfo">${onTrack} na pista · ${L.keep < 99 ? `${L.rows.length - L.keep} eliminados no fim` : 'disputa da pole'}</div>`;
};

Q.myHtml = function () {
  const L = Q.live;
  return L.rows.filter((r) => r.team === S.myTeam).map((r) => {
    const d = G.driver(r.id); const pos = L.rows.indexOf(r) + 1; const ph = r.st.ph;
    const lbl = { fly: 'Volta rápida', out: 'Volta de saída', pitout: 'Saindo dos boxes', in: 'Volta de desaceleração', pitin: 'Entrando nos boxes', garage: 'Na garagem' }[ph];
    const secs = [0, 1, 2].map((k) => { const x = r.cur ? r.cur.secs[k] : undefined; return `<div class="ms ${x !== undefined ? Q.secCls(x, k, r) : ''}"><small>S${k + 1}</small><b>${x !== undefined ? x.toFixed(3) : '—'}</b></div>`; }).join('');
    const danger = pos > L.keep && L.keep < 99;
    return `<div class="qme ${danger ? 'danger' : ''}"><div class="qmh"><b>P${pos}</b><span>${U.esc(d.name)}</span><em>${lbl}</em></div>
      <div class="qmt">${ph === 'fly' && r.cur ? U.lap(r.cur.el) : isFinite(r.best) ? U.lap(r.best) : '—'}</div><div class="qms">${secs}</div>
      ${danger ? `<p class="bad small">Na zona de eliminação${L.done ? '' : ' — precisa melhorar'}.</p>` : ''}</div>`;
  }).join('');
};

Q.view = function () {
  const L = Q.live; const tr = W.track();
  const view = `<div class="seg cam">${[['2d', 'Mapa 2D'], ['onboard', 'Cockpit'], ['tcam', 'T-cam'], ['chase', 'Perseguição'], ['tv', 'TV']].map(([k, n]) => `<button class="${O3.mode === k ? 'on' : ''}" data-act="view3d" data-v="${k}">${n}</button>`).join('')}</div>`;
  const mine = L.cars.filter((c) => c.me);
  const camBtns = `<div class="seg cam"><button class="${!W_UI.cam ? 'on' : ''}" data-act="follow" data-id="">Automático</button>${mine.map((c) => `<button class="${W_UI.cam === c.id ? 'on' : ''}" data-act="follow" data-id="${c.id}">${G.code(G.driver(c.id))}</button>`).join('')}</div>`;
  const end = L.done ? `<div class="qend">${L.seg < 2 ? `${h.btn('qNextLive', `Assistir ${Q.NAMES[L.seg + 1]} ao vivo ›`, 'primary')}${h.btn('qClose', `Ir para ${Q.NAMES[L.seg + 1]} (escolher tentativas)`)}` : h.btn('qClose', 'Ver o grid e montar a estratégia ›', 'primary')}</div>` : '';
  return `<div class="race qlive${W_UI.full ? ' full' : ''}">
    <div class="rhead"><div class="qhead" id="q-head">${Q.headHtml()}</div>
      <div class="seg speed">${W_UI.SPEEDS.map(([v, n]) => `<button class="${UI.speed === v ? 'on' : ''}" data-act="speed" data-v="${v}">${n}</button>`).join('')}<button data-act="qSkip">Fim ⏭</button></div></div>
    ${end}
    <div class="rgrid2">
      <div class="mapcard big"><div class="maptop">${view}${camBtns}<button class="fsbtn gfx" data-act="gfx" title="Qualidade gráfica do 3D">Gráficos: ${O3.quality === 'alta' ? 'alta' : 'leve'}</button><button class="fsbtn" data-act="fullscreen">${W_UI.full ? '✕ Sair' : '⛶ Tela cheia'}</button></div>
        <div class="mapwrap ${O3.mode !== '2d' ? 'is3d' : ''}">${O3.mode !== '2d' ? `<div id="o3wrap" class="o3">${O3.loading ? '<p class="o3msg">Carregando 3D…</p>' : ''}</div><div id="o3hud" class="hud"></div>` : ''}${UI.trackSvg(tr.id, { cars: true, id: 'racemap', cls: 'race' + (O3.mode !== '2d' ? ' mini' : '') })}</div>
        <div class="mapfoot"><span>${tr.circuit} · ${tr.km} km</span><span class="muted">Setores: <i class="sec sp"></i> melhor da sessão <i class="sec sg"></i> melhor pessoal <i class="sec sy"></i> mais lento</span></div></div>
      <div class="ttower qtower"><div class="tth"><span>${Q.NAMES[L.seg]}</span><span>Tempo</span></div><div id="q-tower">${Q.towerHtml()}</div></div>
    </div>
    <div class="qmine" id="q-mine">${Q.myHtml()}</div>
  </div>`;
};

Q.refresh = function () {
  const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  set('q-head', Q.headHtml()); set('q-tower', Q.towerHtml()); set('q-mine', Q.myHtml());
};

// Quadro: avança o relógio, posiciona os carros no mapa e no 3D
Q.frame = function (now) {
  const L = Q.live; if (!L) return;
  const svg = document.getElementById('racemap');
  if (!svg || !svg._path) return;
  const dt = L.prev ? Math.min(0.2, (now - L.prev) / 1000) : 0; L.prev = now;
  if (!L.done) {
    L.T += dt * (UI.speed || 0);
    if (L.T >= L.end) { L.T = L.end; L.done = true; Q.state(); UI.render(); return; }
  }
  Q.state();
  if (now - L.lastUi > 220) { L.lastUi = now; Q.refresh(); }
  const tr = W.track(); const prof = O3.profile(tr.id);
  const g = svg.querySelector('.cars');
  if (!g.childElementCount) g.innerHTML = L.cars.slice().reverse().map((c) => { const d = G.driver(c.id); const t = G.team(c.team); return `<g class="car ${c.me ? 'mine' : ''}" data-id="${c.id}"><title>${U.esc(d.name)}</title><circle r="${c.me ? 17 : 13}" fill="${t.color}"/><text y="-24">${G.code(d)}</text></g>`; }).join('');
  const dists = {}; let camPt = null;
  // câmera automática: meu piloto na pista; senão, quem está em volta rápida mais recente
  let focus = W_UI.cam;
  const st = {}; for (const c of L.cars) st[c.id] = Q.carAt(c.id, L.T);
  if (!focus || st[focus].ph === 'garage') {
    const mineOn = L.cars.find((c) => c.me && st[c.id].ph !== 'garage');
    const flying = L.cars.filter((c) => st[c.id].ph === 'fly').sort((a, b) => st[b.id].u.t0 - st[a.id].u.t0)[0];
    const any = L.cars.find((c) => st[c.id].ph !== 'garage');
    focus = (mineOn || flying || any || L.cars[0]).id;
  }
  for (const el of g.children) {
    const c = L.cars.find((x) => x.id === el.dataset.id); const s0 = st[c.id];
    c._hidden = s0.ph === 'garage'; c._inPit = s0.ph === 'pitout' || s0.ph === 'pitin'; c._pitK = s0.k || 0;
    let dd;
    if (s0.ph === 'out' || s0.ph === 'fly') dd = O3.toDist(prof, s0.f);
    else if (s0.ph === 'in') dd = O3.toDist(prof, s0.f * prof.pitInT / prof.lapTime);
    else if (c._inPit) dd = prof.pitInD + (1 - prof.pitInD) * c._pitK;
    else dd = prof.pitInD + (1 - prof.pitInD) * 0.6;
    c.last = s0.lapT ? s0.lapT * (prof.lapTime / (L.res[0] && isFinite(L.res[0].t) ? L.res[0].t : prof.lapTime)) : prof.lapTime * 3;
    const row = L.rows.find((r) => r.id === c.id);
    c.qHud = s0.ph === 'fly' && row && row.cur ? `${U.lap(row.cur.el)}${L.pole ? ` <small>${row.cur.el > 0 ? '' : ''}</small>` : ''}` : { out: 'volta de saída', pitout: 'saindo dos boxes', in: 'desacelerando', pitin: 'entrando nos boxes', garage: 'na garagem' }[s0.ph] || '';
    if (!c._hidden) dists[c.id] = ((dd % 1) + 1) % 1;
    const pt = svg._path.getPointAtLength(((dd % 1) + 1) % 1 * svg._len);
    el.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
    el.style.display = c._hidden ? 'none' : '';
    el.classList.toggle('pit', c._inPit); el.classList.toggle('fol', focus === c.id); el.classList.toggle('lbl', c.me || focus === c.id);
    if (focus === c.id) { camPt = pt; el.parentNode.appendChild(el); }
  }
  const base = svg.dataset.vb.split(' ').map(Number); const is3d = O3.mode !== '2d';
  let target = base;
  if (camPt && !is3d && W_UI.cam) { const span = Math.max(base[2], base[3]) * 0.4; target = [camPt.x - span / 2, camPt.y - span / 2, span, span]; }
  if (!W_UI.vb || W_UI.vb.length !== 4) W_UI.vb = base.slice();
  W_UI.vb = W_UI.vb.map((v, i) => v + (target[i] - v) * 0.12);
  svg.setAttribute('viewBox', W_UI.vb.map((v) => v.toFixed(1)).join(' '));
  svg.classList.toggle('zoom', !!camPt && !is3d && !!W_UI.cam);
  if (is3d) { O3.ctxR = Q.R; try { O3.frame(dists, focus); } finally { O3.ctxR = null; } }
};

Q.close = function () {
  Q.live = null; Q.R = null; W_UI.cam = null; W_UI.vb = null; UI.speed = 0;
  for (const c of Object.values(O3.cars || {})) c.visible = true;
};

W_UI.watchQ = () => { Q.start(); };
W_UI.qNextLive = () => { Q.close(); Q.start(); };
W_UI.qClose = () => { Q.close(); G.save(); };
W_UI.qSkip = () => { const L = Q.live; if (!L) return; L.T = L.end; L.done = true; Q.state(); };
