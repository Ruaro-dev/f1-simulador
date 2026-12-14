// Núcleo: estado, desempenho do carro, fábrica semanal, finanças, mercado e temporadas
let S = null;
const G = {};
const SAVE_KEY = 'f1sim-save-v1';
const PART_TYPES = Object.keys(DATA.PARTS);
const AERO_KEYS = Object.keys(DATA.ATTRS);

// ---------- Criação ----------
function makeStaff(role, rating, teamId) {
  const r = DATA.STAFF_ROLES[role];
  const t = U.clamp((rating - 60) / 35, 0, 1);
  return { id: U.uid('st'), role, name: U.pick(DATA.FIRST) + ' ' + U.pick(DATA.LAST), rating: Math.round(rating), salary: +(r.sal[0] + (r.sal[1] - r.sal[0]) * t * t).toFixed(2), team: teamId, end: 0 };
}

function makeDriver(row, season) {
  const [name, nat, team, pace, craft, tyre, cons, wet, fb, age, pot, salary, end, titles] = row;
  return { id: U.uid('dr'), name, nat, team, seat: 0, pace, craft, tyre, cons, wet, fb, age, pot, salary, end: end || season, morale: 70, stats: G.blankStats(), career: { wins: 0, podiums: 0, starts: 0, titles: titles || 0 } };
}

G.blankStats = () => ({ points: 0, wins: 0, podiums: 0, starts: 0, dnf: 0, best: 99, beatsTeammate: 0 });

G.atrFor = (pos) => 0.70 + 0.05 * (pos - 1);
G.prizeFor = (pos) => DATA.RULES.prize[Math.min(pos, DATA.RULES.prize.length) - 1];
G.nTeams = () => S.teams.length;
G.diff = () => DATA.DIFFICULTY[(S && S.diff) || 'normal'];

// opts: { diff: 'normal'|'hard', custom: { name, short, color, pu, base, drivers: [nome, nome] } }
G.newGame = function (teamId, manager, opts = {}) {
  const season = DATA.RULES.startSeason;
  S = {
    v: 2, manager: manager || 'Chefe de equipe', season, week: 1, raceIdx: 0, myTeam: teamId, diff: opts.diff || 'normal',
    ceiling: DATA.RULES.ceilingStart * Math.pow(1.07, season - DATA.RULES.regsStart), regsStart: DATA.RULES.regsStart,
    calendar: U.clone(DATA.TRACKS),
    pu: U.clone(DATA.PU),
    teams: [], drivers: [], staffMarket: [], results: [], inbox: [], weekLog: [], gameOver: null, wk: null,
  };
  const teamDefs = U.clone(DATA.TEAMS);
  if (opts.custom) {
    const c = opts.custom;
    teamDefs.push({ ...U.clone(DATA.CUSTOM_TEAM), id: 'cus', name: c.name || 'Minha Equipe', short: (c.short || c.name || 'EQP').slice(0, 3).toUpperCase(), color: c.color || '#ffb020', pu: c.pu || 'ferrari', base: c.base || 'Brasil', expect: teamDefs.length + 1 });
    S.myTeam = teamId = 'cus';
  }
  teamDefs.forEach((t, i) => {
    const team = U.clone(t);
    team.points = 0; team.prevPos = t.expect; team.atr = G.atrFor(t.expect);
    team.nextPts = 0; team.history = [];
    const staff = {};
    for (const role in t.staff) staff[role] = makeStaff(role, t.staff[role], t.id);
    team.staff = staff;
    team.revenue = t.sponsors + t.owner + G.prizeFor(t.expect);
    S.teams.push(team);
  });
  // pilotos
  const bySeat = {};
  DATA.DRIVERS.forEach((row) => {
    const d = makeDriver(row, season);
    if (opts.custom && (opts.custom.drivers || []).includes(d.name) && !d.team) { d.team = 'cus'; d.end = season + 1; d.salary = Math.max(1, G.salaryDemand(d)); }
    if (d.team) { bySeat[d.team] = (bySeat[d.team] || 0); d.seat = bySeat[d.team]++; }
    else { d.end = 0; d.salary = Math.max(0.6, d.salary); }
    S.drivers.push(d);
  });
  // equipe criada sem dois pilotos escolhidos: completa com os melhores agentes livres baratos
  if (opts.custom) {
    while (G.teamDrivers('cus').length < 2) {
      const d = S.drivers.filter((x) => !x.team).sort((a, b) => G.overall(b) - G.overall(a))[0];
      d.team = 'cus'; d.seat = G.teamDrivers('cus').length; d.end = season + 1; d.salary = Math.max(1, G.salaryDemand(d));
    }
  }
  // histórico real de 2026
  const H = DATA.HISTORY_2026;
  S.results.push({ season: H.season, champion: H.champion, constructors: H.constructors.map((id, i) => ({ id, name: (DATA.TEAMS.find((t) => t.id === id) || {}).name, points: H.points[i] })), myPos: opts.custom ? null : H.constructors.indexOf(teamId) + 1 });
  // estado do jogador
  const me = G.team(teamId);
  const df = G.diff();
  me.cash = +(me.cash * df.cash).toFixed(1);
  me.corr = me.corr * df.corr;
  S.my = {
    chassis: U.clone(me.car), chassisTyre: me.tyre, chassisWindow: me.window, chassisWeight: me.weight, chassisCool: me.cooling,
    parts: {}, fitted: [{}, {}], projects: [], orders: [], nextShare: 0.15, nextFocus: 'bal',
    cap: G.blankCap(), capex: 0, builds: [], corrEst: 1.0, corrN: 0,
    pus: [[{ n: 1, km: 0 }], [{ n: 1, km: 0 }]], puFit: [0, 0], oldPuFP: true,
    pitTraining: 'normal', confidence: df.conf, hc: me.headcount, nextPts: 0, sponsors: [], rookieFP: [0, 0], analysis: null, idle: { wt: 0, cfd: 0 },
    seasonLog: [],
  };
  for (const type of PART_TYPES) {
    const base = { id: type + '-1', type, ver: 1, name: DATA.PARTS[type].name + ' v1', dir: null, amb: null, parent: null, est: G.zeroDelta(), tru: G.zeroDelta(), sigma: 0, known: true, stock: 99, base: true, nominal: 0, unitCost: DATA.PARTS[type].cost, built: 0 };
    S.my.parts[type] = [base];
    S.my.fitted[0][type] = base.id; S.my.fitted[1][type] = base.id;
  }
  S.my.sponsors = G.genSponsors(me);
  G.genStaffMarket();
  const intro = opts.custom
    ? `Bem-vindo à F1: a <b>${U.esc(me.name)}</b> é a 12ª equipe do grid. Ninguém espera muito no primeiro ano — a diretoria quer ver evolução. Como estreante, você tem a maior cota de túnel e CFD do grid (<b>${U.pct(me.atr)}</b>).`
    : `A diretoria espera <b>${U.ord(me.expect)}</b> no campeonato de construtores. A equipe terminou 2026 em ${U.ord(me.prevPos)}, por isso tem <b>${U.pct(me.atr)}</b> da cota-base de túnel e CFD (ATR).`;
  G.msg('Bem-vindo, ' + U.esc(S.manager), `${intro}<br><br>Este é o 2º ano do regulamento de 2026: os carros ainda estão longe do teto de desenvolvimento, então cada atualização rende mais agora do que vai render daqui a três anos. O teto de gastos é de <b>${U.money(DATA.RULES.costCap)}</b>.<br><br>Dificuldade: <b>${df.name}</b>.`, 'info');
  G.save();
};

