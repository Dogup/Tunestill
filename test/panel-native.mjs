// Run only a clean, off-screen probe with a fresh, disposable profile.
// Never open the media view, use a user's profile, or send keystrokes to Windows.
import {start,pause} from "./app.mjs";
import assert from "node:assert/strict";
import {join} from "node:path";
import {readFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";

const exe=process.argv[2];
if(!exe||!readFileSync(exe).includes("TUNESTILL_DATA"))throw Error("Pass a --features clean,probe executable");
const dir=mkdtempSync(join(tmpdir(),"tunestill-studio-"));
const saved=()=>JSON.parse(readFileSync(join(dir,"settings.json"),"utf8"));
let app;
const read=expr=>app.ask(expr,"readui");
const click=selector=>read(`document.querySelector(${JSON.stringify(selector)}).click()`);
async function wait(expr){
  for(let i=0;i<35;i++){if(await read(expr))return;await pause(60)}
  throw Error("Condition failed: "+expr+" "+JSON.stringify(await read("[innerWidth,innerHeight,document.documentElement.dataset.studio,document.getElementById('studio')?.hidden]")));
}
async function boot(){
  app=start(exe,dir,{TUNESTILL_ARGS:'--disable-background-networking --proxy-server=127.0.0.1:9 --host-resolver-rules="MAP * ~NOTFOUND"'});
  assert(await app.until(r=>r.mode==="player",18000),"probe did not start");
  await wait("!!window.studio && !!window.tunestill");
  assert.equal(app.now.page,false);
}
const view=m=>`document.documentElement.dataset.studio==="${m}"`;
const small="!document.documentElement.dataset.studio&&innerHeight<220";
try{
  await boot();
  app.say("menu place:left");await wait(small);
  await click('.tools [data-cmd="menu"]');
  await wait(view("quick")+"&&innerHeight>=575");
  await click('.pocket [data-go="look"]');
  await wait(view("detail")+"&&innerWidth>=685");
  await click('[data-go="patterns"]');await click('[data-print="Ginkgo"]');
  await click('[data-set="part"] [data-value="cover"]');await click('[data-print="Aurora"]');
  await click("#save");await wait(small);
  const design=await read("JSON.parse(localStorage['studio.1'])");
  assert.equal(design.panel,"Ginkgo");assert.equal(design.cover,"Aurora");
  assert.equal(saved().place,"left");
  await app.hideInTray();await pause(440);
  assert.equal(saved().close,"ask");
  app.say("tray");await pause(600);await wait(small);
  await click('.tools [data-cmd="hide"]');await wait(view("close")+"&&innerHeight>450");
  await click("#remember");await click("#stay");await wait(small);
  assert.equal(saved().close,"ask");
  await click('.tools [data-cmd="hide"]');await wait(view("close"));
  assert(await read("!document.getElementById('remember').checked"));
  await click("#remember");await click('[data-confirm="tray"]');
  await pause(480);assert.equal(saved().close,"tray");
  assert.equal(app.p.exitCode,null);assert(await app.end());
  console.log("PASS quick, detail, applied prints, cancel, remembered tray");
  await boot();await wait(small);
  app.say({cmd:"hide"});await pause(350);
  assert(await read("!document.documentElement.dataset.studio"));
  app.say("tray");await pause(350);
  await click("#design");await wait(view("detail"));
  await click('nav [data-go="window"]');await click('[data-go="closing"]');
  assert.equal(await read("document.querySelector('#n-close').value"),"tray");
  await click('[data-value="ask"]');await click("#save");await wait(small);
  assert.equal(saved().close,"ask");
  app.say({cmd:"hide"});await wait(view("close"));
  await click("#remember");await click('[data-confirm="quit"]');
  for(let i=0;i<55&&app.p.exitCode===null;i++)await pause(100);
  assert.equal(app.p.exitCode,0);assert.equal(saved().close,"quit");
  await boot();
  app.say({cmd:"hide"});
  for(let i=0;i<55&&app.p.exitCode===null;i++)await pause(100);
  assert.equal(app.p.exitCode,0);
  console.log("PASS reopen, reset, quit, quit on restart. No media page.");
}finally{
  if(app?.p.exitCode===null)await app.end();
  await pause(750);
  try{rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:250})}catch{console.warn("WebView2 retained the temporary test directory")}
}
