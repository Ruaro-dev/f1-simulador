// Fim de semana: treinos livres, acerto, classificação, estratégia e corrida volta a volta
const W = {};

const COMP = {
  S: { name: 'Macio', short: 'M', life: 15, k: 1.55, color: '#ff3b3b' },
  M: { name: 'Médio', short: 'Md', life: 27, k: 1.0, color: '#ffd23b' },
  H: { name: 'Duro', short: 'D', life: 39, k: 0.72, color: '#e9e9e9' },
  I: { name: 'Intermediário', short: 'I', life: 30, k: 1.0, color: '#38d36f' },
  W: { name: 'Chuva extrema', short: 'C', life: 45, k: 1.0, color: '#3b8bff' },
};
const DRY = ['S', 'M', 'H'];

const FP_PROGRAMS = {
  setup: { name: 'Trabalho de acerto', desc: 'Varreduras de asa e altura. Maior ganho de conhecimento de acerto.', tyre: 'S', age: 5 },
  longM: { name: 'Stint longo – médio', desc: 'Mede a degradação real do médio.', tyre: 'M', age: 14 },
  longH: { name: 'Stint longo – duro', desc: 'Mede a degradação real do duro.', tyre: 'H', age: 14 },
  longS: { name: 'Stint longo – macio', desc: 'Mede a degradação real do macio.', tyre: 'S', age: 12 },
  quali: { name: 'Simulação de classificação', desc: 'Volta rápida com pouco combustível. Revela o ritmo de uma volta.', tyre: 'S', age: 3 },
  aero: { name: 'Correlação aerodinâmica', desc: 'Rakes de sensores e flow-vis: mede o ganho real das peças novas instaladas.', tyre: null },
  rookie: { name: 'Novato no carro (TL1)', desc: 'Cumpre a cota obrigatória de 2 TL1 por carro na temporada. O titular não aprende nada.', tyre: 'M', age: 8, fp1: true },
  save: { name: 'Poupar pneus', desc: 'Roda pouco com jogos usados. Guarda borracha nova para domingo.', tyre: null },
};

W.offset = (c, track) => ({ S: 0, M: track.compGap, H: track.compGap * 1.55 + (track.cold ? 0.3 : 0), I: 0, W: 0 }[c]);
W.wetPen = (c, wet) => {
  if (c === 'I') return wet < 0.35 ? (0.35 - wet) * 12 : wet > 0.7 ? (wet - 0.7) * 10 : 0;
  if (c === 'W') return 1.0 + (wet < 0.7 ? (0.7 - wet) * 8 : 0);
  return wet > 0.02 ? 16 * wet : 0;
};
W.tempF = (track) => 1 + (track.temp - 25) * 0.015;
W.life = (c, track, car, drv, wet = 0) => {
  let L = COMP[c].life / Math.pow(track.deg, 1.15) / W.tempF(track) * (1 + car.tyre / 100) * (0.87 + drv.tyre * 0.0015);
  if (c === 'I') L *= U.clamp(0.35 + wet * 2, 0.35, 1.2);
  if (c === 'W') L *= U.clamp(0.3 + wet * 1.5, 0.3, 1.2);
  return L;
};
W.wearLoss = (w, c = 'M') => COMP[c].k * w * (0.6 + 0.4 * w) + (w > 1 ? 14 * Math.pow(w - 1, 1.4) : 0);
W.bestTyreFor = (wet) => (wet < 0.15 ? 'M' : wet < 0.72 ? 'I' : 'W');

// ---------- Início ----------
W.start = function () {
  const tr = G.nextRace();
  const me = G.me();
  const weather = W.genWeather(tr);
  const commonW = U.clamp(tr.wing + U.n(0, 0.8), 1, 10), commonS = U.clamp(tr.susp + U.n(0, 0.8), 1, 10);
  const k0 = 0.12 + me.fac.sim / 420 + me.staff.race.rating / 1400;
  const drs = G.myDrivers();
  const cars = drs.map((d, i) => {
    const c = {
      driverId: d.id, seat: i,
      optW: U.clamp(commonW + U.n(0, 0.3), 1, 10), optS: U.clamp(commonS + U.n(0, 0.3), 1, 10),
      k: k0, zW: U.clamp(U.gauss(), -2, 2), zS: U.clamp(U.gauss(), -2, 2),
      wing: 5, susp: 5, degSig: { S: 0.3, M: 0.3, H: 0.3 }, degZ: { S: U.clamp(U.gauss(), -1.6, 1.6), M: U.clamp(U.gauss(), -1.6, 1.6), H: U.clamp(U.gauss(), -1.6, 1.6) },
      sets: [], progs: [null, null, null], newPU: false, gridPen: 0, qBoost: 0, evaluated: false, fpDamage: 0,
    };
    for (const k in DATA.RULES.dryAlloc) for (let j = 0; j < DATA.RULES.dryAlloc[k]; j++) c.sets.push({ c: k, age: 0 });
    c.wing = Math.round(W.est(c, 'W').m * 2) / 2; c.susp = Math.round(W.est(c, 'S').m * 2) / 2;
    return c;
  });
  // rivais: punições de motor e qualidade de acerto
  const ai = {};
  for (const t of S.teams) {
    if (t.id === S.myTeam) continue;
    for (const d of G.teamDrivers(t.id)) {
      ai[d.id] = { setupPen: U.r(0, 0.22) * (1.25 - t.staff.race.rating / 110), gridPen: (S.raceIdx > 13 && U.chance(0.045)) ? 10 : 0 };
    }
  }
  S.wk = { trackIdx: S.raceIdx, phase: 'prep', fp: 0, weather, cars, ai, fpLog: [], qualiSeg: 0, quali: null, grid: null, race: null, post: null, parcFerme: false, qChoice: [[1, 2, 2], [1, 2, 2]] };
  G.save();
};

W.track = () => S.calendar[S.wk.trackIdx];
// sentido de corrida a partir do traçado (coordenadas de tela, y para baixo)
W.ccw = function (tid) {
  const nums = DATA.CIRCUITS[tid].d.match(/-?[\d.]+/g).map(Number);
  const pts = []; for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  let a = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
  return a < 0;
};