G.zeroDelta = () => ({ lowDF: 0, highDF: 0, drag: 0, mech: 0, tyre: 0, win: 0, kg: 0, cool: 0 });
G.blankCap = () => ({ staff: 0, parts: 0, repairs: 0, ops: 0, rnd: 0, overhead: 0 });

G.genSponsors = function (team) {
  const total = team.sponsors;
  const pool = U.shuffle(DATA.SPONSORS);
  const tiers = [['title', 0.45], ['primary', 0.2], ['primary', 0.15], ['secondary', 0.08], ['secondary', 0.07], ['secondary', 0.05]];
  const out = [];
  for (const [tier, share] of tiers) {
    const idx = pool.findIndex((s) => s.tier === tier);
    if (idx < 0) continue;
    const sp = U.clone(pool.splice(idx, 1)[0]);
    const ratio = (total * share) / sp.value;
    sp.value = +(total * share).toFixed(1);
    sp.bonus = +(sp.bonus * ratio).toFixed(1);
    sp.years = U.ri(1, 3);
    if (sp.obj === 'conPos') sp.target = Math.min(S.teams.length, team.expect + U.ri(0, 1));
    if (sp.obj === 'points') sp.target = Math.max(5, Math.round((S.teams.length + 1 - team.expect) * 28 * U.r(0.7, 1.0)));
    if (sp.obj === 'podiums') sp.target = team.expect <= 4 ? U.ri(3, 8) : 1;
    if (sp.obj === 'finishes') sp.target = U.ri(34, 42);
    out.push(sp);
  }
  return out;
};

G.genStaffMarket = function () {
  S.staffMarket = [];
  const roles = Object.keys(DATA.STAFF_ROLES);
  for (let i = 0; i < 12; i++) {
    const role = roles[i % roles.length];
    const employed = U.chance(0.55);
    const rival = employed ? U.pick(S.teams.filter((t) => t.id !== S.myTeam)) : null;
    const rating = employed ? U.clamp(U.n(rival.staff[role].rating, 5), 60, 96) : U.clamp(U.n(74, 8), 58, 92);
    const st = makeStaff(role, rating, rival ? rival.id : null);
    st.garden = employed ? U.ri(12, 30) : 0;
    st.ask = +(st.salary * (employed ? U.r(1.2, 1.5) : U.r(0.95, 1.15))).toFixed(2);
    S.staffMarket.push(st);
  }
};

// ---------- Acesso ----------
G.team = (id) => S.teams.find((t) => t.id === id);
G.me = () => G.team(S.myTeam);
G.driver = (id) => S.drivers.find((d) => d.id === id);
G.teamDrivers = (tid) => S.drivers.filter((d) => d.team === tid).sort((a, b) => a.seat - b.seat);
G.myDrivers = () => G.teamDrivers(S.myTeam);
G.spec = (type, id) => S.my.parts[type].find((p) => p.id === id);
G.nextRace = () => S.calendar[S.raceIdx] || null;
G.isRaceWeek = () => { const r = G.nextRace(); return r && r.week === S.week; };
G.msg = (title, body, type = 'info') => { S.inbox.unshift({ id: U.uid('m'), season: S.season, week: S.week, title, body, type, read: false }); if (S.inbox.length > 120) S.inbox.length = 120; };
G.code = (d) => d.name.split(' ').slice(-1)[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 3).toUpperCase();
G.overall = (d) => d.pace * 0.4 + d.craft * 0.18 + d.tyre * 0.14 + d.cons * 0.16 + d.wet * 0.06 + d.fb * 0.06;
G.standings = () => S.teams.slice().sort((a, b) => b.points - a.points || a.prevPos - b.prevPos);
G.teamPos = (id) => G.standings().findIndex((t) => t.id === id) + 1;
G.driverStandings = () => S.drivers.filter((d) => d.team || d.stats.starts).sort((a, b) => b.stats.points - a.stats.points || b.stats.wins - a.stats.wins);

// ---------- Desempenho ----------
// Atributos do carro do jogador (true = realidade, false = o que a equipe acredita)
G.myCar = function (seat, truth = true) {
  const m = S.my;
  const a = { ...m.chassis, tyre: m.chassisTyre, window: m.chassisWindow, weight: m.chassisWeight, cooling: m.chassisCool };
  for (const type of PART_TYPES) {
    const sp = G.spec(type, m.fitted[seat][type]) || S.my.parts[type][0];
    const g = truth || sp.known ? sp.tru : sp.est;
    for (const k of AERO_KEYS) a[k] += g[k];
    a.tyre += g.tyre; a.window += g.win; a.weight += g.kg; a.cooling += g.cool;
  }
  a.window = U.clamp(a.window, 0.25, 1); a.weight = Math.max(0, a.weight); a.cooling = U.clamp(a.cooling, 0.3, 1.2);
  return a;
};

G.teamCar = function (team, seat = 0) {
  if (team.id === S.myTeam) return G.myCar(seat, true);
  return { ...team.car, tyre: team.tyre, window: team.window, weight: team.weight, cooling: team.cooling };
};

G.coolNeed = (track) => U.clamp((track.temp - 12) / 24 + (track.altitude ? 0.3 : 0), 0.2, 1.2);

// Delta de volta (s) do carro em relação ao tempo-base da pista
G.carDelta = function (car, puKey, track, puKm = 0) {
  const sc = track.base / 90;
  const pu = S.pu[puKey];
  let perf = 0;
  for (const k of AERO_KEYS) perf += track.w[k] * car[k];
  perf += track.w.power * pu.power * pu.energy;
  let d = 2.3 - perf / 1000 * sc;
  d += car.weight * 0.03 * sc;
  const need = G.coolNeed(track);
  if (car.cooling < need) d += (need - car.cooling) * 0.7;
  d += Math.min(0.2, puKm * 0.00003);
  d += (1 - car.window) * track.bumpy * 0.18;
  return d;
};

