// Interface do fim de semana de corrida
const W_UI = { chg: {} };

UI.weekend = function () {
  const wk = S.wk; const tr = W.track();
  const steps = [['prep', 'Preparação'], ['fp', 'Treinos livres'], ['setup', 'Acerto'], ['quali', 'Classificação'], ['strategy', 'Estratégia'], ['race', 'Corrida']];
  const cur = wk.phase;
  const idx = steps.findIndex((s) => s[0] === (Q.live ? 'quali' : cur));
  const head = `<div class="wkhead"><div><div class="kicker">Etapa ${wk.trackIdx + 1} de ${S.calendar.length}</div><h2>GP · ${tr.name}</h2><span class="muted">${tr.circuit} · ${tr.laps} voltas · ${tr.km} km · pneus ${tr.comps} · ${wk.weather.temp}°C</span></div>
    <ol class="steps">${steps.map((s, i) => `<li class="${i < idx ? 'done' : i === idx ? 'on' : ''}">${s[1]}</li>`).join('')}</ol></div>`;
  let body = '';
  if (Q.live) body = Q.view();
  else if (cur === 'prep') body = W_UI.prep();
  else if (cur === 'fp') body = W_UI.fp();
  else if (cur === 'setup') body = W_UI.setup();
  else if (cur === 'quali' && !Q.live) body = W_UI.quali();
  else if (cur === 'strategy') body = W_UI.strategy();
  else if (cur === 'race') body = wk.race.finished && W_UI.postReady ? W_UI.post() : W_UI.race();
  return head + body;
};

W_UI.forecast = function () {
  const wk = S.wk;
  return `<div class="fc">${wk.weather.sessions.map((s, i) => {
    const past = (i < 3 && wk.fp > i) || (i === 3 && wk.qualiSeg > 0) || (i === 4 && wk.race);
    const val = past ? (wk.weather.wet[i] > 0 ? '🌧️ molhado' : '☀️ seco') : `${Math.round(wk.weather.fc[i] * 100)}% chuva`;
    return `<span class="${past ? 'past' : ''}"><small>${s}</small>${val}</span>`;
  }).join('')}</div>`;
};

