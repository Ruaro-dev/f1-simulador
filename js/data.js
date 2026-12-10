// Dados base do jogo. Grid real de 2027 (equipes, pilotos e motores); atributos, orçamentos e
// avaliações são estimativas do jogo. Profissionais e patrocinadores são fictícios.
// Unidades de desempenho: "ms" = ganho por volta numa pista neutra (pesos = 1).

const DATA = {};

DATA.RULES = {
  costCap: 215,            // $M por temporada
  capexLimit: 12,          // $M por temporada para instalações (fora do teto)
  atrBaseWT: 320,          // corridas de túnel por meio-período (26 semanas) a 100%
  atrBaseCFD: 2000,        // unidades de CFD por meio-período a 100%
  atrScale: [0.70, 0.75, 0.80, 0.85, 0.90, 0.95, 1.00, 1.05, 1.10, 1.15, 1.20, 1.25],
  puPerSeason: 4,
  points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
  prize: [140, 125, 112, 100, 90, 82, 75, 68, 62, 57, 52, 48],
  regsCycle: 5,            // novo regulamento a cada 5 anos (2026, 2031...)
  ceilingStart: 1000,
  startSeason: 2027,
  regsStart: 2026,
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
  mercedes: { name: 'Mercedes', power: 312, rel: 0.00030, energy: 1.02, lease: 19, color: '#27f4d2' },
  ferrari: { name: 'Ferrari', power: 292, rel: 0.00034, energy: 1.0, lease: 18, color: '#e8002d' },
  rbford: { name: 'Red Bull Ford', power: 288, rel: 0.00036, energy: 0.99, lease: 18, color: '#3671c6' },
  audi: { name: 'Audi', power: 250, rel: 0.00046, energy: 0.95, lease: 17, color: '#ff4b2b' },
  honda: { name: 'Honda', power: 236, rel: 0.00050, energy: 0.94, lease: 17, color: '#e8e8e8' },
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

// Equipes do grid de 2027. expect = posição no campeonato de 2026. car: ms por área; tyre: % de redução de desgaste;
// window 0-1; weight kg acima do mínimo; cooling 0-1. Valores de desempenho e orçamento são estimativas do jogo.
DATA.TEAMS = [
  { id: 'mer', name: 'Mercedes', short: 'MER', color: '#27f4d2', pu: 'mercedes', works: true, car: { lowDF: 445, highDF: 440, drag: 435, mech: 440 }, tyre: 8, window: .74, weight: 3, cooling: .8,
    fac: { tunnel: 88, sim: 86, factory: 86 }, corr: 1.01, staff: { td: 88, aero: 87, race: 86, strat: 88, pit: 90 }, cash: 120, sponsors: 230, owner: 60, headcount: 1100, expect: 1, base: 'Brackley, ING' },
  { id: 'fer', name: 'Ferrari', short: 'FER', color: '#e8002d', pu: 'ferrari', works: true, car: { lowDF: 435, highDF: 425, drag: 410, mech: 430 }, tyre: 7, window: .68, weight: 4, cooling: .78,
    fac: { tunnel: 84, sim: 88, factory: 88 }, corr: .97, staff: { td: 85, aero: 84, race: 83, strat: 78, pit: 92 }, cash: 150, sponsors: 260, owner: 80, headcount: 1150, expect: 2, base: 'Maranello, ITA' },
  { id: 'rbr', name: 'Red Bull Racing', short: 'RBR', color: '#3671c6', pu: 'rbford', works: true, car: { lowDF: 420, highDF: 435, drag: 425, mech: 410 }, tyre: 6, window: .62, weight: 4, cooling: .8,
    fac: { tunnel: 84, sim: 90, factory: 84 }, corr: .95, staff: { td: 84, aero: 86, race: 88, strat: 90, pit: 94 }, cash: 110, sponsors: 220, owner: 70, headcount: 1050, expect: 3, base: 'Milton Keynes, ING' },
  { id: 'mcl', name: 'McLaren', short: 'MCL', color: '#ff8000', pu: 'mercedes', works: false, car: { lowDF: 430, highDF: 430, drag: 405, mech: 425 }, tyre: 9, window: .72, weight: 3, cooling: .76,
    fac: { tunnel: 90, sim: 84, factory: 84 }, corr: 1.0, staff: { td: 87, aero: 86, race: 85, strat: 86, pit: 93 }, cash: 100, sponsors: 240, owner: 50, headcount: 1050, expect: 4, base: 'Woking, ING' },
  { id: 'rb', name: 'Racing Bulls', short: 'RB', color: '#6c98ff', pu: 'rbford', works: false, car: { lowDF: 385, highDF: 382, drag: 380, mech: 373 }, tyre: 5, window: .7, weight: 5, cooling: .78,
    fac: { tunnel: 72, sim: 76, factory: 72 }, corr: .98, staff: { td: 78, aero: 77, race: 78, strat: 80, pit: 82 }, cash: 45, sponsors: 110, owner: 60, headcount: 800, expect: 5, base: 'Faenza, ITA' },
  { id: 'alp', name: 'Alpine', short: 'ALP', color: '#ff87bc', pu: 'mercedes', works: false, car: { lowDF: 378, highDF: 377, drag: 372, mech: 373 }, tyre: 5, window: .68, weight: 5, cooling: .76,
    fac: { tunnel: 74, sim: 72, factory: 74 }, corr: .95, staff: { td: 77, aero: 76, race: 75, strat: 74, pit: 80 }, cash: 60, sponsors: 120, owner: 70, headcount: 850, expect: 6, base: 'Enstone, ING' },
  { id: 'haa', name: 'Haas', short: 'HAA', color: '#dee1e2', pu: 'ferrari', works: false, car: { lowDF: 365, highDF: 365, drag: 367, mech: 363 }, tyre: 4, window: .7, weight: 6, cooling: .76,
    fac: { tunnel: 66, sim: 68, factory: 64 }, corr: .96, staff: { td: 74, aero: 74, race: 76, strat: 75, pit: 80 }, cash: 35, sponsors: 95, owner: 60, headcount: 700, expect: 7, base: 'Kannapolis, EUA' },
  { id: 'aud', name: 'Audi', short: 'AUD', color: '#ff4b2b', pu: 'audi', works: true, car: { lowDF: 360, highDF: 360, drag: 365, mech: 365 }, tyre: 3, window: .66, weight: 7, cooling: .72,
    fac: { tunnel: 76, sim: 70, factory: 78 }, corr: .93, staff: { td: 80, aero: 75, race: 72, strat: 70, pit: 74 }, cash: 150, sponsors: 90, owner: 140, headcount: 950, expect: 8, base: 'Hinwil, SUI' },
  { id: 'wil', name: 'Williams', short: 'WIL', color: '#64c4ff', pu: 'mercedes', works: false, car: { lowDF: 352, highDF: 365, drag: 372, mech: 351 }, tyre: 5, window: .7, weight: 8, cooling: .76,
    fac: { tunnel: 72, sim: 70, factory: 72 }, corr: .97, staff: { td: 79, aero: 78, race: 76, strat: 74, pit: 80 }, cash: 60, sponsors: 100, owner: 70, headcount: 850, expect: 9, base: 'Grove, ING' },
  { id: 'amr', name: 'Aston Martin', short: 'AMR', color: '#229971', pu: 'honda', works: true, car: { lowDF: 352, highDF: 352, drag: 346, mech: 350 }, tyre: 4, window: .6, weight: 7, cooling: .74,
    fac: { tunnel: 84, sim: 80, factory: 82 }, corr: .92, staff: { td: 82, aero: 76, race: 72, strat: 70, pit: 78 }, cash: 180, sponsors: 120, owner: 150, headcount: 1000, expect: 10, base: 'Silverstone, ING' },
  { id: 'cad', name: 'Cadillac', short: 'CAD', color: '#a9b4c4', pu: 'ferrari', works: false, car: { lowDF: 345, highDF: 345, drag: 345, mech: 345 }, tyre: 3, window: .64, weight: 9, cooling: .74,
    fac: { tunnel: 60, sim: 65, factory: 66 }, corr: .92, staff: { td: 74, aero: 72, race: 72, strat: 72, pit: 74 }, cash: 150, sponsors: 80, owner: 150, headcount: 750, expect: 11, base: 'Fishers, EUA' },
];

// Modelo para equipe criada pelo jogador (entra como 12ª equipe)
DATA.CUSTOM_TEAM = { car: { lowDF: 340, highDF: 340, drag: 340, mech: 340 }, tyre: 3, window: .64, weight: 9, cooling: .74,
  fac: { tunnel: 62, sim: 64, factory: 64 }, corr: .93, staff: { td: 73, aero: 72, race: 72, strat: 72, pit: 74 }, cash: 140, sponsors: 75, owner: 140, headcount: 720, works: false };

// Pilotos (avaliações são estimativas do jogo). pace=velocidade, craft=disputa, tyre=pneus, cons=consistência, wet=chuva, fb=feedback
// [nome, nac, equipe, pace, craft, tyre, cons, wet, fb, idade, potencial, salário $M, contrato até, títulos]
DATA.DRIVERS = [
  ['Kimi Antonelli', 'ITA', 'mer', 93, 88, 86, 88, 87, 82, 20, 97, 10, 2028, 1],
  ['George Russell', 'GBR', 'mer', 93, 89, 88, 91, 90, 89, 28, 94, 30, 2027, 0],
  ['Charles Leclerc', 'MON', 'fer', 95, 90, 87, 88, 89, 86, 29, 95, 34, 2029, 0],
  ['Lewis Hamilton', 'GBR', 'fer', 91, 93, 92, 90, 95, 94, 41, 92, 50, 2027, 7],
  ['Max Verstappen', 'NED', 'rbr', 97, 96, 93, 95, 97, 91, 29, 97, 55, 2028, 4],
  ['Isack Hadjar', 'FRA', 'rbr', 89, 85, 84, 85, 85, 82, 22, 93, 5, 2027, 0],
  ['Lando Norris', 'GBR', 'mcl', 94, 89, 90, 88, 88, 88, 27, 95, 35, 2030, 1],
  ['Oscar Piastri', 'AUS', 'mcl', 92, 88, 90, 89, 86, 86, 25, 95, 25, 2028, 0],
  ['Liam Lawson', 'NZL', 'rb', 86, 86, 83, 84, 84, 80, 24, 89, 3, 2027, 0],
  ['Arvid Lindblad', 'GBR', 'rb', 85, 83, 82, 82, 82, 78, 19, 93, 1.5, 2028, 0],
  ['Pierre Gasly', 'FRA', 'alp', 87, 87, 86, 88, 86, 87, 30, 88, 10, 2028, 0],
  ['Franco Colapinto', 'ARG', 'alp', 83, 84, 81, 80, 82, 78, 23, 87, 2, 2027, 0],
  ['Oliver Bearman', 'GBR', 'haa', 86, 86, 83, 83, 84, 80, 21, 92, 3, 2027, 0],
  ['Rafael Câmara', 'BRA', 'haa', 82, 80, 80, 79, 80, 76, 21, 91, 1, 2028, 0],
  ['Nico Hülkenberg', 'ALE', 'aud', 86, 85, 87, 89, 85, 90, 39, 87, 7, 2027, 0],
  ['Gabriel Bortoleto', 'BRA', 'aud', 86, 84, 84, 85, 84, 82, 22, 92, 2, 2028, 0],
  ['Alexander Albon', 'TAI', 'wil', 88, 87, 88, 88, 86, 88, 30, 89, 10, 2027, 0],
  ['Carlos Sainz', 'ESP', 'wil', 89, 88, 90, 90, 88, 91, 32, 90, 12, 2027, 0],
  ['Fernando Alonso', 'ESP', 'amr', 89, 96, 92, 92, 94, 93, 45, 90, 20, 2027, 2],
  ['Lance Stroll', 'CAN', 'amr', 81, 82, 83, 80, 84, 79, 28, 82, 10, 2028, 0],
  ['Sergio Pérez', 'MEX', 'cad', 84, 86, 91, 81, 83, 86, 36, 85, 8, 2027, 0],
  ['Valtteri Bottas', 'FIN', 'cad', 85, 82, 87, 86, 83, 88, 37, 86, 6, 2027, 0],
  // Sem vaga titular em 2027 (reservas, ex-titulares e categorias de base)
  ['Yuki Tsunoda', 'JPN', null, 85, 84, 81, 80, 83, 80, 26, 87, 3, 0, 0],
  ['Esteban Ocon', 'FRA', null, 84, 84, 85, 85, 84, 84, 30, 85, 4, 0, 0],
  ['Nikola Tsolov', 'BUL', null, 80, 78, 78, 77, 78, 74, 20, 93, 0.8, 0, 0],
  ['Colton Herta', 'EUA', null, 82, 84, 80, 80, 81, 82, 26, 85, 1.5, 0, 0],
  ['Ryo Hirakawa', 'JPN', null, 79, 79, 81, 82, 78, 80, 32, 81, 1, 0, 0],
  ['Jack Doohan', 'AUS', null, 79, 78, 78, 76, 77, 76, 24, 84, 1, 0, 0],
  ['Felipe Drugovich', 'BRA', null, 80, 79, 82, 82, 79, 81, 26, 83, 1, 0, 0],
  ['Paul Aron', 'EST', null, 80, 78, 79, 79, 78, 77, 22, 88, 0.8, 0, 0],
];

// Campeonato real de 2026 (histórico inicial)
DATA.HISTORY_2026 = { season: 2026, champion: 'Kimi Antonelli', constructors: ['mer', 'fer', 'rbr', 'mcl', 'rb', 'alp', 'haa', 'aud', 'wil', 'amr', 'cad'], points: [736, 545, 485, 484, 116, 89, 32, 29, 16, 7, 0] };

DATA.DIFFICULTY = {
  normal: { name: 'Equilibrado', desc: 'Diretoria paciente, rivais evoluem um pouco mais devagar e o caixa inicial é maior.', conf: 70, confLoss: 0.75, aiDev: 0.93, cash: 1.3, corr: 1.0 },
  hard: { name: 'Difícil', desc: 'Diretoria impaciente, rivais mais eficientes, menos dinheiro e correlação do túnel pior.', conf: 45, confLoss: 1.35, aiDev: 1.07, cash: 0.8, corr: 0.95 },
};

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
