// Dados base do jogo. Equipes, pilotos e fornecedores são fictícios; circuitos são reais.
// Unidades de desempenho: "ms" = ganho por volta numa pista neutra (pesos = 1).

const DATA = {};

DATA.RULES = {
  costCap: 215,            // $M por temporada
  capexLimit: 12,          // $M por temporada para instalações (fora do teto)
  atrBaseWT: 320,          // corridas de túnel por meio-período (26 semanas) a 100%
  atrBaseCFD: 2000,        // unidades de CFD por meio-período a 100%
  atrScale: [0.70, 0.75, 0.80, 0.85, 0.90, 0.95, 1.00, 1.05, 1.10, 1.15, 1.20],
  puPerSeason: 4,
  points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
  prize: [140, 125, 112, 100, 90, 82, 75, 68, 62, 57, 52],
  regsCycle: 5,            // novo regulamento a cada 5 anos (2026, 2031...)
  ceilingStart: 1000,
  rookieFP: 2,             // sessões de TL1 obrigatórias com novato por carro
  minWeight: 768,
  dryAlloc: { S: 8, M: 3, H: 2 },
  wetAlloc: { I: 5, W: 3 },
};

DATA.ATTRS = {
  lowDF: { name: 'Carga em baixa', short: 'Baixa', desc: 'Downforce em curvas lentas (grampos, chicanes)' },
  highDF: { name: 'Carga em alta', short: 'Alta', desc: 'Downforce em curvas rápidas, sensível ao assoalho' },
  drag: { name: 'Eficiência (arrasto)', short: 'Arrasto', desc: 'Velocidade de reta para um dado nível de carga' },
  mech: { name: 'Aderência mecânica', short: 'Mecânica', desc: 'Suspensão, tração, zebras e ondulações' },
};

// Tipos de peça e direções de desenvolvimento
DATA.PARTS = {
  fw: {
    name: 'Asa dianteira', cost: 0.28, mfgWeeks: 2, crashLoss: 0.65,
    dirs: {
      low: { name: 'Foco em curvas lentas', g: { lowDF: 1, highDF: 0.35 }, win: 0 },
      high: { name: 'Foco em curvas rápidas', g: { highDF: 1, lowDF: 0.3 }, win: -0.01 },
      outwash: { name: 'Outwash / esteira limpa', g: { highDF: 0.5, drag: 0.5 }, tyre: 0.6, win: 0 },
    },
  },
  floor: {
    name: 'Assoalho', cost: 0.65, mfgWeeks: 4, crashLoss: 0.2,
    dirs: {
      peak: { name: 'Pico de carga', g: { lowDF: 0.75, highDF: 0.9 }, win: -0.06 },
      high: { name: 'Carga em alta / estabilidade', g: { highDF: 1, lowDF: 0.25 }, win: -0.02 },
      window: { name: 'Janela operacional (altura)', g: { lowDF: 0.35, highDF: 0.35 }, win: 0.07 },
    },
  },
  body: {
    name: 'Carenagem / sidepods', cost: 0.5, mfgWeeks: 4, crashLoss: 0.05,
    dirs: {
      drag: { name: 'Redução de arrasto', g: { drag: 1, highDF: 0.2 }, cool: -0.05 },
      cool: { name: 'Arrefecimento', g: { drag: 0.35 }, cool: 0.12 },
      weight: { name: 'Redução de peso', g: {}, kg: -2.2 },
    },
  },
  rw: {
    name: 'Asa traseira', cost: 0.32, mfgWeeks: 2, crashLoss: 0.1,
    dirs: {
      high: { name: 'Alta carga (pistas travadas)', g: { highDF: 0.9, lowDF: 0.6, drag: -0.5 }, win: 0 },
      eff: { name: 'Eficiência (L/D)', g: { drag: 0.6, highDF: 0.5 }, win: 0 },
      low: { name: 'Baixo arrasto (Monza/Las Vegas)', g: { drag: 1.4, highDF: -0.6, lowDF: -0.5 }, win: 0 },
    },
  },
  susp: {
    name: 'Suspensão', cost: 0.42, mfgWeeks: 3, crashLoss: 0.25,
    dirs: {
      mech: { name: 'Aderência mecânica', g: { mech: 1 }, tyre: 0.3, win: 0 },
      platform: { name: 'Controle de plataforma', g: { mech: 0.4, highDF: 0.35 }, win: 0.05 },
      tyre: { name: 'Gestão térmica de pneus', g: { mech: 0.3 }, tyre: 1.4, win: 0 },
    },
  },
};