// ---------- Preparação ----------
W_UI.prep = function () {
  const wk = S.wk; const m = S.my; const tr = W.track();
  const cols = wk.cars.map((c, seat) => {
    const d = G.driver(c.driverId);
    const parts = PART_TYPES.map((type) => {
      const opts = m.parts[type].filter((sp) => sp.base || sp.stock > 0 || m.fitted[seat][type] === sp.id).slice().reverse().map((sp) => {
        const g = sp.known ? U.sum(AERO_KEYS, (k) => sp.tru[k]) : U.sum(AERO_KEYS, (k) => sp.est[k]);
        return [sp.id, `${sp.name}${sp.base ? '' : ` · ${sp.known ? 'medido' : 'est.'} ${U.ms(g)} · ${sp.stock} un.`}`];
      });
      return `<label>${DATA.PARTS[type].name} ${h.sel('fit', opts, m.fitted[seat][type], `data-seat="${seat}" data-type="${type}"`)}</label>`;
    }).join('');
    const units = m.pus[seat];
    return `<div class="card"><h3>${U.esc(d.name)} <small class="muted">carro ${seat + 1}</small></h3><div class="form col">${parts}</div>
      <h4>Unidade de potência</h4><div class="pus">${units.map((u, j) => `<button class="pu ${m.puFit[seat] === j ? 'on' : ''} ${u.km > 4200 ? 'old' : ''}" data-act="fitPU" data-seat="${seat}" data-i="${j}">#${u.n}<b>${Math.round(u.km)} km</b></button>`).join('')}</div>
      ${c.newPU ? '<p class="good small">UP nova instalada neste fim de semana.</p>' : h.btn('newPU', units.length >= DATA.RULES.puPerSeason ? 'Instalar UP nova (+10 posições no grid)' : `Instalar UP nova (${units.length + 1}ª de ${DATA.RULES.puPerSeason})`, units.length >= DATA.RULES.puPerSeason ? 'bad sm' : 'sm', { seat })}
      ${c.gridPen ? `<p class="bad small">Punição no grid: +${c.gridPen} posições.</p>` : ''}
      ${!c.newPU && units[m.puFit[seat]].km > 4200 ? `<p class="warn small">A UP instalada já tem ${Math.round(units[m.puFit[seat]].km)} km: perde potência e o risco de quebra cresce rápido daqui em diante.</p>` : ''}</div>`;
  }).join('');
  const car = G.myCar(0, true);
  const hot = G.coolNeed(tr) > G.myCar(0, false).cooling;
  return `${W_UI.forecast()}<div class="grid g3">${cols}${h.card('A pista', `<div class="mapsm">${UI.trackSvg(tr.id)}</div>` + UI.trackProfile(tr) + `${hot ? '<p class="warn small">Pista quente para o seu pacote de arrefecimento: espere perda de potência e mais risco de quebra.</p>' : ''}${tr.bumpy > 0.6 ? '<p class="warn small">Pista ondulada: carros com janela operacional estreita sofrem.</p>' : ''}<p class="muted small">Peças trocadas aqui valem para o fim de semana inteiro (parque fechado após a classificação).</p>`)}</div>
    <div class="row end">${h.btn('toFP', 'Ir para o TL1 ›', 'primary')}</div>`;
};

W_UI.chg.fit = function (val, el) { const r = W.fitPart(+el.dataset.seat, el.dataset.type, val); if (r) UI.flash(r, 'warn'); G.save(); };
W_UI.fitPU = (ds) => { W.fitPU(+ds.seat, +ds.i); G.save(); };
W_UI.newPU = (ds) => { W.newPU(+ds.seat); G.save(); };
W_UI.toFP = () => { const msgs = W.validateFit(); if (msgs.length) UI.flash(msgs.join(' '), 'warn'); S.wk.phase = 'fp'; G.save(); };

// ---------- Treinos ----------
W_UI.fp = function () {
  const wk = S.wk; const fi = wk.fp;
  const sess = wk.weather.sessions[fi];
  const cols = wk.cars.map((c, seat) => {
    const d = G.driver(c.driverId);
    const avail = Object.entries(FP_PROGRAMS).filter(([k, p]) => !p.fp1 || fi === 0);
    const cur = c.progs[fi] || 'setup';
    const P = FP_PROGRAMS[cur];
    const sets = DRY.map((k) => { const n = c.sets.filter((s) => s.c === k && s.age === 0).length; const u = c.sets.filter((s) => s.c === k && s.age > 0).length; return `${h.tyre(k)} <b>${n}</b> novos${u ? ` · ${u} usados` : ''}`; }).join('<br>');
    return `<div class="card"><h3>${U.esc(d.name)}</h3><label>Programa ${h.sel('prog', avail.map(([k, p]) => [k, p.name]), cur, `data-seat="${seat}"`)}</label><p class="small muted">${P.desc}${P.tyre ? ` Consome 1 jogo de ${COMP[P.tyre].name.toLowerCase()}.` : ''}</p>
      <div class="kn"><span>Conhecimento de acerto</span>${h.bar(c.k, 1)}<b>${Math.round(c.k * 100)}%</b></div>
      <div class="kn"><span>Leitura de desgaste</span>${DRY.map((k) => `${h.tyre(k)} ±${Math.round(c.degSig[k] * 100)}%`).join(' ')}</div>
      <div class="small">${sets}</div></div>`;
  }).join('');
  return `${W_UI.forecast()}<div class="grid g3">${cols}${h.card(sess, `<p>${wk.weather.wet[fi] > 0 ? '<b class="warn">Previsão se confirmou: pista molhada.</b> O aprendizado com slicks será limitado.' : 'Escolha o programa de cada carro. Cada jogo de pneus usado aqui é um a menos para a classificação e a corrida.'}</p>${h.btn('runFP', 'Rodar ' + sess + ' ›', 'primary')} ${fi > 0 ? h.btn('skipFP', 'Pular para o acerto', 'ghost') : ''}`)}</div>
    ${W_UI.fpLogs()}`;
};
W_UI.chg.prog = (val, el) => { S.wk.cars[+el.dataset.seat].progs[S.wk.fp] = val; };
W_UI.runFP = () => { W.runFP(); };
W_UI.skipFP = () => { S.wk.phase = 'setup'; G.save(); };

W_UI.fpLogs = function () {
  const wk = S.wk; if (!wk.fpLog.length) return '';
  return `<div class="grid g2">${wk.fpLog.slice().reverse().map((log) => {
    const best = log.rows[0].best;
    const lrBest = Math.min(...log.rows.map((r) => r.lr));
    return h.card(log.session + (log.wet ? ' (molhado)' : ''), `<ul class="notes">${log.lines.map((l) => `<li><b>${U.esc(G.driver(wk.cars[l.seat].driverId).name)}</b> — ${FP_PROGRAMS[l.prog].name}: ${l.note}</li>`).join('')}</ul>
      <table class="tbl small"><tr><th>#</th><th>Piloto</th><th>Melhor volta</th><th>Média em stint longo</th></tr>${log.rows.map((r, i) => `<tr class="${r.team === S.myTeam ? 'me' : ''}"><td>${i + 1}</td><td>${h.drv(G.driver(r.id))}</td><td>${i ? U.gap(r.best - best) : U.lap(r.best)}</td><td>${U.gap(r.lr - lrBest)}</td></tr>`).join('')}</table><p class="muted small">Ninguém revela a carga de combustível. Tempos de treino enganam.</p>`);
  }).join('')}</div>`;
};

// ---------- Acerto ----------
W_UI.setup = function () {
  const wk = S.wk; const tr = W.track();
  const cols = wk.cars.map((c, seat) => {
    const d = G.driver(c.driverId);
    const ew = W.est(c, 'W'), es = W.est(c, 'S');
    const band = (e) => `<div class="band"><span style="left:${(U.clamp(e.m - e.sd, 1, 10) - 1) / 9 * 100}%;width:${(Math.min(10, e.m + e.sd) - Math.max(1, e.m - e.sd)) / 9 * 100}%"></span><i style="left:${(e.m - 1) / 9 * 100}%"></i></div>`;
    return `<div class="card"><h3>${U.esc(d.name)}</h3>
      <label class="slider">Asas (carga × arrasto): <b>${c.wing.toFixed(1)}</b> <small class="muted">engenharia sugere ${ew.m.toFixed(1)} ± ${ew.sd.toFixed(1)}</small>${band(ew)}<input type="range" min="1" max="10" step="0.5" value="${c.wing}" data-chg="wing" data-seat="${seat}" ${wk.parcFerme ? 'disabled' : ''}></label>
      <label class="slider">Suspensão (rigidez / altura): <b>${c.susp.toFixed(1)}</b> <small class="muted">sugestão ${es.m.toFixed(1)} ± ${es.sd.toFixed(1)}</small>${band(es)}<input type="range" min="1" max="10" step="0.5" value="${c.susp}" data-chg="susp" data-seat="${seat}" ${wk.parcFerme ? 'disabled' : ''}></label>
      <div class="kn"><span>Conhecimento de acerto</span>${h.bar(c.k, 1)}<b>${Math.round(c.k * 100)}%</b></div>
      ${h.btn('useSugg', 'Usar sugestão da engenharia', 'ghost sm', { seat })}</div>`;
  }).join('');
  return `<div class="grid g3">${cols}${h.card('Parque fechado', `<p class="small">O acerto fica travado depois da classificação. Mais asa ajuda nas curvas e no desgaste, mas custa reta. Errar o ponto custa tempo em toda volta — e mais ainda com janela operacional estreita.</p><p class="small muted">Asa ideal típica aqui: ${tr.wing <= 3 ? 'baixa' : tr.wing >= 8 ? 'alta' : 'média'}.</p>${h.btn('toQuali', 'Ir para a classificação ›', 'primary')}`)}</div>`;
};
W_UI.chg.wing = (val, el) => { S.wk.cars[+el.dataset.seat].wing = +val; G.save(); };
W_UI.chg.susp = (val, el) => { S.wk.cars[+el.dataset.seat].susp = +val; G.save(); };
W_UI.useSugg = (ds) => { const c = S.wk.cars[+ds.seat]; c.wing = Math.round(W.est(c, 'W').m * 2) / 2; c.susp = Math.round(W.est(c, 'S').m * 2) / 2; G.save(); };
W_UI.toQuali = () => { S.wk.phase = 'quali'; G.save(); };

// ---------- Classificação ----------
W_UI.quali = function () {
  const wk = S.wk; const seg = wk.qualiSeg;
  const names = ['Q1', 'Q2', 'Q3'];
  const inSeg = (id) => seg === 0 || (wk.quali[seg - 1] && wk.quali[seg - 1].slice(0, W.qKeep(seg)).some((r) => r.id === id));
  const controls = wk.cars.map((c, seat) => {
    const d = G.driver(c.driverId);
    if (!inSeg(d.id)) return `<div class="card"><h3>${U.esc(d.name)}</h3><p class="muted">Eliminado.</p></div>`;
    const newS = c.sets.filter((s) => s.c === 'S' && s.age === 0).length;
    return `<div class="card"><h3>${U.esc(d.name)}</h3><p class="small">${h.tyre('S')} ${newS} jogo(s) novo(s) de macio</p>
      <div class="seg">${[1, 2].map((n) => `<button class="${wk.qChoice[seat][seg] === n ? 'on' : ''}" data-act="qRuns" data-seat="${seat}" data-n="${n}">${n} tentativa${n > 1 ? 's' : ''}</button>`).join('')}</div>
      <p class="muted small">Duas tentativas: mais chance de acertar a volta e pista mais emborrachada, mas gasta um jogo novo extra.</p></div>`;
  }).join('');
  const tables = (wk.quali || []).map((res, i) => {
    const cut = i === 0 ? W.qKeep(1) : i === 1 ? W.qKeep(2) : 99;
    const best = res[0].t;
    return h.card(names[i], `<table class="tbl small">${res.map((r, j) => `<tr class="${r.team === S.myTeam ? 'me' : ''} ${j === cut ? 'cut' : ''}"><td>${j + 1}</td><td>${h.drv(G.driver(r.id))}</td><td class="r">${r.t === Infinity ? `<span class="bad">${r.note}</span>` : j ? U.gap(r.t - best) : U.lap(r.t)}</td></tr>`).join('')}</table>`);
  }).reverse().join('');
  return `${W_UI.forecast()}<div class="grid g3">${controls}${h.card(names[seg], `<p class="small">${seg === 0 ? `${W.qKeep(1) + 6} carros, 6 eliminados.` : seg === 1 ? `${W.qKeep(1)} carros, ${W.qKeep(1) - 10} eliminados.` : 'Os 10 mais rápidos disputam a pole.'}${wk.weather.wet[3] ? ' <b class="warn">Classificação com pista molhada.</b>' : ''}</p><div class="row">${h.btn('watchQ', 'Assistir ' + names[seg] + ' ao vivo ›', 'primary')}${h.btn('runQ', 'Simular rápido')}</div>`)}</div><div class="grid g3">${tables}</div>`;
};
W_UI.qRuns = (ds) => { S.wk.qChoice[+ds.seat][S.wk.qualiSeg] = +ds.n; };
W_UI.runQ = () => { W.runQualiSeg(); };

// ---------- Estratégia ----------
W_UI.strategy = function () {
  const wk = S.wk; const tr = W.track();
  if (!wk.plans) {
    wk.plans = wk.cars.map((c, seat) => {
      const d = G.driver(c.driverId); const ctx = W.ctxFor(d, G.me(), seat, true);
      const opts = W.bestStrategies(ctx, W.availSets(seat));
      return W.stintsToPlan((opts[0] || { stints: [{ c: 'M', laps: Math.floor(tr.laps / 2) }, { c: 'H', laps: tr.laps - Math.floor(tr.laps / 2) }] }).stints);
    });
  }
  const gridTbl = `<table class="tbl small">${wk.grid.map((id, i) => { const d = G.driver(id); const pen = wk.gridPens[id]; return `<tr class="${d.team === S.myTeam ? 'me' : ''}"><td>${i + 1}</td><td>${h.drv(d)}</td><td class="small muted">${pen ? `+${pen} punição` : ''}</td></tr>`; }).join('')}</table>`;
  const cols = wk.cars.map((c, seat) => {
    const d = G.driver(c.driverId); const ctx = W.ctxFor(d, G.me(), seat, true);
    const avail = W.availSets(seat);
    const opts = W.bestStrategies(ctx, avail).slice(0, 5);
    const best = opts.length ? opts[0].t : 0;
    const plan = wk.plans[seat];
    const lifeTxt = DRY.map((k) => { const L = ctx.life[k]; const sd = c.degSig[k]; return `<div>${h.tyre(k)} ~${Math.round(L)} voltas <small class="muted">(±${Math.round(L * sd)})</small> · ${avail[k] || 0} jogo(s) bons</div>`; }).join('');
    return `<div class="card"><h3>${U.esc(d.name)} <small class="muted">larga em ${U.ord(wk.grid.indexOf(d.id) + 1)}</small></h3>
      <h4>Vida útil estimada até o cliff</h4>${lifeTxt}
      <h4>Opções do estrategista</h4><ul class="strats">${opts.map((o, i) => { const p = W.stintsToPlan(o.stints); const on = p.start === plan.start && JSON.stringify(p.plan.map((x) => x.c)) === JSON.stringify(plan.plan.map((x) => x.c)); return `<li class="${on ? 'on' : ''}" data-act="pickStrat" data-seat="${seat}" data-i="${i}">${o.stints.map((s) => h.tyre(s.c) + `<small>${s.laps}</small>`).join(' → ')} <b>${i ? '+' + (o.t - best).toFixed(1) + 's' : 'melhor'}</b></li>`; }).join('')}</ul>
      <h4>Plano</h4><div class="plan">Largada ${h.sel('planStart', DRY.map((k) => [k, COMP[k].name]), plan.start, `data-seat="${seat}"`)}
      ${plan.plan.map((st, j) => `<div class="stop">Parada ${j + 1}: volta <input type="number" min="2" max="${tr.laps - 1}" value="${st.lap}" data-chg="planLap" data-seat="${seat}" data-j="${j}"> ${h.sel('planComp', DRY.map((k) => [k, COMP[k].name]), st.c, `data-seat="${seat}" data-j="${j}"`)} ${h.btn('rmStop', '✕', 'ghost sm', { seat, j })}</div>`).join('')}
      ${h.btn('addStop', '+ parada', 'ghost sm', { seat })}</div></div>`;
  }).join('');
  return `${W_UI.forecast()}<div class="grid g3">${cols}${h.card('Grid de largada', gridTbl + `<p class="small muted">Pit lane: ~${tr.pit.toFixed(0)}s. Corrida seca exige dois compostos diferentes. Se chover, o plano é refeito durante a prova.</p>${h.btn('startRace', 'Largar ›', 'primary')}`)}</div>`;
};
W_UI.pickStrat = (ds) => { const seat = +ds.seat; const c = S.wk.cars[seat]; const d = G.driver(c.driverId); const opts = W.bestStrategies(W.ctxFor(d, G.me(), seat, true), W.availSets(seat)); S.wk.plans[seat] = W.stintsToPlan(opts[+ds.i].stints); G.save(); };
W_UI.chg.planStart = (val, el) => { S.wk.plans[+el.dataset.seat].start = val; G.save(); };
W_UI.chg.planLap = (val, el) => { const p = S.wk.plans[+el.dataset.seat]; p.plan[+el.dataset.j].lap = U.clamp(+val, 2, W.track().laps - 1); p.plan.sort((a, b) => a.lap - b.lap); G.save(); };
W_UI.chg.planComp = (val, el) => { S.wk.plans[+el.dataset.seat].plan[+el.dataset.j].c = val; G.save(); };
W_UI.rmStop = (ds) => { S.wk.plans[+ds.seat].plan.splice(+ds.j, 1); G.save(); };
W_UI.addStop = (ds) => { const p = S.wk.plans[+ds.seat]; const last = p.plan.length ? p.plan[p.plan.length - 1].lap : 0; p.plan.push({ lap: Math.min(W.track().laps - 3, last + 15), c: 'M' }); G.save(); };
W_UI.startRace = () => {
  W.startRace(S.wk.plans);
  W_UI.clock = null; W_UI.snap = null; W_UI.postReady = false; W_UI.cam = null; W_UI.vb = null;
  W_UI.lights = performance.now();
  UI.speed = 15;
};

// ---------- Transmissão da corrida ----------
// O relógio da transmissão anda em escala com o tempo real (×5, ×15, ×40...). O motor calcula uma volta
// à frente; a torre, o log e o estrategista só mostram uma volta quando o líder a completa no mapa.
// Cada carro é posicionado pelo próprio tempo acumulado, então o gap vira distância na pista.
W_UI.SPEEDS = [[0, '❚❚'], [5, '×5'], [15, '×15'], [40, '×40'], [120, '×120']];
W_UI.LIGHTS_MS = 4200;
W_UI.clock = null; W_UI.snap = null; W_UI.postReady = false; W_UI.cam = null; W_UI.vb = null; W_UI.lights = 0;
W_UI.leaderTotal = () => { const R = S.wk.race; const c = R.cars.find((x) => x.id === R.order[0]); return c ? c.total : 0; };

W_UI.tick = function (now) {
  const R = S && S.wk && S.wk.race;
  if (!R || W_UI.postReady || !document.getElementById('racemap')) { if (W_UI.clock) W_UI.clock.prev = now; return; }
  if (!W_UI.clock) { const L = W_UI.leaderTotal(); W_UI.clock = { T: L, T1: L, prev: now }; }
  const ck = W_UI.clock;
  const dt = Math.min(200, now - ck.prev); ck.prev = now;
  if (R.lap === 0 && now - W_UI.lights < W_UI.LIGHTS_MS) return; // luzes de largada
  if (!UI.speed) return;
  ck.T += dt / 1000 * UI.speed;
  let guard = 0;
  while (ck.T >= ck.T1 && guard++ < 5) {
    W_UI.refresh(); // mostra o estado da volta que o líder acabou de completar no mapa
    if (R.finished) { W_UI.postReady = true; UI.render(); return; }
    W.raceLap();
    ck.T1 = W_UI.leaderTotal();
  }
};

// Fração de TEMPO da volta em que o carro está (o perfil de velocidade converte em distância).
// Na volta de parada, o carro anda no ritmo normal até a entrada dos boxes, fica parado o tempo
// perdido no pit e volta à pista — em vez de espalhar os ~20 s pela volta inteira.
W_UI.PIT_IN = 0.965;
W_UI.carFrac = function (c, T, R) {
  c._inPit = false;
  if (R.lap === 0 || !c.last) return 1 - (c.grid - 1) * 0.0017 - 0.002; // no grid
  if (c.dnf) {
    if (c.stopFrac === undefined) c.stopFrac = 0.5;
    const u = (T - c.total) / c.last;
    if (R.lap - c.laps > 1) return c.stopFrac;
    return u < 0 ? 1 + u : Math.min(u, c.stopFrac);
  }
  // volta (do histórico) que contém o instante mostrado
  const rec = (c.hist || []).slice().reverse().find((h) => T >= h.p && T <= h.t);
  if (rec && rec.pit && rec.pa > 0) {
    // ritmo normal até a entrada dos boxes; dali até a linha, o carro está na pit lane (inclui o tempo parado)
    const pin = O3.profile(W.track().id).pitInT;
    const L0 = Math.max(10, rec.l - rec.pa); const e = T - rec.p; const entry = pin * L0;
    if (e < entry) return e / L0;
    c._inPit = true; c._pitK = U.clamp((e - entry) / Math.max(1, rec.l - entry), 0, 1);
    return pin + (1 - pin) * c._pitK;
  }
  if (rec) return (T - rec.p) / rec.l;
  const f = 1 + (T - c.total) / c.last;
  return ((f % 1) + 1) % 1;
};

W_UI.drawCars = function (now) {
  const svg = document.getElementById('racemap');
  if (!svg || !S || !S.wk || !S.wk.race || !svg._path) return;
  const R = S.wk.race; const g = svg.querySelector('.cars');
  if (!g.childElementCount) {
    g.innerHTML = R.cars.slice().reverse().map((c) => {
      const d = G.driver(c.id); const t = G.team(c.team);
      return `<g class="car ${c.me ? 'mine' : ''}" data-id="${c.id}"><title>${U.esc(d.name)}</title><circle r="${c.me ? 17 : 13}" fill="${t.color}"/><text y="-24">${G.code(d)}</text></g>`;
    }).join('');
  }
  const T = W_UI.clock ? W_UI.clock.T : W_UI.leaderTotal();
  const len = svg._len; const p = svg._path;
  const leaderId = (W_UI.snap && W_UI.snap.leader) || R.order[0];
  const prof = O3.profile(W.track().id);
  const is3d = O3.mode !== '2d';
  const focus = W_UI.cam || (R.cars.find((x) => x.me && !x.dnf) || R.cars.find((x) => x.me)).id;
  const dists = {};
  let camPt = null;
  for (const el of g.children) {
    const c = R.cars.find((x) => x.id === el.dataset.id);
    const dd = O3.toDist(prof, W_UI.carFrac(c, T, R)); dists[c.id] = dd;
    const pt = p.getPointAtLength(dd * len);
    el.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
    const follow = (is3d ? focus : W_UI.cam) === c.id;
    el.classList.toggle('out', !!c.dnf && (R.lap - c.laps > 1 || W_UI.carFrac(c, T, R) >= c.stopFrac - 1e-6));
    el.classList.toggle('lbl', c.me || c.id === leaderId || follow);
    el.classList.toggle('pit', !!c._inPit);
    el.classList.toggle('fol', follow);
    if (follow) { camPt = pt; el.parentNode.appendChild(el); }
  }
  // câmera: circuito inteiro ou seguindo um carro, com transição suave
  const base = svg.dataset.vb.split(' ').map(Number);
  let target = base;
  if (camPt && !is3d) { const span = Math.max(base[2], base[3]) * 0.4; target = [camPt.x - span / 2, camPt.y - span / 2, span, span]; }
  if (!W_UI.vb || W_UI.vb.length !== 4) W_UI.vb = base.slice();
  W_UI.vb = W_UI.vb.map((v, i) => v + (target[i] - v) * 0.12);
  svg.setAttribute('viewBox', W_UI.vb.map((v) => v.toFixed(1)).join(' '));
  svg.classList.toggle('zoom', !!camPt && !is3d);
  // safety car (no mapa e no 3D)
  const dtSim = Math.min(0.25, (now - (W_UI._scT || now)) / 1000) * (UI.speed || 0); W_UI._scT = now;
  const sc = O3.scUpdate(dists, prof, R, dtSim);
  let scEl = svg.querySelector('.scmark');
  if (!scEl) { scEl = document.createElementNS('http://www.w3.org/2000/svg', 'g'); scEl.setAttribute('class', 'scmark'); scEl.innerHTML = '<rect x="-22" y="-14" width="44" height="28" rx="6"/><text y="7">SC</text>'; g.parentNode.appendChild(scEl); }
  const scOn = sc.phase === 'out' || sc.phase === 'in';
  scEl.style.display = scOn ? '' : 'none';
  if (scOn) { const pt = p.getPointAtLength(sc.d * len); scEl.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`); g.parentNode.appendChild(scEl); }
  if (is3d) O3.frame(dists, focus);
  // luzes de largada
  const lights = document.getElementById('lights');
  if (lights) {
    const el = now - W_UI.lights;
    const on = R.lap === 0 && el < W_UI.LIGHTS_MS ? Math.min(5, Math.floor(el / 650)) : 0;
    lights.style.display = R.lap === 0 && el < W_UI.LIGHTS_MS + 200 ? 'flex' : 'none';
    [...lights.children].forEach((sp, i) => sp.classList.toggle('on', i < on && el < W_UI.LIGHTS_MS - 350));
  }
  // barra de progresso da volta do líder
  const bar = document.getElementById('lapbar');
  if (bar && W_UI.clock && R.lap > 0) {
    const ck = W_UI.clock; const lead = R.cars.find((x) => x.id === R.order[0]);
    const k = lead && lead.last ? U.clamp(1 - (ck.T1 - ck.T) / lead.last, 0, 1) : 0;
    bar.style.width = (k * 100).toFixed(1) + '%';
  }
};
W_UI.frame = function (now) {
  try { if (Q.live) Q.frame(now); else { W_UI.tick(now); W_UI.drawCars(now); } } catch (e) { console.error(e); }
  requestAnimationFrame(W_UI.frame);
};
requestAnimationFrame(W_UI.frame);