W.genWeather = function (tr) {
  const fc = [];
  const sessions = ['TL1', 'TL2', 'TL3', 'Classif.', 'Corrida'];
  const wet = [];
  for (let i = 0; i < 5; i++) {
    const p = U.clamp(tr.rain * U.r(0.3, 2.0), 0, 0.9);
    fc.push(Math.round(p * 10) / 10);
    wet.push(U.chance(p) ? U.r(0.25, 0.8) : 0);
  }
  let race = null;
  if (wet[4] > 0) {
    const fromStart = U.chance(0.35);
    const s = fromStart ? 0 : U.ri(5, tr.laps - 12);
    race = { start: s, end: Math.min(tr.laps + 5, s + U.ri(6, 30)), peak: wet[4] };
  }
  return { sessions, fc, wet, race, temp: tr.temp + U.ri(-4, 4) };
};

W.est = function (c, which) {
  const sd = 3.2 * (1 - c.k);
  const opt = which === 'W' ? c.optW : c.optS;
  const z = which === 'W' ? c.zW : c.zS;
  return { m: U.clamp(opt + z * sd, 1, 10), sd };
};

W.setupPen = function (c, car, track) {
  const dw = c.wing - c.optW, ds = c.susp - c.optS;
  return (0.032 * dw * dw + 0.026 * ds * ds * (0.6 + track.bumpy)) * (1.5 - car.window);
};

W.degFactor = (c, comp) => U.clamp(1 + c.degZ[comp] * c.degSig[comp] * 0.7, 0.6, 1.5);

// ---------- Preparação ----------
W.fitPart = function (seat, type, specId) {
  const sp = G.spec(type, specId); if (!sp) return;
  const other = S.my.fitted[1 - seat][type];
  const need = 1 + (other === specId ? 1 : 0);
  if (!sp.base && sp.stock < need) return 'Sem estoque suficiente dessa peça para os dois carros.';
  S.my.fitted[seat][type] = specId;
};

W.validateFit = function () {
  const msgs = [];
  for (const type of PART_TYPES) {
    for (let seat = 0; seat < 2; seat++) {
      const id = S.my.fitted[seat][type]; const sp = G.spec(type, id);
      if (!sp) { S.my.fitted[seat][type] = S.my.parts[type][0].id; continue; }
      const users = (S.my.fitted[0][type] === id ? 1 : 0) + (S.my.fitted[1][type] === id ? 1 : 0);
      if (!sp.base && sp.stock < users) {
        // retorna o carro 2 para a melhor peça disponível
        const alt = S.my.parts[type].slice().reverse().find((p) => p.base || p.stock - ((S.my.fitted[1 - seat][type] === p.id) ? 1 : 0) > 0);
        S.my.fitted[seat][type] = alt.id; msgs.push(`${DATA.PARTS[type].name}: carro ${seat + 1} voltou para ${alt.name} (sem peça suficiente).`);
      }
    }
  }
  return msgs;
};

W.newPU = function (seat) {
  const m = S.my; const c = S.wk.cars[seat];
  if (c.newPU) return;
  m.pus[seat].push({ n: m.pus[seat].length + 1, km: 0 });
  m.puFit[seat] = m.pus[seat].length - 1;
  c.newPU = true;
  if (m.pus[seat].length > DATA.RULES.puPerSeason) c.gridPen += 10;
};
W.fitPU = function (seat, idx) { S.my.puFit[seat] = idx; };

// ---------- Treinos ----------
W.runFP = function () {
  const wk = S.wk; const tr = W.track(); const me = G.me();
  const fi = wk.fp; const wet = wk.weather.wet[fi];
  const lines = [];
  const rows = [];
  wk.cars.forEach((c, seat) => {
    const d = G.driver(c.driverId);
    const prog = c.progs[fi] || 'setup';
    const P = FP_PROGRAMS[prog];
    const car = G.myCar(seat, true);
    const learn = wet > 0 ? 0.35 : 1;
    // pneus
    if (P.tyre && wet === 0) {
      let set = c.sets.find((s) => s.c === P.tyre && s.age === 0) || c.sets.find((s) => s.c === P.tyre);
      if (set) set.age = Math.max(set.age, P.age);
    }
    // UP nos treinos
    const units = S.my.pus[seat];
    let unitIdx = S.my.puFit[seat];
    if (S.my.oldPuFP && units.length > 1) { unitIdx = units.reduce((bi, u, i) => (i !== S.my.puFit[seat] && u.km > units[bi].km ? i : bi), units.findIndex((_, i) => i !== S.my.puFit[seat])); }
    units[unitIdx].km += tr.km * (prog === 'save' ? 12 : 26);
    const rf = 0.6 + me.staff.race.rating / 250, ff = 0.7 + d.fb / 330;
    let note = '';
    if (prog === 'setup') { c.k += (1 - c.k) * 0.36 * rf * ff * learn; note = 'Janela de acerto mais clara'; }
    if (prog.startsWith('long')) {
      const comp = prog.slice(4);
      if (wet === 0) { c.degSig[comp] *= 0.32; c.k += (1 - c.k) * 0.1 * rf * learn; note = `Degradação do ${COMP[comp].name.toLowerCase()} medida`; }
      else note = 'Pista molhada: stint longo sem valor';
    }
    if (prog === 'quali') { c.k += (1 - c.k) * 0.14 * rf * learn; c.qBoost = 0.05; note = 'Piloto confiante para a volta rápida'; }
    if (prog === 'aero') {
      const found = [];
      for (const type of PART_TYPES) {
        const sp = G.spec(type, S.my.fitted[seat][type]);
        if (sp && !sp.known) {
          sp.known = true;
          const est = U.sum(AERO_KEYS, (k) => sp.delta[k]); const real = U.sum(AERO_KEYS, (k) => sp.deltaTrue[k]);
          sp.measured = real;
          found.push(`${sp.name}: estimado ${U.ms(est)}, medido <b>${U.ms(real)}</b>`);
          if (sp.nominal > 5) { const ratio = real / sp.nominal; if (ratio > 0.4 && ratio < 1.6) { S.my.corrEst = (S.my.corrEst * (S.my.corrN + 2) + ratio) / (S.my.corrN + 3); S.my.corrN++; } }
        }
      }
      note = found.length ? found.join('; ') : 'Nenhuma peça nova para medir neste carro';
      if (found.length) G.msg('Correlação em pista – ' + tr.name, found.join('<br>') + `<br><br>Fator de correlação estimado da equipe: ${S.my.corrEst.toFixed(2)} (as próximas estimativas do túnel já usam esse ajuste).`, 'info');
    }
    if (prog === 'rookie') { if (fi === 0) { S.my.rookieFP[seat]++; note = 'Cota de novato cumprida'; } else note = 'Só vale no TL1'; }
    c.k = Math.min(0.97, c.k);
    // risco
    if (U.chance(0.012 + (wet ? 0.03 : 0) + (prog === 'rookie' ? 0.02 : 0))) {
      const cost = U.r(0.3, 1.2); G.spend('repairs', cost);
      if (U.chance(0.5)) { const sp = G.spec('fw', S.my.fitted[seat].fw); if (sp && !sp.base && sp.stock > 0) sp.stock--; }
      note += ` · <span class="bad">batida! reparo ${U.money(cost)}</span>`;
      c.k -= 0.04;
    }
    lines.push({ seat, prog, note });
  });
  // tabela de tempos
  for (const t of S.teams) {
    G.teamDrivers(t.id).forEach((d, seat) => {
      const car = G.teamCar(t, seat);
      const isMe = t.id === S.myTeam;
      const c = isMe ? wk.cars[seat] : null;
      const pen = isMe ? W.setupPen(c, car, tr) : wk.ai[d.id].setupPen;
      const base = tr.base + G.carDelta(car, t.pu, tr) + G.driverDelta(d, wet) + pen + W.wetPen(wet ? 'I' : 'S', wet);
      const fuel = isMe ? ((c.progs[fi] || 'setup') === 'quali' ? 0.15 : U.r(0.6, 1.4)) : U.r(0.1, 1.6);
      const best = base + fuel + U.n(0, 0.12) + 0.4 - fi * 0.15;
      const lr = base + 1.8 + U.n(0, 0.2) + (isMe ? 0 : U.r(-0.2, 0.4));
      rows.push({ id: d.id, team: t.id, best, lr });
    });
  }
  rows.sort((a, b) => a.best - b.best);
  wk.fpLog.push({ session: wk.weather.sessions[fi], wet, rows, lines });
  wk.fp++;
  if (wk.fp >= 3) wk.phase = 'setup';
  G.save();
};

