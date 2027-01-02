// Offline tests. No browser, media device or network is used.
import {readFileSync} from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
const code=name=>readFileSync(new URL("../companion/"+name,import.meta.url),"utf8");
function source(){
  let connect,receive,close,interval;
  const sent=[],actions=[];
  const video={currentTime:44.7,duration:4000,volume:.35,readyState:4,playbackRate:1,paused:false,
    pause(){actions.push("pause");this.paused=true},play(){actions.push("play");this.paused=false}};
  const page={ad:false,captions:false};
  const player={classList:{contains:()=>page.ad},querySelector:s=>{
    if(s==="video")return video;
    if(s.includes("subtitles")&&(!page.captions||!s.includes("aria-pressed")))return {click(){page.captions=true;actions.push("cc")}};
  }};
  const location=new URL("https://www.youtube.com/watch?v=aaaaaaaaaaa");
  const context=vm.createContext({URL,location,AbortController,clearTimeout,setTimeout,
    setInterval:f=>{interval=f;return 1},clearInterval:()=>{interval=null},
    document:{title:"Test",addEventListener(){},querySelector:s=>s==="#movie_player"?player:null},
    chrome:{runtime:{id:"own",onConnect:{addListener(f){connect=f}}}}});
  vm.runInContext(code("source.js"),context);
  connect({name:"tunestill",sender:{id:"own"},postMessage:m=>sent.push(m),
    onMessage:{addListener:f=>{receive=f}},onDisconnect:{addListener:f=>{close=f}}});
  return {video,location,actions,page,send:(cmd,extra={})=>receive({id:"aaaaaaaaaaa",cmd,...extra}),
    sample:()=>{interval?.();return sent.at(-1)},close:()=>close(),sent};
}
test("no standing site permissions, cookies, storage, audio capture or external messaging",()=>{
  const m=JSON.parse(code("manifest.json"));
  assert.deepEqual(m.permissions,["activeTab","scripting"]);
  for(const key of ["content_scripts","host_permissions","externally_connectable"])assert(!m[key]);
  assert.match(m.content_security_policy.extension_pages,/connect-src 'none'/);
});
test("the remote does not restart media at the 45 second boundary",()=>{
  const a=source();
  for(let i=0;i<=150;i++){a.video.currentTime=i;assert.equal(a.sample().track.t,i)}
  assert.deepEqual(a.actions,[]);assert.equal(a.video.volume,.35);
  a.close();const count=a.sent.length;a.sample();assert.equal(a.sent.length,count);
});
test("only explicit commands on this recording, pause and rapid seek",async()=>{
  const a=source();
  await a.send("toggle");await a.send("seek",{t:1000});await a.send("seek",{t:110});
  assert.equal(a.video.currentTime,110);assert(a.video.paused);
  await a.send("toggle");await a.send("skip",{by:-10});assert.equal(a.video.currentTime,100);
  await a.send("seek",{t:Infinity});assert.equal(a.video.currentTime,100);
  await a.send("captions");await a.send("captions");assert.deepEqual(a.actions,["pause","play","cc"]);
  a.location.search="?v=bbbbbbbbbbb";a.page.ad=true;
  assert.equal(a.sample().track.t,0);await a.send("seek",{id:"bbbbbbbbbbb",t:340});
  assert.equal(a.video.currentTime,100);a.page.ad=false;await a.send("toggle");
  assert.equal(a.video.paused,false);a.close();
});
test("invalid pages never bind to the active tab",async()=>{
  let attach;const opened=[];
  const chrome={action:{onClicked:{addListener:f=>attach=f}},runtime:{getURL:x=>x,getContexts:async()=>[]},windows:{create:w=>opened.push(w.url)}};
  vm.runInNewContext(code("start.js"),{URL,chrome});
  for(const url of ["https://example.com/watch?v=aaaaaaaaaaa","https://www.youtube.com/","https://www.youtube.com/watch?v=aaaaaaaaaaa"])await attach({id:7,url});
  assert.deepEqual(opened,["index.html","index.html","index.html?tab=7"]);
});

test("remote sends nothing at attach and drops commands after losing the selected video",async()=>{
  let receive,disconnect;
  const sent=[],applied=[],nodes=new Map();
  const node=s=>{
    if(!nodes.has(s))nodes.set(s,{querySelector:node,querySelectorAll:()=>[{}, {click(){}}],
      closest:()=>null,click(){}});
    return nodes.get(s);
  };
  const document={addEventListener(){},querySelector:node};
  const port={onMessage:{addListener:f=>receive=f},onDisconnect:{addListener:f=>disconnect=f},postMessage:m=>sent.push(m)};
  const chrome={runtime:{onMessage:{addListener(){}}},tabs:{
    get:async id=>({id,url:"https://www.youtube.com/watch?v=aaaaaaaaaaa"}),
    connect:(id,args)=>{assert.equal(id,7);assert.equal(args.documentId,"selected");return port}
  },scripting:{executeScript:async info=>{
    assert.equal(info.target.tabId,7);assert.equal(info.world,"ISOLATED");return [{documentId:"selected"}];
  }}};
  const window={tunestill:{apply:m=>applied.push(m)}};
  vm.runInNewContext(code("remote.js"),{URL,document,window,location:new URL("https://local.example/index.html?tab=7"),chrome,matchMedia:()=>({matches:false})});
  const send=cmd=>window.ipc.postMessage(JSON.stringify({cmd}));
  send("ready");await new Promise(r=>setImmediate(r));
  receive({track:{id:"aaaaaaaaaaa",title:"Track",playing:true}});
  assert.deepEqual(sent,[]);
  send("toggle");assert.equal(sent[0].id,"aaaaaaaaaaa");
  receive({empty:true});send("toggle");assert.equal(sent.length,1);
  assert.equal(document.title,"Tunestill");assert.equal(applied.at(-1).track.id,"");
  disconnect();send("next");assert.equal(sent.length,1);
});