// Partes da tela que mudam a cada volta (o mapa não é recriado)
W_UI.parts = function () {
  const R = S.wk.race; const tr = W.track();
  const alive = R.order.map((id) => R.cars.find((c) => c.id === id));
  const leader = alive[0];
  const fastest = Math.min(...R.cars.map((c) => c.best));
  const tower = `<table class="tbl"><tr><th>P</th><th></th><th>Piloto</th><th class="r">Líder</th><th class="r">Int.</th><th>Pneu</th><th>Par.</th><th class="r">Última</th></tr>${alive.map((c, i) => {
    const d = G.driver(c.id); const t = G.team(c.team);
    const gapL = c.total - leader.total; const prev = alive[i - 1];
    const lapped = gapL > tr.base * 0.98 ? `+${Math.floor(gapL / tr.base)} V` : null;
    const pc = c.history.length > 1 ? c.history[c.history.length - 2] - (i + 1) : c.grid - (i + 1);
    return `<tr class="${c.me ? 'me' : ''} ${c.dnf ? 'out' : ''} ${W_UI.cam === c.id ? 'fol' : ''}" data-act="follow" data-id="${c.id}" title="Seguir no mapa"><td>${c.dnf ? '—' : i + 1}</td><td class="pc ${pc > 0 ? 'up' : pc < 0 ? 'dn' : ''}">${c.dnf ? '' : pc > 0 ? '▲' + pc : pc < 0 ? '▼' + -pc : ''}</td><td><i class="tbar" style="background:${t.color}"></i>${U.esc(d.name)}${c.pitLap && !c.dnf ? ' <span class="pitb">PIT</span>' : ''}</td>
      <td class="r">${c.dnf ? `<span class="bad small">${c.dnf}</span>` : i === 0 ? 'Líder' : lapped || U.gap(gapL)}</td><td class="r">${c.dnf || i === 0 ? '' : (c.total - prev.total).toFixed(1)}</td>
      <td>${c.dnf ? '' : h.tyre(c.tyre, c.age)}${!c.dnf && DRY.includes(c.tyre) ? `<span class="wear" style="--w:${U.clamp(c.wear, 0, 1.2) / 1.2 * 100}%"></span>` : ''}</td><td>${c.stops}</td><td class="r ${isFinite(c.best) && c.best === fastest ? 'purple' : ''}">${c.last ? U.lap(c.last) : ''}</td></tr>`;
  }).join('')}</table>`;
  const sc = R.sc ? `<span class="flag ${R.sc.type === 'SC' ? 'sc' : 'vsc'}">${R.sc.type === 'SC' ? 'SAFETY CAR' : 'VSC'}</span>` : '';
  const wet = W.wetness(R.lap + 1);
  const head = `<div class="lapc">Volta <b>${Math.min(R.lap + (R.lap ? 0 : 0), tr.laps)}</b>/${tr.laps}</div>${sc}<div class="wx">${W.weatherLine(R.lap + 1)} ${wet ? `<small>(${Math.round(wet * 100)}%)</small>` : ''}</div>`;
  const tick = R.log.filter((l) => l.lap === R.lap && l.lap > 0).slice(0, 3).map((l) => `<p class="${l.cls}">${l.txt}</p>`).join('');
  const side = `${R.advice.length ? `<div class="advice"><h4>Estrategista</h4>${R.advice.map((a) => `<p>${a}</p>`).join('')}</div>` : ''}<div class="log"><h4>Direção de prova</h4>${R.log.slice(0, 40).map((l) => `<p class="${l.cls}"><small>V${l.lap}</small> ${l.txt}</p>`).join('')}</div>`;
  return { tower, head, tick, side, leader: leader ? leader.id : null };
};