DATA.AMBITION = {
  cons: { name: 'Conservador', gain: 38, cfd: 120, wt: 24, weeks: 3, sigma: 0.25, cost: 1.0, win: 0.5 },
  mod: { name: 'Moderado', gain: 68, cfd: 210, wt: 42, weeks: 5, sigma: 0.42, cost: 1.25, win: 1 },
  agg: { name: 'Agressivo', gain: 112, cfd: 330, wt: 64, weeks: 7, sigma: 0.65, cost: 1.6, win: 1.6 },
};

DATA.PU = {
  kessler: { name: 'Kessler', power: 300, rel: 0.00030, energy: 1.0, lease: 19, color: '#7fb4ff' },
  valtorre: { name: 'Valtorre', power: 280, rel: 0.00038, energy: 0.96, lease: 18, color: '#ff6a5c' },
  tamura: { name: 'Tamura', power: 255, rel: 0.00033, energy: 1.02, lease: 17, color: '#f2f2f2' },
  arkon: { name: 'Arkon', power: 195, rel: 0.00062, energy: 0.9, lease: 16, color: '#b88cff' },
};

// Circuitos (calendário-base). w = pesos de sensibilidade; wing/susp = acerto ideal base (1-10)
DATA.TRACKS = [
  { id: 'aus', name: 'Austrália', circuit: 'Albert Park', week: 10, laps: 58, base: 80.5, km: 5.278, w: { lowDF: .9, highDF: 1.0, drag: 1.0, mech: .9, power: 1.0 }, deg: 1.0, ov: .45, pit: 19.5, temp: 25, bumpy: .35, rain: .15, sc: .45, wing: 6, susp: 5, comps: 'C3·C4·C5', compGap: .55 },
  { id: 'chn', name: 'China', circuit: 'Xangai', week: 11, laps: 56, base: 94.5, km: 5.451, w: { lowDF: 1.1, highDF: 1.0, drag: 1.0, mech: 1.0, power: 1.0 }, deg: 1.2, ov: .6, pit: 22, temp: 22, bumpy: .2, rain: .25, sc: .3, wing: 6, susp: 5, comps: 'C2·C3·C4', compGap: .6 },
  { id: 'jpn', name: 'Japão', circuit: 'Suzuka', week: 13, laps: 53, base: 90.5, km: 5.807, w: { lowDF: .8, highDF: 1.5, drag: .8, mech: .9, power: .9 }, deg: 1.2, ov: .3, pit: 22.5, temp: 20, bumpy: .2, rain: .3, sc: .3, wing: 7, susp: 6, comps: 'C1·C2·C3', compGap: .6 },
  { id: 'bhr', name: 'Bahrein', circuit: 'Sakhir', week: 15, laps: 57, base: 92.5, km: 5.412, w: { lowDF: 1.2, highDF: .8, drag: 1.0, mech: 1.1, power: 1.1 }, deg: 1.5, ov: .7, pit: 23, temp: 31, bumpy: .2, rain: .02, sc: .25, wing: 6, susp: 5, comps: 'C1·C2·C3', compGap: .55 },
  { id: 'sau', name: 'Arábia Saudita', circuit: 'Jeddah', week: 16, laps: 50, base: 89.0, km: 6.174, w: { lowDF: .5, highDF: 1.2, drag: 1.4, mech: .7, power: 1.3 }, deg: .8, ov: .6, pit: 20, temp: 28, bumpy: .2, rain: .02, sc: .6, wing: 4, susp: 4, comps: 'C2·C3·C4', compGap: .5 },
  { id: 'mia', name: 'Miami', circuit: 'Miami International', week: 18, laps: 57, base: 89.5, km: 5.412, w: { lowDF: 1.0, highDF: .9, drag: 1.2, mech: 1.0, power: 1.1 }, deg: 1.0, ov: .5, pit: 20, temp: 31, bumpy: .5, rain: .2, sc: .45, wing: 5, susp: 5, comps: 'C3·C4·C5', compGap: .55 },
  { id: 'can', name: 'Canadá', circuit: 'Gilles Villeneuve', week: 21, laps: 70, base: 72.5, km: 4.361, w: { lowDF: 1.0, highDF: .5, drag: 1.3, mech: 1.1, power: 1.3 }, deg: .9, ov: .6, pit: 19, temp: 22, bumpy: .6, rain: .3, sc: .6, wing: 4, susp: 4, comps: 'C4·C5·C6', compGap: .5 },
  { id: 'mon', name: 'Mônaco', circuit: 'Monte Carlo', week: 23, laps: 78, base: 72.0, km: 3.337, w: { lowDF: 1.7, highDF: .2, drag: .3, mech: 1.5, power: .4 }, deg: .5, ov: .04, pit: 20, temp: 24, bumpy: .8, rain: .15, sc: .5, wing: 10, susp: 3, comps: 'C4·C5·C6', compGap: .45 },
  { id: 'esp', name: 'Espanha', circuit: 'Barcelona-Catalunha', week: 24, laps: 66, base: 75.5, km: 4.657, w: { lowDF: 1.0, highDF: 1.4, drag: .8, mech: 1.0, power: .9 }, deg: 1.3, ov: .35, pit: 22, temp: 27, bumpy: .2, rain: .1, sc: .2, wing: 7, susp: 6, comps: 'C1·C2·C3', compGap: .6 },
  { id: 'aut', name: 'Áustria', circuit: 'Red Bull Ring', week: 26, laps: 71, base: 65.5, km: 4.318, w: { lowDF: .9, highDF: 1.0, drag: 1.1, mech: .9, power: 1.1 }, deg: 1.0, ov: .65, pit: 20, temp: 26, bumpy: .4, rain: .3, sc: .3, wing: 5, susp: 5, comps: 'C3·C4·C5', compGap: .5 },
  { id: 'gbr', name: 'Grã-Bretanha', circuit: 'Silverstone', week: 27, laps: 52, base: 87.5, km: 5.891, w: { lowDF: .6, highDF: 1.7, drag: .9, mech: .8, power: 1.0 }, deg: 1.3, ov: .5, pit: 20, temp: 20, bumpy: .3, rain: .35, sc: .35, wing: 6, susp: 6, comps: 'C1·C2·C3', compGap: .6 },
  { id: 'bel', name: 'Bélgica', circuit: 'Spa-Francorchamps', week: 29, laps: 44, base: 104.5, km: 7.004, w: { lowDF: .7, highDF: 1.2, drag: 1.4, mech: .8, power: 1.3 }, deg: 1.0, ov: .65, pit: 20, temp: 18, bumpy: .3, rain: .45, sc: .35, wing: 4, susp: 5, comps: 'C2·C3·C4', compGap: .55 },
  { id: 'hun', name: 'Hungria', circuit: 'Hungaroring', week: 30, laps: 70, base: 78.5, km: 4.381, w: { lowDF: 1.5, highDF: .8, drag: .5, mech: 1.2, power: .6 }, deg: 1.2, ov: .15, pit: 21, temp: 31, bumpy: .3, rain: .2, sc: .25, wing: 9, susp: 5, comps: 'C3·C4·C5', compGap: .55 },
  { id: 'ned', name: 'Holanda', circuit: 'Zandvoort', week: 34, laps: 72, base: 71.5, km: 4.259, w: { lowDF: 1.0, highDF: 1.4, drag: .6, mech: 1.1, power: .8 }, deg: 1.1, ov: .15, pit: 21, temp: 20, bumpy: .3, rain: .35, sc: .4, wing: 8, susp: 6, comps: 'C1·C2·C3', compGap: .6 },
  { id: 'ita', name: 'Itália', circuit: 'Monza', week: 36, laps: 53, base: 80.5, km: 5.793, w: { lowDF: .5, highDF: .5, drag: 2.0, mech: .8, power: 1.7 }, deg: .8, ov: .7, pit: 24, temp: 26, bumpy: .3, rain: .15, sc: .3, wing: 1, susp: 4, comps: 'C3·C4·C5', compGap: .5 },
  { id: 'mad', name: 'Madri', circuit: 'Madring', week: 37, laps: 57, base: 84.0, km: 5.474, w: { lowDF: 1.2, highDF: .8, drag: 1.0, mech: 1.1, power: 1.0 }, deg: 1.0, ov: .4, pit: 21, temp: 28, bumpy: .45, rain: .08, sc: .45, wing: 6, susp: 5, comps: 'C3·C4·C5', compGap: .55 },
  { id: 'aze', name: 'Azerbaijão', circuit: 'Baku', week: 39, laps: 51, base: 103.0, km: 6.003, w: { lowDF: 1.1, highDF: .3, drag: 1.7, mech: 1.1, power: 1.5 }, deg: .7, ov: .6, pit: 20, temp: 24, bumpy: .4, rain: .05, sc: .7, wing: 3, susp: 4, comps: 'C3·C4·C5', compGap: .5 },
  { id: 'sgp', name: 'Singapura', circuit: 'Marina Bay', week: 41, laps: 62, base: 92.0, km: 4.94, w: { lowDF: 1.6, highDF: .4, drag: .6, mech: 1.4, power: .7 }, deg: 1.0, ov: .2, pit: 28, temp: 31, bumpy: .7, rain: .3, sc: .8, wing: 9, susp: 4, comps: 'C3·C4·C5', compGap: .5 },
  { id: 'usa', name: 'EUA', circuit: 'Circuito das Américas', week: 43, laps: 56, base: 95.5, km: 5.513, w: { lowDF: 1.0, highDF: 1.3, drag: 1.0, mech: 1.0, power: 1.0 }, deg: 1.2, ov: .55, pit: 21, temp: 26, bumpy: .75, rain: .15, sc: .35, wing: 6, susp: 4, comps: 'C2·C3·C4', compGap: .55 },
  { id: 'mex', name: 'México', circuit: 'Hermanos Rodríguez', week: 44, laps: 71, base: 78.5, km: 4.304, w: { lowDF: 1.2, highDF: .6, drag: .8, mech: 1.0, power: .9 }, deg: .9, ov: .45, pit: 22, temp: 22, bumpy: .4, rain: .1, sc: .4, wing: 9, susp: 5, comps: 'C2·C3·C4', compGap: .5, altitude: true },
  { id: 'bra', name: 'Brasil', circuit: 'Interlagos', week: 45, laps: 71, base: 71.0, km: 4.309, w: { lowDF: 1.0, highDF: 1.0, drag: 1.1, mech: 1.0, power: 1.1 }, deg: 1.1, ov: .65, pit: 21, temp: 24, bumpy: .6, rain: .4, sc: .55, wing: 6, susp: 4, comps: 'C2·C3·C4', compGap: .5 },
  { id: 'lvg', name: 'Las Vegas', circuit: 'Las Vegas Strip', week: 47, laps: 50, base: 94.0, km: 6.201, w: { lowDF: .6, highDF: .4, drag: 1.9, mech: .8, power: 1.6 }, deg: .6, ov: .65, pit: 20, temp: 12, bumpy: .3, rain: .02, sc: .45, wing: 2, susp: 4, comps: 'C3·C4·C5', compGap: .5, cold: true },
  { id: 'qat', name: 'Catar', circuit: 'Lusail', week: 48, laps: 57, base: 83.5, km: 5.419, w: { lowDF: .6, highDF: 1.8, drag: .8, mech: .8, power: 1.0 }, deg: 1.6, ov: .4, pit: 25, temp: 27, bumpy: .3, rain: 0, sc: .3, wing: 7, susp: 6, comps: 'C1·C2·C3', compGap: .6 },
  { id: 'abu', name: 'Abu Dhabi', circuit: 'Yas Marina', week: 49, laps: 58, base: 85.5, km: 5.281, w: { lowDF: 1.1, highDF: .9, drag: 1.1, mech: 1.0, power: 1.1 }, deg: .9, ov: .45, pit: 21, temp: 27, bumpy: .2, rain: 0, sc: .25, wing: 6, susp: 5, comps: 'C3·C4·C5', compGap: .5 },
];

