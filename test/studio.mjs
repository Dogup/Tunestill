import {open,pause,songs,look} from "./browser.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const a=await open({offline:true}),js=a.js,track={...songs.time,playing:false,public:true,title:"Island Radio - Last Ferry",author:"Island Radio",t:52,d:136};
const apply=(s={},t=track)=>a.apply({settings:{...look("player"),...s},track:t});
const shot=async n=>{await pause(420);if(process.env.SHOTS)await a.shot(process.env.SHOTS+"/"+n+".png")};
const edit=()=>js("studio.open()");
const set=(id,value)=>js(`(()=>{let e=document.getElementById('s-${id}'); e[e.type==='checkbox'?'checked':'value']=${JSON.stringify(value)};e.dispatchEvent(new Event('input'))})()`);
const click=id=>js('document.getElementById("'+id+'").click()');
const resize=(width,height)=>a.call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:process.env.DEMO_ART?2:1,mobile:false});
try{
 await a.show({settings:look("player"),track},1);
 if(process.env.DEMO_ART){
   const url="data:image/png;base64,"+readFileSync(process.env.DEMO_ART).toString("base64");
   await js("for(const img of document.querySelectorAll('#still,#disc')){img.style.objectViewBox='none';img.src="+JSON.stringify(url)+"}");
   await js("document.body.style.background='#b6c4cb'");
 }
 await js(`window.calls=0;window.fetch=async url=>{calls++;return {ok:true,text:async()=>JSON.stringify([{trackName:"Last Ferry",artistName:"Island Radio",duration:136,syncedLyrics:"[00:00]One more light\\n[00:40]The harbour sleeps\\n[00:48]Son vapur geçerken\\n[00:51]Bir ışık daha yanar\\n[00:57]Suyun üstünde\\n[01:03]Yol olur bana"}])}}`);
 assert.equal(await js("calls"),0);
 await edit();await shot("settings");await set("online",true);await click("save");
 assert(await a.until("document.querySelector('#verses .current')?.textContent.includes('ışık')"));
 await shot("light");
 await edit();await click("later");await click("save");
 assert.equal(await js("Object.values(JSON.parse(localStorage['studio.1']).offsets)[0]"),1);
 await edit();await click("clearTiming");await click("save");
 assert.equal(await js("Object.keys(JSON.parse(localStorage['studio.1']).offsets).length"),0);
 for(const layout of ["sleeve","page","wide"]){
   await edit();await set("layout",layout);await click("save");
   if(layout==="wide"){await resize(692,330);await apply({horizon:true,place:"left",beside:true})}
   assert(await a.until("!document.querySelector('#verses').hidden"));
   await shot(layout);
 }
 await edit();await set("panel","Tide");await set("cover","Dots");await set("surface","#ead8c0");await shot("custom");
 await js("document.querySelectorAll('#studio nav button')[2].click()");
 await js("(async()=>{const c=document.createElement('canvas');c.width=100;c.height=70;c.getContext('2d').fillRect(68,22,16,10);const blob=await new Promise(r=>c.toBlob(r));const dt=new DataTransfer();dt.items.add(new File([blob],'test.png'));const f=document.querySelector('#file');f.files=dt.files;await f.onchange({target:f})})()");
 assert.equal(await js("document.querySelector('#s-panel').value"),"PNG");
 assert.equal(await js("document.querySelector('.sheet .grain').style.backgroundPosition"),"center center");
 await click("cancel");assert.equal(await js("JSON.parse(localStorage['studio.1']).panel"),"None");
 await resize(398,212);await apply({mode:"widget",orbit:true});await shot("orbit");
 assert.equal(await js("document.querySelectorAll('#orbit button').length"),4);
 const orbit=await js(`Object.fromEntries([...document.querySelectorAll('#orbit button,#disc')].map(b=>{const r=b.getBoundingClientRect();return [b.dataset.cmd||'disc',[r.x+r.width/2,r.y+r.height/2]]}))`);
 assert.equal(orbit.next[0],orbit.toggle[0]);assert.equal(orbit.prev[0],orbit.toggle[0]);
 assert(orbit.next[1]<orbit.toggle[1]&&orbit.toggle[1]<orbit.prev[1]);
 assert(Math.hypot(orbit.player[0]-orbit.disc[0],orbit.player[1]-orbit.disc[1])<40);
 for(const action of ["next","prev","toggle","player"]){await a.sent();await a.click('#orbit [data-cmd="'+action+'"]');assert((await a.sent()).some(m=>m.cmd===action))}
 await apply({},{...track,ad:true});assert(await js("document.querySelector('#verses').hidden"));
 await resize(430,500);await apply({horizon:false,place:"up"});
 await edit();await set("layout","page");await click("save");
 await js("window.latest=0;window.fetch=()=>{window.latest++;return new Promise(resolve=>window.release=()=>resolve({ok:true,text:async()=>JSON.stringify([{trackName:'Last Ferry',artistName:'Island Radio',duration:136,syncedLyrics:'[00:00]old'}])}))}");
 await apply({},{...track,id:"bbbbbbbbbbb"});
 assert(await a.until("window.latest===1"));
 await apply({},{...track,id:"ccccccccccc",public:false});
 await js("release()");await pause(650);
 assert(await js("window.latest===1&&document.querySelector('#verses').hidden&&!document.querySelector('#verses .current')"));
 await js("window.fetch=async()=>({ok:true,text:async()=>JSON.stringify([{trackName:'Last Ferry',artistName:'Island Radio',duration:136,plainLyrics:'Reading test'}])})");
 await apply({},{...track,id:"ddddddddddd"});
 assert(await a.until("document.querySelector('#verses.plain section button')?.disabled"));
 assert.equal(a.errors.length,0);console.log("PASS views, settings, privacy, four actions, ad clear");
}finally{console.log(a.errors.slice(-3));await a.close()}