W_UI.ctrls = function () {
  const R = S.wk.race;
  const alive = R.order.map((id) => R.cars.find((c) => c.id === id));
  return alive.filter((c) => c.me).map((c) => {
    const d = G.driver(c.id); const pos = alive.indexOf(c) + 1;
    const avail = W.availSets(c.seat);
    const next = c.plan[0];
    const canSwap = !c.dnf && pos > 1 && alive[pos - 2].me && !alive[pos - 2].dnf;
    return `<div class="ctrl ${c.dnf ? 'out' : ''}"><div class="ch"><b>${U.esc(d.name)}</b> ${h.tyre(c.tyre, c.age)} ${c.dnf ? `<span>${c.dnf}</span>` : ''} ${h.btn('follow', W_UI.cam === c.id ? 'seguindo' : 'seguir no mapa', 'ghost sm', { id: c.id })}</div>
      ${c.dnf ? '' : `<div class="seg">${[['cons', 'Poupar'], ['norm', 'Normal'], ['push', 'Atacar']].map(([k, n]) => `<button class="${c.mode === k ? 'on' : ''}" data-act="mode" data-id="${c.id}" data-v="${k}">${n}</button>`).join('')}</div>
      <div class="boxrow"><span>Box:</span>${['S', 'M', 'H', 'I', 'W'].map((k) => `<button class="tb ${c.box === k ? 'on' : ''}" style="--c:${COMP[k].color}" data-act="box" data-id="${c.id}" data-v="${k}" title="${COMP[k].name}${DRY.includes(k) ? ` (${avail[k] || 0} jogos bons)` : ''}">${COMP[k].short}</button>`).join('')}${c.box ? h.btn('box', 'cancelar', 'ghost sm', { id: c.id, v: '' }) : ''}</div>
      <label class="chk"><input type="checkbox" data-chg="auto" data-id="${c.id}" ${c.auto ? 'checked' : ''}> Estrategista executa o plano${next ? ` (próxima: volta ${next.lap}, ${COMP[next.c].name.toLowerCase()})` : ' (sem paradas restantes)'}</label>
      ${next ? `<div class="row small">Ajustar parada: ${h.btn('planShift', '−1', 'ghost sm', { id: c.id, v: -1 })}${h.btn('planShift', '+1', 'ghost sm', { id: c.id, v: 1 })}${h.btn('planComp', 'trocar composto', 'ghost sm', { id: c.id })}${h.btn('planDrop', 'cancelar parada', 'ghost sm', { id: c.id })}</div>` : ''}
      ${canSwap ? h.btn('swap', 'Ordem de equipe: companheiro abre passagem', 'sm', { id: c.id }) : ''}`}</div>`;
  }).join('');
};