// ---------- Classificação ----------
// quantos avançam para o segmento seg (1 = Q2, 2 = Q3)
W.qKeep = (seg) => { const n = S.drivers.filter((d) => d.team).length; return seg === 1 ? n - 6 : 10; };
W.qualiLap = function (d, team, seat, seg, run, wet) {
  const tr = W.track(); const wk = S.wk; const isMe = team.id === S.myTeam;
  const car = G.teamCar(team, seat);
  const c = isMe ? wk.cars[seat] : null;
  const pen = isMe ? W.setupPen(c, car, tr) : wk.ai[d.id].setupPen;
  const puKm = isMe ? S.my.pus[seat][S.my.puFit[seat]].km : 1200;
  let t = tr.base + G.carDelta(car, team.pu, tr, puKm) + G.driverDelta(d, wet) + pen + W.wetPen(wet ? W.bestTyreFor(wet) : 'S', wet);
  t += 0.25 - seg * 0.12 - run * 0.06 - (isMe ? c.qBoost : 0.03);
  t += U.n(0, 0.06 + (100 - d.cons) * 0.005) * (wet ? 1.8 : 1);
  if (isMe && !wet) {
    const set = c.sets.find((s) => s.c === 'S' && s.age === 0);
    if (set) set.age = 3; else t += 0.3;
  }
  if (U.chance(0.035 + wet * 0.08 + (100 - d.cons) * 0.001)) return { t: Infinity, note: 'volta deletada / erro' };
  return { t, note: '' };
};

W.runQualiSeg = function () {
  const wk = S.wk; const seg = wk.qualiSeg;
  const wet = wk.weather.wet[3];
  let field;
  if (seg === 0) field = S.drivers.filter((d) => d.team).map((d) => d.id);
  else field = wk.quali[seg - 1].slice(0, W.qKeep(seg)).map((r) => r.id);
  const res = [];
  for (const id of field) {
    const d = G.driver(id); const team = G.team(d.team); const seat = d.seat;
    let runs;
    if (team.id === S.myTeam) runs = wk.qChoice[seat][seg];
    else runs = seg === 0 ? (team.prevPos <= 4 ? 1 : 2) : 2;
    let best = { t: Infinity, note: '' }; const laps = [];
    for (let r = 0; r < runs; r++) { const l = W.qualiLap(d, team, seat, seg, r + (runs === 1 ? 1 : 0), wet); laps.push(l.t); if (l.t < best.t) best = l; }
    res.push({ id, team: team.id, t: best.t, note: best.t === Infinity ? best.note : '', laps });
  }
  res.sort((a, b) => a.t - b.t);
  if (!wk.quali) wk.quali = [];
  wk.quali[seg] = res;
  wk.qualiSeg++;
  if (wk.qualiSeg >= 3) W.buildGrid();
  G.save();
};

W.buildGrid = function () {
  const wk = S.wk; const q = wk.quali;
  const order = [...q[2].map((r) => r.id), ...q[1].slice(W.qKeep(2)).map((r) => r.id), ...q[0].slice(W.qKeep(1)).map((r) => r.id)];
  const pens = {};
  for (const id of order) {
    const d = G.driver(id);
    pens[id] = d.team === S.myTeam ? wk.cars[d.seat].gridPen : wk.ai[id].gridPen;
  }
  const keyed = order.map((id, i) => ({ id, k: i + 1 + pens[id] + (pens[id] ? 0.5 : 0) }));
  keyed.sort((a, b) => a.k - b.k);
  wk.grid = keyed.map((x) => x.id);
  wk.gridPens = pens;
  wk.phase = 'strategy'; wk.parcFerme = true;
  wk.qualiPos = order;
};

// ---------- Estratégia ----------
W.ctxFor = function (d, team, seat, estimate) {
  const tr = W.track(); const car = G.teamCar(team, seat);
  const c = team.id === S.myTeam ? S.wk.cars[seat] : null;
  const life = {};
  for (const k of DRY) life[k] = W.life(k, tr, car, d) * (estimate && c ? W.degFactor(c, k) : 1);
  return { tr, life };
};

