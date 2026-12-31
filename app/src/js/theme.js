/* Color. Runs before the first paint, so there's never a flash of the wrong
   theme. Every color is worked out from one pigment, and text colors are
   adjusted until they pass WCAG AA contrast, whatever pigment is chosen. */
const Theme = (() => {
  const PIGMENTS = {
    sanguine: { name: 'Sanguine', hue: 20, chroma: 0.17 },
    lapis: { name: 'Lapis', hue: 262, chroma: 0.17 },
    verdigris: { name: 'Verdigris', hue: 176, chroma: 0.095 },
    ochre: { name: 'Ochre', hue: 62, chroma: 0.12 },
    tyrian: { name: 'Tyrian', hue: 325, chroma: 0.15 },
    graphite: { name: 'Graphite', hue: 265, chroma: 0.012 },
  };

  const clamp = x => Math.min(1, Math.max(0, x));
  const encode = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const decode = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

  function linear(L, C, H) {
    const h = (H * Math.PI) / 180, a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }
  /** OKLCH to hex, easing off the color until a screen can show it. */
  function color(L, C, H) {
    for (let c = C; ; c -= 0.004) {
      const v = linear(L, Math.max(0, c), H);
      if (c <= 0 || v.every(x => x > -0.001 && x < 1.001)) {
        return '#' + v.map(x => Math.round(clamp(encode(clamp(x))) * 255).toString(16).padStart(2, '0')).join('');
      }
    }
  }
  const parts = hex => [1, 3, 5].map(i => decode(parseInt(hex.slice(i, i + 2), 16) / 255));
  const light = hex => { const [r, g, b] = parts(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  function fromHex(hex) {
    const [r, g, b] = parts(hex);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, q = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { hue: Math.round((Math.atan2(q, a) * 180) / Math.PI + 360) % 360, chroma: Math.min(0.19, Math.hypot(a, q)) };
  }

  /** Walk lightness away from the background until the text is readable on all of them. */
  function readable(L, C, H, dir, backs, ratio = 4.6) {
    for (; L > 0.02 && L < 0.99; L += dir * 0.01) {
      const c = color(L, C, H);
      if (backs.every(b => contrast(c, b) >= ratio)) return c;
    }
    return dir < 0 ? '#000000' : '#ffffff';
  }

  function tokens({ hue: h, chroma: c }, mode) {
    const n = Math.min(0.012, c * 0.09); // neutrals carry a trace of the pigment
    const gold = 84;
    if (mode === 'light') {
      const bg = color(0.984, n * 0.45, h), raised = '#ffffff', sunken = color(0.953, n * 0.9, h);
      const soft = color(0.935, Math.min(0.03, c * 0.2), h), backs = [bg, raised, sunken];
      const accent = readable(0.53, c, h, -1, [...backs, '#ffffff'], 5);
      return {
        bg, raised, sunken, soft, accent,
        line: color(0.905, n, h), edge: readable(0.68, n * 2, h, -1, backs, 3.05),
        ink: color(0.22, n * 1.6, h), ink2: color(0.43, n * 1.6, h), ink3: readable(0.58, n * 1.8, h, -1, [...backs, soft]),
        fill: accent, 'on-fill': '#ffffff', 'on-soft': readable(0.48, c, h, -1, [soft, bg]),
        paint: color(0.55, c, h), paint2: color(0.43, c * 0.92, h), wash: color(0.962, Math.min(0.016, c * 0.11), h), trace: color(0.82, Math.min(0.05, c * 0.32), h),
        gold: color(0.75, 0.135, gold), 'gold-ink': readable(0.55, 0.11, gold - 8, -1, backs), 'gold-soft': color(0.95, 0.045, gold),
        good: readable(0.55, 0.12, 152, -1, [...backs, color(0.95, 0.035, 152)]),
        bad: readable(0.58, 0.16, 45, -1, [...backs, color(0.95, 0.035, 50)]), 'bad-soft': color(0.95, 0.035, 50),
        scrim: 'rgba(20,16,18,.42)', shade: '0 1px 2px rgba(20,16,18,.06),0 12px 32px rgba(20,16,18,.12)',
      };
    }
    const black = mode === 'amoled';
    const bg = black ? '#000000' : color(0.178, n, h), raised = color(black ? 0.185 : 0.225, n * 1.1, h), sunken = color(black ? 0.145 : 0.148, n, h);
    const soft = color(black ? 0.27 : 0.31, Math.min(0.06, c * 0.42), h), backs = [bg, raised, sunken];
    return {
      bg, raised, sunken, soft,
      accent: readable(0.72, c * 0.85, h, 1, backs, 5.5),
      line: color(black ? 0.27 : 0.3, n * 1.2, h), edge: readable(0.48, n * 1.8, h, 1, backs, 3.05),
      ink: color(0.945, n * 0.6, h), ink2: color(0.785, n * 1.2, h), ink3: readable(0.6, n * 1.5, h, 1, [...backs, soft]),
      fill: readable(0.6, c, h, -1, ['#ffffff'], 4.6), 'on-fill': '#ffffff', 'on-soft': readable(0.82, c * 0.6, h, 1, [soft, bg]),
      paint: color(0.6, c * 0.95, h), paint2: color(0.42, c * 0.8, h), wash: color(black ? 0.19 : 0.25, Math.min(0.03, c * 0.2), h), trace: color(0.42, Math.min(0.06, c * 0.4), h),
      gold: color(0.8, 0.13, gold), 'gold-ink': readable(0.78, 0.12, gold, 1, backs), 'gold-soft': color(0.29, 0.045, gold - 6),
      good: readable(0.76, 0.12, 155, 1, [...backs, color(0.29, 0.04, 155)]),
      bad: readable(0.74, 0.14, 50, 1, [...backs, color(0.3, 0.05, 45)]), 'bad-soft': color(0.3, 0.05, 45),
      scrim: 'rgba(0,0,0,.6)', shade: black ? '0 0 0 1px rgba(255,255,255,.07)' : '0 1px 2px rgba(0,0,0,.3),0 16px 40px rgba(0,0,0,.4)',
    };
  }

  const media = q => { try { return !!matchMedia(q).matches; } catch { return false; } };
  const systemDark = () => { try { if (window.VMHost?.isDark) return !!window.VMHost.isDark(); } catch { /* ask the browser */ } return media('(prefers-color-scheme: dark)'); };
  const modeOf = s => (s.theme === 'light' || s.theme === 'dark' || s.theme === 'amoled' ? s.theme : systemDark() ? 'dark' : 'light');

  function pigmentOf(s) {
    if (s.palette === 'custom') return { hue: s.hue ?? 20, chroma: 0.14 };
    if (s.palette === 'wallpaper') {
      try { const hex = window.VMHost?.wallpaper?.(); if (/^#[0-9a-f]{6}$/i.test(hex)) return fromHex(hex); } catch { /* not available here */ }
    }
    return PIGMENTS[s.palette] || PIGMENTS.sanguine;
  }

  const SIZES = { small: 0.88, normal: 1, large: 1.2, xlarge: 1.42 };
  function apply(s = {}) {
    const root = document.documentElement, mode = modeOf(s), t = tokens(pigmentOf(s), mode);
    for (const k in t) root.style.setProperty('--' + k, t[k]);
    root.style.setProperty('--verse', SIZES[s.textSize] || 1);
    root.style.colorScheme = mode === 'light' ? 'light' : 'dark';
    root.dataset.mode = mode;
    root.dataset.face = s.face || 'serif';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg);
    try { window.VMHost?.setBars?.(t.bg, mode === 'light'); } catch { /* older shell */ }
    return t;
  }

  if (typeof document !== 'undefined') {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('vm_state_v1'))?.settings || {}; } catch { /* first run */ }
    apply(saved);
  }
  return { PIGMENTS, SIZES, tokens, color, contrast, readable, fromHex, pigmentOf, modeOf, apply };
})();
if (typeof module !== 'undefined') module.exports = Theme;