// Equipes (fictícias). car: ms por área; tyre: % de redução de desgaste; window 0-1; weight kg acima do mínimo; cooling 0-1
DATA.TEAMS = [
  { id: 'alt', name: 'Altair GP', short: 'ALT', color: '#2fd3c5', pu: 'kessler', works: true, car: { lowDF: 440, highDF: 420, drag: 385, mech: 425 }, tyre: 8, window: .72, weight: 3, cooling: .8,
    fac: { tunnel: 86, sim: 86, factory: 84 }, corr: 1.0, staff: { td: 88, aero: 86, race: 84, strat: 85, pit: 88 }, cash: 90, sponsors: 210, owner: 70, headcount: 1050, expect: 2, base: 'Oxfordshire, ING' },
  { id: 'val', name: 'Scuderia Valtorre', short: 'VAL', color: '#e8382f', pu: 'valtorre', works: true, car: { lowDF: 405, highDF: 415, drag: 432, mech: 400 }, tyre: 6, window: .66, weight: 4, cooling: .78,
    fac: { tunnel: 82, sim: 84, factory: 86 }, corr: .97, staff: { td: 84, aero: 85, race: 82, strat: 76, pit: 90 }, cash: 120, sponsors: 230, owner: 90, headcount: 1100, expect: 1, base: 'Maranello, ITA' },
  { id: 'nor', name: 'Norland Racing', short: 'NOR', color: '#ff9b2f', pu: 'kessler', works: false, car: { lowDF: 395, highDF: 452, drag: 390, mech: 405 }, tyre: 7, window: .74, weight: 2, cooling: .75,
    fac: { tunnel: 88, sim: 82, factory: 80 }, corr: 1.02, staff: { td: 86, aero: 84, race: 83, strat: 86, pit: 89 }, cash: 70, sponsors: 200, owner: 40, headcount: 1000, expect: 3, base: 'Woking, ING' },
  { id: 'brw', name: 'Brightwater Racing', short: 'BRW', color: '#3f6bff', pu: 'tamura', works: true, car: { lowDF: 410, highDF: 372, drag: 372, mech: 408 }, tyre: 5, window: .6, weight: 5, cooling: .82,
    fac: { tunnel: 80, sim: 88, factory: 82 }, corr: .9, staff: { td: 80, aero: 79, race: 86, strat: 84, pit: 92 }, cash: 85, sponsors: 190, owner: 75, headcount: 980, expect: 4, base: 'Milton Keynes, ING' },
  { id: 'hol', name: 'Hollis F1', short: 'HOL', color: '#9be15d', pu: 'kessler', works: false, car: { lowDF: 360, highDF: 371, drag: 354, mech: 365 }, tyre: 4, window: .7, weight: 4, cooling: .74,
    fac: { tunnel: 76, sim: 72, factory: 74 }, corr: .97, staff: { td: 77, aero: 75, race: 74, strat: 72, pit: 78 }, cash: 45, sponsors: 120, owner: 60, headcount: 880, expect: 5, base: 'Silverstone, ING' },
  { id: 'aur', name: 'Aurora Motorsport', short: 'AUR', color: '#ff5fa2', pu: 'valtorre', works: false, car: { lowDF: 352, highDF: 352, drag: 347, mech: 369 }, tyre: 6, window: .68, weight: 6, cooling: .78,
    fac: { tunnel: 72, sim: 70, factory: 72 }, corr: .96, staff: { td: 74, aero: 76, race: 75, strat: 74, pit: 80 }, cash: 40, sponsors: 110, owner: 55, headcount: 820, expect: 6, base: 'Enstone, ING' },
  { id: 'del', name: 'Delacroix Racing', short: 'DEL', color: '#1b4f9c', pu: 'arkon', works: true, car: { lowDF: 348, highDF: 337, drag: 359, mech: 342 }, tyre: 3, window: .66, weight: 7, cooling: .7,
    fac: { tunnel: 74, sim: 68, factory: 76 }, corr: .92, staff: { td: 76, aero: 73, race: 72, strat: 70, pit: 76 }, cash: 110, sponsors: 90, owner: 120, headcount: 900, expect: 7, base: 'Hinwil, SUI' },
  { id: 'vir', name: 'Vireo Racing', short: 'VIR', color: '#c9d4e6', pu: 'valtorre', works: false, car: { lowDF: 330, highDF: 336, drag: 330, mech: 348 }, tyre: 5, window: .7, weight: 5, cooling: .76,
    fac: { tunnel: 70, sim: 66, factory: 68 }, corr: .99, staff: { td: 72, aero: 72, race: 71, strat: 75, pit: 74 }, cash: 30, sponsors: 95, owner: 45, headcount: 760, expect: 8, base: 'Faenza, ITA' },
  { id: 'pac', name: 'Pacific Rim Racing', short: 'PAC', color: '#e0c341', pu: 'tamura', works: false, car: { lowDF: 324, highDF: 315, drag: 327, mech: 339 }, tyre: 4, window: .64, weight: 6, cooling: .74,
    fac: { tunnel: 66, sim: 64, factory: 66 }, corr: .95, staff: { td: 70, aero: 69, race: 70, strat: 68, pit: 72 }, cash: 28, sponsors: 90, owner: 50, headcount: 720, expect: 9, base: 'Banbury, ING' },
  { id: 'kes', name: 'Kestrel F1', short: 'KES', color: '#8a8f98', pu: 'kessler', works: false, car: { lowDF: 308, highDF: 306, drag: 321, mech: 330 }, tyre: 3, window: .62, weight: 8, cooling: .72,
    fac: { tunnel: 62, sim: 60, factory: 62 }, corr: .93, staff: { td: 68, aero: 67, race: 69, strat: 67, pit: 70 }, cash: 22, sponsors: 85, owner: 60, headcount: 650, expect: 10, base: 'Grove, ING' },
  { id: 'lib', name: 'Liberty Forge', short: 'LIB', color: '#b4232f', pu: 'valtorre', works: false, car: { lowDF: 282, highDF: 292, drag: 306, mech: 310 }, tyre: 2, window: .6, weight: 10, cooling: .74,
    fac: { tunnel: 58, sim: 62, factory: 64 }, corr: .9, staff: { td: 72, aero: 66, race: 68, strat: 69, pit: 70 }, cash: 160, sponsors: 80, owner: 110, headcount: 700, expect: 11, base: 'Indiana, EUA' },
];