W.stintCost = function (comp, laps, wear0, ctx) {
  let t = 0, w = wear0;
  const inc = 1 / ctx.life[comp];
  for (let i = 0; i < laps; i++) { w += inc; t += W.offset(comp, ctx.tr) + W.wearLoss(w, comp); }
  return t;
};

W.strategyCost = function (stints, ctx, wear0 = 0) {
  let t = 0; let first = true;
  for (const s of stints) { t += W.stintCost(s.c, s.laps, first ? wear0 : 0, ctx); first = false; }
  return t + (stints.length - 1) * (ctx.tr.pit + 2.5);
};

W.bestStrategies = function (ctx, avail, startComp, wear0 = 0) {
  const L = ctx.tr.laps; const out = [];
  const ok = (seq) => {
    if (new Set(seq).size < 2) return false;
    if (startComp && seq[0] !== startComp) return false;
    if (!avail) return true;
    const need = {}; seq.forEach((c) => (need[c] = (need[c] || 0) + 1));
    return Object.keys(need).every((c) => (avail[c] || 0) >= need[c]);
  };
  for (const a of DRY) for (const b of DRY) {
    if (!ok([a, b])) continue;
    let best = null;
    for (let s = 6; s <= L - 6; s++) { const st = [{ c: a, laps: s }, { c: b, laps: L - s }]; const t = W.strategyCost(st, ctx, wear0); if (!best || t < best.t) best = { t, stints: st }; }
    out.push(best);
  }
  for (const a of DRY) for (const b of DRY) for (const c of DRY) {
    if (!ok([a, b, c])) continue;
    let best = null;
    for (let s1 = 6; s1 <= L - 12; s1 += 2) for (let s2 = s1 + 6; s2 <= L - 6; s2 += 2) {
      const st = [{ c: a, laps: s1 }, { c: b, laps: s2 - s1 }, { c: c, laps: L - s2 }];
      const t = W.strategyCost(st, ctx, wear0); if (!best || t < best.t) best = { t, stints: st };
    }
    out.push(best);
  }
  if (ctx.tr.deg >= 1.2) {
    for (const seq of [['S', 'M', 'M', 'S'], ['M', 'H', 'M', 'S'], ['S', 'S', 'M', 'S'], ['M', 'M', 'H', 'S']]) {
      if (!ok(seq)) continue;
      const q = Math.floor(L / 4); const st = seq.map((c, i) => ({ c, laps: i === 3 ? L - q * 3 : q }));
      out.push({ t: W.strategyCost(st, ctx, wear0), stints: st });
    }
  }
  out.sort((a, b) => a.t - b.t);
  const seen = new Set(); const res = [];
  for (const s of out) { const key = s.stints.map((x) => x.c).join(''); if (seen.has(key)) continue; seen.add(key); res.push(s); }
  return res;
};

W.availSets = function (seat) {
  const a = {};
  for (const s of S.wk.cars[seat].sets) if (s.age <= 6) a[s.c] = (a[s.c] || 0) + 1;
  return a;
};

W.stintsToPlan = (stints) => { const plan = []; let lap = 0; stints.forEach((s, i) => { if (i > 0) plan.push({ lap, c: s.c }); lap += s.laps; }); return { start: stints[0].c, plan }; };

// ---------- Corrida ----------
W.startRace = function (myPlans) {
  const wk = S.wk; const tr = W.track();
  const cars = [];
  wk.grid.forEach((id, i) => {
    const d = G.driver(id); const team = G.team(d.team); const seat = d.seat; const isMe = team.id === S.myTeam;
    const car = G.teamCar(team, seat);
    const puKm = isMe ? S.my.pus[seat][S.my.puFit[seat]].km : U.r(500, 3500);
    const setupPen = isMe ? W.setupPen(wk.cars[seat], car, tr) : wk.ai[id].setupPen;
    const pace = G.carDelta(car, team.pu, tr, puKm) + setupPen;
    let start, plan;
    const wet0 = W.wetness(1);
    if (isMe) { start = myPlans[seat].start; plan = myPlans[seat].plan.slice(); }
    else {
      const ctx = W.ctxFor(d, team, seat, false);
      const opts = W.bestStrategies(ctx, null);
      const pickI = Math.min(opts.length - 1, U.chance(0.6) ? 0 : U.ri(0, 2));
      const p = W.stintsToPlan(opts[pickI].stints);
      // ruído humano nas voltas de parada
      p.plan.forEach((x) => (x.lap = U.clamp(x.lap + U.ri(-3, 3), 3, tr.laps - 3)));
      start = p.start; plan = p.plan;
    }
    if (wet0 > 0.15) { start = W.bestTyreFor(wet0); }
    const startAge = isMe ? W.takeSet(seat, start, true) : (wk.qualiPos.indexOf(id) < 10 && start === 'S' ? 3 : 0);
    cars.push({
      id, team: team.id, seat, me: isMe, car, pu: team.pu, puKm, pace, grid: i + 1,
      total: i * 0.3 + (i % 2) * 0.12, /* grid a ~8 m entre posições */ last: 0, best: Infinity, tyre: start, wear: 0, age: startAge, wearInit: startAge, stops: 0, used: [start],
      mode: 'norm', plan, auto: true, box: null, dnf: null, laps: 0, pitLap: false, dirty: false, history: [], clean: [], swapReq: false,
      lifeCache: {},
    });
    const c = cars[cars.length - 1];
    c.wear = startAge / W.life(start, tr, car, d, wet0);
  });
  wk.race = { lap: 0, cars, order: cars.map((c) => c.id), sc: null, log: [], events: [], fuel0: 70, finished: false, advice: [], scCount: 0, dry: true };
  wk.phase = 'race';
  W.log(`Luzes apagadas em ${tr.name}! ${W.weatherLine(1)}`);
  G.save();
};

W.takeSet = function (seat, comp, start) {
  if (comp === 'I' || comp === 'W') return 0;
  const sets = S.wk.cars[seat].sets.filter((s) => s.c === comp && !s.used).sort((a, b) => a.age - b.age);
  if (!sets.length) return 18; // jogo muito gasto
  sets[0].used = true;
  return sets[0].age;
};

