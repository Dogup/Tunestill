// Offline regression for the 654 × 170 side player. No real account or music.
import assert from "node:assert/strict";
import {open,look,pause,songs} from "./browser.mjs";
const a=await open({offline:true}),js=a.js;
const track={...songs.time,public:true,title:"Night (feat. Grey)",author:"Islands",playing:false,t:130,d:176};
const shot=async name=>{if(process.env.SHOTS)await a.shot(process.env.SHOTS+"/"+name+".png")};
// Emulate the host's temporary settings window without changing the song.
const viewport=(width,height)=>a.call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
const click=async selector=>{
  await a.click(selector);
  if(selector==="#design")await viewport(700,544);
  if(["#cancel","#save"].includes(selector))await viewport(654,170);
  await pause(210);
};
const key=async value=>{
  await a.key(value);
  if(value==="v")await viewport(700,544);
  if(value==="Escape")await viewport(654,170);
  await pause(210);
};
const current="document.querySelector('#verses .current')";
const visible=selector=>js(`(() => {
  const e=document.querySelector('${selector}'), r=e.getBoundingClientRect();
  return r.width>0&&r.height>0&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
})()`);
try{
 for(const place of ["left","right"]){
   const settings=look("player",place==="left"?"light":"dark",{place,beside:true});
   await a.show({settings,track:{...track,public:false}},1);
   await js(`window.calls=0;window.fetch=async url=>{
    calls++;window.url=url;
    return {ok:true,text:async()=>JSON.stringify([{trackName:"Night",artistName:"Islands, Grey",duration:176,
    syncedLyrics:"[00:00]one\\n[02:05]The harbour lights\\n[02:17]a new day"}])}
   }`);
   await a.apply({track});
   await click("#design");
   assert(await visible("#s-online"));assert(await visible("#save"));
   assert(await js("document.querySelector('#studio .pages').clientHeight >= 330"));
   await shot(place+"-panel");
   if(place==="left"){
     await click("#save");
     assert(await js("document.querySelector('#note').textContent.includes('Automatic lyrics')"));
     assert.equal(await js("calls"),0);
     await key("v");await click("#s-online");await click("#cancel");
     assert.equal(await js("calls"),0);
     await key("v");assert(!await js("document.querySelector('#s-online').checked"));
     await click("#s-online");
   }
   await click("#save");await a.mouse("mouseMoved",1,1);
   assert(await a.until(current+"?.textContent==='The harbour lights'",10000),place);
   assert(await js("calls===1&&new URL(url).searchParams.get('track_name')==='Night'"));
   await pause(600);
   assert(await visible("#verses .current"));
   await shot(place+"-applied");
   await a.mouse("mouseMoved",330,85);await pause(280);
   assert(await visible("#verses .current"));assert(await visible("#design"));
   await shot(place+"-hover");
   await click("#verses .current");
   assert((await a.sent()).some(m=>m.cmd==="seek"&&m.t===125));
   await click("#design");
   await js("document.getElementById('try').scrollIntoView({block:'center'})");
   await click("#try");await pause(280);
   assert(await visible("#wordsPreview b"));
   assert.equal(await js("document.querySelector('#wordsPreview b').textContent"),"All the windows on the water");
   assert(await visible("#save"));
   await key("Escape");
   assert(await js("document.querySelector('#studio').hidden"));
   await key("v");
   assert(await visible("#save"));
   const expected=place==="left"?"sleeve":"light";
   await click('[data-value="'+expected+'"]');
   assert.equal(await js("document.getElementById('s-layout').value"),expected);
   await click("#save");
   assert(!(await a.sent()).some(m=>m.cmd==="layout"));
   assert.equal(await js("document.documentElement.dataset.place"),place);
   await a.apply({track:{...track,id:"bbbbbbbbbbb",public:false}});
   await key("v");await click("#save");
   assert(await js("document.querySelector('#note').textContent.includes('Public status unknown')"));
   assert(await js("calls===1&&document.querySelector('#verses').hidden"));
   await js("window.fetch=async()=>({ok:true,text:async()=>'[]'})");
   await a.apply({track:{...track,id:"ccccccccccc"}});
   await key("v");await click("#save");
   assert(await a.until("document.querySelector('#note').textContent.includes('No matching lyrics')"));
   await shot(place+"-missing");
   await js("window.fetch=async()=>{throw Error('offline')}");
   await a.apply({track:{...track,id:"ddddddddddd"}});
   await key("v");await click("#save");
   assert(await a.until("document.querySelector('#note').textContent.includes('Lyrics unavailable')"));
   console.log(place,"PASS");
 }
 assert.deepEqual(a.errors,[]);
}finally{await a.close()}