// Pilotos fictícios. pace=velocidade pura, craft=disputa, tyre=gestão de pneus, cons=consistência, wet=chuva, fb=feedback técnico
DATA.DRIVERS = [
  ['Lukas Brenner', 'ALE', 'alt', 95, 92, 90, 93, 94, 88, 28, 96, 45, 2028],
  ['Theo Marchand', 'FRA', 'alt', 89, 86, 87, 88, 84, 82, 25, 92, 12, 2027],
  ['Marco Valli', 'ITA', 'val', 92, 90, 88, 89, 87, 86, 29, 93, 30, 2027],
  ['Diego Santamaría', 'ESP', 'val', 91, 93, 91, 90, 89, 90, 33, 93, 28, 2026],
  ['Oliver Hale', 'GBR', 'nor', 93, 91, 89, 90, 91, 85, 26, 95, 25, 2027],
  ['Jun Takeda', 'JPN', 'nor', 86, 84, 85, 87, 83, 80, 24, 90, 6, 2026],
  ['Rafael Moreira', 'BRA', 'brw', 90, 89, 90, 88, 92, 87, 27, 92, 15, 2027],
  ['Sven Lindqvist', 'SUE', 'brw', 84, 85, 86, 89, 82, 84, 31, 87, 8, 2026],
  ['Callum Reyes', 'AUS', 'hol', 88, 87, 84, 85, 86, 81, 25, 91, 9, 2027],
  ['Matteo Ricci', 'ITA', 'hol', 82, 80, 83, 86, 80, 83, 30, 85, 5, 2026],
  ['Elias Kroner', 'AUT', 'aur', 85, 83, 86, 84, 83, 85, 29, 87, 6, 2026],
  ['Noah Fischer', 'SUI', 'aur', 83, 81, 80, 82, 78, 76, 22, 90, 2, 2027],
  ['Antoine Dupuis', 'FRA', 'del', 87, 88, 85, 86, 87, 88, 32, 88, 10, 2027],
  ['Kai Nakamura', 'JPN', 'del', 82, 79, 81, 81, 80, 77, 23, 88, 2, 2026],
  ['Gabriel Souza', 'BRA', 'vir', 81, 82, 82, 83, 84, 79, 26, 86, 3, 2026],
  ["Liam O'Connor", 'IRL', 'vir', 84, 80, 79, 80, 81, 75, 21, 93, 1.5, 2027],
  ['Arjun Mehta', 'IND', 'pac', 80, 81, 83, 84, 78, 80, 27, 84, 2.5, 2026],
  ['Tomás Herrera', 'ARG', 'pac', 82, 83, 80, 79, 82, 78, 24, 89, 2, 2027],
  ['Felix Braun', 'ALE', 'kes', 79, 80, 81, 84, 79, 82, 34, 81, 3, 2026],
  ['Hugo Laurent', 'BEL', 'kes', 80, 78, 78, 80, 77, 74, 20, 94, 1, 2027],
  ['Jake Morrison', 'EUA', 'lib', 81, 83, 80, 82, 80, 81, 30, 83, 4, 2027],
  ['Sergio Valdés', 'MEX', 'lib', 85, 86, 84, 81, 83, 83, 35, 86, 6, 2026],
  // Agentes livres / reservas / categorias de base
  ['Pietro Galli', 'ITA', null, 83, 84, 83, 85, 82, 82, 31, 85, 3, 0],
  ['Max Holtz', 'NED', null, 80, 77, 79, 78, 76, 73, 19, 95, 1, 0],
  ['Lucas Ferreira', 'BRA', null, 79, 78, 80, 81, 77, 76, 20, 91, 1, 0],
  ['Erik Sand', 'NOR', null, 81, 79, 80, 83, 81, 78, 23, 87, 1.5, 0],
  ['Chen Wei', 'CHN', null, 78, 79, 80, 80, 77, 78, 25, 84, 1.5, 0],
  ['Ryan Clarke', 'GBR', null, 82, 83, 78, 80, 85, 80, 27, 85, 2, 0],
  ['Andrés Molina', 'COL', null, 77, 80, 79, 79, 78, 75, 22, 88, 1, 0],
  ['Bruno Castelli', 'ITA', null, 76, 75, 77, 78, 74, 79, 19, 92, 0.8, 0],
];

