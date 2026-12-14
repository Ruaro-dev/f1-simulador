// Interface
const UI = { tab: 'home', modal: null, toast: null, timer: null, speed: 0, sel: { np: { type: 'floor', dir: 'high', amb: 'mod', parent: null }, order: {}, newTeam: 'mcl', manager: '', diff: 'normal', custom: { name: '', color: '#ffb020', pu: 'ferrari', base: 'São Paulo, BRA', drivers: ['Felipe Drugovich', 'Yuki Tsunoda'] } } };

const $app = () => document.getElementById('app');
const TABS = [
  ['home', 'Visão geral'], ['dev', 'Engenharia P&D'], ['parts', 'Produção'], ['car', 'Carro e rivais'],
  ['drivers', 'Pilotos'], ['staff', 'Equipe técnica'], ['finance', 'Finanças'], ['calendar', 'Calendário'], ['standings', 'Campeonato'], ['inbox', 'Mensagens'],
];

// ---------- helpers de visual ----------
const h = {
  dot: (t) => `<i class="dot" style="background:${t.color}"></i>`,
  team: (t) => `${h.dot(t)}${U.esc(t.name)}`,
  drv: (d) => { const t = d.team ? G.team(d.team) : null; return `${t ? h.dot(t) : ''}${U.esc(d.name)}`; },
  tyre: (c, age) => `<span class="tyre" style="--c:${COMP[c].color}" title="${COMP[c].name}">${COMP[c].short}</span>${age !== undefined ? `<small>${age}</small>` : ''}`,
  bar: (v, max, cls = '') => `<span class="bar ${cls}"><span style="width:${U.clamp(v / max * 100, 0, 100)}%"></span></span>`,
  stat: (label, val, sub = '', cls = '') => `<div class="stat ${cls}"><div class="lbl">${label}</div><div class="val">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`,
  attr: (v) => `<span class="attr ${v >= 90 ? 'a1' : v >= 84 ? 'a2' : v >= 78 ? 'a3' : 'a4'}">${Math.round(v)}</span>`,
  sel: (act, opts, cur, extra = '') => `<select data-chg="${act}" ${extra}>${opts.map(([v, l]) => `<option value="${U.esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${U.esc(l)}</option>`).join('')}</select>`,
  btn: (act, label, cls = '', data = {}) => `<button class="btn ${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${U.esc(v)}"`).join(' ')}>${label}</button>`,
  card: (title, body, extra = '') => `<section class="card ${extra}"><h3>${title}</h3>${body}</section>`,
  tip: (t) => `<span class="tip" title="${U.esc(t)}">?</span>`,
};

UI.flash = (txt, cls = '') => { UI.toast = { txt, cls }; UI.render(); setTimeout(() => { UI.toast = null; UI.render(); }, 3200); };

// ---------- render ----------
UI.render = function () {
  const app = $app();
  const scroll = document.querySelector('.main') ? document.querySelector('.main').scrollTop : 0;
  if (!S) { app.innerHTML = UI.title(); return; }
  if (S.gameOver) { app.innerHTML = UI.gameOver(); return; }
  app.innerHTML = UI.top() + (S.wk ? `<main class="main wk">${UI.weekend()}</main>` : `<div class="body"><nav class="nav">${UI.nav()}</nav><main class="main">${UI.page()}</main></div>`) + UI.modalHtml() + (UI.toast ? `<div class="toast ${UI.toast.cls}">${UI.toast.txt}</div>` : '');
  const main = document.querySelector('.main'); if (main && !UI.resetScroll) main.scrollTop = scroll; UI.resetScroll = false;
  UI.decorateMaps(); if (window.W_UI && W_UI.drawCars) W_UI.drawCars();
};

UI.title = function () {
  const sel = UI.sel.newTeam; const cu = UI.sel.custom;
  const t = DATA.TEAMS.find((x) => x.id === sel);
  const tag = (e) => e <= 3 ? 'Brigar pelo título' : e <= 6 ? 'Pelotão intermediário' : e <= 9 ? 'Sair do fundo' : 'Reconstrução';
  const free = DATA.DRIVERS.filter((d) => !d[2]);
  const freeOpts = free.map((d) => [d[0], `${d[0]} (${d[1]}, ${d[9]} anos)`]);
  const info = sel === 'custom'
    ? `<div class="form custom">
        <label>Nome da equipe <input data-chg="cu.name" value="${U.esc(cu.name)}" placeholder="Ex.: Equipe Interlagos" maxlength="28"></label>
        <label>Sede <input data-chg="cu.base" value="${U.esc(cu.base)}" maxlength="30"></label>
        <label>Cor <input type="color" data-chg="cu.color" value="${U.esc(cu.color)}"></label>
        <label>Motor (cliente) ${h.sel('cu.pu', Object.entries(DATA.PU).filter(([k]) => k !== 'audi').map(([k, p]) => [k, p.name]), cu.pu)}</label>
        <label>Piloto 1 ${h.sel('cu.d0', freeOpts, cu.drivers[0])}</label>
        <label>Piloto 2 ${h.sel('cu.d1', freeOpts, cu.drivers[1])}</label>
      </div><p class="small muted">A equipe nova entra como 12ª do grid, com carro de estreante, a maior cota de túnel e um proprietário disposto a investir. Os pilotos saem de quem ficou sem vaga titular em 2027.${cu.drivers[0] === cu.drivers[1] ? ' <b class="warn">Escolha dois pilotos diferentes.</b>' : ''}</p>`
    : `<div class="tinfo"><b style="color:${t.color}">${t.name}</b> · ${t.base} · ${U.ord(t.expect)} em 2026<br>Orçamento anual ≈ ${U.money(t.sponsors + t.owner + DATA.RULES.prize[t.expect - 1])} · funcionários ${t.headcount} · túnel ${t.fac.tunnel} · simulador ${t.fac.sim} · motor ${DATA.PU[t.pu].name}<br>Pilotos: ${DATA.DRIVERS.filter((d) => d[2] === t.id).map((d) => d[0]).join(' e ')}</div>`;
  return `<div class="title">
    <div class="hero"><div class="kicker">Temporada ${DATA.RULES.startSeason} · grid real</div><h1>Paddock<span>Manager</span></h1>
    <p>Você é o chefe de equipe. Sem botão de “+1 de aerodinâmica”: cada atualização sai do túnel com uma estimativa que pode não se confirmar na pista, o tempo de túnel é racionado pela classificação, o teto de gastos limita cada peça fabricada e o domingo se decide em pneus, paradas e safety cars.</p>
    <p class="small muted">Equipes, pilotos e motores são os do grid de 2027. Avaliações, orçamentos e desempenho dos carros são estimativas do jogo.</p>
    ${G.hasSave() ? `<div class="row">${h.btn('continue', 'Continuar carreira', 'primary')} ${h.btn('wipe', 'Apagar save', 'ghost')}</div>` : ''}
    ${UI.carShot(sel === 'custom' ? 'cus' : sel, sel === 'custom' ? cu.color : t.color, sel === 'custom' ? 99 : O3.carNumber((DATA.DRIVERS.find((d) => d[2] === sel) || ['x'])[0]), 'hero')}</div>
    <div class="pick"><h3>Escolha sua equipe</h3><div class="teams">${DATA.TEAMS.map((x) => `<button class="tcard ${x.id === sel ? 'on' : ''}" data-act="pickTeam" data-id="${x.id}" style="--tc:${x.color}"><b>${x.name}</b><span>${U.ord(x.expect)} em 2026 · motor ${DATA.PU[x.pu].name}${x.works ? ' (fábrica)' : ''}</span><em>${tag(x.expect)}</em></button>`).join('')}
      <button class="tcard new ${sel === 'custom' ? 'on' : ''}" data-act="pickTeam" data-id="custom" style="--tc:${cu.color}"><b>+ Criar equipe</b><span>Nova inscrição, 12ª do grid</span><em>Do zero</em></button></div>
    ${info}
    <h3>Dificuldade</h3><div class="diffs">${Object.entries(DATA.DIFFICULTY).map(([k, d]) => `<button class="tcard ${UI.sel.diff === k ? 'on' : ''}" data-act="pickDiff" data-id="${k}" style="--tc:${k === 'hard' ? '#ff5a52' : '#3ddc84'}"><b>${d.name}</b><span>${d.desc}</span></button>`).join('')}</div>
    <div class="row"><input id="mgr" placeholder="Seu nome" value="${U.esc(UI.sel.manager)}" data-chg="mgr"> ${h.btn('newGame', sel === 'custom' ? 'Fundar a equipe' : 'Assumir a equipe', 'primary')}</div></div>
  </div>`;
};

UI.gameOver = () => `<div class="title"><div class="hero"><h1>Fim de linha</h1><p>${S.gameOver.reason}</p><p>Temporadas completas: ${S.results.length}.</p>${h.btn('restart', 'Nova carreira', 'primary')}</div></div>`;

UI.top = function () {
  const me = G.me(); const r = G.nextRace();
  const cap = G.capProjection();
  const weeksTo = r ? r.week - S.week : null;
  const unread = S.inbox.filter((m) => !m.read).length;
  let action = '';
  if (!S.wk) {
    if (r && weeksTo <= 0) action = h.btn('goGP', `Ir para o GP · ${r.name} ›`, 'primary');
    else if (r) action = `${h.btn('week', 'Avançar 1 semana')} ${h.btn('toGP', `Avançar até o GP (${weeksTo} sem.) ›`, 'primary')}`;
    else action = h.btn('endSeason', 'Encerrar temporada ›', 'primary');
  }
  return `<header class="top" style="--tc:${me.color}">
    <div class="brand"><i style="background:${me.color}"></i><div><b>${U.esc(me.name)}</b><small>${U.esc(S.manager)} · ${S.season} · semana ${S.week}</small></div></div>
    <div class="kpis">
      <div><small>Caixa</small><b class="${me.cash < 0 ? 'bad' : ''}">${U.money(me.cash)}</b></div>
      <div><small>Teto de gastos (projeção)</small><b class="${cap.committed > cap.cap ? 'bad' : ''}">${U.money(cap.committed)} / ${U.money(cap.cap)}</b></div>
      <div><small>Construtores</small><b>${U.ord(G.teamPos(me.id))} · ${me.points} pts</b></div>
      <div><small>Diretoria</small><b class="${S.my.confidence < 30 ? 'bad' : ''}">${Math.round(S.my.confidence)}/100</b></div>
      <div><small>Próximo</small><b>${r ? r.name + (weeksTo > 0 ? ` em ${weeksTo} sem.` : ' · esta semana') : '—'}</b></div>
    </div>
    <div class="acts">${action}${!S.wk ? `<button class="btn ghost icon" data-act="tab" data-tab="inbox" title="Mensagens">✉${unread ? `<em>${unread}</em>` : ''}</button><button class="btn ghost icon" data-act="menu" title="Menu">☰</button>` : ''}</div>
  </header>`;
};

UI.nav = () => TABS.map(([id, name]) => `<button class="${UI.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}">${name}${id === 'inbox' && S.inbox.some((m) => !m.read) ? ` <em>${S.inbox.filter((m) => !m.read).length}</em>` : ''}</button>`).join('');

UI.page = function () {
  switch (UI.tab) {
    case 'home': return UI.home();
    case 'dev': return UI.dev();
    case 'parts': return UI.parts();
    case 'car': return UI.car();
    case 'drivers': return UI.drivers();
    case 'staff': return UI.staff();
    case 'finance': return UI.finance();
    case 'calendar': return UI.calendar();
    case 'standings': return UI.standings();
    case 'inbox': return UI.inbox();
  }
  return '';
};

// ---------- Visão geral ----------
UI.warnings = function () {
  const m = S.my; const out = [];
  const atr = G.atrWeekly();
  if (m.idle.wt > atr.wt * 0.25 && S.week > 1) out.push(['warn', `Túnel ocioso: ${Math.round(m.idle.wt)} corridas e ${Math.round(m.idle.cfd)} unidades de CFD não foram usadas na última semana. A cota não acumula.`, 'dev']);
  const cap = G.capProjection();
  if (cap.committed > cap.cap) out.push(['bad', `A projeção estoura o teto em ${U.money(cap.committed - cap.cap)}. Corte funcionários, encomendas ou reparos.`, 'finance']);
  m.pus.forEach((units, i) => { const u = units[m.puFit[i]]; if (u.km > 4200) out.push(['warn', `UP do carro ${i + 1} com ${Math.round(u.km)} km: perda de potência e risco de quebra crescentes.`, 'car']); });
  for (const type of PART_TYPES) {
    const sp = G.latestSpec(type);
    if (!sp.base && sp.stock === 0 && !m.orders.some((o) => o.specId === sp.id)) out.push(['info', `${sp.name} está projetada, mas não foi encomendada.`, 'parts']);
  }
  const exp = G.myDrivers().filter((d) => d.end <= S.season && !d.futureTeam);
  if (exp.length && S.raceIdx > 10) out.push(['warn', `Contrato de ${exp.map((d) => d.name).join(' e ')} termina em ${S.season}.`, 'drivers']);
  if (S.raceIdx > S.calendar.length * 0.55 && m.nextShare < 0.3) out.push(['info', 'A temporada passou da metade e só ' + U.pct(m.nextShare) + ' do túnel vai para o carro do ano que vem. Projetos do carro atual não passam para o próximo chassi.', 'dev']);
  if (m.rookieFP.some((n) => n < DATA.RULES.rookieFP) && S.raceIdx > 16) out.push(['warn', 'Falta cumprir a cota de TL1 com piloto novato (2 por carro).', 'drivers']);
  const designing = m.projects.filter((p) => !p.parentProj).length;
  if (!designing) out.push(['warn', 'Nenhum projeto em andamento no centro técnico.', 'dev']);
  return out;
};


// foto 3D do carro (estúdio); enquanto carrega, mostra um espaço reservado
UI.carShot = function (teamId, color, number, cls = '') {
  const key = [teamId, color, number, O3.quality].join('|');
  if (O3._shots && O3._shots[key]) return `<img class="carshot ${cls}" src="${O3._shots[key]}" alt="Carro da equipe">`;
  if (O3.failed || UI._shotFail === key) return `<div class="carshot ph off ${cls}" style="--tc:${color}"><b>${number}</b></div>`;
  if (!UI._shotP || UI._shotP !== key) { UI._shotP = key; O3.studio(teamId, color, number).then(() => { UI._shotP = null; UI.render(); }).catch(() => { UI._shotP = null; UI._shotFail = key; UI.render(); }); }
  return `<div class="carshot ph ${cls}"><span>Preparando o carro…</span></div>`;
};

UI.home = function () {
  const me = G.me(); const r = G.nextRace(); const st = G.standings();
  const warns = UI.warnings();
  const drs = G.myDrivers();
  const atr = G.atrWeekly();
  const weeksTo = r ? r.week - S.week : 0;
  const hero = `<section class="hhero" style="--tc:${me.color}"><div class="hh-txt"><div class="kicker">Temporada ${S.season} · semana ${S.week}</div><h1>${U.esc(me.name)}</h1>
    <div class="hh-kpi"><div><b>${U.ord(G.teamPos(me.id))}</b><small>construtores</small></div><div><b>${me.points}</b><small>pontos</small></div><div><b>${r ? U.esc(r.name) : '—'}</b><small>${r ? (weeksTo > 0 ? `próximo GP em ${weeksTo} sem.` : 'GP desta semana') : 'temporada encerrada'}</small></div></div>
    <p class="hh-drv">${drs.map((d) => `<span><i>${O3.carNumber(d.name)}</i>${U.esc(d.name)}</span>`).join('')}</p></div>
    ${UI.carShot(me.id, me.color, drs[0] ? O3.carNumber(drs[0].name) : 1, 'home')}</section>`;
  return `${hero}<div class="grid g3">
    ${h.card('Prioridades', warns.length ? `<ul class="warns">${warns.map(([c, t, tab]) => `<li class="${c}" data-act="tab" data-tab="${tab}">${t}</li>`).join('')}</ul>` : '<p class="muted">Nada urgente. Bom momento para planejar o próximo pacote.</p>', 'span2')}
    ${h.card('Próxima etapa', r ? `<div class="big">${r.name}</div><p class="muted">${r.circuit} · ${r.laps} voltas · ${r.km} km · ${r.comps}</p><div class="mapsm">${UI.trackSvg(r.id)}</div>${UI.trackProfile(r)}` : '<p>Temporada encerrada.</p>')}
    ${h.card('Sua equipe', `<div class="stats">${h.stat('Meta da diretoria', U.ord(me.expect))}${h.stat('ATR', U.pct(me.atr), `${atr.wt.toFixed(1)} corridas de túnel/sem`)}${h.stat('Correlação estimada', S.my.corrEst.toFixed(2), 'fator túnel→pista')}${h.stat('Projetos', S.my.projects.length, `máx. ${G.maxConcurrent()} simultâneos`)}</div>
      <div class="drs">${drs.map((d) => `<div><b>${U.esc(d.name)}</b> <small>${d.stats.points} pts · moral ${Math.round(d.morale)}</small></div>`).join('')}</div>`)}
    ${h.card('Construtores', `<table class="tbl">${st.map((t, i) => `<tr class="${t.id === me.id ? 'me' : ''}"><td>${i + 1}</td><td>${h.team(t)}</td><td class="r">${t.points}</td></tr>`).join('')}</table>`)}
    ${h.card('Mensagens recentes', `<ul class="msgs">${S.inbox.slice(0, 6).map((m) => `<li class="${m.type} ${m.read ? '' : 'unread'}" data-act="openMsg" data-id="${m.id}"><small>S${m.week}</small> ${m.title}</li>`).join('')}</ul>`)}
  </div>`;
};

// Mapa do circuito (traçado real). cars: true adiciona os carros animados.
UI.trackSvg = function (tid, opts = {}) {
  const c = DATA.CIRCUITS[tid]; if (!c) return '';
  const pad = 70;
  return `<svg class="tmap ${opts.cls || ''}" ${opts.id ? `id="${opts.id}"` : ''} viewBox="${-pad} ${-pad} ${c.w + pad * 2} ${c.h + pad * 2}" data-vb="${-pad} ${-pad} ${c.w + pad * 2} ${c.h + pad * 2}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Traçado do circuito">
    <path class="trk-edge" d="${c.d}"/><path class="trk" d="${c.d}"/>
    <g class="sf"><rect x="-6" y="-30" width="12" height="60"/><rect x="-6" y="-30" width="6" height="12" class="ck"/><rect x="0" y="-18" width="6" height="12" class="ck"/><rect x="-6" y="-6" width="6" height="12" class="ck"/><rect x="0" y="6" width="6" height="12" class="ck"/><rect x="-6" y="18" width="6" height="12" class="ck"/></g>
    <path class="dir" d="M-16 -14 L18 0 L-16 14 Z"/>
    ${opts.cars ? '<g class="cars"></g>' : ''}
  </svg>`;
};

// Posiciona a linha de chegada e a seta de sentido em todos os mapas da tela
UI.decorateMaps = function () {
  for (const svg of document.querySelectorAll('svg.tmap')) {
    const p = svg.querySelector('path.trk'); if (!p || svg.dataset.dec) continue;
    const len = p.getTotalLength(); svg._len = len; svg._path = p;
    const a = p.getPointAtLength(0), b = p.getPointAtLength(6);
    const ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
    svg.querySelector('.sf').setAttribute('transform', `translate(${a.x} ${a.y}) rotate(${ang})`);
    const c = p.getPointAtLength(len * 0.035), d2 = p.getPointAtLength(len * 0.035 + 6);
    svg.querySelector('.dir').setAttribute('transform', `translate(${c.x} ${c.y}) rotate(${Math.atan2(d2.y - c.y, d2.x - c.x) * 180 / Math.PI})`);
    svg.dataset.dec = '1';
  }
};

UI.trackProfile = function (tr) {
  const keys = [['lowDF', 'Curvas lentas'], ['highDF', 'Curvas rápidas'], ['drag', 'Eficiência'], ['mech', 'Mecânica'], ['power', 'Motor']];
  return `<div class="prof">${keys.map(([k, n]) => `<div><span>${n}</span>${h.bar(tr.w[k], 2)}<b>${tr.w[k].toFixed(1)}</b></div>`).join('')}
    <div><span>Desgaste</span>${h.bar(tr.deg, 1.7, 'red')}<b>${tr.deg.toFixed(1)}</b></div><div><span>Ultrapassagem</span>${h.bar(tr.ov, 1, 'grn')}<b>${Math.round(tr.ov * 10)}</b></div><div><span>Ondulações</span>${h.bar(tr.bumpy, 1, 'amb')}<b>${Math.round(tr.bumpy * 10)}</b></div></div>`;
};

// ---------- Engenharia ----------
UI.dev = function () {
  const m = S.my; const me = G.me(); const atr = G.atrWeekly();
  const np = UI.sel.np;
  if (!DATA.PARTS[np.type].dirs[np.dir]) np.dir = Object.keys(DATA.PARTS[np.type].dirs)[0];
  const opts = G.parentOptions(np.type);
  if (!opts.some((o) => o.id === np.parent)) np.parent = G.defaultParent(np.type);
  const pv = G.projectPreview(np.type, np.dir, np.amb, np.parent);
  const eff = 0.8 + me.staff.aero.rating / 250;
  const deltaLine = (k, v, unit = 'ms') => Math.abs(v) < 0.05 ? '' : `<div><span>${DATA.ATTRS[k] ? DATA.ATTRS[k].name : k}</span><b class="${v > 0 ? 'good' : 'bad'}">${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(unit === 'ms' ? 0 : 2)} ${unit}</b></div>`;
  const ranked = m.projects.filter((p) => !p.parentProj);
  const maxC = G.maxConcurrent();
  return `<div class="grid g2">
    ${h.card('Recursos aerodinâmicos (ATR) ' + h.tip('Regra real: o tempo de túnel e de CFD é proporcional à classificação. Quem lidera tem 70% da cota; o último, 120%. Recalculado no meio do ano.'), `
      <div class="stats">${h.stat('Túnel / semana', atr.wt.toFixed(1), 'corridas')}${h.stat('CFD / semana', Math.round(atr.cfd), 'unidades')}${h.stat('Rendimento aero', '×' + eff.toFixed(2), 'chefe de aerodinâmica')}${h.stat('Ociosos (últ. sem.)', `${Math.round(m.idle.wt)} / ${Math.round(m.idle.cfd)}`, 'túnel / CFD', m.idle.wt > atr.wt * 0.25 ? 'warn' : '')}</div>
      <label class="slider">Carro do próximo ano: <b>${U.pct(m.nextShare)}</b> dos recursos
        <input type="range" min="0" max="1" step="0.05" value="${m.nextShare}" data-chg="nextShare"></label>
      <div class="row">Filosofia do próximo carro ${h.sel('nextFocus', [['bal', 'Equilibrado'], ['df', 'Máxima carga'], ['eff', 'Eficiência/reta'], ['mech', 'Mecânica e pneus']], m.nextFocus)}
      <span class="muted">Progresso acumulado: ${m.nextPts.toFixed(1)} pacotes-equivalentes</span></div>
      <p class="muted small">Projetos do carro atual morrem no fim do ano. ${(S.season + 1 - S.regsStart) % DATA.RULES.regsCycle === 0 ? '<b class="warn">Ano que vem tem regulamento novo: o carro atual quase não serve de base.</b>' : 'Dentro do mesmo regulamento, ~93% do carro passa para o próximo chassi.'}</p>`)}
    ${h.card('Novo projeto', `
      <div class="form">
        <label>Componente ${h.sel('np.type', PART_TYPES.map((t) => [t, DATA.PARTS[t].name]), np.type)}</label>
        <label>Direção ${h.sel('np.dir', Object.entries(DATA.PARTS[np.type].dirs).map(([k, d]) => [k, d.name]), np.dir)}</label>
        <label>Ambição ${h.sel('np.amb', Object.entries(DATA.AMBITION).map(([k, a]) => [k, a.name]), np.amb)}</label>
        <label>Base ${h.sel('np.parent', opts.map((o) => [o.id, o.name]), np.parent)}</label>
      </div>
      <div class="preview">
        <div class="pv-main"><small>Ganho estimado</small><b>${U.ms(pv.total)}</b><span>± ${Math.round(Math.abs(pv.total) * pv.sigma)} ms (1σ)</span></div>
        <div class="pv-lines">${AERO_KEYS.map((k) => deltaLine(k, pv.est[k])).join('')}${deltaLine('Desgaste de pneus', pv.est.tyre, '%')}${deltaLine('Janela operacional', pv.est.win * 100, 'pts')}${pv.est.kg ? `<div><span>Peso</span><b class="${pv.est.kg < 0 ? 'good' : 'bad'}">${pv.est.kg.toFixed(1)} kg</b></div>` : ''}${deltaLine('Arrefecimento', pv.est.cool * 100, 'pts')}</div>
        <div class="pv-req"><span>${pv.reqWT} corridas de túnel</span><span>${pv.reqCFD} un. CFD</span><span>mín. ${pv.weeks} semanas</span><span>${U.money(pv.unitCost)}/unidade</span></div>
        ${pv.parentIsProj ? `<p class="muted small">Encadeado: começa quando ${U.esc(pv.parent.name)} sair do túnel e herda o resultado real dela — inclusive se ela não correlacionar.</p>` : ''}
        ${np.amb === 'agg' ? '<p class="warn small">Projetos agressivos têm mais chance de não correlacionar e costumam estreitar a janela de acerto.</p>' : ''}
      </div>
      ${h.btn('startProject', 'Iniciar projeto', 'primary')}`)}
    ${h.card(`Projetos em andamento <small class="muted">(${Math.min(ranked.length, maxC)} de ${maxC} ativos; ordem = prioridade)</small>`, m.projects.length ? `<table class="tbl proj">${m.projects.map((p, i) => {
      const prog = Math.min(p.doneWT / p.reqWT, p.doneCFD / p.reqCFD);
      const activeIdx = ranked.indexOf(p);
      const status = p.parentProj ? `aguarda ${U.esc((m.projects.find((x) => x.id === p.parentProj) || {}).name || 'projeto anterior')}` : activeIdx >= maxC ? 'na fila (capacidade de engenharia)' : `${Math.round(p.doneWT)}/${p.reqWT} túnel · ${Math.round(p.doneCFD)}/${p.reqCFD} CFD`;
      return `<tr><td><b>${U.esc(p.name)}</b><br><small class="muted">${DATA.PARTS[p.type].dirs[p.dir].name} · ${DATA.AMBITION[p.amb].name}</small></td><td>${U.ms(U.sum(AERO_KEYS, (k) => p.est[k]))}</td><td class="w40">${h.bar(prog, 1)}<small class="muted">${status}</small></td><td class="r nowrap">${h.btn('projUp', '↑', 'ghost sm', { id: p.id })}${h.btn('projDown', '↓', 'ghost sm', { id: p.id })}${h.btn('projCancel', '✕', 'ghost sm', { id: p.id })}</td></tr>`;
    }).join('')}</table>` : '<p class="muted">Nenhum projeto. O túnel parado é cota jogada fora.</p>', 'span2')}
    ${h.card('Como funciona a correlação', `<p class="small">Toda peça sai do túnel com uma <b>estimativa</b>. O ganho real só aparece na pista, e só é <b>medido</b> se você gastar um treino livre em “Correlação aerodinâmica”. Equipes com túnel ruim superestimam sistematicamente; cada medição ajusta o fator de correlação estimado (hoje ${S.my.corrEst.toFixed(2)}), que corrige as próximas estimativas. Projetos novos partem da peça-base escolhida — se ela não funcionou, o defeito vai junto.</p>`, 'span2')}
  </div>`;
};

// ---------- Produção ----------
UI.parts = function () {
  const m = S.my;
  return `<div class="grid g1">
    ${m.orders.length ? h.card('Na fábrica', `<table class="tbl">${m.orders.map((o) => `<tr><td>${U.esc(o.name)}</td><td>${o.qty} un.</td><td>${U.money(o.cost)}</td><td>${o.weeks} semana(s)</td></tr>`).join('')}</table>`) : ''}
    ${PART_TYPES.map((type) => {
      const specs = m.parts[type];
      return h.card(DATA.PARTS[type].name, `<table class="tbl parts"><tr><th>Especificação</th><th>Estimado</th><th>Medido</th><th>Estoque</th><th>Carro 1</th><th>Carro 2</th><th>Encomendar</th></tr>${specs.slice().reverse().map((sp) => {
        const est = U.sum(AERO_KEYS, (k) => sp.est[k]);
        const meas = sp.known ? U.sum(AERO_KEYS, (k) => sp.tru[k]) : null;
        const o = UI.sel.order[sp.id] || { qty: 2, rush: false };
        const q = sp.base ? null : G.orderQuote(type, sp.id, o.qty, o.rush);
        const extra = [sp.tru.win && sp.known ? `janela ${sp.tru.win > 0 ? '+' : ''}${(sp.tru.win * 100).toFixed(0)}` : '', sp.est.tyre ? `pneus −${sp.est.tyre.toFixed(1)}%` : '', sp.est.kg ? `${sp.est.kg.toFixed(1)} kg` : '', sp.feel ? `piloto: ${sp.feel}` : ''].filter(Boolean).join(' · ');
        return `<tr><td><b>${U.esc(sp.name)}</b>${sp.dir ? `<br><small class="muted">${DATA.PARTS[type].dirs[sp.dir].name}${extra ? ' · ' + extra : ''}</small>` : ''}</td>
          <td>${sp.base ? '—' : U.ms(est)}</td><td>${sp.base ? 'base' : meas === null ? '<span class="muted">não medido</span>' : `<b class="${meas >= est * 0.85 ? 'good' : meas > 0 ? 'warn' : 'bad'}">${U.ms(meas)}</b>`}</td>
          <td>${sp.base ? '∞' : sp.stock}</td>
          <td>${m.fitted[0][type] === sp.id ? '●' : ''}</td><td>${m.fitted[1][type] === sp.id ? '●' : ''}</td>
          <td>${sp.base ? '' : `<span class="order">${h.sel('orderQty', [1, 2, 3, 4, 6].map((n) => [n, n + ' un.']), o.qty, `data-id="${sp.id}"`)}<label class="chk"><input type="checkbox" data-chg="orderRush" data-id="${sp.id}" ${o.rush ? 'checked' : ''}> urgente</label>${h.btn('order', `${U.money(q.cost)} · ${q.weeks} sem.`, 'sm', { id: sp.id, type })}</span>`}</td></tr>`;
      }).join('')}</table>`);
    }).join('')}
    <p class="muted small">Cada carro precisa de uma unidade instalada; batidas destroem peças (asas dianteiras com frequência). Sem estoque, o carro volta para a especificação anterior. Levar uma peça nova só para um carro é possível — mas o outro piloto vai notar.</p>
  </div>`;
};

// ---------- Carro e rivais ----------
UI.car = function () {
  const m = S.my; const me = G.me();
  const car = G.myCar(0, false);
  const an = m.analysis;
  const ranks = AERO_KEYS.map((k) => {
    if (!an) return null;
    const vals = S.teams.map((t) => ({ id: t.id, v: an.est[t.id][k] })).sort((a, b) => b.v - a.v);
    return { k, rank: vals.findIndex((x) => x.id === me.id) + 1, best: vals[0].v, mine: an.est[me.id][k], avg: U.avg(vals, (x) => x.v) };
  });
  const upcoming = S.calendar.slice(S.raceIdx, S.raceIdx + 6);
  return `<div class="grid g2">
    ${h.card('Seu carro (estimativa interna)', `<div class="prof">${AERO_KEYS.map((k) => `<div><span>${DATA.ATTRS[k].name}</span>${h.bar(car[k], S.ceiling)}<b>${Math.round(car[k])}</b></div>`).join('')}</div>
      <div class="stats">${h.stat('Janela operacional', Math.round(car.window * 100), 'estreita = acerto mais difícil, sofre em ondulações')}${h.stat('Peso acima do mínimo', car.weight.toFixed(1) + ' kg', '≈0,03 s/kg por volta')}${h.stat('Arrefecimento', Math.round(car.cooling * 100), 'pistas quentes e México exigem mais')}${h.stat('Gestão de pneus', '−' + car.tyre.toFixed(1) + '%', 'desgaste')}</div>
      <p class="muted small">Teto conceitual atual do regulamento ≈ ${Math.round(S.ceiling)} por área. Quanto mais perto, menor o retorno de cada projeto.</p>`)}
    ${h.card('Análise de GPS dos rivais' + (an ? ` <small class="muted">após ${an.track}</small>` : ''), an ? `<table class="tbl"><tr><th>Área</th><th>Sua posição</th><th>Você</th><th>Melhor</th><th>Média</th></tr>${ranks.map((r) => `<tr><td>${DATA.ATTRS[r.k].name}</td><td><b>${U.ord(r.rank)}</b></td><td>${Math.round(r.mine)}</td><td>${Math.round(r.best)}</td><td>${Math.round(r.avg)}</td></tr>`).join('')}</table>
      <h4>Ritmo de corrida (30º percentil das voltas limpas)</h4><table class="tbl">${an.pace.map((p, i) => `<tr class="${p.team === me.id ? 'me' : ''}"><td>${i + 1}</td><td>${h.team(G.team(p.team))}</td><td class="r">${i ? U.gap(p.gap) : 'ref.'}</td></tr>`).join('')}</table><p class="muted small">Estimativas por traçado de velocidade/GPS: margem de erro de ~50 ms por área.</p>` : '<p class="muted">Disponível depois da primeira corrida.</p>')}
    ${h.card('Unidades de potência', `<p class="small">Cota: ${DATA.RULES.puPerSeason} por piloto na temporada. A partir da 5ª, punição de 10 posições no grid. Potência cai e o risco de quebra sobe com a quilometragem.</p>
      <label class="chk"><input type="checkbox" data-chg="oldPuFP" ${m.oldPuFP ? 'checked' : ''}> Usar a UP mais rodada nos treinos livres (poupa a de corrida)</label>
      ${G.myDrivers().map((d, i) => `<h4>${U.esc(d.name)}</h4><div class="pus">${m.pus[i].map((u, j) => `<span class="pu ${m.puFit[i] === j ? 'on' : ''} ${u.km > 4200 ? 'old' : ''}">#${u.n}<b>${Math.round(u.km)} km</b></span>`).join('')}</div>`).join('')}
      <p class="muted small">Fornecedor: ${S.pu[me.pu].name}${me.works ? ' (equipe de fábrica)' : ` · aluguel ${U.money(S.pu[me.pu].lease)}/ano`}. Troca de UP é feita na preparação do GP.</p>`)}
    ${h.card('Próximas pistas: o que pesa', `<table class="tbl small"><tr><th>GP</th><th>Lentas</th><th>Rápidas</th><th>Efic.</th><th>Mec.</th><th>Motor</th><th>Desg.</th></tr>${upcoming.map((t) => `<tr><td>${t.name}</td>${['lowDF', 'highDF', 'drag', 'mech', 'power'].map((k) => `<td class="${t.w[k] >= 1.4 ? 'hi' : t.w[k] <= 0.5 ? 'lo' : ''}">${t.w[k].toFixed(1)}</td>`).join('')}<td>${t.deg.toFixed(1)}</td></tr>`).join('')}</table><p class="muted small">Multiplicadores: 1,0 = pista neutra. Leve asa traseira de baixo arrasto para Monza, Baku e Las Vegas.</p>`)}
  </div>`;
};

// ---------- Pilotos ----------
UI.driverCard = function (d, mine) {
  const ov = G.overall(d);
  return `<div class="dcard ${mine ? 'mine' : ''}"><div class="dh"><b>${U.esc(d.name)}</b><small>${d.nat} · ${d.age} anos · geral ${Math.round(ov)} · potencial ${d.pot}</small></div>
    <div class="attrs">${[['pace', 'Velocidade'], ['craft', 'Disputa'], ['tyre', 'Pneus'], ['cons', 'Consistência'], ['wet', 'Chuva'], ['fb', 'Feedback']].map(([k, n]) => `<div><span>${n}</span>${h.attr(d[k])}</div>`).join('')}</div>
    <div class="dfoot">${d.team ? `Contrato até ${d.end} · ${U.money(d.salary)}/ano` : 'Livre'}${mine ? ` · moral ${Math.round(d.morale)}` : ''}${d.futureTeam ? ` · <b class="good">assinado com ${G.team(d.futureTeam).name} para ${S.season + 1}</b>` : ''}${d.leaving ? ' · <span class="warn">de saída</span>' : ''}</div></div>`;
};

UI.drivers = function () {
  const mine = G.myDrivers();
  const next = G.mySeatsNextYear();
  const market = S.drivers.filter((d) => d.team !== S.myTeam && !d.futureTeam).sort((a, b) => G.overall(b) - G.overall(a));
  return `<div class="grid g2">
    ${h.card('Seus pilotos', mine.map((d, i) => UI.driverCard(d, true) + `<div class="row">${d.end <= S.season && !d.futureTeam ? h.btn('offer', 'Renovar contrato', 'sm', { id: d.id }) : ''} ${d.end > S.season && !d.leaving ? h.btn('release', 'Dispensar ao fim do ano', 'ghost sm', { id: d.id }) : ''} <span class="muted small">TL1 com novato: ${S.my.rookieFP[i]}/${DATA.RULES.rookieFP}</span></div>`).join(''))}
    ${h.card(`Mercado para ${S.season + 1} <small class="muted">(${next.length}/2 vagas preenchidas)</small>`, `<p class="muted small">Pilotos com contrato vencendo agora assinam para o próximo ano. Quem tem contrato longo exige multa rescisória da equipe atual. Pilotos de ponta não vão para equipes sem perspectiva, a não ser por muito dinheiro.</p>
      <table class="tbl"><tr><th>Piloto</th><th>Idade</th><th>Geral</th><th>Pot.</th><th>Situação</th><th>Pede</th><th></th></tr>${market.slice(0, 26).map((d) => `<tr><td>${h.drv(d)}</td><td>${d.age}</td><td>${h.attr(G.overall(d))}</td><td>${d.pot}</td><td class="small">${d.team ? (d.end <= S.season || d.leaving ? 'contrato acaba' : 'até ' + d.end) : 'livre'}</td><td>${U.money(G.salaryDemand(d))}</td><td>${h.btn('offer', 'Proposta', 'sm', { id: d.id })}</td></tr>`).join('')}</table>`)}
  </div>`;
};

// ---------- Equipe técnica ----------
UI.staff = function () {
  const me = G.me(); const m = S.my;
  const split = G.staffCapSplit();
  return `<div class="grid g2">
    ${h.card('Liderança técnica', `<table class="tbl">${Object.entries(me.staff).map(([role, st]) => `<tr><td><b>${DATA.STAFF_ROLES[role].name}</b><br><small class="muted">${DATA.STAFF_ROLES[role].desc}</small></td><td>${U.esc(st.name)}${st.pending ? `<br><small class="good">${U.esc(st.pending.name)} (${st.pending.rating}) chega em ${st.pending.garden} sem.</small>` : ''}</td><td>${h.attr(st.rating)}</td><td>${U.money(st.salary)}</td></tr>`).join('')}</table>
      <p class="muted small">As 3 maiores remunerações (${U.money(split.outCap)}/ano) ficam fora do teto de gastos, como no regulamento; o resto (${U.money(split.inCap)}) entra.</p>`)}
    ${h.card('Fábrica e operação', `<label class="slider">Funcionários: <b>${m.hc}</b> · ${U.money(m.hc * 0.085)}/ano no teto · até ${G.maxConcurrent()} projetos simultâneos
      <input type="range" min="500" max="1250" step="10" value="${m.hc}" data-chg="hc"></label>
      <p class="muted small">Contratar custa $20 mil por pessoa; demitir, $35 mil de rescisão (ambos no teto).</p>
      <label class="chk"><input type="checkbox" data-chg="pitTraining" ${m.pitTraining === 'intense' ? 'checked' : ''}> Treino intensivo de pit stop (+$40 mil/semana; melhora a equipe de boxes aos poucos)</label>`)}
    ${h.card('Mercado de profissionais', `<table class="tbl"><tr><th>Nome</th><th>Função</th><th>Aval.</th><th>Origem</th><th>Salário</th><th></th></tr>${S.staffMarket.map((st) => `<tr><td>${U.esc(st.name)}</td><td>${DATA.STAFF_ROLES[st.role].name}</td><td>${h.attr(st.rating)} <small class="muted">(atual ${me.staff[st.role].rating})</small></td><td class="small">${st.team ? G.team(st.team).name + `<br><span class="muted">${st.garden} sem. de gardening leave</span>` : 'disponível'}</td><td>${U.money(st.ask)}</td><td>${h.btn('hire', 'Contratar', 'sm', { id: st.id })}</td></tr>`).join('')}</table>`, 'span2')}
  </div>`;
};

// ---------- Finanças ----------
UI.finance = function () {
  const me = G.me(); const m = S.my; const cap = G.capProjection(); const b = G.weeklyBudget();
  const labels = { staff: 'Folha (no teto)', parts: 'Fabricação de peças', repairs: 'Reparos de batidas', ops: 'Logística de corridas', rnd: 'Operação túnel/CFD', overhead: 'Estrutura e TI' };
  return `<div class="grid g2">
    ${h.card('Teto de gastos ' + S.season, `<div class="capbar"><span style="width:${U.clamp(cap.used / cap.cap * 100, 0, 100)}%" class="used"></span><span style="width:${U.clamp((cap.committed - cap.used) / cap.cap * 100, 0, 100 - cap.used / cap.cap * 100)}%" class="proj"></span></div>
      <p>${U.money(cap.used)} gastos · ${U.money(cap.committed)} projetados · teto ${U.money(cap.cap)} · <b class="${cap.free < 0 ? 'bad' : 'good'}">${cap.free >= 0 ? 'folga' : 'estouro'} de ${U.money(Math.abs(cap.free))}</b></p>
      <table class="tbl">${Object.entries(m.cap).map(([k, v]) => `<tr><td>${labels[k] || k}</td><td class="r">${U.money(v)}</td></tr>`).join('')}</table>
      <p class="muted small">A projeção considera folha, estrutura, uso do túnel e logística até o fim do ano — não inclui peças ainda não encomendadas nem batidas. Estouro até 5%: multa e −10% de túnel. Acima: punição grave e perda de pontos.</p>`)}
    ${h.card('Fluxo de caixa', `<div class="stats">${h.stat('Receita/semana', U.money(b.income))}${h.stat('Custos no teto/sem.', U.money(b.capW))}${h.stat('Fora do teto/sem.', U.money(b.outW), 'pilotos, top 3 salários, UP, marketing')}${h.stat('Caixa', U.money(me.cash))}</div>
      <p class="small">Receita anual: patrocínio ${U.money(U.sum(m.sponsors, (s) => s.value))} · proprietário ${U.money(me.owner)} · prêmio pela ${U.ord(me.prevPos)} posição ${U.money(G.prizeFor(me.prevPos))}.</p>
      <p class="muted small">Equipes pequenas muitas vezes nem conseguem gastar até o teto: o limite real é o caixa.</p>`)}
    ${h.card('Patrocinadores', `<table class="tbl"><tr><th>Marca</th><th>Valor/ano</th><th>Meta</th><th>Atual</th><th>Bônus</th><th>Anos</th></tr>${m.sponsors.map((sp) => { const o = G.sponsorObjective(sp); return `<tr><td>${U.esc(sp.name)}<br><small class="muted">${{ title: 'principal', primary: 'primário', secondary: 'secundário' }[sp.tier]}</small></td><td>${U.money(sp.value)}</td><td class="small">${o.txt}</td><td class="${o.ok ? 'good' : ''}">${o.cur}</td><td>${U.money(sp.bonus)}</td><td>${sp.years}</td></tr>`; }).join('')}</table>`)}
    ${h.card('Instalações (capex) ' + h.tip('Investimento em instalações fica fora do teto, mas tem limite próprio por temporada.'), `<p class="small">Limite da temporada: ${U.money(m.capex)} de ${U.money(DATA.RULES.capexLimit)} usados.</p><table class="tbl">${Object.entries(DATA.FACILITIES).map(([k, f]) => { const q = G.facilityQuote(k); const b2 = m.builds.find((x) => x.fac === k); return `<tr><td><b>${f.name}</b><br><small class="muted">${f.desc}</small></td><td>${h.attr(me.fac[k])}</td><td>${b2 ? `<small>obra: ${b2.weeks} sem.</small>` : h.btn('build', `${U.money(q.cost)} · ${q.weeks} sem.`, 'sm', { fac: k })}</td></tr>`; }).join('')}</table>`)}
  </div>`;
};

// ---------- Calendário / Campeonato / Mensagens ----------
UI.calendar = function () {
  const log = (S.raceLog || []).filter((r) => r.season === S.season);
  return h.card('Calendário ' + S.season, `<table class="tbl"><tr><th>#</th><th>GP</th><th>Circuito</th><th>Semana</th><th>Pneus</th><th>Vencedor</th><th>Seus resultados</th></tr>${S.calendar.map((t, i) => {
    const r = log.find((x) => x.round === i + 1); const mr = S.my.seasonLog.find((x) => x.round === i + 1 && x.track === t.name);
    return `<tr class="${i === S.raceIdx ? 'me' : ''}"><td>${i + 1}</td><td>${t.name}</td><td class="muted">${t.circuit}</td><td>${t.week}</td><td class="small">${t.comps}</td><td>${r ? h.drv(G.driver(r.podium[0]) || { name: '?' }) : ''}</td><td>${mr ? mr.res.map((x) => x.pos ? U.ord(x.pos) : 'Ab.').join(' · ') : ''}</td></tr>`;
  }).join('')}</table>`);
};

UI.standings = function () {
  const ds = G.driverStandings().filter((d) => d.team);
  const hist = S.results.filter((r) => r.constructors);
  return `<div class="grid g2">
    ${h.card('Pilotos', `<table class="tbl"><tr><th>#</th><th>Piloto</th><th>V</th><th>P</th><th class="r">Pts</th></tr>${ds.map((d, i) => `<tr class="${d.team === S.myTeam ? 'me' : ''}"><td>${i + 1}</td><td>${h.drv(d)}</td><td>${d.stats.wins}</td><td>${d.stats.podiums}</td><td class="r">${d.stats.points}</td></tr>`).join('')}</table>`)}
    ${h.card('Construtores', `<table class="tbl">${G.standings().map((t, i) => `<tr class="${t.id === S.myTeam ? 'me' : ''}"><td>${i + 1}</td><td>${h.team(t)}</td><td class="small muted">${S.pu[t.pu].name}</td><td class="r">${t.points}</td></tr>`).join('')}</table>
      ${hist.length ? `<h4>Histórico</h4><table class="tbl">${hist.map((r) => `<tr><td>${r.season}</td><td>Campeão: ${U.esc(r.champion || '')}</td><td>Construtores: ${U.esc(r.constructors[0].name)}</td><td>${r.myPos ? 'Você: ' + U.ord(r.myPos) : ''}</td></tr>`).join('')}</table>` : ''}`)}
  </div>`;
};

UI.inbox = function () {
  return h.card('Mensagens', `<ul class="inbox">${S.inbox.map((m) => `<li class="${m.type} ${m.read ? '' : 'unread'}"><details ${UI.openMsg === m.id ? 'open' : ''} data-act="readMsg" data-id="${m.id}"><summary><small>${m.season} · S${m.week}</small> ${m.title}</summary><div>${m.body}</div></details></li>`).join('')}</ul>`);
};

// ---------- Modal ----------
UI.modalHtml = function () {
  const md = UI.modal; if (!md) return '';
  let body = '';
  if (md.kind === 'offer') {
    const d = G.driver(md.id);
    const busy = d.team && d.team !== S.myTeam && d.end > S.season && !d.leaving;
    const buyout = busy ? +(d.salary * (d.end - S.season) * 0.8).toFixed(1) : 0;
    const seats = G.mySeatsNextYear().filter((x) => x.id !== d.id).length;
    body = `<h3>Proposta para ${U.esc(d.name)}</h3>${UI.driverCard(d, d.team === S.myTeam)}
      <div class="form"><label>Salário anual ($M) <input type="number" step="0.1" min="0.5" value="${md.salary}" data-chg="m.salary"></label>
      <label>Anos ${h.sel('m.years', [[1, '1'], [2, '2'], [3, '3']], md.years)}</label>
      <label>Status ${h.sel('m.status', [['equal', 'Igualdade'], ['lead', 'Primeiro piloto']], md.status)}</label></div>
      <p class="small">Pedida estimada: ${U.money(G.salaryDemand(d))}. ${buyout ? `Multa rescisória com a ${G.team(d.team).name}: <b>${U.money(buyout)}</b>.` : ''} ${seats >= 2 && d.team !== S.myTeam ? '<b class="bad">Você já tem dois pilotos confirmados para o ano que vem.</b>' : ''}</p>
      ${md.result ? `<p class="${md.result.ok ? 'good' : 'warn'}">${md.result.text}</p>` : ''}
      <div class="row">${md.result && md.result.ok ? h.btn('closeModal', 'Fechar', 'primary') : `${h.btn('sendOffer', 'Enviar proposta', 'primary', { buyout })} ${h.btn('closeModal', 'Cancelar', 'ghost')}`}</div>`;
  }
  if (md.kind === 'menu') {
    body = `<h3>Menu</h3><div class="col">${h.btn('save', 'Salvar agora')} ${h.btn('export', 'Exportar save (arquivo)')} <label class="btn ghost">Importar save<input type="file" accept=".json" data-chg="import" hidden></label> ${h.btn('restart', 'Nova carreira (apaga o save)', 'bad')} ${h.btn('closeModal', 'Fechar', 'ghost')}</div>`;
  }
  if (md.kind === 'msg') {
    const m = S.inbox.find((x) => x.id === md.id);
    body = `<h3>${m.title}</h3><div class="msgbody">${m.body}</div><div class="row">${h.btn('closeModal', 'Fechar', 'primary')}</div>`;
  }
  return `<div class="modal" data-act="modalBg"><div class="mbox">${body}</div></div>`;
};

// ---------- Ações ----------
UI.act = function (act, ds, el, ev) {
  switch (act) {
    case 'pickTeam': UI.sel.newTeam = ds.id; break;
    case 'pickDiff': UI.sel.diff = ds.id; break;
    case 'newGame': {
      const cu = UI.sel.custom;
      if (UI.sel.newTeam === 'custom') {
        if (cu.drivers[0] === cu.drivers[1]) { UI.flash('Escolha dois pilotos diferentes.', 'warn'); return; }
        G.newGame('cus', UI.sel.manager || 'Chefe de equipe', { diff: UI.sel.diff, custom: { ...cu, name: cu.name.trim() || 'Minha Equipe' } });
      } else G.newGame(UI.sel.newTeam, UI.sel.manager || 'Chefe de equipe', { diff: UI.sel.diff });
      UI.tab = 'home'; break;
    }
    case 'continue': G.load(); break;
    case 'wipe': G.wipe(); break;
    case 'restart': G.wipe(); S = null; UI.modal = null; break;
    case 'tab': UI.tab = ds.tab; UI.resetScroll = true; break;
    case 'menu': UI.modal = { kind: 'menu' }; break;
    case 'save': G.save(); UI.modal = null; UI.flash('Jogo salvo.'); return;
    case 'export': UI.exportSave(); return;
    case 'closeModal': UI.modal = null; break;
    case 'modalBg': if (ev && el === ev.target) UI.modal = null; else return; break;
    case 'week': G.advanceWeek(); UI.afterAdvance(); break;
    case 'toGP': { let n = 0; while (!G.isRaceWeek() && G.nextRace() && n++ < 60 && !S.gameOver) G.advanceWeek(); UI.afterAdvance(); break; }
    case 'endSeason': { let n = 0; while (S.raceIdx >= S.calendar.length && n++ < 60) G.advanceWeek(); UI.tab = 'inbox'; UI.openMsg = S.inbox[0] && S.inbox[0].id; break; }
    case 'goGP': { W.start(); const msgs = W.validateFit(); if (msgs.length) UI.flash(msgs.join(' '), 'warn'); UI.resetScroll = true; break; }
    case 'openMsg': { const m = S.inbox.find((x) => x.id === ds.id); m.read = true; UI.modal = { kind: 'msg', id: ds.id }; break; }
    case 'readMsg': { const m = S.inbox.find((x) => x.id === ds.id); if (m && !m.read) { m.read = true; UI.openMsg = m.id; G.save(); } return; }
    case 'startProject': { const np = UI.sel.np; const p = G.startProject(np.type, np.dir, np.amb, np.parent); np.parent = null; UI.flash(`${p.name} entrou na fila do centro técnico.`); G.save(); return; }
    case 'projUp': G.moveProject(ds.id, -1); break;
    case 'projDown': G.moveProject(ds.id, 1); break;
    case 'projCancel': G.cancelProject(ds.id); break;
    case 'order': { const o = UI.sel.order[ds.id] || { qty: 2, rush: false }; const r = G.orderParts(ds.id, ds.type, o.qty, o.rush); G.save(); UI.flash(`Encomenda feita: ${U.money(r.cost)}, ${r.weeks} semana(s).`); return; }
    case 'offer': { const d = G.driver(ds.id); UI.modal = { kind: 'offer', id: d.id, salary: G.salaryDemand(d), years: 2, status: 'equal', result: null }; break; }
    case 'sendOffer': {
      const md = UI.modal; const d = G.driver(md.id);
      const seats = G.mySeatsNextYear().filter((x) => x.id !== d.id).length;
      if (seats >= 2 && d.team !== S.myTeam) { md.result = { ok: false, text: 'Sem vaga: dispense um piloto antes.' }; break; }
      const res = G.evaluateOffer(d, +md.salary, +md.years, md.status);
      if (res.ok) { G.signDriver(d, +md.salary, +md.years, md.status, +ds.buyout || 0); G.msg('Contrato assinado', res.text, 'good'); G.save(); }
      else { d.morale = d.team === S.myTeam ? Math.max(0, d.morale - 3) : d.morale; }
      md.result = res; break;
    }
    case 'release': { const d = G.driver(ds.id); const cost = d.salary * (d.end - S.season) * 0.5; G.spend('other', cost, false); d.end = S.season; d.leaving = true; G.msg('Piloto dispensado', `${d.name} deixará a equipe no fim de ${S.season}. Acordo: ${U.money(cost)}.`, 'info'); G.save(); break; }
    case 'hire': { const st = S.staffMarket.find((x) => x.id === ds.id); G.hireStaff(st); G.save(); break; }
    case 'build': { const r = G.buildFacility(ds.fac); G.save(); UI.flash(r.text, r.ok ? '' : 'warn'); return; }
    default: if (W_UI[act]) { if (W_UI[act](ds, el) === false) return; } else return;
  }
  UI.render();
};

UI.afterAdvance = function () {
  const urgent = S.inbox.find((m) => !m.read && m.week === S.week && (m.type === 'bad' || m.title.startsWith('Balanço')));
  if (urgent) { urgent.read = true; UI.modal = { kind: 'msg', id: urgent.id }; }
};

UI.chg = function (key, val, el) {
  const ds = el.dataset;
  switch (key) {
    case 'mgr': UI.sel.manager = val; return;
    case 'cu.name': UI.sel.custom.name = val; return;
    case 'cu.base': UI.sel.custom.base = val; return;
    case 'cu.color': UI.sel.custom.color = val; break;
    case 'cu.pu': UI.sel.custom.pu = val; break;
    case 'cu.d0': UI.sel.custom.drivers[0] = val; break;
    case 'cu.d1': UI.sel.custom.drivers[1] = val; break;
    case 'np.type': UI.sel.np.type = val; UI.sel.np.dir = Object.keys(DATA.PARTS[val].dirs)[0]; UI.sel.np.parent = null; break;
    case 'np.dir': UI.sel.np.dir = val; break;
    case 'np.amb': UI.sel.np.amb = val; break;
    case 'np.parent': UI.sel.np.parent = val; break;
    case 'nextShare': S.my.nextShare = +val; G.save(); break;
    case 'nextFocus': S.my.nextFocus = val; G.save(); break;
    case 'orderQty': UI.sel.order[ds.id] = { ...(UI.sel.order[ds.id] || { rush: false }), qty: +val }; break;
    case 'orderRush': UI.sel.order[ds.id] = { ...(UI.sel.order[ds.id] || { qty: 2 }), rush: el.checked }; break;
    case 'oldPuFP': S.my.oldPuFP = el.checked; G.save(); break;
    case 'pitTraining': S.my.pitTraining = el.checked ? 'intense' : 'normal'; G.save(); break;
    case 'hc': { const n = +val; const diff = n - S.my.hc; G.spend('staff', diff > 0 ? diff * 0.02 : -diff * 0.035); S.my.hc = n; G.save(); break; }
    case 'm.salary': UI.modal.salary = +val; UI.modal.result = null; return;
    case 'm.years': UI.modal.years = +val; UI.modal.result = null; break;
    case 'm.status': UI.modal.status = val; UI.modal.result = null; break;
    case 'import': UI.importSave(el.files[0]); return;
    default: if (W_UI.chg[key]) W_UI.chg[key](val, el); else return;
  }
  UI.render();
};

UI.exportSave = function () {
  const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `paddock-manager-${S.season}-s${S.week}.json`; a.click();
};
UI.importSave = function (file) {
  if (!file) return; const r = new FileReader();
  r.onload = () => {
    let data = null; try { data = JSON.parse(r.result); } catch (e) { /* tratado abaixo */ }
    // confere se é mesmo um save do jogo antes de substituir a carreira atual
    const ok = data && typeof data === 'object' && Array.isArray(data.teams) && Array.isArray(data.drivers) && data.my && data.myTeam && data.teams.some((t) => t.id === data.myTeam);
    if (!ok) { UI.flash('Arquivo inválido: não é um save do Paddock Manager.', 'bad'); return; }
    S = data; G.save(); UI.modal = null; UI.render();
  };
  r.readAsText(file);
};

document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (!el) return; UI.act(el.dataset.act, el.dataset, el, e); });
document.addEventListener('change', (e) => { const el = e.target.closest('[data-chg]'); if (!el) return; UI.chg(el.dataset.chg, el.value, el); });
document.addEventListener('input', (e) => { const el = e.target; if (el.dataset && ['mgr', 'm.salary', 'cu.name', 'cu.base'].includes(el.dataset.chg)) UI.chg(el.dataset.chg, el.value, el); });