G.driverDelta = (d, wet = 0) => (90 - d.pace) * 0.022 + (85 - d.wet) * 0.03 * wet + (d.morale < 40 ? (40 - d.morale) * 0.004 : 0);

// ---------- Projetos de P&D ----------
G.latestSpec = (type) => S.my.parts[type][S.my.parts[type].length - 1];

// pai pode ser uma especificação existente ou um projeto ainda em design (encadeamento)
G.parentOptions = function (type) {
  const specs = S.my.parts[type].map((p) => ({ id: p.id, name: p.name + (p.known ? '' : ' (não medida)'), kind: 'spec' }));
  const projs = S.my.projects.filter((p) => p.type === type).map((p) => ({ id: p.id, name: p.name + ' (em projeto)', kind: 'proj' }));
  return [...specs, ...projs];
};
G.defaultParent = function (type) {
  const projs = S.my.projects.filter((p) => p.type === type);
  if (projs.length) return projs[projs.length - 1].id;
  return G.latestSpec(type).id;
};
G.parentCum = function (type, parentId) {
  const pj = S.my.projects.find((p) => p.id === parentId);
  if (pj) return { est: pj.cumEst, ref: pj, proj: true };
  const sp = G.spec(type, parentId) || G.latestSpec(type);
  return { est: sp.known ? sp.tru : sp.est, ref: sp, proj: false };
};

G.projectPreview = function (type, dir, amb, parentId) {
  const me = G.me();
  const P = DATA.PARTS[type], D = P.dirs[dir], A = DATA.AMBITION[amb];
  parentId = parentId || G.defaultParent(type);
  const pc = G.parentCum(type, parentId);
  const parent = pc.ref;
  const td = me.staff.td.rating;
  const mag = A.gain * (0.72 + td / 400);
  const car = G.myCar(0, false);
  const fitted = G.spec(type, S.my.fitted[0][type]) || S.my.parts[type][0];
  const fg = fitted.known ? fitted.tru : fitted.est;
  const pg = pc.est;
  const nominal = G.zeroDelta();
  for (const k in D.g) {
    const cur = car[k] - fg[k] + pg[k];
    const dim = D.g[k] > 0 ? Math.max(0.08, 1 - cur / S.ceiling) : 1;
    nominal[k] = D.g[k] * mag * dim;
  }
  if (D.tyre) nominal.tyre = D.tyre * mag / 28;
  nominal.win = (D.win || 0) * A.win + (amb === 'agg' && type !== 'body' && type !== 'rw' ? -0.015 : 0);
  if (D.kg) nominal.kg = D.kg * A.gain / 68;
  if (D.cool) nominal.cool = D.cool * A.win;
  const sigma = A.sigma * (1.25 - me.fac.tunnel / 200) * (1.12 - td / 500);
  const est = G.zeroDelta();
  for (const k in nominal) est[k] = ['win', 'kg', 'cool'].includes(k) ? nominal[k] : nominal[k] * S.my.corrEst;
  const total = U.sum(AERO_KEYS, (k) => est[k]);
  const eff = 0.8 + me.staff.aero.rating / 250;
  return { type, dir, amb, parent, parentIsProj: pc.proj, nominal, est, sigma, total, reqWT: Math.round(A.wt / eff), reqCFD: Math.round(A.cfd / eff), weeks: A.weeks, unitCost: +(P.cost * A.cost).toFixed(2) };
};

G.maxConcurrent = () => Math.max(2, Math.floor(S.my.hc / 170));

G.startProject = function (type, dir, amb, parentId) {
  const pv = G.projectPreview(type, dir, amb, parentId);
  const me = G.me();
  // realidade escondida
  const dudP = { cons: 0.03, mod: 0.07, agg: 0.13 }[amb] * (1.2 - me.fac.tunnel / 250);
  const dud = U.chance(dudP);
  const factor = dud ? U.r(-0.45, 0.25) : me.corr * (1 + U.n(0, pv.sigma));
  const tru = G.zeroDelta();
  for (const k in pv.nominal) {
    if (['win', 'kg', 'cool'].includes(k)) tru[k] = pv.nominal[k] * (k === 'win' ? U.r(0.6, 1.5) : U.r(0.7, 1.2));
    else tru[k] = pv.nominal[k] * (pv.nominal[k] >= 0 ? factor : U.r(0.85, 1.15));
  }
  const n = S.my.parts[type].length + S.my.projects.filter((p) => p.type === type).length + 1;
  const p = {
    id: U.uid('pj'), type, dir, amb, parentId: pv.parentIsProj ? null : pv.parent.id, parentProj: pv.parentIsProj ? pv.parent.id : null, name: DATA.PARTS[type].name + ' v' + n, ver: n,
    cumEst: (() => { const pg = G.parentCum(type, pv.parent.id).est; const o = {}; for (const k in pv.est) o[k] = pg[k] + pv.est[k]; return o; })(),
    reqWT: pv.reqWT, reqCFD: pv.reqCFD, doneWT: 0, doneCFD: 0, capWT: pv.reqWT / pv.weeks, capCFD: pv.reqCFD / pv.weeks,
    est: pv.est, nominal: pv.nominal, tru, sigma: pv.sigma, unitCost: pv.unitCost, status: 'design', startWeek: S.week, dud,
  };
  S.my.projects.push(p);
  return p;
};

G.cancelProject = (id) => {
  const p = S.my.projects.find((x) => x.id === id); if (!p) return;
  for (const q of S.my.projects) if (q.parentProj === id) { q.parentProj = p.parentProj; q.parentId = p.parentId; }
  S.my.projects = S.my.projects.filter((x) => x.id !== id);
};
G.moveProject = (id, dir) => {
  const arr = S.my.projects; const i = arr.findIndex((p) => p.id === id); const j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]];
};

