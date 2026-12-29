'use strict';
// Render the Android launcher icons (full legacy icon + adaptive foreground)
// from android/icon.html via Firefox (tools/fx.js CDP shim), into
// android/res/mipmap-xxxhdpi/. Both variants are opaque by design — the fg
// variant is full-bleed (Firefox's playwright driver has no omitBackground),
// so no page transparency is needed.
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const A = path.join(ROOT, 'android');
const OUT = path.join(A, 'res', 'mipmap-xxxhdpi');
const ICON = path.join(A, 'icon.html');
const ICON_URL = 'file:///' + ICON.replace(/\\/g, '/');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: ICON_URL + '?variant=full',
    viewport: { width: 512, height: 512 },
    readyExpr: '!!document.querySelector("#stage svg")',
  });
  const { send } = fx;

  async function render(variant, size, file) {
    await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: ICON_URL + '?variant=' + variant });
    await sleep(400);
    const r = await send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width: size, height: size, scale: 1 }
    });
    if (!r.result || !r.result.data) throw new Error('screenshot failed for ' + variant);
    fs.writeFileSync(path.join(OUT, file), Buffer.from(r.result.data, 'base64'));
    console.log('icon', file);
  }

  await render('full', 512, 'ic_launcher.png');
  await render('fg', 432, 'ic_fg.png');
  await fx.close();
  console.log('done —', OUT);
}
main().catch(e => { console.error(e && e.message ? e.message : e); process.exit(1); });