W_UI.refresh = function () {
  W_UI.snap = W_UI.parts();
  const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  if (!document.getElementById('racemap')) { UI.render(); return; }
  set('r-head', W_UI.snap.head); set('r-tower', W_UI.snap.tower); set('r-tick', W_UI.snap.tick); set('r-side', W_UI.snap.side); set('r-ctrl', W_UI.ctrls());
};

W_UI.race = function () {
  const R = S.wk.race; const tr = W.track();
  if (!W_UI.snap) W_UI.snap = W_UI.parts();
  const sn = W_UI.snap;
  const mine = R.cars.filter((c) => c.me);
  const view = `<div class="seg cam">${[['2d', 'Mapa 2D'], ['onboard', 'Cockpit'], ['tcam', 'T-cam'], ['chase', 'Perseguição'], ['tv', 'TV']].map(([k, n]) => `<button class="${O3.mode === k ? 'on' : ''}" data-act="view3d" data-v="${k}">${n}</button>`).join('')}</div>`;
  const camBtns = `<div class="seg cam"><button class="${!W_UI.cam ? 'on' : ''}" data-act="follow" data-id="">Circuito</button><button class="${W_UI.cam === R.order[0] ? 'on' : ''}" data-act="follow" data-id="${R.order[0]}">Líder</button>${mine.map((c) => `<button class="${W_UI.cam === c.id ? 'on' : ''}" data-act="follow" data-id="${c.id}">${G.code(G.driver(c.id))}</button>`).join('')}</div>`;
  return `<div class="race${W_UI.full ? ' full' : ''}">
    <div class="rhead"><div id="r-head" class="rh">${sn.head}</div>
      <div class="seg speed" title="Velocidade da transmissão em relação ao tempo real">${W_UI.SPEEDS.map(([v, n]) => `<button class="${UI.speed === v ? 'on' : ''}" data-act="speed" data-v="${v}">${n}</button>`).join('')}<button data-act="toEnd">Fim ⏭</button></div></div>
    <div class="rgrid2">
      <div class="mapcard big"><div class="maptop">${view}${camBtns}<button class="fsbtn gfx" data-act="gfx" title="Qualidade gráfica do 3D">Gráficos: ${O3.quality === 'alta' ? 'alta' : 'leve'}</button><button class="fsbtn" data-act="fullscreen" title="${W_UI.full ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}">${W_UI.full ? '✕ Sair' : '⛶ Tela cheia'}</button></div>
        <div class="mapwrap ${O3.mode !== '2d' ? 'is3d' : ''}">${O3.mode !== '2d' ? `<div id="o3wrap" class="o3">${O3.loading ? '<p class="o3msg">Carregando 3D…</p>' : ''}</div><div id="o3hud" class="hud"></div>` : ''}${UI.trackSvg(tr.id, { cars: true, id: 'racemap', cls: 'race' + (O3.mode !== '2d' ? ' mini' : '') })}
          <div class="lights" id="lights"><span></span><span></span><span></span><span></span><span></span></div>
          <div class="tick" id="r-tick">${sn.tick}</div></div>
        <div class="lapprog"><span id="lapbar"></span></div>
        <div class="mapfoot"><span>${tr.circuit} · ${tr.km} km · ${tr.id === 'jpn' ? 'traçado em oito' : 'sentido ' + (W.ccw(tr.id) ? 'anti-horário' : 'horário')}</span><span class="muted">traçado: ${{ tumftm: 'TUM racetrack-database', telemetria: 'telemetria da F1 (TracingInsights)' }[(DATA.CIRCUITS[tr.id] || {}).src] || 'f1-circuits'}</span></div></div>
      <div class="tower" id="r-tower">${sn.tower}</div>
    </div>
    <div class="rgrid3"><div class="ctrls" id="r-ctrl">${W_UI.ctrls()}</div><div class="side" id="r-side">${sn.side}</div></div>
  </div>`;
};