// cumulativo: spec filha herda a realidade do pai
G.finishDesign = function (p) {
  const parent = G.spec(p.type, p.parentId) || G.latestSpec(p.type);
  const est = G.zeroDelta(), tru = G.zeroDelta();
  const pe = parent.known ? parent.tru : parent.est;
  for (const k in est) { est[k] = pe[k] + p.est[k]; tru[k] = parent.tru[k] + p.tru[k]; }
  const spec = {
    id: p.type + '-' + p.ver + '-' + Math.random().toString(36).slice(2, 5), type: p.type, ver: p.ver, name: p.name, dir: p.dir, amb: p.amb, parent: parent.id,
    est, tru, delta: p.est, deltaTrue: p.tru, nominal: U.sum(AERO_KEYS, (k) => p.nominal[k]), sigma: p.sigma, known: false, measured: null,
    stock: 0, unitCost: p.unitCost, built: 0, designedWeek: S.week, season: S.season,
  };
  S.my.parts[p.type].push(spec);
  S.my.projects = S.my.projects.filter((x) => x.id !== p.id);
  for (const q of S.my.projects) if (q.parentProj === p.id) { q.parentProj = null; q.parentId = spec.id; }
  const tot = U.sum(AERO_KEYS, (k) => p.est[k]);
  G.msg('Projeto concluído: ' + p.name, `O design de <b>${p.name}</b> (${DATA.PARTS[p.type].dirs[p.dir].name}) passou pela validação no túnel. Ganho estimado: <b>${U.ms(tot)}</b> ± ${Math.round(Math.abs(tot) * p.sigma)} ms. Encomende a fabricação na aba Produção.`, 'good');
};

G.orderParts = function (specId, type, qty, rush) {
  const sp = G.spec(type, specId); const me = G.me();
  const cost = sp.unitCost * qty * (rush ? 1.55 : 1) * (1.08 - me.fac.factory / 500);
  const weeks = Math.max(1, Math.round(DATA.PARTS[type].mfgWeeks * (rush ? 0.55 : 1) * (1.25 - me.fac.factory / 260)));
  S.my.orders.push({ id: U.uid('or'), specId, type, qty, weeks, cost: +cost.toFixed(2), name: sp.name });
  G.spend('parts', cost);
  return { cost, weeks };
};

G.orderQuote = function (type, specId, qty, rush) {
  const sp = G.spec(type, specId); const me = G.me();
  return { cost: sp.unitCost * qty * (rush ? 1.55 : 1) * (1.08 - me.fac.factory / 500), weeks: Math.max(1, Math.round(DATA.PARTS[type].mfgWeeks * (rush ? 0.55 : 1) * (1.25 - me.fac.factory / 260))) };
};

// ---------- Finanças ----------
G.spend = function (cat, amount, inCap = true) {
  const me = G.me();
  me.cash -= amount;
  if (inCap) S.my.cap[cat] = (S.my.cap[cat] || 0) + amount;
};
G.capUsed = () => U.sum(Object.values(S.my.cap));

G.staffCapSplit = function () {
  const me = G.me();
  const list = Object.values(me.staff).map((s) => s.salary).sort((a, b) => b - a);
  // as 3 maiores remunerações ficam fora do teto (regra real), o resto entra
  return { inCap: U.sum(list.slice(3)), outCap: U.sum(list.slice(0, 3)) };
};

G.weeklyBudget = function () {
  const me = G.me(); const m = S.my;
  const staff = G.staffCapSplit();
  const drivers = U.sum(G.myDrivers(), (d) => d.salary);
  const income = (U.sum(m.sponsors, (s) => s.value) + me.owner + G.prizeFor(me.prevPos)) / 52;
  const capW = m.hc * 0.085 / 52 + staff.inCap / 52 + 0.55 + (m.pitTraining === 'intense' ? 0.04 : 0);
  const outW = staff.outCap / 52 + drivers / 52 + (me.works ? 0 : S.pu[me.pu].lease / 52) + 0.25;
  return { income, capW, outW };
};

G.capProjection = function () {
  const used = G.capUsed();
  const weeksLeft = Math.max(0, 52 - S.week);
  const racesLeft = S.calendar.length - S.raceIdx;
  const b = G.weeklyBudget();
  const wt = G.atrWeekly();
  const rnd = (wt.wt * 0.015 + wt.cfd * 0.0012);
  const committed = used + weeksLeft * (b.capW + rnd) + racesLeft * 1.6;
  return { used, committed, cap: DATA.RULES.costCap, free: DATA.RULES.costCap - committed };
};

G.atrWeekly = function () {
  const me = G.me();
  return { wt: DATA.RULES.atrBaseWT * me.atr / 26, cfd: DATA.RULES.atrBaseCFD * me.atr / 26 };
};

// ---------- Semana ----------
G.advanceWeek = function () {
  if (S.gameOver) return;
  if (S.wk) return; // fim de semana em andamento
  if (S.week >= 52 || (S.raceIdx >= S.calendar.length && S.week >= 50)) { G.endSeason(); return; }
  S.week++;
  S.weekLog = [];
  const me = G.me(); const m = S.my;
  // 1. Túnel e CFD (ATR)
  const atr = G.atrWeekly();
  const eff = 0.8 + me.staff.aero.rating / 250;
  let wt = atr.wt, cfd = atr.cfd;
  const toNext = m.nextShare;
  m.nextPts += ((wt * toNext) / 42 + (cfd * toNext) / 210) / 2 * eff;
  wt *= 1 - toNext; cfd *= 1 - toNext;
  let usedWT = atr.wt * toNext, usedCFD = atr.cfd * toNext;
  const maxC = G.maxConcurrent();
  const active = m.projects.filter((p) => p.status === 'design' && !p.parentProj).slice(0, maxC);
  for (const p of active) {
    const gw = Math.min(p.capWT, p.reqWT - p.doneWT, wt);
    const gc = Math.min(p.capCFD, p.reqCFD - p.doneCFD, cfd);
    p.doneWT += gw; p.doneCFD += gc; wt -= gw; cfd -= gc; usedWT += gw; usedCFD += gc;
  }
  m.idle = { wt, cfd };
  for (const p of active) if (p.doneWT >= p.reqWT - 1e-6 && p.doneCFD >= p.reqCFD - 1e-6) G.finishDesign(p);
  G.spend('rnd', usedWT * 0.015 + usedCFD * 0.0012);
  // 2. Fabricação
  for (const o of m.orders) o.weeks--;
  for (const o of m.orders.filter((o) => o.weeks <= 0)) {
    const sp = G.spec(o.type, o.specId);
    let qty = o.qty;
    const scrap = U.chance(0.12 - me.fac.factory / 1000) ? 1 : 0;
    qty = Math.max(0, qty - scrap);
    if (sp) { sp.stock += qty; sp.built += qty; }
    G.msg('Peças entregues: ' + o.name, `${qty} unidade(s) prontas para o próximo GP.` + (scrap ? ' Uma peça foi refugada no controle de qualidade (laminação de carbono fora da tolerância).' : ''), scrap ? 'warn' : 'good');
  }
  m.orders = m.orders.filter((o) => o.weeks > 0);
  // 3. Folha e custos
  const b = G.weeklyBudget();
  me.cash += b.income;
  G.spend('staff', m.hc * 0.085 / 52 + G.staffCapSplit().inCap / 52);
  G.spend('overhead', 0.55 + (m.pitTraining === 'intense' ? 0.04 : 0));
  G.spend('other', b.outW, false);
  if (m.pitTraining === 'intense') me.staff.pit.rating = Math.min(96, me.staff.pit.rating + 0.12);
  // 4. Instalações em obra
  for (const bld of m.builds) bld.weeks--;
  for (const bld of m.builds.filter((x) => x.weeks <= 0)) {
    me.fac[bld.fac] = Math.min(98, me.fac[bld.fac] + bld.gain);
    if (bld.fac === 'tunnel') me.corr = U.clamp(me.corr + (1 - me.corr) * 0.35 + 0.01, 0.8, 1.04);
    G.msg('Obra concluída: ' + DATA.FACILITIES[bld.fac].name, `Nova avaliação: ${Math.round(me.fac[bld.fac])}.`, 'good');
  }
  m.builds = m.builds.filter((x) => x.weeks > 0);
  // 5. Contratações em gardening leave
  for (const role in me.staff) {
    const st = me.staff[role];
    if (st.pending) { st.pending.garden--; if (st.pending.garden <= 0) { const nw = st.pending; delete st.pending; delete nw.garden; nw.team = me.id; me.staff[role] = nw; G.msg('Chegou: ' + nw.name, `${DATA.STAFF_ROLES[role].name} (avaliação ${nw.rating}) terminou o gardening leave e começa a trabalhar.`, 'good'); } }
  }
  // 6. Rivais
  G.aiDevelop();
  if (S.week % 4 === 0) G.aiMarket();
  // 7. Eventos
  if (S.week === 8 && S.raceIdx === 0) G.preseasonTest();
  if (S.week === 27) G.midSeason();
  if (me.cash < -25) G.ownerRescue();
  G.save();
};

