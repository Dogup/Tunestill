import test from "node:test";
import assert from "node:assert/strict";
import {match,queryFor,parseLrc} from "../ui/lyrics.js";
import {bounds,readPng} from "../ui/patterns.js";
import {editOrder,createLineup} from "../ui/lineup.js";

test("lyrics stay local for unknown, live and unlisted tracks",()=>{
  const t={d:130,t:32,author:"Island Radio - Topic",title:"Last Ferry"};
  for(const opts of [{},{public:false},{public:"true"},{public:true,live:true}])assert.equal(queryFor({...t,...opts},[]),null);
  assert.deepEqual(queryFor({...t,public:true},[]),{title:"Last Ferry",author:"Island Radio",duration:130,start:0});
  const marks=[{t:0,title:"Unknown"},{t:120,title:"Artist - Song (Live)"},{t:302,title:"End"}];
  assert.equal(queryFor({...t,public:true},marks),null);
  assert.deepEqual(queryFor({...t,public:true,d:3200,t:130},marks),{title:"Song (Live)",author:"Artist",start:120,duration:182});
});
test("reject other performers, edits and instrumentals, prefer synced",()=>{
  const q={title:"A",author:"B",duration:100};
  const row={trackName:"A",artistName:"B",duration:100,plainLyrics:"a"};
  const synced={...row,duration:102,syncedLyrics:"[00:01]a"};
  assert.deepEqual(match([{...row,duration:[100]},{...row,plainLyrics:[]},row,{...row,duration:120},{...row,artistName:"D"},synced,{...row,instrumental:true}],q),[synced,row]);
});
test("a featured guest can be in either credit without accepting another performance",()=>{
  const q={title:"Night (feat. Grey)",author:"Islands",duration:176};
  const r={trackName:"Night",artistName:"Islands, Grey",duration:176,syncedLyrics:"[00:01]test"};
  const ok={...r,trackName:"Night (ft. Grey)",artistName:"Islands"};
  assert.deepEqual(match([r,ok,{...r,artistName:"Islands, Blue"},{...ok,trackName:"Night (feat. Blue)"},
    {...r,trackName:"Night (Live)"},{...r,duration:210}],q),[r,ok]);
});
test("timestamped lines keep repeat positions and word timing",()=>{
  const rows=parseLrc("[00:12][00:01.20]a\n[00:04.20]<00:04.20>a <00:04.60>b\n[00:08]");
  assert.deepEqual(rows.map(r=>r.at),[1.2,4.2,8,12]);
  assert.equal(rows[2].line,"");
  assert.deepEqual(rows[1].tokens.map(x=>x.at),[4.2,4.6]);
  assert.equal(parseLrc("no timing").length,0);
  const repeated=parseLrc(("[00:01]".repeat(100)+"<00:01>x".repeat(60)+"\n").repeat(25));
  assert.equal(repeated.length,1200);
  assert(repeated.reduce((n,r)=>n+r.tokens.length,0)<=4000);
});
test("transparent margins do not displace the motif, invalid input rejected",async()=>{
  const pixels=new Uint8Array(4*10*9);
  assert.equal(bounds(pixels,10,9),null);
  for (let i of [12,45])pixels[4*i+3]=255;
  assert.deepEqual(bounds(pixels,10,9),[2,1,4,4]);
  await assert.rejects(readPng(new Blob(["broken"])),/PNG/);
  await assert.rejects(readPng({size:8388609}),/8 MB/);
});
test("pin is stable during shuffle, repeated videos remain distinct",()=>{
  const queue=[{id:1},{id:1},{id:2}];
  const pinned=editOrder(queue,"pin",1);
  const mixed=editOrder(pinned,"shuffle",0,0,()=>0);
  assert.deepEqual(mixed,[{id:2},{id:1,pin:true},{id:1}]);
  assert.deepEqual(editOrder(mixed,"remove",1),[{id:2},{id:1}]);
  assert.equal(queue[1].pin,undefined);
});
test("undo order survives speculative transitions and ads",()=>{
  const calls=[],lineup=createLineup(x=>calls.push(x),()=>{});
  const next=[{id:"b"},{id:"c"}];
  lineup.hear({id:"a",next,playing:true});
  const head={append:b=>b.onclick({stopPropagation(){}})};
  const before=globalThis.document;
  try{
    globalThis.document={createElement:()=>({setAttribute(){}})};
    lineup.decorate(head);
  }finally{globalThis.document=before}
  const first=calls[0].next[0].id;
  lineup.hear({id:first,playing:true,stuck:true});
  lineup.hear({id:first,playing:true,ad:true});
  assert.equal(calls.length,1);
  lineup.hear({id:first,playing:true});
  assert.equal(calls.length,2);
  assert.equal(calls[1].next.length,1);
});