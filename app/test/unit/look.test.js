const { test } = require('node:test'), assert = require('node:assert/strict');
const { Theme, Initials } = require('./setup.js');
test('text is readable in every colour and theme (WCAG AA)', () => {
  const pigments = [...Object.values(Theme.PIGMENTS), ...Array.from({ length: 36 }, (_, i) => ({ hue: i * 10, chroma: 0.14 }))], bad = [];
  for (const p of pigments) for (const mode of ['light', 'dark', 'amoled']) {
    const t = Theme.tokens(p, mode), need = (a, b, min) => { const c = Theme.contrast(t[a], t[b]); if (c < min) bad.push(`${mode} hue ${p.hue}: ${a} on ${b} is ${c.toFixed(2)}`); };
    for (const bg of ['bg', 'raised', 'sunken']) { for (const ink of ['ink', 'ink2', 'ink3', 'accent', 'good', 'bad', 'gold-ink']) need(ink, bg, 4.5); need('edge', bg, 3); }
    need('on-fill', 'fill', 4.5); need('fill', 'bg', 2.2); need('on-soft', 'soft', 4.5); need('on-soft', 'bg', 4.5); need('bad', 'bad-soft', 4.5); need('ink', 'gold-soft', 7); need('bg', 'ink', 7); need('ink3', 'soft', 4.5);
  }
  assert.deepEqual(bad, []);
});
test('black theme is truly black', () => assert.equal(Theme.tokens(Theme.PIGMENTS.lapis, 'amoled').bg, '#000000'));
test('a colour taken from the wallpaper keeps its hue', () => { const h = Theme.fromHex(Theme.color(0.6, 0.12, 200)).hue; assert.ok(Math.abs(h - 200) < 4, `got ${h}`); });
test('initials are the same every time, and differ between verses', () => {
  const strip = s => s.replace(/i\d+/g, '');
  assert.equal(strip(Initials.svg('bsb:john:3:16', 'F', 0.5)), strip(Initials.svg('bsb:john:3:16', 'F', 0.5)));
  assert.notEqual(strip(Initials.svg('bsb:john:3:16', 'F', 0.5)), strip(Initials.svg('bsb:john:3:17', 'F', 0.5)));
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) assert.doesNotMatch(Initials.svg(id, 'A', 0.4), /NaN|undefined/);
});