G.aiDevelop = function () {
  const n = S.calendar.length;
  const prog = S.raceIdx / n;
  for (const t of S.teams) {
    if (t.id === S.myTeam) continue;
    const pos = G.teamPos(t.id);
    let share = 0.08 + prog * 0.35;
    if (prog > 0.45 && pos >= 7) share += 0.15; // fora da briga: foco no próximo carro
    if (S.season - S.regsStart === DATA.RULES.regsCycle - 1) share += 0.15; // ano antes de regulamento novo
    share = U.clamp(share, 0.05, 0.8);
    const avail = t.revenue - 30;
    const budget = Math.sqrt(U.clamp(avail / DATA.RULES.costCap, 0.6, 1));
    const res = t.atr * budget * (0.8 + t.staff.aero.rating / 250) * (0.72 + t.staff.td.rating / 400);
    for (const k of AERO_KEYS) {
      let g = 5.0 * G.diff().aiDev * res * (1 - share) * Math.max(0.08, 1 - t.car[k] / S.ceiling) * U.r(0, 2) * t.corr;
      if (U.chance(0.03)) g = -U.r(2, 12);
      t.car[k] += g;
    }
    if (U.chance(0.05)) t.tyre = Math.min(25, t.tyre + U.r(0.3, 1.5));
    if (U.chance(0.04)) t.window = U.clamp(t.window + U.r(-0.03, 0.04), 0.4, 0.95);
    if (U.chance(0.03)) t.weight = Math.max(0, t.weight - U.r(0.5, 1.5));
    t.nextPts += 0.33 * res * share;
  }
};

G.preseasonTest = function () {
  const tr = { base: 92, w: { lowDF: 1, highDF: 1, drag: 1, mech: 1, power: 1 }, temp: 26, bumpy: .2 };
  const rows = S.teams.map((t) => {
    const car = G.teamCar(t, 0);
    let d = G.carDelta(car, t.pu, tr) + U.n(0, 0.35) + U.r(0, 0.5); // carga de combustível desconhecida
    if (t.id === S.myTeam) d = G.carDelta(G.myCar(0, true), t.pu, tr) + U.r(0, 0.15);
    return { t, d };
  }).sort((a, b) => a.d - b.d);
  const best = rows[0].d;
  G.msg('Testes de pré-temporada (Bahrein)', 'Melhores voltas dos três dias. Ninguém sabe a carga de combustível dos rivais — leia com cautela.<br><br>' + rows.map((r, i) => `${i + 1}. <span style="color:${r.t.color}">■</span> ${r.t.name} ${i ? U.gap(r.d - best) : ''}`).join('<br>'), 'info');
};

G.midSeason = function () {
  const st = G.standings();
  st.forEach((t, i) => { t.atr = G.atrFor(i + 1) * (t.atrPenalty || 1); });
  const me = G.me();
  G.msg('Novo período de ATR', `A cota aerodinâmica do 2º semestre foi recalculada pela classificação atual. Você está em ${U.ord(G.teamPos(me.id))}: agora tem <b>${U.pct(me.atr)}</b> da cota-base de túnel e CFD.`, 'info');
  // ADUO: fabricantes de UP muito atrás ganham oportunidade extra de atualização
  const best = Math.max(...Object.values(S.pu).map((p) => p.power * p.energy));
  for (const k in S.pu) {
    const p = S.pu[k];
    if (p.power * p.energy < best * 0.86) {
      const g = U.r(20, 45); p.power += g;
      G.msg('ADUO: ' + p.name + ' recebe atualização extra', `A FIA concedeu à ${p.name} uma oportunidade adicional de desenvolvimento de UP (mais de 3% atrás do melhor motor). Ganho estimado de ${Math.round(g)} ms em pista neutra.`, 'info');
    }
  }
};

G.ownerRescue = function () {
  const me = G.me();
  const inj = 30;
  me.cash += inj; S.my.confidence -= 12 * G.diff().confLoss;
  G.msg('Aporte emergencial da diretoria', `O caixa ficou negativo. O proprietário injetou ${U.money(inj)}, mas a confiança na sua gestão caiu.`, 'bad');
  G.checkFired();
};

G.checkFired = function () {
  if (S.my.confidence <= 0) {
    S.gameOver = { reason: 'A diretoria perdeu a confiança e você foi demitido.', season: S.season };
  }
};

// ---------- Mercado ----------
G.salaryDemand = (d) => {
  const o = G.overall(d);
  let v = Math.max(0.8, Math.pow(Math.max(0, o - 77), 2) * 0.17);
  if (d.age <= 22 && d.pot > o + 5) v = Math.max(v, 1 + (d.pot - o) * 0.15);
  return +v.toFixed(1);
};

G.teamAttractiveness = function (tid) {
  const pos = S.raceIdx > 3 ? G.teamPos(tid) : G.team(tid).prevPos;
  const n = S.teams.length; return (n + 1 - pos) / n;
};

