// Utilidades gerais
const U = {
  r: (a, b) => a + Math.random() * (b - a),
  ri: (a, b) => Math.floor(a + Math.random() * (b - a + 1)),
  chance: (p) => Math.random() < p,
  gauss() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  },
  n: (m, s) => m + s * U.gauss(),
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
  shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  sum: (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0),
  avg: (arr, f = (x) => x) => arr.length ? U.sum(arr, f) / arr.length : 0,
  uid: (p = 'id') => p + '-' + Math.random().toString(36).slice(2, 9),
  clone: (o) => JSON.parse(JSON.stringify(o)),
  lap(s) {
    if (!isFinite(s)) return '—';
    const hh = Math.floor(s / 3600), m = Math.floor((s - hh * 3600) / 60), r = s - hh * 3600 - m * 60;
    const mm = hh ? (m < 10 ? '0' : '') + m : m;
    return (hh ? hh + ':' : '') + (hh || m > 0 ? mm + ':' + (r < 10 ? '0' : '') : '') + r.toFixed(3);
  },
  gap: (s) => (s >= 0 ? '+' : '−') + Math.abs(s).toFixed(3),
  money: (m) => (m < 0 ? '−' : '') + '$' + Math.abs(m).toFixed(Math.abs(m) >= 100 ? 0 : 1).replace('.', ',') + 'M',
  ms: (v) => (v >= 0 ? '+' : '−') + Math.abs(Math.round(v)) + ' ms',
  pct: (v, d = 0) => (v * 100).toFixed(d).replace('.', ',') + '%',
  esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  ord: (n) => n + 'º',
};
