// Offline UI acceptance with the same viewport transitions as the native host.
// The host's serialisation, geometry and exit paths are tested in panel-native.
import assert from "node:assert/strict";
import {open,pause,look,songs} from "./browser.mjs";
import {prints} from "../ui/prints.js";

const a=await open({offline:true}),js=a.js;
const press=async s=>{await a.click(s);await pause(130)};
const size=(width,height)=>a.call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
const pref={place:"left",theme:"light",above:false,media:false,layers:true,folded:false,fade:true,glass:false,pin:"desktop",scale:175,blur:50,opacity:65,close:"ask"};
const settings=look("player","light",{place:"left",beside:true,prefs:pref,tray:true});
const show=(mode="player")=>a.show({settings:{...settings,mode},track:{...songs.time,playing:false}},1);
const stage=async view=>{
 assert.equal(await js("document.documentElement.dataset.studio"),view);
 const [w,h]={quick:[656,600],detail:[700,544],close:[656,474]}[view];
 await size(w,h);await pause(190);
};
const noClip=async()=>{
 const overflow=await js(`Array.from(document.querySelectorAll('#studio button,#studio label,#studio .pages,#studio .ask,#studio .pocket')).filter(el=>{
   const r=el.getBoundingClientRect();
   return r.width && (el.scrollWidth>el.clientWidth+2||r.right>innerWidth||r.bottom>innerHeight+1||r.top<0||r.left<0)
 }).map(el=>el.id||el.dataset.go||el.className)`);
 assert.deepEqual(overflow,[]);
};
try{
 await show();
 await js("studio.menu()");await stage("quick");await noClip();
 await press('.pocket [data-action="repeat"]');
 await press('.pocket [data-action="shuffle"]');
 await press('.pocket [data-action="copy"]');
 assert.deepEqual((await a.sent()).slice(-3),[{cmd:"repeat"},{cmd:"quick",id:"shuffle"},{cmd:"quick",id:"copy"}]);
 await press('.pocket [data-go=lyrics]');await stage("detail");await noClip();
 await press("#upOne");await stage("quick");
 await press('.pocket [data-go=look]');await stage("detail");await noClip();
 await press('[data-go=patterns]');await noClip();
 for(const name of prints){
   await js(`document.querySelector('[data-print="${name}"]').click()`);
   assert(await js("document.querySelector('#printedPaper').style.maskImage.startsWith('url(')"));
 }
 await press('[data-set=part] [data-value=cover]');await press('[data-print=Ferry]');
 await press('[data-go=fine]');await noClip();await press("#centerPng");
 await a.key("Escape");assert.equal(await js("document.querySelector('#studio').dataset.page"),"patterns");
 await press("nav [data-go=window]");await noClip();
 await press("[data-go=closing]");await press("[data-value=tray]");await press("#save");
 const msg=(await a.sent()).at(-1);
 assert.deepEqual(msg,{cmd:"preferences",value:{...pref,close:"tray"},horizon:false,orbit:false});
 assert.deepEqual(await js("['panel','cover'].map(k=>JSON.parse(localStorage['studio.1'])[k])"),["Aurora","Ferry"]);
 await js("studio.ask()");await stage("close");await noClip();
 await press("#remember");await a.key("Escape");
 assert(!(await a.sent()).some(m=>m.cmd==="confirm"));
 await js("studio.ask()");await stage("close");await press('[data-confirm=quit]');
 assert.deepEqual((await a.sent()).at(-1),{cmd:"confirm",action:"quit",remember:false});
 await js("studio.reset()");await show("widget");
 await js("studio.menu()");await stage("quick");
 await press('.pocket [data-go=window]');await stage("detail");await noClip();
 await press("nav [data-go=keys]");await noClip();
 await press("nav [data-go=play]");await press('[data-value="30"]');
 assert.deepEqual((await a.sent()).at(-1),{cmd:"quick",id:"sleep:30"});
 await press("#cancel");await show("browse");
 await js("studio.ask()");await stage("close");await noClip();await press("#stay");
 assert.deepEqual(a.errors,[]);
 console.log("PASS pocket actions, all prints, saved custom scale, cancel, widget and browse");
}finally{await a.close()}
