// Estratégia de corrida e chamadas de box, com linha do tempo dos stints, previsão de desgaste e avisos.
// Substitui as telas antigas de estratégia (antes da largada) e os controles dos pilotos durante a corrida.

// ---------- utilidades ----------
W.planToStints = function (plan, L) {
  const stops = plan.plan.slice().sort((a, b) => a.lap - b.lap);
  const st = []; let from = 0; let comp = plan.start;
  for (const s of stops) { st.push({ c: comp, laps: s.lap - from }); from = s.lap; comp = s.c; }
  st.push({ c: comp, laps: L - from });
  return st.filter((s) => s.laps > 0);
};
// jogos de pneu ainda não usados (só os bons, com até 6 voltas, contam como "novos/bons")
W.setsLeft = function (seat, comp) {
  const sets = S.wk.cars[seat].sets.filter((s) => s.c === comp && !s.used);
  return { good: sets.filter((s) => s.age <= 6).length, all: sets.length };
};
const SUI = {};
SUI.chip = (k, on, attrs, dis, extra = '') => `<button class="tchip ${on ? 'on' : ''}" style="--c:${COMP[k].color}" ${dis ? 'disabled' : ''} ${attrs}><span class="tyre" style="--c:${COMP[k].color}">${COMP[k].short}</span>${extra}</button>`;
// linha do tempo dos stints (largura proporcional às voltas)
SUI.timeline = function (stints, L, opts = {}) {
  let lap = 0;
  const segs = stints.map((s) => { const from = lap; lap += s.laps; const w = (s.laps / L) * 100; const k = s.c; return `<div class="seg-t" style="width:${w}%;--c:${COMP[k].color}" title="${COMP[k].name}: voltas ${from + 1}–${lap}"><b>${COMP[k].short}</b>${w > 9 ? `<small>${s.laps}v</small>` : ''}</div>`; }).join('');
  let acc = 0; const marks = stints.slice(0, -1).map((s) => { acc += s.laps; return `<i class="stopmk" style="left:${(acc / L) * 100}%"><em>V${acc}</em></i>`; }).join('');
  const now = opts.now ? `<i class="nowmk" style="left:${(opts.now / L) * 100}%"></i>` : '';
  return `<div class="tl ${opts.small ? 'sm' : ''}">${segs}${marks}${now}</div>`;
};
// desgaste previsto no fim de cada stint (1 = cliff)
SUI.wearOf = (s, ctx, wear0 = 0) => wear0 + s.laps / ctx.life[s.c];
SUI.wearBar = function (w) {
  const pct = Math.min(w, 1.3) / 1.3 * 100; const cls = w <= 0.85 ? 'ok' : w <= 1.0 ? 'mid' : 'bad';
  return `<span class="wbar ${cls}"><span style="width:${pct.toFixed(0)}%"></span><i style="left:${(100 / 1.3).toFixed(1)}%"></i></span>`;
};
// avisos de um plano
SUI.checks = function (seat, stints, ctx, dryRace) {
  const out = [];
  const comps = new Set(stints.map((s) => s.c).filter((k) => DRY.includes(k)));
  if (dryRace && comps.size < 2) out.push(['bad', 'Corrida seca exige dois compostos diferentes — sem isso, desclassificação.']);
  const need = {}; stints.forEach((s) => { need[s.c] = (need[s.c] || 0) + 1; });
  for (const k of Object.keys(need)) { const have = W.setsLeft(seat, k).good; if (need[k] > have) out.push(['warn', `Só há ${have} jogo(s) bom(ns) de ${COMP[k].name.toLowerCase()} — o plano usa ${need[k]}.`]); }
  stints.forEach((s, i) => { const w = SUI.wearOf(s, ctx); if (w > 1.05) out.push(['warn', `Stint ${i + 1} (${COMP[s.c].name.toLowerCase()}) passa do cliff: ~${Math.round((w - 1) * ctx.life[s.c])} volta(s) com o pneu acabado.`]); });
  return out;
};