G.evaluateOffer = function (d, salary, years, status) {
  const o = G.overall(d);
  const demand = G.salaryDemand(d);
  const attr = G.teamAttractiveness(S.myTeam);
  const want = U.clamp((o - 80) / 15, 0, 1) * 0.85;
  let score = (salary / demand - 1) * 2.4 + (attr - want) * 3 + (status === 'lead' ? 0.35 : 0);
  if (d.age >= 32 && years >= 2) score += 0.25;
  if (d.age <= 23 && years >= 2) score += 0.2;
  if (d.team === S.myTeam) score += 0.3 + (d.morale - 60) / 80;
  if (score >= 0) return { ok: true, text: `${d.name} aceitou: ${years} ano(s), ${U.money(salary)}/ano.` };
  if (score > -1.1) {
    const need = demand * (1 + (-score + 0.05) / 2.4);
    return { ok: false, counter: +need.toFixed(1), text: `${d.name} quer ao menos ${U.money(need)}/ano para assinar.` };
  }
  return { ok: false, text: `${d.name} não vê o projeto como competitivo o suficiente agora.` };
};

G.signDriver = function (d, salary, years, status, buyout = 0) {
  const nextSeason = S.season + 1;
  const mine = G.myDrivers();
  // vaga para o próximo ano: pilotos com contrato > season ocupam vaga
  if (buyout) G.spend('other', buyout, false);
  d.futureTeam = S.myTeam; d.futureSalary = salary; d.futureEnd = S.season + years; d.status = status;
  if (d.team === S.myTeam) { d.salary = salary; d.end = S.season + years; delete d.futureTeam; d.morale = Math.min(100, d.morale + 8); }
  return mine;
};

G.mySeatsNextYear = function () {
  const staying = S.drivers.filter((d) => (d.team === S.myTeam && d.end > S.season && !d.leaving) || d.futureTeam === S.myTeam);
  return staying;
};

G.aiMarket = function () {
  if (S.week < 26) return;
  for (const d of S.drivers) {
    if (!d.team || d.team === S.myTeam || d.end > S.season || d.futureTeam || d.leaving) continue;
    if (U.chance(0.08)) {
      if (G.overall(d) > 80 - (d.age > 33 ? -4 : 0) && U.chance(0.75)) { d.end = S.season + U.ri(1, 2); G.msg('Mercado: renovação', `${G.team(d.team).name} renovou com ${d.name} até ${d.end}.`, 'info'); }
      else { d.leaving = true; G.msg('Mercado: saída', `${d.name} não seguirá na ${G.team(d.team).name} em ${S.season + 1}.`, 'info'); }
    }
  }
};

G.hireStaff = function (st) {
  const me = G.me(); const role = st.role; const old = me.staff[role];
  const severance = old.salary * 0.5;
  G.spend('other', severance, false);
  const nw = { ...st, salary: st.ask, team: me.id };
  S.staffMarket = S.staffMarket.filter((x) => x.id !== st.id);
  if (st.garden > 0) {
    old.pending = nw;
    G.msg('Contratação acertada', `${st.name} assinou como ${DATA.STAFF_ROLES[role].name}, mas cumpre ${st.garden} semanas de gardening leave. ${old.name} segue até lá. Rescisão: ${U.money(severance)}.`, 'info');
    if (st.team) { const rv = G.team(st.team); rv.staff[role] = makeStaff(role, U.clamp(rv.staff[role].rating - U.r(2, 7), 55, 95), rv.id); }
  } else {
    me.staff[role] = nw; delete nw.garden;
    G.msg('Contratação', `${st.name} assumiu como ${DATA.STAFF_ROLES[role].name}. Rescisão de ${old.name}: ${U.money(severance)}.`, 'info');
  }
};

G.buildFacility = function (fac) {
  const me = G.me(); const F = DATA.FACILITIES[fac];
  const tier = U.clamp(Math.floor((me.fac[fac] - 55) / 10), 0, 3);
  const cost = F.cost[tier], weeks = F.weeks[tier];
  if (S.my.capex + cost > DATA.RULES.capexLimit) return { ok: false, text: 'Excede o limite de investimento em instalações da temporada.' };
  if (S.my.builds.some((b) => b.fac === fac)) return { ok: false, text: 'Já há uma obra em andamento nessa instalação.' };
  S.my.capex += cost; me.cash -= cost;
  S.my.builds.push({ fac, weeks, gain: U.r(5, 8) * (1 - me.fac[fac] / 130), total: weeks });
  return { ok: true, text: `Obra iniciada: ${F.name}, ${weeks} semanas, ${U.money(cost)}.` };
};
G.facilityQuote = function (fac) {
  const me = G.me(); const F = DATA.FACILITIES[fac];
  const tier = U.clamp(Math.floor((me.fac[fac] - 55) / 10), 0, 3);
  return { cost: F.cost[tier], weeks: F.weeks[tier] };
};