W.wetness = function (lap) {
  const r = S.wk.weather.race; if (!r) return 0;
  if (lap < r.start) return 0;
  if (lap <= r.end) return U.clamp(r.peak * Math.min(1, (lap - r.start + 1) / 3), 0, 1);
  return Math.max(0, r.peak - (lap - r.end) * 0.065);
};
W.weatherLine = (lap) => { const w = W.wetness(lap); return w === 0 ? 'Pista seca.' : w < 0.35 ? 'Garoa, pista úmida.' : w < 0.72 ? 'Chuva moderada.' : 'Chuva forte!'; };

W.log = function (txt, cls = '') { S.wk.race.log.unshift({ lap: S.wk.race ? S.wk.race.lap : 0, txt, cls }); if (S.wk.race.log.length > 200) S.wk.race.log.length = 200; };

W.carName = (c) => { const d = G.driver(c.id); return `<span style="color:${G.team(c.team).color}">${d.name.split(' ').slice(-1)[0]}</span>`; };

W.raceLap = function () {
  const R = S.wk.race; const tr = W.track(); if (R.finished) return;
  R.lap++; const lap = R.lap; const wet = W.wetness(lap);
  if (wet > 0.1) R.dry = false;
  const sc = W.track().base / 90;
  const fuelKg = R.fuel0 * (1 - (lap - 1) / tr.laps);
  const running = R.order.map((id) => R.cars.find((c) => c.id === id)).filter((c) => !c.dnf);
  const scType = R.sc ? R.sc.type : null;
  const newDnf = [];
  // tempos brutos
  running.forEach((c, pos) => {
    const d = G.driver(c.id);
    const team = G.team(c.team);
    // decisão de pit
    const want = W.pitDecision(c, d, lap, wet, scType);
    const life = W.life(c.tyre, tr, c.car, d, wet);
    const modeF = { cons: [0.35, 0.72, 0.6], norm: [0, 1, 1], push: [-0.28, 1.35, 1.6] }[c.mode];
    const dirtyF = c.dirty ? 1.12 : 1;
    c.wear += modeF[1] * dirtyF / life * (c.tyre === 'S' && tr.cold ? 1.1 : 1);
    c.age++;
    let t = tr.base + c.pace + G.driverDelta(d, wet) + fuelKg * 0.03 * sc + W.offset(c.tyre, tr) + W.wearLoss(c.wear, c.tyre) + W.wetPen(c.tyre, wet) * (1.25 - d.wet / 400) + modeF[0];
    t += U.n(0, 0.1 + (100 - d.cons) * 0.006) * (wet ? 1.6 : 1);
    if (c.dirty) t += 0.13;
    if (lap === 1) t += 1.6 + U.n(0, 0.35) * (1.4 - d.craft / 110) + c.grid * 0.03;
    c.pitAdd = 0;
    if (want) {
      const pitLoss = tr.pit * (scType === 'SC' ? 0.5 : scType === 'VSC' ? 0.62 : 1);
      const crew = team.staff.pit.rating;
      let stat = U.n(2.25 + (100 - crew) * 0.012, 0.18);
      let note = '';
      if (U.chance(0.035 * (120 - crew) / 60)) { const ex = U.r(2.5, 9); stat += ex; note = ` (parada lenta, +${ex.toFixed(1)}s)`; }
      c.pitAdd = pitLoss + Math.max(1.8, stat);
      t += c.pitAdd;
      const nt = want;
      c.stops++; c.tyre = nt; if (!c.used.includes(nt)) c.used.push(nt);
      const age0 = c.me ? W.takeSet(c.seat, nt) : 0;
      c.age = age0; c.wear = age0 / W.life(nt, tr, c.car, d, wet);
      c.box = null; c.pitLap = true;
      if (c.me || pos < 6) W.log(`${W.carName(c)} para nos boxes: ${COMP[nt].name}${note} — ${Math.max(1.8, stat).toFixed(1)}s parado`, c.me ? 'me' : '');
      // a parada feita conta como a próxima do plano (mesmo antecipada pelo box manual)
      if (c.plan.length && c.plan[0].lap <= lap + 12) c.plan.shift();
    } else c.pitLap = false;
    // incidentes
    const modeErr = { cons: 0.6, norm: 1, push: 1.6 }[c.mode];
    const pCrash = (0.00028 + (100 - d.cons) * 0.00002) * modeErr * (1 + wet * 5 + (W.wetPen(c.tyre, wet) > 3 ? 6 : 0)) * (lap === 1 ? 7 : 1);
    const pu = S.pu[c.pu];
    const need = G.coolNeed(tr);
    const kmF = 1 + Math.pow((c.puKm + lap * tr.km) / 4600, 3);
    const pFail = (pu.rel * kmF * modeF[2] * (c.car.cooling < need ? 1 + (need - c.car.cooling) * 6 : 1) + 0.00012) * (scType ? 0.5 : 1);
    if (!scType && U.chance(pCrash)) {
      if (U.chance(0.7)) { c.dnf = 'Acidente'; newDnf.push({ c, kind: 'crash' }); }
      else { const lost = U.r(5, 14); t += lost; c.wear += 0.1; W.log(`${W.carName(c)} roda e perde ${lost.toFixed(0)}s`, c.me ? 'me' : ''); }
    } else if (U.chance(pFail)) {
      c.dnf = U.pick(['Unidade de potência', 'Sistema elétrico (ERS)', 'Câmbio', 'Hidráulica', 'Superaquecimento', 'Freios']); newDnf.push({ c, kind: 'mech' });
    }
    if (scType === 'SC') t = Math.max(t, tr.base * 1.38 + c.pitAdd);
    else if (scType === 'VSC') t = Math.max(t, tr.base * 1.3 + c.pitAdd);
    c.raw = t;
    c.newTotal = c.total + t;
  });
  // resolução de posições
  let alive = running.filter((c) => !c.dnf);
  if (scType === 'SC') {
    let prev = null;
    alive.forEach((c) => {
      if (prev) {
        const gap = c.total - prev.total;
        c.newTotal = c.total + tr.base * 1.38 + c.pitAdd - Math.max(0, gap - 0.9) * 0.55;
        c.newTotal = Math.max(c.newTotal, prev.newTotal + 0.6);
      }
      prev = c;
    });
    alive.sort((a, b) => a.newTotal - b.newTotal);
  } else if (scType === 'VSC') {
    alive.sort((a, b) => a.newTotal - b.newTotal);
  } else {
    alive = W.resolveOvertakes(alive, tr, lap);
  }
  // aplicar
  const leaderNew = alive.length ? alive[0].newTotal : 0;
  alive.forEach((c, i) => {
    c.prevTotal = c.total; c.last = c.newTotal - c.total; c.total = c.newTotal; c.laps = lap;
    // histórico curto das voltas, para a transmissão mostrar cada carro na volta certa
    c.hist = (c.hist || []).slice(-2); c.hist.push({ p: c.prevTotal, t: c.total, l: c.last, pit: !!c.pitLap, pa: c.pitAdd || 0 });
    if (!c.pitLap && !scType && lap > 1 && c.last < c.best) c.best = c.last;
    if (!c.pitLap && !scType && lap > 1 && !c.dirty) c.clean.push(c.last);
    c.history.push(i + 1);
    c.dirty = i > 0 && (c.total - alive[i - 1].total) < 1.0 && !scType;
  });
  // ordem de pilotos (trocar posições)
  for (const c of alive) if (c.me && c.swapReq) {
    c.swapReq = false;
    const i = alive.indexOf(c); const ahead = alive[i - 1];
    if (ahead && ahead.me) {
      const tmp = ahead.total; ahead.total = c.total + 0.3; c.total = tmp; alive[i - 1] = c; alive[i] = ahead;
      const dc = G.driver(ahead.id); dc.morale = Math.max(0, dc.morale - 9); dc.teamOrders = (dc.teamOrders || 0) + 1;
      W.log(`Ordem de equipe: ${W.carName(ahead)} abre passagem para ${W.carName(c)}`, 'me');
    }
  }
  // abandonos e safety car
  for (const x of newDnf) {
    x.c.laps = lap - 1; x.c.stopFrac = U.r(0.05, 0.95);
    W.log(`<b>Abandono:</b> ${W.carName(x.c)} — ${x.c.dnf}`, x.c.me ? 'me bad' : 'bad');
    if (!R.sc) {
      const p = x.kind === 'crash' ? 0.7 : 0.35;
      if (U.chance(p * (0.5 + tr.sc))) {
        const isSC = x.kind === 'crash' ? U.chance(0.68) : U.chance(0.25);
        R.sc = { type: isSC ? 'SC' : 'VSC', left: isSC ? U.ri(3, 5) : U.ri(2, 3) };
        R.scCount++;
        W.log(isSC ? '🟨 <b>SAFETY CAR</b> na pista' : '🟨 <b>Safety car virtual</b> acionado', 'warn');
      }
    }
  }
  if (scType) {
    R.sc.left--;
    if (R.sc.left <= 0) { W.log(scType === 'SC' ? 'Safety car recolhe — relargada!' : 'VSC encerrado — bandeira verde', 'warn'); R.sc = null; }
  }
  // SC aleatório (detritos)
  if (!R.sc && !scType && lap > 2 && lap < tr.laps - 3 && U.chance(tr.sc * 0.004)) { R.sc = { type: 'VSC', left: 2 }; W.log('🟨 Safety car virtual: detritos na pista', 'warn'); }
  const dnfs = R.cars.filter((c) => c.dnf).sort((a, b) => b.laps - a.laps);
  R.order = [...alive.map((c) => c.id), ...dnfs.map((c) => c.id)];
  // mudança de clima
  const wPrev = W.wetness(lap - 1), wNow = W.wetness(lap + 1);
  if (wPrev === 0 && wNow > 0) W.log('🌧️ Começa a chover!', 'warn');
  if (wPrev > 0.15 && wNow <= 0.15) W.log('☀️ A pista está secando: slicks já são uma opção', 'warn');
  W.advice();
  if (lap >= tr.laps) W.finishRace();
};