// ---------- tela de estratégia (antes da largada) ----------
W_UI.strategy = function () {
  const wk = S.wk; const tr = W.track(); const L = tr.laps;
  const dryRace = !wk.weather.race;
  if (!wk.plans) wk.plans = wk.cars.map((c, seat) => SUI.defaultPlan(seat));
  const gridTbl = `<div class="gridlist">${wk.grid.map((id, i) => { const d = G.driver(id); const pen = wk.gridPens[id]; const t = G.team(d.team); return `<div class="${d.team === S.myTeam ? 'me' : ''}"><b>${i + 1}</b><i style="background:${t.color}"></i><span>${G.code(d)}</span><small>${U.esc(d.name.split(' ').slice(-1)[0])}${pen ? ` · +${pen}` : ''}</small></div>`; }).join('')}</div>`;
  const cols = wk.cars.map((c, seat) => {
    const d = G.driver(c.driverId); const ctx = W.ctxFor(d, G.me(), seat, true);
    const avail = W.availSets(seat);
    const opts = W.bestStrategies(ctx, avail).slice(0, 4);
    const plan = wk.plans[seat]; const stints = W.planToStints(plan, L);
    const cost = W.strategyCost(stints, ctx); const best = opts.length ? opts[0].t : cost;
    const checks = SUI.checks(seat, stints, ctx, dryRace);
    const tyreInfo = DRY.map((k) => { const s = W.setsLeft(seat, k); return `<div class="tinf" style="--c:${COMP[k].color}">${h.tyre(k)}<div><b>${COMP[k].name}</b><small>${k === 'S' ? 'mais rápido' : `+${W.offset(k, tr).toFixed(2)} s/volta`} · cliff ~${Math.round(ctx.life[k])} v</small></div><em>${s.good}<small> jogos</small></em></div>`; }).join('');
    const presets = opts.map((o, i) => `<button class="preset" data-act="pickStrat" data-seat="${seat}" data-i="${i}">${SUI.timeline(o.stints, L, { small: true })}<span>${o.stints.length - 1} parada${o.stints.length > 2 ? 's' : ''}</span><b>${i ? '+' + (o.t - best).toFixed(1) + ' s' : 'mais rápida'}</b></button>`).join('');
    let from = 0;
    const rows = stints.map((s, i) => {
      const a = from + 1; from += s.laps; const w = SUI.wearOf(s, ctx);
      const prevStop = i > 1 ? stints.slice(0, i - 1).reduce((x, y) => x + y.laps, 0) : 0;
      const stopRow = i > 0 ? `<div class="stoprow"><span>Parada ${i}</span><input type="range" id="stop-${seat}-${i}" min="${prevStop + 3}" max="${from - 3}" value="${a - 1}" data-chg="stopLap" data-seat="${seat}" data-j="${i - 1}"><b>volta ${a - 1}</b>${h.btn('rmStop', 'remover', 'ghost sm', { seat, j: i - 1 })}</div>` : '';
      return `${stopRow}<div class="stint"><div class="sth"><span>Stint ${i + 1}</span><small>voltas ${a}–${from} · ${s.laps} v</small></div>
        <div class="chips">${DRY.map((k) => SUI.chip(k, s.c === k, `data-act="stintComp" data-seat="${seat}" data-i="${i}" data-c="${k}" title="${COMP[k].name}"`, false)).join('')}</div>
        <div class="stw">${SUI.wearBar(w)}<small class="${w > 1 ? 'bad' : w > 0.85 ? 'warn' : 'good'}">${w > 1 ? `${Math.round((w - 1) * ctx.life[s.c])} v além do cliff` : `${Math.round((1 - w) * ctx.life[s.c])} v de sobra`}</small></div></div>`;
    }).join('');
    return `<div class="card scard"><div class="sch"><h3>${U.esc(d.name)}</h3><span class="muted">larga em ${U.ord(wk.grid.indexOf(d.id) + 1)}</span></div>
      <div class="tinfs">${tyreInfo}</div>
      <h4>Sugestões do estrategista</h4><div class="presets">${presets}</div>
      <h4>Seu plano <span class="pl-dt ${cost - best > 3 ? 'warn' : ''}">${cost - best < 0.05 ? 'igual à melhor sugestão' : '+' + (cost - best).toFixed(1) + ' s vs a melhor'}</span></h4>
      ${SUI.timeline(stints, L)}
      <div class="stints">${rows}</div>
      <div class="row">${stints.length < 4 ? h.btn('addStop', '+ parada', 'sm', { seat }) : ''}</div>
      ${checks.length ? `<ul class="checks">${checks.map(([k, t]) => `<li class="${k}">${t}</li>`).join('')}</ul>` : '<p class="ok-plan">Plano válido.</p>'}</div>`;
  }).join('');
  return `${W_UI.forecast()}<div class="grid g3 strat">${cols}${h.card('Grid de largada', gridTbl + `<p class="small muted">Pit lane: ~${tr.pit.toFixed(0)} s. ${dryRace ? 'Corrida seca: obrigatório usar dois compostos.' : 'Previsão de chuva: o plano é refeito durante a prova.'}</p>${h.btn('startRace', 'Largar ›', 'primary')}`)}</div>`;
};