// ---------- Fim de temporada ----------
G.endSeason = function () {
  const me = G.me(); const m = S.my;
  const st = G.standings();
  const pos = st.findIndex((t) => t.id === me.id) + 1;
  const report = [];
  // títulos
  const champ = G.driverStandings()[0];
  if (champ) champ.career.titles++;
  report.push(`Campeão de pilotos: <b>${champ ? champ.name : '—'}</b> (${champ ? G.team(champ.team).name : ''}). Construtores: <b>${st[0].name}</b>.`);
  report.push(`Sua equipe terminou em <b>${U.ord(pos)}</b> com ${me.points} pontos (meta: ${U.ord(me.expect)}).`);
  // teto de gastos
  const used = G.capUsed(); const over = used - DATA.RULES.costCap; let atrPen = 1;
  if (over > 0) {
    const pct = over / DATA.RULES.costCap;
    if (pct < 0.05) { const fine = over * 1.5; me.cash -= fine; atrPen = 0.9; m.confidence -= 10; report.push(`<span class="bad">Violação menor do teto de gastos</span> (${U.money(over)} acima): multa de ${U.money(fine)} e −10% de ATR.`); }
    else { const fine = over * 2.5; me.cash -= fine; atrPen = 0.8; m.confidence -= 25; report.push(`<span class="bad">Violação grave do teto de gastos</span> (${U.pct(pct, 1)} acima): multa de ${U.money(fine)}, −20% de ATR e dedução de 15 pontos na próxima temporada.`); me.pointsPenalty = 15; }
  } else report.push(`Teto de gastos respeitado: ${U.money(used)} de ${U.money(DATA.RULES.costCap)}.`);
  // patrocinadores
  for (const sp of m.sponsors) {
    const ok = G.sponsorObjective(sp).ok;
    if (ok) { me.cash += sp.bonus; report.push(`Bônus ${sp.name}: ${U.money(sp.bonus)} (meta cumprida).`); }
    sp.years--;
    sp.sat = ok;
  }
  const keep = [];
  for (const sp of m.sponsors) {
    if (sp.years > 0) { keep.push(sp); continue; }
    if (sp.sat || U.chance(0.45)) { sp.years = U.ri(1, 3); sp.value = +(sp.value * (sp.sat ? U.r(1.02, 1.15) : U.r(0.8, 0.95))).toFixed(1); keep.push(sp); report.push(`${sp.name} renovou por ${sp.years} ano(s) (${U.money(sp.value)}/ano).`); }
    else {
      const cands = DATA.SPONSORS.filter((x) => x.tier === sp.tier && !m.sponsors.some((y) => y.name === x.name) && !keep.some((y) => y.name === x.name));
      const repl = U.clone(cands.length ? U.pick(cands) : sp);
      const scale = (S.teams.length + 1 - pos) / (S.teams.length + 1 - me.expect);
      repl.value = +(sp.value * U.clamp(scale, 0.6, 1.3) * U.r(0.85, 1.05)).toFixed(1); repl.bonus = +(repl.value * 0.2).toFixed(1); repl.years = U.ri(1, 3);
      if (repl.obj === 'conPos') repl.target = Math.min(11, pos + 1);
      keep.push(repl); report.push(`${sp.name} saiu. Novo parceiro: ${repl.name} (${U.money(repl.value)}/ano).`);
    }
  }
  m.sponsors = keep;
  // confiança
  const dConf = Math.round(pos <= me.expect ? 12 + (me.expect - pos) * 5 : -(pos - me.expect) * 6 * G.diff().confLoss);
  m.confidence = U.clamp(m.confidence + dConf, 0, 100);
  report.push(`Confiança da diretoria: ${dConf >= 0 ? '+' : ''}${dConf} → ${Math.round(m.confidence)}.`);
  // quota de TL1 com novatos
  m.rookieFP.forEach((n, i) => { if (n < DATA.RULES.rookieFP) { const f = (DATA.RULES.rookieFP - n) * 0.5; me.cash -= f; report.push(`Carro ${i + 1} não cumpriu a cota de TL1 com novato: multa de ${U.money(f)}.`); } });
  G.checkFired();
  // registro
  S.results.push({ season: S.season, champion: champ && champ.name, constructors: st.map((t) => ({ id: t.id, name: t.name, points: t.points })), myPos: pos });
  st.forEach((t, i) => { t.expect = U.clamp(Math.round((2 * (i + 1) + t.expect) / 3), 1, S.teams.length); t.prevPos = i + 1; t.atr = G.atrFor(i + 1) * (t.id === me.id ? atrPen : 1); t.history.push({ season: S.season, pos: i + 1, points: t.points }); t.revenue = t.sponsors + t.owner + G.prizeFor(i + 1); });
  // a diretoria cobra evolução: quem não superou a meta precisa ganhar ao menos uma posição
  // (sem isso, terminar sempre em último virava "meta cumprida" e a confiança subia até 100)
  me.expect = U.clamp(Math.min(me.expect, pos >= me.expect ? pos - 1 : pos), 1, S.teams.length);
  report.push(`Meta da diretoria para ${S.season + 1}: <b>${U.ord(me.expect)}</b> no campeonato de construtores.`);
  // novo carro
  const nextSeason = S.season + 1;
  const newRegs = (nextSeason - S.regsStart) % DATA.RULES.regsCycle === 0;
  G.newCars(newRegs);
  // pilotos
  G.driverOffseason(report);
  // UPs
  for (const k in S.pu) { const p = S.pu[k]; p.power += U.r(8, 30) * (newRegs ? 1.5 : 1); p.rel *= U.r(0.8, 0.95); }
  // reset
  S.season = nextSeason; S.week = 1; S.raceIdx = 0;
  S.calendar = U.clone(DATA.TRACKS);
  for (const t of S.teams) { t.points = t.pointsPenalty ? -t.pointsPenalty : 0; delete t.pointsPenalty; }
  for (const d of S.drivers) d.stats = G.blankStats();
  m.cap = G.blankCap(); m.capex = 0; m.rookieFP = [0, 0];
  m.pus = [[{ n: 1, km: 0 }], [{ n: 1, km: 0 }]]; m.puFit = [0, 0];
  G.genStaffMarket();
  if (newRegs) { S.regsStart = nextSeason; S.ceiling = DATA.RULES.ceilingStart * 1.1; }
  else S.ceiling *= 1.07;
  G.msg(`Balanço da temporada ${nextSeason - 1}`, report.join('<br>'), 'info');
  if (newRegs) G.msg('Novo regulamento técnico', 'Um novo ciclo de regulamento começa. Boa parte do conhecimento do carro antigo não se aplica: quem investiu cedo no projeto novo largou na frente.', 'warn');
  G.save();
};

G.sponsorObjective = function (sp) {
  const me = G.me(); const drs = S.drivers.filter((d) => d.team === me.id);
  const pos = G.teamPos(me.id);
  switch (sp.obj) {
    case 'conPos': return { ok: pos <= sp.target, txt: `Terminar entre os ${sp.target} primeiros construtores`, cur: U.ord(pos) };
    case 'points': return { ok: me.points >= sp.target, txt: `Somar ${sp.target} pontos`, cur: me.points };
    case 'podiums': { const v = U.sum(drs, (d) => d.stats.podiums); return { ok: v >= sp.target, txt: `${sp.target} pódio(s)`, cur: v }; }
    case 'finishes': { const v = S.my.finishes || 0; return { ok: v >= sp.target, txt: `${sp.target} carros classificados na temporada`, cur: v }; }
    case 'home': { const v = (S.my.homePoints || {})[sp.target] || 0; const tr = DATA.TRACKS.find((t) => t.id === sp.target); return { ok: v > 0, txt: `Pontuar no GP ${tr ? 'do ' + tr.name : ''}`, cur: v > 0 ? 'sim' : 'não' }; }
  }
  return { ok: false, txt: '', cur: '' };
};