DATA.FIRST = ['Ana', 'James', 'Paolo', 'Hiro', 'Clara', 'Ben', 'Sofia', 'Lars', 'Mia', 'Rui', 'Tom', 'Ines', 'Dan', 'Yara', 'Karl', 'Leo', 'Nina', 'Adam', 'Elif', 'Joon', 'Pedro', 'Hanna', 'Sam', 'Marta'];
DATA.LAST = ['Whitmore', 'Okafor', 'Bianchi', 'Sato', 'Lindgren', 'Harper', 'Costa', 'Novak', 'Keller', 'Duarte', 'Fairbank', 'Moreau', 'Kowal', 'Ibsen', 'Ashford', 'Mendes', 'Varga', 'Lund', 'Prost', 'Arden', 'Kim', 'Rossi', 'Quinn', 'Silva'];

DATA.STAFF_ROLES = {
  td: { name: 'Diretor técnico', desc: 'Teto conceitual do carro e precisão das estimativas de ganho', sal: [3.5, 12] },
  aero: { name: 'Chefe de aerodinâmica', desc: 'Rendimento de cada corrida de túnel e unidade de CFD', sal: [1.5, 6] },
  race: { name: 'Engenheiro-chefe de pista', desc: 'Velocidade para achar o acerto nos treinos', sal: [0.8, 3] },
  strat: { name: 'Estrategista-chefe', desc: 'Precisão da leitura de desgaste e chamadas na corrida', sal: [0.6, 2.5] },
  pit: { name: 'Chefe de mecânicos', desc: 'Tempo médio e variância dos pit stops', sal: [0.5, 1.8] },
};