SUI.defaultPlan = function (seat) {
  const tr = W.track(); const c = S.wk.cars[seat]; const d = G.driver(c.driverId);
  const opts = W.bestStrategies(W.ctxFor(d, G.me(), seat, true), W.availSets(seat));
  const h2 = Math.floor(tr.laps / 2);
  return W.stintsToPlan((opts[0] || { stints: [{ c: 'M', laps: h2 }, { c: 'H', laps: tr.laps - h2 }] }).stints);
};
SUI.setStints = (seat, stints) => { S.wk.plans[seat] = W.stintsToPlan(stints); G.save(); };
W_UI.pickStrat = (ds) => {
  const seat = +ds.seat; const c = S.wk.cars[seat]; const d = G.driver(c.driverId);
  const opts = W.bestStrategies(W.ctxFor(d, G.me(), seat, true), W.availSets(seat));
  if (opts[+ds.i]) SUI.setStints(seat, opts[+ds.i].stints.map((s) => ({ ...s })));
};
W_UI.stintComp = (ds) => { const seat = +ds.seat; const st = W.planToStints(S.wk.plans[seat], W.track().laps); if (st[+ds.i]) { st[+ds.i].c = ds.c; SUI.setStints(seat, st); } };
W_UI.chg.stopLap = (val, el) => {
  const seat = +el.dataset.seat; const j = +el.dataset.j; const L = W.track().laps;
  const st = W.planToStints(S.wk.plans[seat], L); // a parada j fica entre o stint j e o j+1
  const before = st.slice(0, j).reduce((a, s) => a + s.laps, 0); const end = before + st[j].laps + st[j + 1].laps;
  const lap = U.clamp(Math.round(+val), before + 3, end - 3);
  st[j].laps = lap - before; st[j + 1].laps = end - lap; SUI.setStints(seat, st);
};
W_UI.rmStop = (ds) => { const seat = +ds.seat; const j = +ds.j; const st = W.planToStints(S.wk.plans[seat], W.track().laps); if (st.length < 2) return; st[j].laps += st[j + 1].laps; st.splice(j + 1, 1); SUI.setStints(seat, st); };
W_UI.addStop = (ds) => {
  const seat = +ds.seat; const st = W.planToStints(S.wk.plans[seat], W.track().laps);
  let bi = 0; st.forEach((s, i) => { if (s.laps > st[bi].laps) bi = i; });
  if (st[bi].laps < 8) { UI.flash('Os stints já estão curtos demais para mais uma parada.', 'warn'); return false; }
  const half = Math.floor(st[bi].laps / 2); const other = DRY.find((k) => k !== st[bi].c && W.setsLeft(seat, k).good > 0) || 'M';
  st.splice(bi + 1, 0, { c: other, laps: st[bi].laps - half }); st[bi].laps = half; SUI.setStints(seat, st);
};
// os handlers antigos de select/inputs continuam válidos para saves antigos, mas não aparecem mais na tela
W_UI.chg.planStart = (val, el) => { S.wk.plans[+el.dataset.seat].start = val; G.save(); };