W.resolveOvertakes = function (arr, tr, lap) {
  const order = arr.slice();
  for (let i = 1; i < order.length; i++) {
    let j = i; let passes = 0;
    while (j > 0 && passes < 2) {
      const car = order[j], ahead = order[j - 1];
      if (car.newTotal >= ahead.newTotal + 0.5) break; // ar sujo: quem está preso fica ~0,5-1 s atrás
      if (ahead.pitLap && !car.pitLap) { // passa no pit
        [order[j - 1], order[j]] = [car, ahead]; if (ahead.newTotal < car.newTotal + 0.1) ahead.newTotal = car.newTotal + 0.1; j--; continue;
      }
      if (car.pitLap) { car.newTotal = Math.max(car.newTotal, ahead.newTotal + 0.2); break; }
      const adv = ahead.newTotal - car.newTotal + 0.25;
      const dc = G.driver(car.id), da = G.driver(ahead.id);
      const gapPrev = car.total - ahead.total;
      let p = tr.ov * (0.22 + Math.max(0, adv) * 0.9) + (dc.craft - da.craft) * 0.006 + (gapPrev < 1 ? 0.1 : 0);
      if (ahead.mode === 'push') p -= 0.06;
      if (lap === 1) p += 0.15;
      if (adv <= 0) p *= 0.25;
      p = U.clamp(p, 0.01, 0.92);
      if (U.chance(p)) {
        [order[j - 1], order[j]] = [car, ahead];
        if (ahead.newTotal < car.newTotal + 0.15) ahead.newTotal = car.newTotal + U.r(0.15, 0.45);
        if (car.me || ahead.me || j <= 3) W.log(`${W.carName(car)} ultrapassa ${W.carName(ahead)} pela ${U.ord(j)} posição`, car.me || ahead.me ? 'me' : '');
        if (U.chance(0.012)) { // toque
          const victim = U.chance(0.5) ? car : ahead;
          if (U.chance(0.25)) { victim.dnf = 'Colisão'; victim.laps = lap - 1; victim.stopFrac = U.r(0.05, 0.95); W.log(`Toque! ${W.carName(victim)} abandona`, 'bad'); }
          else { victim.newTotal += U.r(3, 8); victim.box = victim.box || victim.tyre; W.log(`Toque entre ${W.carName(car)} e ${W.carName(ahead)}: asa dianteira danificada`, victim.me ? 'me bad' : 'bad'); victim.damage = true; }
        }
        j--; passes++;
      } else {
        car.newTotal = ahead.newTotal + U.r(0.5, 1.05);
        break;
      }
    }
  }
  const alive = order.filter((c) => !c.dnf);
  for (let i = 1; i < alive.length; i++) if (alive[i].newTotal < alive[i - 1].newTotal) alive[i].newTotal = alive[i - 1].newTotal + 0.35;
  return alive;
};