G.newCars = function (newRegs) {
  const keep = newRegs ? 0.3 : 0.93;
  const mult = newRegs ? 1.7 : 1;
  const ceil = newRegs ? DATA.RULES.ceilingStart * 1.1 : S.ceiling * 1.07;
  const focusMap = { bal: { lowDF: 1, highDF: 1, drag: 1, mech: 1 }, df: { lowDF: 1.4, highDF: 1.4, drag: 0.6, mech: 0.6 }, eff: { lowDF: 0.6, highDF: 0.9, drag: 1.6, mech: 0.9 }, mech: { lowDF: 1, highDF: 0.7, drag: 0.7, mech: 1.6 } };
  for (const t of S.teams) {
    const isMe = t.id === S.myTeam;
    const cur = isMe ? G.myCar(0, true) : G.teamCar(t);
    const pts = isMe ? S.my.nextPts : t.nextPts;
    const td = t.staff.td.rating;
    const focus = focusMap[isMe ? S.my.nextFocus : U.pick(Object.keys(focusMap))];
    const nc = {};
    for (const k of AERO_KEYS) {
      const base = cur[k] * keep + (newRegs ? 180 : 0);
      nc[k] = base + pts * 17 * mult * (0.72 + td / 400) * focus[k] * Math.max(0.1, 1 - base / ceil) * U.r(0.75, 1.25) * t.corr;
    }
    if (isMe) {
      S.my.chassis = nc; S.my.chassisTyre = cur.tyre * (newRegs ? 0.5 : 0.9); S.my.chassisWindow = U.clamp(cur.window * 0.6 + 0.3, 0.45, 0.9);
      S.my.chassisWeight = Math.max(0, newRegs ? U.r(4, 9) : cur.weight * 0.8); S.my.chassisCool = U.clamp(cur.cooling, 0.6, 1);
      for (const type of PART_TYPES) {
        const base = { ...S.my.parts[type][0], tru: G.zeroDelta(), est: G.zeroDelta(), id: type + '-' + (S.season + 1) + '-1', name: DATA.PARTS[type].name + ' ' + (S.season + 1) + ' v1', stock: 99, known: true };
        S.my.parts[type] = [base];
        S.my.fitted[0][type] = base.id; S.my.fitted[1][type] = base.id;
      }
      S.my.projects = S.my.projects.filter(() => false); S.my.orders = [];
      S.my.nextPts = 0;
    } else {
      t.car = nc; t.tyre *= newRegs ? 0.5 : 0.9; t.window = U.clamp(t.window * 0.6 + 0.3, 0.45, 0.9); t.weight = newRegs ? U.r(3, 10) : t.weight * 0.8; t.nextPts = 0;
    }
  }
};

G.driverOffseason = function (report) {
  const next = S.season + 1;
  // evolução e idade
  for (const d of S.drivers) {
    d.age++;
    const keys = ['pace', 'craft', 'tyre', 'cons', 'wet', 'fb'];
    for (const k of keys) {
      let g;
      if (d.age <= 24) g = U.r(0, 3.2) * (d.pot > d[k] ? 1 : 0.2);
      else if (d.age <= 30) g = U.r(-0.6, 1.4) * (d.pot > d[k] ? 1 : 0.3);
      else if (d.age <= 33) g = U.r(-1.5, 0.6);
      else g = U.r(-3, 0.2);
      if (k === 'cons' || k === 'tyre' || k === 'fb') g += d.age <= 30 ? 0.5 : 0.3; // experiência
      d[k] = U.clamp(Math.round((d[k] + g) * 10) / 10, 55, 99);
    }
    d.morale = U.clamp(d.morale * 0.6 + 28, 0, 100);
  }
  // contratos
  for (const d of S.drivers) {
    if (d.futureTeam) {
      if (d.team && d.team !== d.futureTeam) report.push(`${d.name} deixa a ${G.team(d.team).name} e chega à ${G.team(d.futureTeam).name}.`);
      d.team = d.futureTeam; d.salary = d.futureSalary; d.end = d.futureEnd; delete d.futureTeam; delete d.futureSalary; delete d.futureEnd; d.leaving = false; continue;
    }
    if (d.team && (d.end <= S.season || d.leaving)) {
      if (d.team === S.myTeam) report.push(`${d.name} saiu da equipe (contrato encerrado).`);
      d.lastTeam = d.team; d.team = null; d.leaving = false; d.end = 0;
    }
  }
  // aposentadoria
  for (const d of S.drivers) if (!d.team && (d.age >= 37 || (d.age >= 34 && G.overall(d) < 80))) { d.retired = true; }
  S.drivers = S.drivers.filter((d) => !d.retired || d.team);
  // novos talentos da base
  const nats = ['BRA', 'GBR', 'ITA', 'FRA', 'ESP', 'ALE', 'JPN', 'AUS', 'EUA', 'NED', 'MEX', 'ARG', 'CHN', 'DIN', 'POL'];
  for (let i = 0; i < 3; i++) {
    const base = U.r(72, 78); const pot = U.ri(82, 96);
    S.drivers.push({ id: U.uid('dr'), name: U.pick(DATA.FIRST) + ' ' + U.pick(DATA.LAST), nat: U.pick(nats), team: null, seat: 0, pace: Math.round(base + U.r(0, 4)), craft: Math.round(base), tyre: Math.round(base), cons: Math.round(base - 2), wet: Math.round(base), fb: Math.round(base - 3), age: U.ri(18, 20), pot, salary: 0.8, end: 0, morale: 70, stats: G.blankStats(), career: { wins: 0, podiums: 0, starts: 0, titles: 0 } });
  }
  // preencher vagas
  for (const t of S.teams) {
    let drs = G.teamDrivers(t.id);
    while (drs.length > 2) { const x = drs.pop(); x.team = null; }
    while (drs.length < 2) {
      const pool = S.drivers.filter((d) => !d.team).sort((a, b) => (G.overall(b) + (b.pot - G.overall(b)) * (t.id === S.myTeam ? 0 : 0.25)) - (G.overall(a) + (a.pot - G.overall(a)) * 0.25));
      const top = t.id === S.myTeam ? pool.filter((d) => G.salaryDemand(d) < 6 && d.lastTeam !== t.id) : pool.slice(0, 4);
      const pick = (t.id === S.myTeam ? top[0] : U.pick(top.slice(0, Math.max(1, Math.min(3, top.length))))) || pool[0];
      if (!pick) break;
      pick.team = t.id; pick.end = next + U.ri(0, 1); pick.salary = G.salaryDemand(pick);
      if (t.id === S.myTeam) report.push(`<span class="warn">Vaga vazia preenchida automaticamente</span> com ${pick.name} (${U.money(pick.salary)}/ano).`);
      drs = G.teamDrivers(t.id);
    }
    drs.forEach((d, i) => { d.seat = i; });
  }
};

// ---------- Salvar ----------
G.save = function () { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* armazenamento indisponível */ } };
G.load = function () {
  try { const raw = localStorage.getItem(SAVE_KEY); if (!raw) return false; S = JSON.parse(raw); return true; } catch (e) { return false; }
};
G.hasSave = function () { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } };
G.wipe = function () { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } };
