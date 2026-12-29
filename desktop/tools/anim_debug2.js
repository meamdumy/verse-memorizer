'use strict';
// does the dotIn entrance (fill: both) squash the .now dot's scale(1.3)?
// (Firefox via the tools/fx.js CDP shim)
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function main() {
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'file:///' + APP.replace(/\\/g, '/'),
    viewport: { width: 1280, height: 900 },
    readyExpr: '!!window.VMCore',
  });
  const ev = async e => {
    const r = await fx.ev(e);
    return (r && typeof r === 'object' && r.__error !== undefined) ? 'EXC: ' + r.__error : (r === undefined ? '?' : r);
  };
  await sleep(2500);
  await ev(`(function(){var t=window.VMCore.todayStr();var s={verses:{"bsb:ps:23:1":{id:"bsb:ps:23:1",translation:"bsb",abbrev:"ps",chapter:23,verse:1,addedAt:Date.now()-1000,stage:3,rounds:2,stageStartDate:t,stageDoneDate:null,completed:false,completedAt:null,lastReviewDate:null,skippedDate:null,pool:[],used:[],poolStage:null}},settings:{theme:"light",textSize:"normal",notifEnabled:false,notifHour:7,notifMin:0,lastNotifiedDate:null,firstRun:false,streak:1,lastPracticeDay:t,lastAddTr:"bsb",lastBrowseTr:"bsb",lastBrowseBook:"john",lastBrowseChapter:1}};localStorage.setItem("vm_state_v1",JSON.stringify(s));})()`);
  await ev('location.reload()'); await sleep(2500);
  await ev('document.querySelector("#dash-due .ventry").click()'); await sleep(1200); // let entrance finish
  console.log('dot classes+transforms (rounds=2 → dots 0,1 done, 2 now):');
  console.log(await ev(`Array.prototype.map.call(document.querySelectorAll(".dots i"),function(d){return d.className+" => "+getComputedStyle(d).transform+" op="+getComputedStyle(d).opacity}).join("\\n")`));
  console.log('anim states:', await ev(`document.getAnimations().filter(function(a){return a.animationName==="dotIn"}).map(function(a){return a.playState+" fill="+JSON.stringify(a.effect.getComputedTiming().fill)}).join(" ; ")||"(none)"`));
  await fx.close(); process.exit(0);
}
main().catch(e=>{console.error(e);process.exit(1);});