DATA.FACILITIES = {
  tunnel: { name: 'Túnel de vento', desc: 'Correlação túnel→pista e incerteza das estimativas', cost: [6, 9, 12, 15], weeks: [16, 22, 28, 34] },
  sim: { name: 'Simulador de pilotagem', desc: 'Conhecimento de acerto antes de chegar na pista', cost: [3, 4.5, 6, 8], weeks: [10, 14, 18, 22] },
  factory: { name: 'Fábrica / usinagem', desc: 'Prazos de fabricação e taxa de refugo', cost: [4, 6, 8, 10], weeks: [12, 16, 20, 26] },
};

DATA.SPONSORS = [
  { name: 'Halvorsen Energy', tier: 'title', value: 55, obj: 'conPos', target: 4, bonus: 12 },
  { name: 'Quanta Bank', tier: 'title', value: 42, obj: 'conPos', target: 6, bonus: 9 },
  { name: 'Orbis Telecom', tier: 'title', value: 30, obj: 'points', target: 60, bonus: 7 },
  { name: 'Veloce Watches', tier: 'primary', value: 18, obj: 'podiums', target: 3, bonus: 5 },
  { name: 'NimbusCloud', tier: 'primary', value: 16, obj: 'conPos', target: 7, bonus: 4 },
  { name: 'Terra Lubricants', tier: 'primary', value: 14, obj: 'points', target: 40, bonus: 4 },
  { name: 'Kairo Apparel', tier: 'primary', value: 11, obj: 'finishes', target: 38, bonus: 3 },
  { name: 'Pulse Drinks', tier: 'secondary', value: 7, obj: 'podiums', target: 1, bonus: 2.5 },
  { name: 'Sigma Tools', tier: 'secondary', value: 6, obj: 'finishes', target: 34, bonus: 2 },
  { name: 'Brisa Linhas Aéreas', tier: 'secondary', value: 6, obj: 'home', target: 'bra', bonus: 3 },
  { name: 'Arcadia Games', tier: 'secondary', value: 5, obj: 'points', target: 20, bonus: 2 },
  { name: 'Lumen Optics', tier: 'secondary', value: 4.5, obj: 'finishes', target: 30, bonus: 1.5 },
];