W.pitDecision = function (c, d, lap, wet, scType) {
  const tr = W.track(); const remaining = tr.laps - lap;
  if (lap >= tr.laps) return null;
  if (c.box) return c.box;
  if (c.damage) { c.damage = false; return c.tyre === 'I' || c.tyre === 'W' ? c.tyre : (W.bestTyreFor(wet) === 'M' ? c.tyre : W.bestTyreFor(wet)); }
  const team = G.team(c.team);
  const isSlick = DRY.includes(c.tyre);
  // clima
  const ideal = W.bestTyreFor(wet);
  const curPen = W.wetPen(c.tyre, wet); const idealPen = W.wetPen(ideal === 'M' ? 'M' : ideal, wet);
  if (curPen - idealPen > 2.2 && remaining > 2) {
    const react = c.me && !c.auto ? 0 : 0.35 + team.staff.strat.rating / 220;
    if (c.me && !c.auto) return null;
    if (U.chance(react)) return ideal === 'M' ? W.slickChoice(c, remaining) : ideal;
  }
  if (!isSlick) return null;
  if (c.me && !c.auto) return null;
  // plano
  const next = c.plan[0];
  if (next && lap >= next.lap) return next.c;
  // safety car: parada barata
  if (scType && remaining > 8) {
    const life = W.life(c.tyre, tr, c.car, d, wet);
    if (c.age > life * 0.45 && (!c.me || c.auto) && U.chance(c.me ? 0.9 : 0.75)) {
      const comp = next ? next.c : W.slickChoice(c, remaining);
      if (next) c.plan.shift();
      return comp;
    }
  }
  // pneu acabou
  if (c.wear > 1.12 && remaining > 3) { const comp = next ? next.c : W.slickChoice(c, remaining); if (next) c.plan.shift(); return comp; }
  // regra dos dois compostos
  if (!next && R_need2(c) && remaining <= 4 && W.wetness(lap) === 0 && S.wk.race.dry) return W.slickChoice(c, remaining, true);
  return null;
};
function R_need2(c) { return c.used.length < 2 && c.used.every((x) => DRY.includes(x)); }

W.slickChoice = function (c, remaining, forceNew) {
  const opts = remaining > 30 ? ['H', 'M'] : remaining > 16 ? ['M', 'H', 'S'] : ['S', 'M'];
  for (const o of opts) {
    if (forceNew && c.used.includes(o) && c.used.length < 2) continue;
    if (!c.me) return o;
    if (S.wk.cars[c.seat].sets.some((s) => s.c === o && !s.used)) return o;
  }
  return opts[0];
};

W.advice = function () {
  const R = S.wk.race; const tr = W.track(); const lap = R.lap;
  const strat = G.me().staff.strat.rating;
  const out = [];
  const alive = R.order.map((id) => R.cars.find((c) => c.id === id)).filter((c) => !c.dnf);
  for (const c of alive.filter((x) => x.me)) {
    const d = G.driver(c.id); const name = d.name.split(' ').slice(-1)[0];
    const pos = alive.indexOf(c);
    const life = W.life(c.tyre, tr, c.car, d, W.wetness(lap)) * (DRY.includes(c.tyre) ? W.degFactor(S.wk.cars[c.seat], c.tyre) : 1);
    const lapsLeftTyre = Math.max(0, Math.round((1 - c.wear) * life));
    if (DRY.includes(c.tyre) && lapsLeftTyre <= 4 && tr.laps - lap > lapsLeftTyre) out.push(`${name}: ${COMP[c.tyre].name.toLowerCase()} a ~${lapsLeftTyre} volta(s) do cliff.`);
    if (R.sc && tr.laps - lap > 8) out.push(`${name}: com ${R.sc.type}, a parada custa ~${(tr.pit * (R.sc.type === 'SC' ? 0.5 : 0.62)).toFixed(0)}s em vez de ${tr.pit.toFixed(0)}s.`);
    const ahead = alive[pos - 1];
    if (ahead && !R.sc && DRY.includes(c.tyre) && c.wear > 0.45 && tr.laps - lap > 10) {
      const gap = c.total - ahead.total;
      const freshGain = (W.wearLoss(c.wear, c.tyre) - W.wearLoss(0.05, c.tyre)) * 2 - 0.5;
      if (gap < 2.5 && freshGain > gap * 0.8 && ahead.age > 6) out.push(`${name}: undercut sobre ${G.driver(ahead.id).name.split(' ').slice(-1)[0]} viável (gap ${gap.toFixed(1)}s, ganho estimado ${freshGain.toFixed(1)}s em 2 voltas).`);
    }
    const wNext = W.wetness(lap + 2); const ideal = W.bestTyreFor(wNext);
    if ((ideal === 'M') !== DRY.includes(c.tyre) && strat > 70) out.push(`${name}: radar indica ${ideal === 'M' ? 'pista secando — slicks em breve' : 'chuva — intermediários em breve'}.`);
    if (R_need2(c) && R.dry && tr.laps - lap < 15 && !c.plan.length) out.push(`${name}: ainda falta usar um segundo composto (obrigatório).`);
  }
  R.advice = out;
};

W.finishRace = function () {
  const R = S.wk.race; R.finished = true;
  const tr = W.track();
  const alive = R.order.map((id) => R.cars.find((c) => c.id === id));
  // regra de dois compostos em corrida seca
  for (const c of alive) {
    if (!c.dnf && R.dry && R_need2(c)) { c.dsq = true; W.log(`${W.carName(c)} desclassificado: não usou dois compostos`, 'bad'); }
  }
  const classified = alive.filter((c) => !c.dnf && !c.dsq);
  const others = alive.filter((c) => c.dnf || c.dsq);
  R.final = [...classified, ...others];
  W.log(`🏁 Bandeira quadriculada! Vitória de ${W.carName(classified[0])}`, 'warn');
  W.postRace();
};

