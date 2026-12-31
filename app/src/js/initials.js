/* Illuminated initials. Every verse gets its own ornament, drawn from its
   reference, and it's painted in as the verse is learned: bare line work on
   day one, full color near the end, gold once it's memorized. */
const Initials = (() => {
  const seedOf = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const random = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const f = n => +n.toFixed(1);

  // Each pattern returns closed shapes covering a 100 × 100 square.
  const PATTERNS = {
    // overlapping circles: a field of petals
    petals(n) {
      const s = 100 / n, k = s * 0.21, out = [];
      for (let y = 0; y <= n; y++) for (let x = 0; x < n; x++) out.push(`M${f(x * s)} ${f(y * s)}q${f(s / 2)} ${f(-k * 2)} ${f(s)} 0q${f(-s / 2)} ${f(k * 2)} ${f(-s)} 0z`);
      for (let x = 0; x <= n; x++) for (let y = 0; y < n; y++) out.push(`M${f(x * s)} ${f(y * s)}q${f(k * 2)} ${f(s / 2)} 0 ${f(s)}q${f(-k * 2)} ${f(-s / 2)} 0 ${f(-s)}z`);
      return out;
    },
    // roof scales
    scales(n) {
      const s = 100 / n, r = s / 2, out = [];
      for (let y = -1; y <= n * 2; y++) for (let x = -1; x <= n; x++) {
        const cx = x * s + (y % 2 ? s : r), cy = y * r;
        out.push(`M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 0 0 ${f(s)} 0a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(-r)}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(r)}z`);
      }
      return out;
    },
    // lattice of diamonds with a smaller diamond at every crossing
    lattice(n) {
      const s = 100 / n, a = s * 0.4, b = s * 0.13, out = [];
      const gem = (x, y, r) => `M${f(x)} ${f(y - r)}l${f(r)} ${f(r)}l${f(-r)} ${f(r)}l${f(-r)} ${f(-r)}z`;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out.push(gem(x * s + s / 2, y * s + s / 2, a));
      for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) out.push(gem(x * s, y * s, b));
      return out;
    },
    // rings of leaves around the letter
    rosette(n) {
      const out = [];
      [[23, 41, 6 + n * 2], [43, 60, 10 + n * 2], [62, 80, 14 + n * 2]].forEach(([r0, r1, m], ring) => {
        for (let i = 0; i < m; i++) {
          const a = ((i + (ring % 2) / 2) / m) * Math.PI * 2, w = (Math.PI / m) * 0.86, mid = (r0 + r1) / 2;
          const p = (r, t) => `${f(50 + r * Math.cos(t))} ${f(50 + r * Math.sin(t))}`;
          out.push(`M${p(r0, a)}Q${p(mid, a - w)} ${p(r1, a)}Q${p(mid, a + w)} ${p(r0, a)}z`);
        }
      });
      return out;
    },
    // quarter circles turned at random: a winding vine
    vine(n, rnd) {
      const s = 100 / n, r = s * 0.62, q = s * 0.38, out = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const X = x * s, Y = y * s, flip = rnd() < 0.5;
        const arc = (cx, cy, sx, sy) => {
          const sw = sx * sy > 0 ? 1 : 0;
          return `M${f(cx + sx * r)} ${f(cy)}A${f(r)} ${f(r)} 0 0 ${sw} ${f(cx)} ${f(cy + sy * r)}L${f(cx)} ${f(cy + sy * q)}A${f(q)} ${f(q)} 0 0 ${1 - sw} ${f(cx + sx * q)} ${f(cy)}z`;
        };
        if (flip) out.push(arc(X, Y, 1, 1), arc(X + s, Y + s, -1, -1));
        else out.push(arc(X + s, Y, -1, 1), arc(X, Y + s, 1, -1));
      }
      return out;
    },
    // eight-pointed stars and crosses
    stars(n) {
      const s = 100 / n, out = [];
      for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) {
        const cx = x * s, cy = y * s, R = s * 0.47, r = R * 0.72;
        out.push('M' + Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8, k = i % 2 ? r * 0.94 : R; return `${f(cx + k * Math.cos(a))} ${f(cy + k * Math.sin(a))}`; }).join('L') + 'z');
        if (x < n && y < n) { const m = s * 0.17; out.push(`M${f(cx + s / 2)} ${f(cy + s / 2 - m)}l${f(m)} ${f(m)}l${f(-m)} ${f(m)}l${f(-m)} ${f(-m)}z`); }
      }
      return out;
    },
  };
  const NAMES = Object.keys(PATTERNS);

  // Books grouped the way they're usually read, each with a pigment of its own.
  const GROUPS = [
    [5, 'Law', { hue: 62, chroma: 0.12 }], [17, 'History', { hue: 40, chroma: 0.13 }], [22, 'Poetry', { hue: 262, chroma: 0.17 }],
    [39, 'Prophets', { hue: 325, chroma: 0.15 }], [44, 'Gospels', { hue: 20, chroma: 0.17 }], [65, 'Letters', { hue: 176, chroma: 0.095 }], [66, 'Revelation', { hue: 295, chroma: 0.16 }],
  ];
  const groupOf = index => GROUPS.find(g => index < g[0]);

  /** Roughly the middle of a shape: the average of its corners. */
  function middle(p) {
    let x = 0, y = 0, sx = 0, sy = 0, n = 0;
    for (const [, c, args] of p.matchAll(/([MLlAaQqz])([^MLlAaQqz]*)/g)) {
      const a = args.trim().split(/[ ,]+/).map(Number);
      if (c === 'z') break;
      const [ex, ey] = a.slice(-2), rel = c === c.toLowerCase();
      if (c === 'q') { sx += x + a[0]; sy += y + a[1]; n++; }
      if (c === 'Q') { sx += a[0]; sy += a[1]; n++; }
      x = rel ? x + ex : ex; y = rel ? y + ey : ey;
      sx += x; sy += y; n++;
    }
    return [sx / n, sy / n];
  }

  const drawn = new Map();
  function shapes(id) {
    let d = drawn.get(id);
    if (!d) {
      const rnd = random(seedOf(id)), kind = NAMES[Math.floor(rnd() * NAMES.length)];
      const n = kind === 'rosette' ? 1 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 2);
      // Paint from the edges inwards, with a little unevenness, as a hand would.
      const cells = PATTERNS[kind](n, rnd).map(p => { const [x, y] = middle(p); return { p, out: x < 5 || x > 95 || y < 5 || y > 95, at: -Math.hypot(x - 50, y - 50) + rnd() * 16 }; }).sort((a, b) => a.at - b.at);
      const inner = cells.filter(c => !c.out), edge = cells.filter(c => c.out), order = [];
      inner.forEach((c, i) => order.push(c.p + edge.filter((_, j) => Math.floor((j / edge.length) * inner.length) === i).map(e => e.p).join('')));
      d = { order, mix: rnd() };
      drawn.set(id, d);
    }
    return d;
  }

  let uid = 0;
  /** An initial as SVG. `share` is how much is painted, from 0 to 1. */
  function svg(id, letter, share, { size = 56, own = null, fresh = 0 } = {}) {
    const { order, mix } = shapes(id), gold = share >= 1, clip = 'i' + ++uid;
    const upto = Math.round(order.length * share), from = Math.round(order.length * Math.max(0, share - fresh));
    const second = i => (i * 7 + Math.floor(mix * 10)) % 4 === 0;
    const pick = (a, b, test) => order.slice(a, b).filter((_, i) => test(a + i)).join('');
    const layer = (cls, d) => (d ? `<path class="${cls}" d="${d}"/>` : '');
    const vars = own ? ` style="--paint:${own.paint};--paint2:${own.paint2};--wash:${own.wash};--trace:${own.trace}"` : '';
    const late = fresh ? order.slice(from, upto).map((p, i) => `<path class="${second(from + i) ? 'i2' : 'i1'} fresh" style="animation-delay:${Math.round(260 + (i * 900) / Math.max(1, upto - from))}ms" d="${p}"/>`).join('') : '';
    const end = fresh ? from : upto;
    return `<svg class="initial${gold ? ' gold' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"${vars}>`
      + `<clipPath id="${clip}"><rect width="100" height="100" rx="17"/></clipPath><g clip-path="url(#${clip})"><rect class="i0" width="100" height="100"/>`
      + layer('i3', order.slice(upto).join('')) + layer('i1', pick(0, end, i => !second(i))) + layer('i2', pick(0, end, second)) + late
      + (gold && fresh ? '<path class="shine" d="M20 -10h26l-34 120h-26z"/>' : '') + `</g><rect class="i4" x="1.2" y="1.2" width="97.6" height="97.6" rx="16"/><text x="50" y="50" dy=".345em">${letter}</text></svg>`;
  }

  return { svg, groupOf, GROUPS, shapes, PATTERNS };
})();
if (typeof module !== 'undefined') module.exports = Initials;
