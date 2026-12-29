'use strict';
// debug: why do .dots i and button-focus produce no live animations?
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
    return (r && typeof r === 'object' && r.__error !== undefined) ? 'EXC: ' + r.__error : r;
  };
  await sleep(2500);
  await ev(`(function(){var t=window.VMCore.todayStr();var s={verses:{"bsb:ps:23:1":{id:"bsb:ps:23:1",translation:"bsb",abbrev:"ps",chapter:23,verse:1,addedAt:Date.now()-1000,stage:3,rounds:0,stageStartDate:t,stageDoneDate:null,completed:false,completedAt:null,lastReviewDate:null,skippedDate:null,pool:[],used:[],poolStage:null}},settings:{theme:"light",textSize:"normal",notifEnabled:false,notifHour:7,notifMin:0,lastNotifiedDate:null,firstRun:false,streak:1,lastPracticeDay:t,lastAddTr:"bsb",lastBrowseTr:"bsb",lastBrowseBook:"john",lastBrowseChapter:1}};localStorage.setItem("vm_state_v1",JSON.stringify(s));})()`);
  await ev('location.reload()'); await sleep(2500);
  console.log('dash entries:', await ev('document.querySelectorAll("#dash-due .ventry").length'));
  await ev('document.querySelector("#dash-due .ventry").click()'); await sleep(700);
  console.log('on practice:', await ev('!!document.querySelector(".dots")'), 'dots:', await ev('document.querySelectorAll(".dots i").length'));
  console.log('dot classes:', await ev('Array.prototype.map.call(document.querySelectorAll(".dots i"),function(d){return d.className}).join("|")'));
  // add done to first dot, then check animations at several delays
  console.log(await ev(`(function(){var d=document.querySelector(".dots i");d.classList.add("done");return "added, bg now: "+getComputedStyle(d).backgroundColor;})()`));
  for (const d of [0, 30, 100]) {
    await sleep(d === 0 ? 5 : d);
    console.log('delay~'+d+'ms anims:', await ev(`document.getAnimations().map(function(a){return (a.animationName||a.transitionProperty||"?")+"@"+(a.effect&&a.effect.target?String(a.effect.target.className):"?")+" state="+a.playState}).join(" ; ") || "(none)"`));
  }
  // focus test on settings theme button
  await ev('document.querySelector("[data-go=\'settings\']").click()'); await sleep(500);
  console.log('theme-opt classes:', await ev(`(function(){var b=document.querySelector("[data-theme-opt]");b.focus();return b.className+" | outline:"+getComputedStyle(b).outline+" | boxShadow:"+getComputedStyle(b).boxShadow.slice(0,60);})()`));
  await sleep(50);
  console.log('focus anims:', await ev(`document.getAnimations().map(function(a){return (a.animationName||a.transitionProperty||"?")+"@"+(a.effect&&a.effect.target?String(a.effect.target.className):"?")}).join(" ; ")||"(none)"`));
  await fx.close(); process.exit(0);
}
main().catch(e=>{console.error(e);process.exit(1);});