// ---------- controles durante a corrida ----------
SUI.raceCtx = (c) => { const d = G.driver(c.id); const ctx = W.ctxFor(d, G.me(), c.seat, true); return { d, ctx }; };
W_UI.ctrls = function () {
  const R = S.wk.race; const tr = W.track(); const L = tr.laps;
  const alive = R.order.map((id) => R.cars.find((c) => c.id === id));
  const running = alive.filter((c) => !c.dnf);
  return alive.filter((c) => c.me).map((c) => {
    const { d, ctx } = SUI.raceCtx(c); const pos = running.indexOf(c) + 1;
    if (c.dnf) return `<div class="rc out"><div class="rch"><b>—</b><span>${U.esc(d.name)}</span><em class="bad">${c.dnf}</em></div></div>`;
    const wet = W.wetness(R.lap + 1);
    // mesma conta do desgaste da simulação (vida do pneu e ritmo escolhido)
    const life = W.life(c.tyre, tr, c.car, d, wet) / ({ cons: 0.72, norm: 1, push: 1.35 }[c.mode] || 1);
    const left = Math.max(0, Math.round((1 - c.wear) * life));
    void ctx;
    const ahead = running[pos - 2], behind = running[pos];
    // onde volta se parar agora
    const loss = tr.pit * (R.sc ? (R.sc.type === 'SC' ? 0.5 : 0.62) : 1) + 2.5;
    const after = c.total + loss; const others = running.filter((x) => x !== c);
    const rejoin = others.filter((x) => x.total < after).length + 1; const front = others.filter((x) => x.total < after).pop();
    const next = c.plan[0];
    const boxComps = ['S', 'M', 'H', 'I', 'W'];
    const box = c.box ? `<div class="boxcall"><b>BOX chamado</b><span>entra no fim da volta ${Math.min(L, R.lap + 1)} para ${h.tyre(c.box)} ${COMP[c.box].name.toLowerCase()}</span>${h.btn('box', 'Cancelar', 'ghost sm', { id: c.id, v: '' })}</div>`
      : `<div class="boxpick">${boxComps.map((k) => { const s = DRY.includes(k) ? W.setsLeft(c.seat, k) : null; return SUI.chip(k, false, `data-act="box" data-id="${c.id}" data-v="${k}" title="Box para ${COMP[k].name}${s ? ` · ${s.good} jogo(s) bons, ${s.all} no total` : ''}"`, s && !s.all, s ? `<small>${s.good}</small>` : ''); }).join('')}</div>
        <p class="small muted">Parando agora: volta em <b class="${rejoin > pos + 3 ? 'warn' : ''}">P${rejoin}</b>${front ? `, atrás de ${G.code(G.driver(front.id))}` : ''} (perde ~${loss.toFixed(0)} s${R.sc ? ` — ${R.sc.type} barateia a parada` : ''}).</p>`;
    const restStints = (() => { // plano a partir da volta atual
      const out = []; let from = R.lap; let comp = c.tyre;
      for (const s of c.plan) { if (s.lap <= R.lap) continue; out.push({ c: comp, laps: s.lap - from }); from = s.lap; comp = s.c; }
      out.push({ c: comp, laps: L - from }); return out.filter((s) => s.laps > 0);
    })();
    const need2 = R.dry && c.used.length < 2 && !c.plan.some((s) => s.c !== c.tyre);
    return `<div class="rc"><div class="rch"><b>P${pos}</b><span>${U.esc(d.name)}</span>${h.btn('follow', W_UI.cam === c.id ? 'na câmera' : 'câmera', 'ghost sm', { id: c.id })}</div>
      <div class="rgaps"><span>${ahead ? `à frente: ${G.code(G.driver(ahead.id))} <b>${(c.total - ahead.total).toFixed(1)} s</b>` : '<b>Liderando</b>'}</span><span>${behind ? `atrás: ${G.code(G.driver(behind.id))} <b>${(behind.total - c.total).toFixed(1)} s</b>` : ''}</span></div>
      <div class="rtyre">${h.tyre(c.tyre)}<div><b>${COMP[c.tyre].name} · ${c.age} voltas</b>${SUI.wearBar(c.wear)}<small class="${c.wear > 1 ? 'bad' : left <= 4 ? 'warn' : 'muted'}">${c.wear > 1 ? 'passou do cliff — perdendo muito tempo' : `~${left} volta(s) até o cliff`}</small></div></div>
      <h4>Ritmo</h4><div class="seg wide">${[['cons', 'Poupar', 'desgasta menos, ~0,35 s mais lento'], ['norm', 'Normal', ''], ['push', 'Atacar', 'mais rápido, gasta pneu e motor']].map(([k, n, t]) => `<button class="${c.mode === k ? 'on' : ''}" data-act="mode" data-id="${c.id}" data-v="${k}" title="${t}">${n}</button>`).join('')}</div>
      <h4>Box</h4>${box}
      <h4>Plano até o fim</h4>${SUI.timeline(restStints, L - R.lap, { small: true })}
      ${next ? `<div class="nextstop">Próxima parada: <b>volta ${next.lap}</b> ${h.tyre(next.c)} <span class="ns-ctl">${h.btn('planShift', '−1', 'ghost sm', { id: c.id, v: -1 })}${h.btn('planShift', '+1', 'ghost sm', { id: c.id, v: 1 })}${DRY.map((k) => SUI.chip(k, next.c === k, `data-act="planComp" data-id="${c.id}" data-c="${k}"`, !W.setsLeft(c.seat, k).all)).join('')}${h.btn('planDrop', 'cancelar', 'ghost sm', { id: c.id })}</span></div>` : `<p class="small muted">Sem paradas planejadas. ${h.btn('planAdd', '+ planejar parada', 'ghost sm', { id: c.id })}</p>`}
      <label class="chk"><input type="checkbox" data-chg="auto" data-id="${c.id}" ${c.auto ? 'checked' : ''}> Estrategista executa o plano e reage a chuva e safety car</label>
      ${need2 ? '<p class="small bad">Ainda falta usar um segundo composto (obrigatório em corrida seca).</p>' : ''}
      ${pos > 1 && running[pos - 2].me ? h.btn('swap', 'Ordem de equipe: companheiro abre passagem', 'sm', { id: c.id }) : ''}</div>`;
  }).join('');
};
W_UI.planComp = (ds) => { const c = S.wk.race.cars.find((x) => x.id === ds.id); if (c && c.plan[0]) c.plan[0].c = ds.c || DRY[(DRY.indexOf(c.plan[0].c) + 1) % 3]; };
W_UI.planAdd = (ds) => {
  const R = S.wk.race; const c = R.cars.find((x) => x.id === ds.id); const L = W.track().laps; if (!c) return;
  const lap = Math.min(L - 2, R.lap + Math.max(3, Math.round((L - R.lap) / 2)));
  c.plan = [{ lap, c: DRY.find((k) => k !== c.tyre && W.setsLeft(c.seat, k).all) || 'M' }];
};
W_UI.box = (ds) => {
  const c = S.wk.race.cars.find((x) => x.id === ds.id); if (!c || c.dnf) return;
  if (ds.v && DRY.includes(ds.v) && !W.setsLeft(c.seat, ds.v).all) { UI.flash(`Não há mais jogos de ${COMP[ds.v].name.toLowerCase()}.`, 'warn'); return false; }
  c.box = ds.v || null;
};