// ---------- Pós-corrida ----------
W.postRace = function () {
  const wk = S.wk; const R = wk.race; const tr = W.track(); const me = G.me(); const m = S.my;
  const pts = DATA.RULES.points;
  const leader = R.final[0];
  const summary = [];
  R.final.forEach((c, i) => {
    const d = G.driver(c.id); const t = G.team(c.team);
    d.stats.starts++; d.career.starts++;
    const p = !c.dnf && !c.dsq && i < 10 ? pts[i] : 0;
    d.stats.points += p; t.points += p;
    if (!c.dnf && !c.dsq) { if (i === 0) { d.stats.wins++; d.career.wins++; } if (i < 3) { d.stats.podiums++; d.career.podiums++; } d.stats.best = Math.min(d.stats.best, i + 1); }
    else d.stats.dnf++;
    c.pos = i + 1; c.points = p;
  });
  // equipe do jogador
  const mine = R.final.filter((c) => c.me);
  let finishes = 0;
  for (const c of mine) {
    const d = G.driver(c.id);
    m.pus[c.seat][m.puFit[c.seat]].km += tr.km * (tr.laps + 12);
    if (!c.dnf && !c.dsq) finishes++;
    if (c.dnf === 'Acidente' || c.dnf === 'Colisão') {
      let cost = U.r(0.6, 2.2);
      for (const type of PART_TYPES) {
        const sp = G.spec(type, m.fitted[c.seat][type]);
        if (U.chance(DATA.PARTS[type].crashLoss)) { cost += sp.unitCost; if (!sp.base && sp.stock > 0) sp.stock--; }
      }
      G.spend('repairs', cost);
      summary.push(`Danos no carro de ${d.name}: ${U.money(cost)} em reparos (entra no teto).`);
    }
    if (c.points > 0) d.morale = Math.min(100, d.morale + 3 + (c.pos <= 3 ? 5 : 0));
    if (c.dnf && c.dnf !== 'Acidente' && c.dnf !== 'Colisão') d.morale = Math.max(0, d.morale - 4);
  }
  if (mine.length === 2) {
    const [a, b] = mine; const da = G.driver(a.id), db = G.driver(b.id);
    if (a.pos < b.pos) { da.morale = Math.min(100, da.morale + 2); db.morale = Math.max(0, db.morale - 2); da.stats.beatsTeammate++; }
    else { db.morale = Math.min(100, db.morale + 2); da.morale = Math.max(0, da.morale - 2); db.stats.beatsTeammate++; }
    // peças desiguais
    let diff = 0;
    for (const type of ['fw', 'floor']) { const s0 = G.spec(type, m.fitted[0][type]), s1 = G.spec(type, m.fitted[1][type]); diff += (s0.ver || 1) - (s1.ver || 1); }
    if (diff > 0) { db.morale = Math.max(0, db.morale - 4); summary.push(`${db.name} reclamou de correr com peças mais antigas que o companheiro.`); }
    if (diff < 0) { da.morale = Math.max(0, da.morale - 4); summary.push(`${da.name} reclamou de correr com peças mais antigas que o companheiro.`); }
  }
  m.finishes = (m.finishes || 0) + finishes;
  const myPts = U.sum(mine, (c) => c.points);
  m.homePoints = m.homePoints || {}; m.homePoints[tr.id] = (m.homePoints[tr.id] || 0) + myPts;
  G.spend('ops', 1.6);
  // pistas sem avaliação: sensação do piloto
  for (let seat = 0; seat < 2; seat++) for (const type of PART_TYPES) {
    const sp = G.spec(type, m.fitted[seat][type]);
    if (sp && !sp.known && !sp.feel) {
      const d = G.driver(wk.cars[seat].driverId);
      const real = U.sum(AERO_KEYS, (k) => sp.deltaTrue[k]); const est = U.sum(AERO_KEYS, (k) => sp.delta[k]);
      if (U.chance(d.fb / 130)) { sp.feel = real > est * 0.7 ? 'positiva' : real > 0 ? 'neutra' : 'negativa'; summary.push(`${d.name} sobre ${sp.name}: sensação <b>${sp.feel}</b> (sem dado de correlação).`); }
    }
  }
  // confiança da diretoria
  const pos = G.teamPos(me.id);
  const dc = pos <= me.expect ? 1 : -0.45 * Math.min(3, pos - me.expect) * G.diff().confLoss;
  m.confidence = U.clamp(m.confidence + dc + (myPts > 0 ? 0.5 : 0), 0, 100);
  G.checkFired();
  // análise de desempenho (dados de GPS)
  const paces = [];
  for (const t of S.teams) {
    const cs = R.cars.filter((c) => c.team === t.id && c.clean.length > 5);
    if (!cs.length) continue;
    const all = cs.flatMap((c) => c.clean).sort((a, b) => a - b);
    paces.push({ team: t.id, v: all[Math.floor(all.length * 0.3)] });
  }
  paces.sort((a, b) => a.v - b.v);
  const est = {};
  for (const t of S.teams) {
    const car = G.teamCar(t, 0); est[t.id] = {};
    for (const k of AERO_KEYS) est[t.id][k] = t.id === me.id ? G.myCar(0, false)[k] : car[k] + U.n(0, 55);
    est[t.id].power = S.pu[t.pu].power + U.n(0, 15);
  }
  m.analysis = { track: tr.name, pace: paces.map((p) => ({ team: p.team, gap: p.v - paces[0].v })), est };
  // log
  const res = mine.map((c) => `${G.driver(c.id).name}: ${c.dnf ? 'abandono (' + c.dnf + ')' : c.dsq ? 'desclassificado' : U.ord(c.pos)}${c.points ? ' · ' + c.points + ' pts' : ''}`);
  m.seasonLog.push({ round: S.raceIdx + 1, track: tr.name, res: mine.map((c) => ({ id: c.id, pos: c.dnf || c.dsq ? null : c.pos, pts: c.points })), winner: leader.id });
  G.msg(`GP · ${tr.name}: ${res.join(' | ')}`, `Vencedor: ${G.driver(leader.id).name} (${G.team(leader.team).name}).<br>${summary.join('<br>')}`, myPts > 0 ? 'good' : 'info');
  wk.post = { summary, myPts };
  G.save();
};

W.close = function () {
  // devolve conjuntos e limpa o fim de semana
  const tr = W.track();
  S.raceLog = S.raceLog || [];
  S.raceLog.push({ season: S.season, round: S.raceIdx + 1, track: tr.id, podium: S.wk.race.final.slice(0, 3).map((c) => c.id) });
  S.raceIdx++;
  S.wk = null;
  G.save();
};