W_UI.speed = (ds) => { UI.speed = +ds.v; };
W_UI.gfx = () => { O3.setQuality(O3.quality === 'alta' ? 'leve' : 'alta'); };
// tela cheia: a transmissão ocupa a janela toda (e o monitor, quando o navegador deixa)
W_UI.fullscreen = () => {
  W_UI.full = !W_UI.full; O3._w = 0;
  try {
    if (W_UI.full && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().then(() => { W_UI._fsReal = true; }).catch(() => {});
    else if (!W_UI.full && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch (e) { /* dentro de alguns iframes o navegador não deixa: fica a tela cheia da janela */ }
};
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && W_UI._fsReal) { W_UI._fsReal = false; if (W_UI.full) { W_UI.full = false; O3._w = 0; UI.render(); } } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && W_UI.full) { W_UI.full = false; O3._w = 0; UI.render(); } });
W_UI.view3d = (ds) => { O3.setMode(ds.v); W_UI.vb = null; };
W_UI.toEnd = () => { const R = S.wk.race; while (!R.finished) W.raceLap(); W_UI.postReady = true; };
W_UI.follow = (ds) => { W_UI.cam = !ds.id || W_UI.cam === ds.id ? null : ds.id; if (!Q.live) W_UI.snap = W_UI.parts(); };
W_UI.mode = (ds) => { S.wk.race.cars.find((c) => c.id === ds.id).mode = ds.v; };
W_UI.box = (ds) => { const c = S.wk.race.cars.find((x) => x.id === ds.id); c.box = ds.v || null; };
W_UI.chg.auto = (val, el) => { S.wk.race.cars.find((c) => c.id === el.dataset.id).auto = el.checked; };
W_UI.planShift = (ds) => { const c = S.wk.race.cars.find((x) => x.id === ds.id); if (c.plan[0]) c.plan[0].lap = U.clamp(c.plan[0].lap + +ds.v, S.wk.race.lap + 1, W.track().laps - 1); };
W_UI.planComp = (ds) => { const c = S.wk.race.cars.find((x) => x.id === ds.id); if (c.plan[0]) c.plan[0].c = DRY[(DRY.indexOf(c.plan[0].c) + 1) % 3]; };
W_UI.planDrop = (ds) => { const c = S.wk.race.cars.find((x) => x.id === ds.id); c.plan.shift(); };
W_UI.swap = (ds) => { const c = S.wk.race.cars.find((x) => x.id === ds.id); c.swapReq = true; };

