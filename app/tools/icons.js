/* Draws the app icons (web and Android) from one design. Usage: node tools/icons.js */
const fs = require('fs'), path = require('path'), os = require('os');
const { launch } = require('./lib/chrome.js');
const Initials = require('../src/js/initials.js');
const ROOT = path.resolve(__dirname, '..');
const petals = Initials.PATTERNS.petals(4), gold = petals.filter((_, i) => i % 4 === 1).join(''), red = petals.filter((_, i) => i % 4 !== 1).join('');
/** kind: full (rounded tile), bleed (square, for masks), front (letter and pattern only), plain (one colour) */
const art = (size, kind) => {
  const mono = kind === 'plain', inner = kind === 'full' ? 100 : 66, off = (100 - inner) / 2; // masks can crop to the middle 66%
  const letter = `<text x="50" y="50" dy=".34em" font-family="Sitka Text, Georgia, serif" font-weight="700" font-size="${inner * 0.68}" text-anchor="middle" fill="${mono ? '#000' : '#fff8ea'}" ${mono ? '' : `stroke="#7d1a2b" stroke-width="${inner * 0.12}" stroke-linejoin="round" paint-order="stroke"`}>V</text>`;
  const pattern = kind === 'full' ? `<g><path d="${red}" fill="#b23648"/><path d="${gold}" fill="#e4b44c"/></g>` : `<g transform="translate(-10 -10) scale(1.2)"><path d="${red}" fill="#b23648"/><path d="${gold}" fill="#e4b44c"/></g>`;
  const base = mono || kind === 'front' ? '' : `<rect width="100" height="100" fill="#7d1a2b"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${kind === 'full' ? '<clipPath id="c"><rect width="100" height="100" rx="22"/></clipPath><g clip-path="url(#c)">' : '<g>'}${base}${mono ? '' : pattern}${letter}</g></svg>`;
};
(async () => {
  const jobs = [['src/app-icons/icon-192.png', 192, 'full'], ['src/app-icons/icon-512.png', 512, 'full'], ['src/app-icons/maskable-512.png', 512, 'bleed'],
    ['android/res/mipmap-xxxhdpi/ic_front.png', 432, 'bleed'], ['android/res/mipmap-xxxhdpi/ic_plain.png', 432, 'plain'], ['android/res/mipmap-xxxhdpi/ic_launcher.png', 192, 'full']];
  const b = await launch(), tmp = path.join(os.tmpdir(), 'vm-icon.html');
  for (const [file, size, kind] of jobs) {
    const p = await b.page({ width: size, height: size });
    fs.writeFileSync(tmp, `<style>*{margin:0}svg{display:block}</style>${art(size, kind)}`);
    await p.goto('file:///' + tmp.replace(/\\/g, '/'));
    await p.S('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    fs.mkdirSync(path.dirname(path.join(ROOT, file)), { recursive: true });
    await p.shot(path.join(ROOT, file));
    await p.close();
  }
  await b.close();
  console.log(`Drew ${jobs.length} icons.`);
})();
