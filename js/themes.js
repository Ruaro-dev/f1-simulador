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
// stands: arquibancadas temporárias na reta e nas curvas lentas; standRoof: cor da cobertura; treeScale: tamanho das árvores; fogFar: alcance da névoa (m)
// marks: marcos { type, at: fração da volta, side: +1 direita / -1 esquerda (sentido da corrida), off: metros }
DATA.THEMES = {
  aus: { kerb: ['#00843d', '#ffcd00'], wallGap: [4.5, 15], fenceAll: true, wallLine: '#f2c200', laneDash: true, lamps: true, palmWater: 40,
    wallAds: [['#1d1f4f', '#ffffff', 'MELBOURNE'], ['#1d1f4f', '#ffffff', 'ALBERT PARK'], ['#0b5d3b', '#e2c57a', 'PADDOCK MANAGER'], ['#1d1f4f', '#ffffff', 'AUSTRALIA']],
    banners: { at: [0.982, 0.006], bg: '#1d1f4f', txt: 'MELBOURNE', sub: 'Australia' }, stands: true, standRoof: '#eef0f2', treeScale: 1.9, fogFar: 6500, time: 'day', ground: '#46763a', grass: ['#457a35', '#4e863c'], runoff: 'gravel', trees: 'decid', treeDensity: 0.8, lake: true, crowd: ['#ffffff', '#ffd400', '#1e4fa8'],
    city: { dir: 'N', dist: 3200, count: 60, h: [40, 220], colors: ['#9aa4b0', '#c3c9d1', '#6f7a88'] } },
  chn: { time: 'overcast', ground: '#5a8740', grass: ['#5b8a42', '#659449'], runoff: 'asphalt', trees: 'shrub', treeDensity: 0.3, crowd: ['#d71920', '#ffd400', '#ffffff'],
    marks: [{ type: 'wings', at: 0.995, side: -1, off: 60 }], city: { dist: 2200, count: 40, h: [30, 120], colors: ['#a8adb4', '#8c939c'] } },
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