// ---------- Pós-corrida ----------
W_UI.post = function () {
  const R = S.wk.race; const tr = W.track();
  const fastest = R.final.filter((c) => !c.dnf).reduce((a, b) => (b.best < a.best ? b : a), R.final[0]);
  const winner = R.final[0];
  const rows = R.final.map((c, i) => {
    const d = G.driver(c.id);
    return `<tr class="${c.me ? 'me' : ''}"><td>${c.dnf || c.dsq ? '—' : i + 1}</td><td>${h.drv(d)}</td><td>${G.team(c.team).name}</td><td class="small">${c.grid}º</td><td class="r">${c.dnf ? `<span class="bad">${c.dnf}</span>` : c.dsq ? '<span class="bad">DSQ</span>' : i === 0 ? U.lap(c.total) : (c.total - winner.total > tr.base ? '+' + Math.floor((c.total - winner.total) / tr.base) + ' V' : U.gap(c.total - winner.total))}</td><td>${c.stops}</td><td class="${c === fastest ? 'purple' : ''}">${isFinite(c.best) ? U.lap(c.best) : ''}</td><td class="r"><b>${c.points || ''}</b></td></tr>`;
  }).join('');
  const post = S.wk.post || { summary: [] };
  return `<div class="grid g2">${h.card('Resultado final', `<table class="tbl"><tr><th>P</th><th>Piloto</th><th>Equipe</th><th>Grid</th><th class="r">Tempo</th><th>Par.</th><th>Melhor volta</th><th class="r">Pts</th></tr>${rows}</table>`, 'span2')}
    ${h.card('Relatório da equipe', `<p>${post.myPts ? `<b class="good">${post.myPts} pontos</b> para a equipe.` : 'Sem pontos neste fim de semana.'}</p>${post.summary.map((s) => `<p class="small">${s}</p>`).join('')}<p class="small">Construtores: ${U.ord(G.teamPos(S.myTeam))} com ${G.me().points} pontos.</p>${h.btn('closeWk', 'Voltar à sede ›', 'primary')}`)}
    ${h.card('Direção de prova', `<div class="log">${R.log.slice(0, 60).map((l) => `<p class="${l.cls}"><small>V${l.lap}</small> ${l.txt}</p>`).join('')}</div>`)}</div>`;
};
W_UI.closeWk = () => { UI.speed = 0; W_UI.clock = null; W_UI.snap = null; W_UI.postReady = false; W_UI.cam = null; W.close(); UI.tab = 'home'; UI.resetScroll = true; };
