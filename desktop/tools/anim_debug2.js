'use strict';
// does the dotIn entrance (fill: both) squash the .now dot's scale(1.3)?
const { spawn } = require('child_process');
const path = require('path'); const fs = require('fs'); const os = require('os');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const PORT = 9345; const sleep = ms => new Promise(r => setTimeout(r, ms));
async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-dbg2-'));
  const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port='+PORT,'--user-data-dir='+profile,'--allow-file-access-from-files','file:///'+APP], { stdio:'ignore' });
  let page=null; for(let i=0;i<60&&!page;i++){await sleep(500);try{const t=await(await fetch('http://127.0.0.1:'+PORT+'/json')).json();page=t.find(x=>x.type==='page');}catch(e){}}
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id=0; const pending=new Map();
  ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}});
  const send=(m,p)=>new Promise(res=>{const i=++id;pending.set(i,res);ws.send(JSON.stringify({id:i,method:m,params:p||{}}));});
  const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});return r.result&&r.result.result?r.result.result.value:'?';};
  await new Promise(r=>ws.addEventListener('open',r)); await send('Runtime.enable',{}); await sleep(2500);
  await ev(`(function(){var t=window.VMCore.todayStr();var s={verses:{"bsb:ps:23:1":{id:"bsb:ps:23:1",translation:"bsb",abbrev:"ps",chapter:23,verse:1,addedAt:Date.now()-1000,stage:3,rounds:2,stageStartDate:t,stageDoneDate:null,completed:false,completedAt:null,lastReviewDate:null,skippedDate:null,pool:[],used:[],poolStage:null}},settings:{theme:"light",textSize:"normal",notifEnabled:false,notifHour:7,notifMin:0,lastNotifiedDate:null,firstRun:false,streak:1,lastPracticeDay:t,lastAddTr:"bsb",lastBrowseTr:"bsb",lastBrowseBook:"john",lastBrowseChapter:1}};localStorage.setItem("vm_state_v1",JSON.stringify(s));})()`);
  await ev('location.reload()'); await sleep(2500);
  await ev('document.querySelector("#dash-due .ventry").click()'); await sleep(1200); // let entrance finish
  console.log('dot classes+transforms (rounds=2 → dots 0,1 done, 2 now):');
  console.log(await ev(`Array.prototype.map.call(document.querySelectorAll(".dots i"),function(d){return d.className+" => "+getComputedStyle(d).transform+" op="+getComputedStyle(d).opacity}).join("\\n")`));
  console.log('anim states:', await ev(`document.getAnimations().filter(function(a){return a.animationName==="dotIn"}).map(function(a){return a.playState+" fill="+JSON.stringify(a.effect.getComputedTiming().fill)}).join(" ; ")||"(none)"`));
  ws.close(); chrome.kill(); process.exit(0);
}
main().catch(e=>{console.error(e);process.exit(1);});
