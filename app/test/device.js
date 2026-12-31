/* Checks the Android app on a connected emulator or phone (debug build).
   Usage: node test/device.js <upgrade|screen|keyboard|remind|reboot> [serial] */
const assert = require('node:assert/strict'), path = require('path'), fs = require('fs');
const { execFileSync } = require('child_process');
const { attach } = require('../tools/lib/chrome.js');
const { Core, SAMPLE, T, ago } = require('./sample.js');
const [, , what = 'screen', serial = 'emulator-5584'] = process.argv;
const PKG = 'com.versememorizer.app', ROOT = path.resolve(__dirname, '..'), SHOTS = process.env.SHOT || path.join(ROOT, 'shots');
const adb = (...a) => execFileSync('adb', ['-s', serial, ...a], { maxBuffer: 5e7, env: { ...process.env, MSYS_NO_PATHCONV: '1' } }), sh = cmd => adb('shell', cmd).toString().trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (name, detail = '') => console.log(`  ok    ${name}${detail ? '  (' + detail + ')' : ''}`);
const shot = name => { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `device-${name}.png`), adb('exec-out', 'screencap', '-p')); };
const start = () => sh(`am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${PKG}/.MainActivity`); // the same as tapping its icon
async function page() {
  for (let i = 0; i < 40; i++) {
    const pid = sh(`pidof ${PKG} || true`);
    if (pid) try {
      adb('forward', 'tcp:9477', `localabstract:webview_devtools_remote_${pid}`);
      const t = (await (await fetch('http://127.0.0.1:9477/json')).json()).find(x => x.type === 'page');
      if (t) { const p = await attach(t.webSocketDebuggerUrl); await p.until(`document.readyState==='complete'`); return p; }
    } catch { /* not up yet */ }
    await sleep(300);
  }
  throw new Error('the app never opened');
}
const front = () => (/topResumedActivity=.*? (\S+)\//.exec(sh('dumpsys activity activities')) || [])[1];
const settle = p => p.sleep(500);
const click = (p, sel) => p.ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
/** A real finger on the glass, at the middle of an element. */
async function touch(p, sel) { const [x, y] = await p.ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio]})()`); sh(`input tap ${Math.round(x)} ${Math.round(y)}`); }
const seedState = (p, s) => p.ev(`localStorage.setItem('vm_state_v1', ${JSON.stringify(JSON.stringify({ ...s, rev: 1e9 }))})`);

const runs = {
  async upgrade() {
    try { adb('uninstall', PKG); } catch { /* wasn't there */ }
    adb('install', '-r', path.resolve(ROOT, '../mobile/dist/VerseMemorizer.apk'));
    start();
    let p = await page();
    const old = { verses: { 'bsb:ps:23:1': { id: 'bsb:ps:23:1', translation: 'bsb', abbrev: 'ps', chapter: 23, verse: 1, addedAt: 1765000000000, stage: 6, rounds: 3, stageStartDate: T, stageDoneDate: null, completed: false, completedAt: null, lastReviewDate: null, skippedDate: null, pool: [1, 2], used: [0], poolStage: 6 } }, settings: { theme: 'amoled', palette: 'lapis', textSize: 'normal', notifEnabled: true, notifHour: 6, notifMin: 30, firstRun: false, streak: 4, lastPracticeDay: ago(1) } };
    await p.ev(`localStorage.setItem('vm_state_v1', ${JSON.stringify(JSON.stringify(old))})`);
    p.close();
    await sleep(6000); // let the old app finish writing
    sh(`am force-stop ${PKG}`);
    console.log('  using ' + sh(`dumpsys package ${PKG} | grep versionName`));
    adb('install', '-r', path.join(ROOT, 'dist/VerseMemorizer-debug.apk'));
    console.log('  now   ' + sh(`dumpsys package ${PKG} | grep versionName`));
    start();
    p = await page();
    await p.until(`!!document.querySelector('.btn.big')`);
    assert.match(await p.ev(`document.querySelector('.cite').innerText`), /Psalm 23:1 Day 6 of 11/);
    ok('progress from v4.0.2 is still there', await p.ev(`document.querySelector('.cite').innerText`));
    assert.match(await p.ev(`document.querySelector('.w-n').innerText`), /4\s*days in a row/);
    assert.deepEqual([await p.ev(`document.documentElement.dataset.mode`), await p.ev(`document.documentElement.style.getPropertyValue('--bg')`)], ['amoled', '#000000']);
    ok('so are the streak, theme and color');
    shot('after-upgrade');
    p.close();
  },
  async screen() {
    adb('install', '-r', path.join(ROOT, 'dist/VerseMemorizer-debug.apk'));
    start();
    let p = await page();
    await seedState(p, SAMPLE.busy);
    p.close();
    sh(`am force-stop ${PKG}`);
    const t = /TotalTime: (\d+)/.exec(start())[1];
    p = await page();
    await p.until(`!!document.querySelector('.btn.big')`);
    ok('cold start', `${t} ms to first frame, on an emulator without a graphics card`);
    const v = n => p.ev(`parseFloat(document.documentElement.style.getPropertyValue('--${n}'))`);
    assert.ok(await v('sat') > 20 && await v('sab') > 10);
    ok('leaves room for the system bars', `${await v('sat')} above, ${await v('sab')} below`);
    await settle(p);
    shot('home');
    await click(p, '#nav [data-tab=verses]');
    await settle(p);
    await click(p, '.row');
    await settle(p);
    const h1 = () => p.ev(`[...document.querySelectorAll('.page')].at(-1).querySelector('h1').innerText`);
    sh('input keyevent KEYCODE_BACK');
    await settle(p);
    assert.equal(await h1(), 'Your verses');
    sh('input keyevent KEYCODE_BACK');
    await settle(p);
    assert.match(await h1(), /^Good|Still/);
    sh('input keyevent KEYCODE_BACK');
    await sleep(900);
    assert.notEqual(front(), PKG);
    ok('Back: verse → list → Home → out of the app');
    p.close();
    start();
    p = await page();
    await p.until(`!!document.querySelector('.btn.big')`);
    await p.ev(`window.__same=1`);
    sh('input keyevent KEYCODE_HOME');
    await sleep(900);
    start();
    await sleep(700);
    assert.equal(await p.ev(`window.__same`), 1);
    ok('switching away and back keeps everything as it was');
    sh('wm size 1080x1272'); sh('wm density 420');
    await sleep(1500);
    assert.equal(await p.ev(`window.__same`), 1);
    ok('folding to the cover screen keeps your place', await p.ev(`innerWidth+' x '+innerHeight`));
    shot('cover-home');
    await click(p, '.btn.big');
    await settle(p);
    shot('cover-practice');
    sh('wm size reset'); sh('wm density reset');
    await sleep(1200);
    sh('cmd uimode night yes');
    await sleep(900);
    sh('cmd uimode night no');
    await click(p, '[aria-label="Stop for now"]');
    await settle(p);
    await click(p, '[data-to=settings]');
    await settle(p);
    await click(p, '[data-k=theme][data-v=system]');
    for (const [night, mode] of [['yes', 'dark'], ['no', 'light']]) { sh(`cmd uimode night ${night}`); await p.until(`document.documentElement.dataset.mode==='${mode}'`); }
    assert.equal(await p.ev(`window.__same`), 1);
    ok('follows the system between light and dark without restarting');
    assert.equal(await p.ev(`!!document.querySelector('[data-v=wallpaper]')`), true);
    await click(p, '[data-v=wallpaper]');
    await settle(p);
    ok('can take its color from the wallpaper', await p.ev(`VMHost.wallpaper()`));
    shot('wallpaper');
    await click(p, '[data-v=sanguine]');
    assert.ok(sh(`run-as ${PKG} cat files/progress.json`).startsWith('{"schema":5'));
    ok('a second copy of progress is kept on disk');
    p.close();
  },
  async keyboard() {
    start();
    const p = await page();
    await p.until(`!!document.querySelector('.btn.big')||!!document.querySelector('.page')`);
    await p.ev(`(async()=>{for(let i=0;i<6&&vmBack();i++) await new Promise(r=>setTimeout(r,450))})()`);
    await settle(p);
    await p.until(`!!document.querySelector('.btn.big')`);
    await touch(p, '.btn.big');
    await p.until(`!!document.querySelector('.blank')`);
    await sleep(1800);
    if (!(await p.ev(`parseFloat(document.documentElement.style.getPropertyValue('--ime'))>0`))) { await touch(p, '.blank'); await sleep(1500); }
    const ime = await p.ev(`parseFloat(document.documentElement.style.getPropertyValue('--ime'))`);
    assert.ok(ime > 150, 'the keyboard is up: ' + ime);
    const [bottom, foot, limit] = await p.ev(`[document.activeElement.getBoundingClientRect().bottom, document.querySelector('.p-foot').getBoundingClientRect().bottom, innerHeight-${ime}]`);
    assert.ok(bottom < limit && foot <= limit + 1, `${bottom} and ${foot} above ${limit}`);
    ok('the blank and the buttons stay above the keyboard', `keyboard ${ime}, blank ends at ${Math.round(bottom)} of ${Math.round(limit)}`);
    shot('keyboard');
    // Type a real round through the real keyboard pipeline.
    const text = Core.tokenize('The LORD is my shepherd; I shall not want.');
    for (let guard = 0; guard < 30 && await p.ev(`!!document.querySelector('input.blank')`); guard++) {
      const i = await p.ev(`+document.activeElement.dataset.i`);
      sh(`input text ${text[i].core.toLowerCase()}`);
      await sleep(550);
    }
    assert.match(await p.ev(`document.querySelector('.p-say').innerText`), /done\. No mistakes/);
    ok('a round typed on the device', await p.ev(`document.querySelector('.p-say').innerText`));
    shot('round-done');
    p.close();
  },
  async remind() {
    sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
    sh(`am force-stop ${PKG}`);
    start();
    const p = await page();
    await p.ev(`(async()=>{for(let i=0;i<6&&vmBack();i++) await new Promise(r=>setTimeout(r,450))})()`);
    // Nothing practiced yet today, or there would be nothing to remind about.
    await p.ev(`(()=>{const s=JSON.parse(localStorage.vm_state_v1); s.settings.lastPracticeDay='${ago(1)}'; delete s.log['${T}']; s.rev+=1000; localStorage.vm_state_v1=JSON.stringify(s)})()`);
    await p.S('Page.reload');
    await sleep(1500);
    await p.until(`!!document.querySelector('[data-to=settings]')`);
    await click(p, '[data-to=settings]');
    await settle(p);
    const [h, m, s] = sh('date +%H:%M:%S').split(':').map(Number), at = new Date(2020, 0, 1, h, m + (s > 40 ? 2 : 1)), hhmm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    await p.ev(`(()=>{const i=document.querySelector('[data-time]'); i.value='${hhmm}'; i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await sleep(900);
    p.close();
    sh('cmd notification cancel_all || true');
    sh('input keyevent KEYCODE_HOME');
    await sleep(1200);
    sh(`am kill ${PKG}`);
    await sleep(400);
    assert.equal(sh(`pidof ${PKG} || true`), '', 'the app is closed');
    assert.match(sh('dumpsys alarm'), new RegExp(PKG + '\\.DAILY'));
    ok('alarm set, app closed', 'due at ' + hhmm);
    let found = '';
    for (let i = 0; i < 90 && !found; i++) { await sleep(1000); const d = sh('dumpsys notification --noredact'); const k = d.indexOf('pkg=' + PKG); if (k >= 0) found = (/android\.text=String \(([^)]*)\)/.exec(d.slice(k)) || [])[1] || 'posted'; }
    assert.match(found, /ready for you/);
    ok('the reminder arrived with the app closed', `"${found}" at ${sh('date +%H:%M:%S')}`);
    sh('cmd statusbar expand-notifications');
    await sleep(1300);
    shot('reminder');
    sh('cmd statusbar collapse');
  },
  async files() {
    sh(`am force-stop ${PKG}`);
    start();
    const p = await page(), ui = () => { sh('uiautomator dump /sdcard/ui.xml'); return sh('cat /sdcard/ui.xml'); };
    const press = async (re, tries = 12) => { for (let i = 0; i < tries; i++) { const m = [...ui().matchAll(/<node [^>]*>/g)].map(x => x[0]).find(x => re.test(x)); if (m) { const [, a, b, c, d] = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(m).map(Number); sh(`input tap ${(a + c) >> 1} ${(b + d) >> 1}`); return; } await sleep(500); } throw new Error('never saw ' + re); };
    await p.until(`!!document.querySelector('.page h1')`);
    const count = () => p.ev(`Object.keys(JSON.parse(localStorage.vm_state_v1).verses).length`), had = await count();
    const spoken = p.ev(`new Promise(r=>{const was=vmSpoken; window.vmSpoken=x=>{was(x); r(x===true?'no voice installed':'spoken')}; VMHost.speak('Jesus wept.'); setTimeout(()=>r('silent'),12000)})`);
    ok('reading aloud', await spoken);
    await click(p, '[data-to=settings]');
    await settle(p);
    await click(p, '[data-do=backup]');
    await settle(p);
    await click(p, 'dialog [data-item="0"]');
    await press(/text="SAVE"|text="Save"/);
    await p.until(`/Backup saved/.test(document.querySelector('#toasts').innerText)`);
    ok('a backup saved through Android’s own file dialog');
    await p.ev(`(()=>{const s=JSON.parse(localStorage.vm_state_v1); s.verses={}; s.rev+=1000; localStorage.vm_state_v1=JSON.stringify(s)})()`);
    await p.S('Page.reload');
    await sleep(1200);
    assert.equal(await count(), 0);
    await click(p, '[data-to=settings]');
    await settle(p);
    await click(p, '[data-do=restore]');
    await settle(p);
    await touch(p, 'dialog label.btn');
    await press(new RegExp(`text="verse-memorizer-${T}[^"]*"`));
    await p.until(`/restored/.test(document.querySelector('#toasts').innerText)`);
    assert.equal(await count(), had);
    ok('and restored from that file', `${had} verses back`);
    p.close();
  },
  async reboot() {
    adb('reboot');
    await sleep(8000);
    for (let i = 0; i < 100; i++) { try { if (sh('getprop sys.boot_completed') === '1') break; } catch { /* still down */ } await sleep(1500); }
    let set = false;
    for (let i = 0; i < 30 && !set; i++) { await sleep(2000); try { set = new RegExp(`${PKG}`).test(sh(`dumpsys alarm | grep ${PKG} || true`)); } catch { /* services starting */ } }
    assert.ok(set);
    ok('the reminder is set again after a restart');
  },
};
runs[what]().then(() => process.exit(0), e => { console.log('  FAIL  ' + what + '\n        ' + e.message.split('\n').slice(0, 8).join('\n        ')); try { shot('fail-' + what); sh('wm size reset; wm density reset'); } catch { /* gone */ } process.exit(1); });
