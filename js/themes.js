// Cenário 3D de cada circuito: terreno, escape, céu, vegetação, cidade e marcos conhecidos.
// As posições dos marcos são aproximadas (fração da volta onde ficam e lado da pista), para dar a
// identidade visual de cada lugar — não é um modelo exato de cada construção.
//
// time: day | overcast | dusk | night
// ground: cor do terreno; grass: [faixa1, faixa2] (null = sem grama listrada: areia/cidade)
// runoff: 'gravel' (brita nas curvas) | 'asphalt'; stripes: cores pintadas no escape de asfalto
// trees: pine | decid | palm | shrub | none; treeDensity 0-1
// crowd: cores predominantes nas arquibancadas
// sea: lado onde fica o mar (N/S/L/O); lake: água dentro do traçado
// city: { dist, count, h: [min, max], colors } prédios ao redor
// kerb: cores da zebra (2 ou 3; kerbRect: retângulos de tamanhos variados); kerbExit: faixa extra na saída; sausage: cores da
// "salsicha" das chicanes (padrão amarelo e preto); sausageExit: salsichas também nas saídas; armco: guard-rail em toda a volta
// wallGap: [m até o muro nas retas, m do lado de fora das curvas]; fenceAll: tela alta com topo inclinado em toda a volta;
// wallLine: faixa pintada no pé do muro; wallAds: placas do muro [fundo, letra, texto]; laneDash: tracejado de via pública;
// lamps: postes de rua; palmWater: palmeiras a até N m da água; banners: pórticos sobre a reta { at: [frações], bg, txt, sub }
// zones: [{ a, b, L, R: placas de cada lado, gap (ou gapL/gapR): m até o muro, h: altura das placas }]; clouds: nº de nuvens; paint: faixas pintadas { a, b, side, w, col, col2, kerb };
// kerbEdge: faixa clara junto à zebra; noSausage: sem salsichas; openInside: sem muro por dentro das curvas; runoffColor; noTecpro: sem barreiras de pneus; lanes: tracejados extras { a, b, at }; crossLines: linhas amarelas atravessando;
// distBoards: frações das tomadas de curva com placas 200/150/100/50; city.always: horizonte sintético mesmo com prédios do mapa;
// standsAt: [fração, lado, comprimento, degraus]; banners: [{ at, bg, fg, txt, sub }]; // stands: arquibancadas temporárias na reta e nas curvas lentas; standRoof: cor da cobertura; treeScale: tamanho das árvores; fogFar: alcance da névoa (m)
// marks: marcos { type, at: fração da volta, side: +1 direita / -1 esquerda (sentido da corrida), off: metros }
DATA.THEMES = {
  // Albert Park conforme o onboard da pole de 2026: cores das placas de cada trecho, escapes pintados, pórticos e arquibancadas
  // (as cores e a ordem são as reais; os textos das placas são neutros, sem marcas)
  aus: { kerb: ['#00843d', '#ffcd00'], kerbEdge: '#8fd0e0', wallGap: [3.5, 12], fenceAll: true, laneDash: true, lamps: true, palmWater: 40,
    runoff: 'asphalt', runoffColor: '#aeaba3', noTecpro: true,
    wallAds: [['#1d1f4f', '#ffffff', 'MELBOURNE'], ['#1d1f4f', '#ffffff', 'ALBERT PARK']],
    zones: (() => { const x4 = (...a) => [0, 1, 2, 3].map((i) => a[i % a.length]);
      const qat = x4(['#5c0f2e', '#f2e6ea', 'AUSTRALIAN GP']), melb = x4(['#1d1f4f', '#ffffff', 'MELBOURNE']), pir = x4(['#f6c500', '#d2141e', 'PADDOCK MANAGER']),
        par = x4(['#0064ff', '#ffffff', 'ALBERT PARK'], ['#111111', '#e8e0c8', 'MELBOURNE']), aws = x4(['#161e2d', '#ffffff', 'ALBERT PARK']), tag = x4(['#0b0b0d', '#ffffff', 'MELBOURNE']),
        stg = x4(['#d81e2c', '#ffffff', 'GRAND PRIX'], ['#f05a1e', '#ffffff', 'MELBOURNE']), slk = x4(['#4a154b', '#ffffff', 'ALBERT PARK']),
        hnk = x4(['#1c7a3c', '#ffffff', 'MELBOURNE'], ['#1f5bd8', '#ffffff', 'AUSTRALIA']), arm = x4(['#00843d', '#ffffff', 'ALBERT PARK'], ['#0a5bd3', '#ffffff', 'MELBOURNE']),
        glb = x4(['#121212', '#ffffff', 'AUSTRALIA']), f1b = x4(['#15151e', '#ffffff', 'PADDOCK MANAGER']), lv = x4(['#1e1b4b', '#d8b26a', 'MELBOURNE']),
        msc = x4(['#1b2350', '#ffffff', 'AUSTRALIA']), len = x4(['#e2231a', '#ffffff', 'MELBOURNE']), amx = x4(['#006fcf', '#ffffff', 'ALBERT PARK']), lvg = x4(['#2a2266', '#ffffff', 'AUSTRALIA']);
      return [{ a: 0.925, b: 0.045, L: qat, R: qat }, { a: 0.045, b: 0.10, L: melb, R: qat, gap: 6 }, { a: 0.10, b: 0.19, L: pir, R: pir, gap: 1.6 },
        { a: 0.19, b: 0.265, L: par, R: par, gap: 4 }, { a: 0.265, b: 0.335, L: aws, R: aws, gap: 3 }, { a: 0.335, b: 0.405, L: tag, R: tag, gap: 4 },
        { a: 0.405, b: 0.47, L: stg, R: stg, gap: 2.5 }, { a: 0.47, b: 0.555, L: slk, R: slk, gap: 2.5 }, { a: 0.555, b: 0.585, L: hnk, R: hnk, gap: 3 },
        { a: 0.585, b: 0.615, L: arm, R: arm, gap: 3 }, { a: 0.615, b: 0.70, L: glb, R: glb, gap: 4 }, { a: 0.70, b: 0.745, L: arm, R: f1b, gap: 3.5 },
        { a: 0.745, b: 0.775, L: lv, R: lv, gap: 3 }, { a: 0.775, b: 0.86, L: msc, R: len, gap: 4 }, { a: 0.86, b: 0.925, L: amx, R: lvg, gap: 4 }]; })(),
    paint: [{ a: 0.055, b: 0.078, side: 1, w: 12, col: '#5c0f2e', kerb: true }, { a: 0.10, b: 0.19, side: 1, w: 99, col: '#1f7a52' },
      { a: 0.196, b: 0.214, side: 1, w: 10, col: '#c8401e', col2: '#e8642a', kerb: true }, { a: 0.772, b: 0.79, side: 1, w: 9, col: '#2b2b2e', col2: '#d6262e', kerb: true },
      { a: 0.868, b: 0.886, side: -1, w: 9, col: '#3f8a3a', col2: '#d6262e', kerb: true }],
    banners: [{ at: 0.05, bg: '#5c0f2e', txt: 'AUSTRALIAN GRAND PRIX' }, { at: 0.15, bg: '#f6c500', fg: '#d2141e', txt: 'PADDOCK MANAGER' },
      { at: 0.565, bg: '#1c7a3c', txt: 'MELBOURNE' }, { at: 0.752, bg: '#1e1b4b', fg: '#d8b26a', txt: 'MELBOURNE' }, { at: 0.845, bg: '#006fcf', txt: 'ALBERT PARK' }],
    lanes: [{ a: 0.47, b: 0.62, at: [-2.6, 2.6] }], crossLines: [0.893],
    standsAt: [[0.06, -1, 120], [0.20, -1, 90], [0.33, -1, 80], [0.42, -1, 80], [0.52, 1, 120], [0.64, -1, 100], [0.66, 1, 80], [0.79, -1, 60], [0.88, 1, 120], [0.95, -1, 150], [0.985, -1, 150]],
    standRoof: '#eef0f2', treeScale: 1.9, fogFar: 6500, time: 'day', ground: '#46763a', grass: ['#457a35', '#4e863c'], trees: 'decid', treeDensity: 0.8, lake: true, crowd: ['#ffffff', '#ffd400', '#1e4fa8', '#d71920'],
    city: { dir: 'N', dist: 3200, count: 60, h: [40, 220], colors: ['#9aa4b0', '#c3c9d1', '#6f7a88'] } },
  // Xangai conforme o onboard da pole de 2026: placas de cada trecho, escapes pintados, pórticos, grandes arquibancadas e o horizonte de Anting
  // (as cores e a ordem são as reais; os textos das placas são neutros, sem marcas)
  chn: { kerb: ['#d6262e', '#ffffff'], wallGap: [10, 45], clouds: 3, fenceAll: true, runoff: 'asphalt', runoffColor: '#8f8d88', noTecpro: true, noSausage: true, openInside: true,
    wallAds: [['#15151e', '#ffffff', 'SHANGHAI']],
    zones: (() => { const x4 = (...a) => [0, 1, 2, 3].map((i) => a[i % a.length]);
      const hnk = x4(['#1c7a3c', '#ffffff', 'SHANGHAI'], ['#1f4aa8', '#ffffff', 'CHINESE GP']), tag = x4(['#0b0b0d', '#ffffff', 'SHANGHAI']),
        f1s = x4(['#15151e', '#d8b26a', 'SHANGHAI'], ['#15151e', '#ffffff', 'PADDOCK MANAGER']), lv = x4(['#26398f', '#ffffff', 'SHANGHAI']),
        arm = x4(['#1f9e55', '#ffffff', 'SHANGHAI'], ['#1d6fd0', '#ffffff', 'CHINESE GP']), pir = x4(['#f6c500', '#d2141e', 'PADDOCK MANAGER']),
        scb = x4(['#0a4fa3', '#ffffff', 'SHANGHAI'], ['#0a4fa3', '#7fd36b', 'CHINESE GP']), lqm = x4(['#f4f4f6', '#1d3c8f', 'SHANGHAI'], ['#f4f4f6', '#d6262e', 'CHINESE GP']),
        len = x4(['#e2231a', '#ffffff', 'SHANGHAI']), sn = x4(['#f07a12', '#ffffff', 'SHANGHAI'], ['#e2231a', '#ffffff', 'CHINESE GP']),
        msc = x4(['#1b2350', '#ffffff', 'SHANGHAI']), amx = x4(['#006fcf', '#ffffff', 'SHANGHAI']), f1r = x4(['#15151e', '#e10600', 'PADDOCK MANAGER']),
        dhl = x4(['#ffcc00', '#d40511', 'SHANGHAI']), qat = x4(['#5c0f2e', '#f2e6ea', 'CHINESE GP']);
      return [{ a: 0.965, b: 0.035, L: hnk, R: hnk, gap: 8 }, { a: 0.035, b: 0.09, L: hnk, R: hnk, gap: 22 }, { a: 0.09, b: 0.15, L: tag, R: hnk, gap: 55, h: 2.4 },
        { a: 0.15, b: 0.18, L: f1s, R: f1s, gap: 35, h: 2.4 }, { a: 0.18, b: 0.285, L: lv, R: lv, gapL: 12, gapR: 40, h: 2.4 }, { a: 0.285, b: 0.31, L: arm, R: pir, gap: 45, h: 2.4 },
        { a: 0.31, b: 0.355, L: pir, R: arm, gapL: 28, gapR: 50, h: 2.4 }, { a: 0.355, b: 0.415, L: arm, R: arm, gap: 50, h: 2.4 }, { a: 0.415, b: 0.475, L: scb, R: scb, gap: 60, h: 2.4 },
        { a: 0.475, b: 0.50, L: scb, R: lqm, gap: 40, h: 2.4 }, { a: 0.50, b: 0.555, L: len, R: sn, gap: 25, h: 2.4 }, { a: 0.555, b: 0.60, L: msc, R: sn, gap: 25, h: 2.4 },
        { a: 0.60, b: 0.665, L: msc, R: len, gap: 50, h: 2.4 }, { a: 0.665, b: 0.84, L: amx, R: f1r, gapL: 22, gapR: 30, h: 2.4 }, { a: 0.84, b: 0.875, L: amx, R: amx, gapL: 12, gapR: 25, h: 2.4 },
        { a: 0.875, b: 0.905, L: dhl, R: dhl, gap: 35, h: 2.4 }, { a: 0.905, b: 0.93, L: f1r, R: qat, gap: 30, h: 2.4 }, { a: 0.93, b: 0.965, L: qat, R: qat, gapL: 20, gapR: 10 }]; })(),
    // escapes pintados: azul por fora do T6 e na saída do T16, faixas verdes (com o filete azul junto da zebra) nas saídas
    paint: [{ a: 0.285, b: 0.305, side: -1, w: 22, col: '#23347e', col2: '#2e9b4a', kerb: true }, { a: 0.31, b: 0.35, side: -1, w: 3, col: '#2e9b4a', col2: '#2f6fd1', kerb: true },
      { a: 0.47, b: 0.495, side: 1, w: 6, col: '#2e9b4a', col2: '#2f6fd1', kerb: true }, { a: 0.665, b: 0.70, side: -1, w: 6, col: '#2e9b4a', col2: '#2f6fd1', kerb: true },
      { a: 0.875, b: 0.895, side: -1, w: 4, col: '#2e9b4a', col2: '#2f6fd1', kerb: true }, { a: 0.90, b: 0.925, side: -1, w: 4, col: '#2e9b4a', col2: '#2f6fd1', kerb: true },
      { a: 0.955, b: 0.975, side: 1, w: 18, col: '#23347e', col2: '#d6262e', kerb: true }],
    banners: [{ span: 14, at: 0.03, bg: '#1c7a3c', txt: 'CHINESE GRAND PRIX' }, { span: 14, at: 0.205, bg: '#26398f', txt: 'SHANGHAI' }, { span: 14, at: 0.245, bg: '#26398f', txt: 'SHANGHAI' },
      { span: 14, at: 0.335, bg: '#f6c500', fg: '#d2141e', txt: 'PADDOCK MANAGER' }, { span: 14, at: 0.855, bg: '#006fcf', txt: 'SHANGHAI' },
      { span: 14, at: 0.935, bg: '#5c0f2e', txt: 'CHINESE GRAND PRIX' }, { span: 14, at: 0.955, bg: '#ffcc00', fg: '#d40511', txt: 'SHANGHAI' }],
    distBoards: [0.085, 0.282, 0.572, 0.872, 0.945],
    standsAt: [[0.962, -1, 220, 12], [0.03, -1, 240, 12], [0.075, -1, 200, 10], [0.12, -1, 160, 10], [0.15, 1, 150, 10], [0.28, -1, 80, 6],
      [0.60, -1, 150, 8], [0.64, -1, 150, 8], [0.865, 1, 150, 10], [0.865, -1, 150, 10], [0.89, -1, 120, 8], [0.94, 1, 180, 10]],
    standRoof: '#eef0f2', treeScale: 1.4, fogFar: 5500, time: 'day', ground: '#ad9b70', grass: ['#b2a074', '#b8a67b'], trees: 'decid', treeDensity: 0.35,
    crowd: ['#d8d8d8', '#3b3f46', '#a33a3a', '#ececec', '#2c4a7a', '#d8b04a'],
    marks: [{ type: 'wings', at: 0.995, side: -1, off: 60 }],
    city: { dir: 'L', dist: 2000, count: 170, h: [70, 160], colors: ['#d2d5da', '#bfc4cb', '#e0ddd6'], always: true } },
  jpn: { time: 'day', ground: '#4b7f36', grass: ['#4b8236', '#56903f'], runoff: 'gravel', trees: 'pine', treeDensity: 1, crowd: ['#ffffff', '#d71920', '#1e4fa8'],
    marks: [{ type: 'ferris', at: 0.077, side: 1, off: 260 }], hills: true },
  bhr: { time: 'night', ground: '#c9a874', grass: null, runoff: 'asphalt', stripes: ['#c8102e', '#f2f2f2'], trees: 'palm', treeDensity: 0.25, crowd: ['#c8102e', '#ffffff'],
    marks: [{ type: 'tower', at: 0.009, side: 1, off: 75, h: 55, color: '#d9d4c6' }] },
  sau: { time: 'night', ground: '#bfa77a', grass: null, runoff: 'asphalt', trees: 'palm', treeDensity: 0.5, sea: 'O', crowd: ['#00843d', '#ffffff'],
    city: { dir: 'L', dist: 900, count: 70, h: [20, 140], colors: ['#d8d2c4', '#b9c3cf'] } },
  mia: { time: 'day', ground: '#5c8f45', grass: ['#5e9446', '#68a04f'], runoff: 'asphalt', stripes: ['#00a1de', '#f2f2f2'], trees: 'palm', treeDensity: 0.6, crowd: ['#ff5fa2', '#00a1de', '#ffffff'],
    marks: [{ type: 'stadium', center: true, r: 120 }] },
  can: { time: 'day', ground: '#4c8738', grass: ['#4e8b3a', '#589542'], runoff: 'asphalt', trees: 'decid', treeDensity: 0.9, crowd: ['#d71920', '#ffffff'],
    sea: 'L', marks: [{ type: 'dome', at: 0.367, side: -1, off: 260 }], city: { dir: 'O', dist: 2500, count: 50, h: [50, 200], colors: ['#9aa4b0', '#b8c0ca'] } },
  mon: { armco: true, time: 'day', ground: '#8f8a80', grass: null, runoff: 'asphalt', trees: 'palm', treeDensity: 0.3, yachts: true, sea: 'SE', seaMargin: 25, hillColor: '#6f7f5a', crowd: ['#d71920', '#ffffff'],
    city: { dist: 160, count: 160, h: [14, 60], colors: ['#e8d9b8', '#f2e6cf', '#d9b48f', '#f4efe6', '#c99c7a'] }, hills: true },
  esp: { time: 'day', ground: '#a08a55', grass: ['#86904f', '#909a57'], runoff: 'gravel', trees: 'shrub', treeDensity: 0.5, crowd: ['#ffd400', '#d71920'], hills: true },
  aut: { sausageExit: true, time: 'day', ground: '#4f8c39', grass: ['#4f8f3a', '#5c9c44'], runoff: 'asphalt', stripes: ['#00843d', '#d71920'], trees: 'pine', treeDensity: 0.5, crowd: ['#f58220', '#d71920', '#ffffff'], mountains: true },
  gbr: { sausage: ['#d6121a', '#f4f4f4'], time: 'overcast', ground: '#4c8a3a', grass: ['#4c8c3a', '#57983f'], runoff: 'gravel', trees: 'decid', treeDensity: 0.4, crowd: ['#ffffff', '#1e3a8a', '#d71920'], wingPits: true },
  bel: { time: 'overcast', ground: '#3f7a32', grass: ['#3f7d33', '#4a8a3b'], runoff: 'gravel', trees: 'pine', treeDensity: 1, crowd: ['#ffd400', '#d71920', '#111111'], hills: true },
  hun: { time: 'day', ground: '#8c9a55', grass: ['#879a4f', '#93a658'], runoff: 'gravel', trees: 'shrub', treeDensity: 0.6, crowd: ['#d71920', '#ffffff', '#00843d'], hills: true },
  ned: { kerb: ['#ff6a00', '#f4f4f4'], kerbRect: true, time: 'overcast', ground: '#d6c08e', grass: ['#7c9c52', '#86a65a'], runoff: 'gravel', trees: 'dunes', treeDensity: 0.9, sea: 'O', crowd: ['#ff7a00', '#ff9a1a', '#ffffff'] },
  ita: { kerb: ['#009246', '#f4f4f4', '#ce2b37'], time: 'day', ground: '#4a8434', grass: ['#4b8836', '#56953e'], runoff: 'gravel', trees: 'decid', treeDensity: 1, crowd: ['#d71920', '#d71920', '#ffffff', '#00843d'] },
  mad: { time: 'day', ground: '#a89a78', grass: ['#8b9a5a', '#95a462'], runoff: 'asphalt', trees: 'shrub', treeDensity: 0.3, crowd: ['#d71920', '#ffd400'],
    city: { dist: 600, count: 70, h: [15, 70], colors: ['#d8d4cc', '#b8bec6', '#e6e2da'] } },
  aze: { time: 'day', ground: '#a89c84', grass: null, runoff: 'asphalt', trees: 'palm', treeDensity: 0.25, sea: 'S', crowd: ['#00b5e2', '#d71920', '#3f9c35'],
    castle: [0.5, 0.6], marks: [{ type: 'flames', north: 1400 }], city: { dist: 140, count: 150, h: [12, 70], colors: ['#d9c7a0', '#e6dcc4', '#cdb894', '#b9c3cf'] } },
  sgp: { time: 'night', ground: '#596068', grass: null, runoff: 'asphalt', trees: 'palm', treeDensity: 0.4, crowd: ['#d71920', '#ffffff'],
    marks: [{ type: 'ferris', at: 0.053, side: 1, off: 220, h: 150 }, { type: 'mbs', at: 0.843, side: 1, off: 420 }],
    city: { dist: 200, count: 160, h: [40, 260], colors: ['#7f8a99', '#9aa6b5', '#5f6b7a'] } },
  usa: { time: 'day', ground: '#8a9a55', grass: ['#7f9a4c', '#8aa555'], runoff: 'asphalt', stripes: ['#c8102e', '#1e3a8a'], trees: 'shrub', treeDensity: 0.4, crowd: ['#c8102e', '#ffffff', '#1e3a8a'],
    marks: [{ type: 'tower', at: 0.914, side: -1, off: 120, h: 76, color: '#c8102e', canopy: true }] },
  mex: { kerbExit: ['#d8ff00', '#c4ea00'], sausage: ['#d6121a', '#f4f4f4'], time: 'day', ground: '#7f8f4e', grass: ['#7a8f4a', '#859a52'], runoff: 'asphalt', trees: 'shrub', treeDensity: 0.4, crowd: ['#00843d', '#ffffff', '#d71920'],
    marks: [{ type: 'stadium', at: 0.912, r: 140 }], city: { dist: 900, count: 100, h: [10, 60], colors: ['#d9cdb8', '#c9b9a0', '#e6ddcc', '#b8a68c'] } },
  bra: { kerb: ['#009c3b', '#ffdf00'], time: 'overcast', ground: '#5d8f42', grass: ['#5e9043', '#689b4b'], runoff: 'asphalt', trees: 'decid', treeDensity: 0.5, crowd: ['#ffdf00', '#009c3b', '#002776'],
    city: { dist: 500, count: 180, h: [8, 50], colors: ['#d9c9a8', '#e6d3b3', '#c9a27e', '#b9c3cf', '#e8e2d6'] }, hills: true },
  lvg: { time: 'night', ground: '#5a5e66', grass: null, runoff: 'asphalt', trees: 'none', treeDensity: 0, crowd: ['#ffd400', '#ff2fb0', '#ffffff'],
    marks: [{ type: 'sphere', at: 0.195, side: 1, off: 160, r: 55 }], city: { dist: 180, count: 120, h: [60, 200], colors: ['#d9b26f', '#c7c9cc', '#8f97a3'], neon: true } },
  qat: { time: 'night', ground: '#cdb27f', grass: null, runoff: 'asphalt', stripes: ['#8a1538', '#f2f2f2'], trees: 'palm', treeDensity: 0.15, crowd: ['#8a1538', '#ffffff'] },
  abu: { time: 'dusk', ground: '#d1b886', grass: null, runoff: 'asphalt', stripes: ['#1e4fa8', '#f2f2f2'], trees: 'palm', treeDensity: 0.3, crowd: ['#00843d', '#ffffff', '#d71920'],
    marks: [{ type: 'canopy', at: 0.951 }, { type: 'redroof', at: 0.321, side: -1, off: 700 }], yachts: true },
};
