/* Uses the app at random and watches for anything breaking: errors, blank or
   leaking screens, lost navigation, progress that won't load again.
   Runs in Lightpanda; add --chrome for Chrome.
   Usage: node test/monkey.js [actions per run] [first seed] */
const ARGS = process.argv.slice(2).filter(a => !a.startsWith("--"));
const path = require('path'), { launch } = require(process.argv.includes('--chrome') ? '../tools/lib/chrome.js' : '../tools/lib/panda.js'), { Core, SAMPLE, seed } = require('./sample.js');
const APP = 'file:///' + path.resolve(__dirname, '../dist/VerseMemorizer.html').replace(/\\/g, '/'), STEPS = +ARGS[0] || 350, FIRST = +ARGS[1] || Date.now() % 1e6;
const VIEWS = [{ width: 412, height: 915, mobile: true }, { width: 1360, height: 860 }, { width: 412, height: 480, mobile: true }, { width: 320, height: 568, mobile: true }];
/** One random thing a person might do, chosen inside the page. */
const act = r => `(()=>{const r=${r}, dlg=document.querySelector('dialog[open]:not(.leaving)'), page=[...document.querySelectorAll('#stage .page')].filter(x=>!x.inert).at(-1), root=dlg||document, seen=[...root.querySelectorAll('button,summary,input')].filter(e=>!e.disabled&&!e.closest('[inert]')&&e.checkVisibility()&&(dlg||!e.closest('dialog'))&&e.type!=='file');
 const pick=l=>l[Math.floor(r*9973%1*l.length)]; if(r<.06){ vmBack(); return 'back'; } if(r<.1&&(history.state?.d>0||history.state?.sheet)){ history.back(); return 'browser back from '+JSON.stringify(history.state); }
 const blank=root.querySelector('input.blank'); if(blank&&r<.6){ const b=pick([...root.querySelectorAll('input.blank')]); b.focus(); b.value=['the','lord ','zzz ','a','i shall not want ','wrong wrong '][Math.floor(r*7919%1*6)]; b.dispatchEvent(new Event('input',{bubbles:true})); return 'type '+b.value; }
 const e=pick(seen); if(!e) return 'nothing to press on '+page?.className; if(e.matches('input[type=search],input:not([type])')){ e.focus(); e.value=['john 3:16','ps 23','faith hope love','zz','1 jn 4','','rom 99','jude 3'][Math.floor(r*6007%1*8)]; e.dispatchEvent(new Event('input',{bubbles:true})); return 'search '+e.value; }
 if(e.matches('[type=range]')){ e.value=Math.floor(r*4999%1*359); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); return 'hue'; }
 e.click(); return (e.dataset.do||e.dataset.toggle||'press')+' '+(e.getAttribute('aria-label')||e.innerText||'').slice(0,30).replace(/\\n/g,' '); })()`;
const healthy = `(()=>{const p=[...document.querySelectorAll('#stage .page')].filter(x=>!x.inert).at(-1); if(!p) return 'no page'; const t=p.innerText.trim(); if(t.length<3) return 'blank page '+p.className; const leak=/undefined|NaN|\\[object|Infinity/.exec(document.body.innerText); if(leak) return 'leaked '+leak[0]+' on '+p.className; if(document.querySelectorAll('#stage .page').length>2) return 'pages piling up: '+document.querySelectorAll('#stage .page').length; return ''})()`;
(async () => {
  const b = await launch(), runs = Array.from({ length: 8 }, (_, i) => i); let bad = 0, total = 0;
  await Promise.all(runs.map(async i => {
    let s = FIRST + i * 101; const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }, p = await b.page(VIEWS[i % 4]), trail = [];
    await p.init(seed([SAMPLE.busy, SAMPLE.done, SAMPLE.empty, SAMPLE.one][i % 4], { theme: ['light', 'dark', 'amoled', 'system'][(i + (i >> 2)) % 4], answer: ['type', 'letters', 'tap', 'type'][i % 4], order: i % 2 ? 'mixed' : 'single', check: i === 7 ? 'end' : 'live' }));
    await p.goto(APP);
    await p.sleep(200);
    try {
      for (let n = 0; n < STEPS; n++) { trail.push(await p.ev(act(rnd()))); total++; await p.sleep(rnd() < 0.15 ? 420 : 25); if (p.errors.length) throw new Error(p.errors[0]); if (n % 12 === 0) { let sick; for (let k = 0; k < 12; k++) { await p.sleep(k ? 150 : 420); if (!(sick = await p.ev(healthy))) break; } if (sick) throw new Error(sick); } }
      const state = await p.ev(`localStorage.vm_state_v1`), again = JSON.stringify(Core.cleanState(JSON.parse(state))); if (again !== state) throw new Error('saved progress changes when loaded again');
    } catch (e) { bad++; console.log(`  FAIL  seed ${FIRST + i * 101}, step ${trail.length}: ${e.message.split('\n').slice(0, 3).join(' ')}\n        after: ${trail.slice(-7).join(' → ')}`); }
    await p.close();
  }));
  await b.close();
  console.log(`${bad ? '' : '  ok    '}${total} random actions across ${runs.length} runs, ${bad} problems (seed ${FIRST})`);
  process.exit(bad ? 1 : 0);
})();
