import {sections,children} from "./panel-view.js";
import {paintPattern} from "./patterns.js";
import {prints} from "./prints.js";
import {clock} from "./format.js";

const $=id=>document.getElementById(id);
const setText=(el,s)=>{if(el.textContent!==s)el.textContent=s};
const value=el=>el.type==="checkbox"?el.checked:el.type==="range"||el.id==="n-scale"?Number(el.value):el.value;
const fallback={theme:"light",place:"up",pin:"desktop",scale:100,folded:false,media:false,fade:true,layers:true,above:false,glass:false,blur:50,opacity:65,close:"ask"};
export function connectPanel(panel,api,{begin,discard,draft,change,apply}){
 const remote=location.protocol==="chrome-extension:";
 const all=s=>panel.querySelectorAll(s),one=s=>panel.querySelector(s);
 const inputs=[...all('[id^="n-"]')];
 let screen="",page="",previous="",part="panel",book="prints",settings={},track=null;
 let origin=null,fromQuick=false,timer,notice,example=false,printed=false;
 const native=()=>Object.fromEntries(inputs.map(el=>[el.id.slice(2),value(el)]));
 const set=(el,v)=>{if(el.type==="checkbox")el.checked=v;else el.value=v};
 const pressed=(el,on)=>el.setAttribute("aria-pressed",String(on));
 function select(k,v){
   for(const b of all('[data-set="'+k+'"] button'))pressed(b,b.dataset.value===String(v));
 }
 function note(text){
   $("panelNote").textContent=text;
   clearTimeout(notice);notice=setTimeout(()=>$("panelNote").textContent="",2400);
 }
 function tick(){
   if(!screen)return;
   const r=$("scrub"),pos=api.seconds();
   if(!r.matches(":active"))r.value=pos;
   r.style.setProperty("--portion",(Number(r.value)/Math.max(1,track?.d||0)*100)+"%");
   setText($("duration"),track?.live?"Live":clock(+r.value)+"  /  "+clock(track?.d));
   if(!panel.classList.contains("lettering"))return;
   const main=one("#wordsPreview b"),next=one("#wordsPreview span");
   const line=!example&&draft().lyrics&&document.querySelector("#verses .current");
   setText(main,line?.textContent||"All the windows on the water");
   setText(next,line?line.nextElementSibling?.textContent||"":"Turn to little strips of gold");
   setText($("try"),line?"Preview sample lyrics":example?"Show current lyrics":"Preview · sample text");
   $("try").disabled=!line&&!document.querySelector("#verses .current");
   const status=$("sourceStatus").textContent;
   setText($("match"),!draft().online?"Off":status.startsWith("LRCLIB")?status.split(" · ")[1]:status.startsWith("No matching")?"No match":status.startsWith("Looking")?"Searching…":"LRCLIB");
 }
 function sync(t,s){
   settings=s;track=t;
   if(!screen)return;
   const song=!!t?.id;
   const el=one(".artwork"),src=$("still").getAttribute("src");
   if(src&&el.getAttribute("src")!==src)el.src=src;
   el.style.objectViewBox=$("still").style.objectViewBox;
   el.hidden=!src;
   if(src)panel.style.setProperty("--art",'url("'+src+'")');else panel.style.removeProperty("--art");
   setText($("songName"),$("title").textContent);
   setText($("artistName"),song?$("author").textContent:"Choose a song on YouTube");
   setText($("discIndex"),song?$("place").firstElementChild.textContent:"");
   setText($("signed"),t?.signed_in==null?"":t.signed_in?"Signed in":"Guest");
   for(const b of all("[data-action]")){
     const cmd=b.dataset.action;
     b.disabled=!song&&!["browse","hide","quit","widget"].includes(cmd)||cmd==="shuffle"&&!t?.list;
     if(cmd==="like"){b.hidden=t?.liked==null;pressed(b,t?.liked)}
     if(cmd==="widget"){
       const back=s.mode==="widget";
       b.querySelector("span").textContent=back?"Player":"Widget";
     }
     if(cmd==="toggle"||cmd==="mute"){
       const sym=cmd==="mute"?t?.muted||!t?.volume?"muted":"sound":t?.error?"again":t?.playing||s.waking?"pause":"play";
       b.querySelector("use").setAttribute("href","#i-"+sym);
     }
     if(cmd==="shuffle"||cmd==="repeat")pressed(b,t?.[cmd]);
   }
   for(const b of all('[data-set="timer"] button'))b.disabled=!song;
   select("timer",(s.sleepChoice||"sleep:off").split(":")[1]);
   for(const el of all(".sleepTime"))setText(el,s.sleep==="song"?"At end":s.sleep?s.sleep+" min":"Off");
   $("scrub").disabled=!song||!t.d||t.live||t.ad;
   $("scrub").max=t?.d||1;
   $("retry").disabled=!draft().online||!song;
   $("gain").disabled=!song;
   if(!$("gain").matches(":active"))$("gain").value=t?.muted?0:t?.volume||0;
   $("gain").style.setProperty("--portion",$("gain").value+"%");
   tick();
 }
 new MutationObserver(()=>{if(screen)sync(track,settings)}).observe($("still"),{attributes:true,attributeFilter:["src"]});
 function draw(o){
   if(!screen)return;
   const n=native();
   const theme=n.theme==="system"?settings.systemTheme||settings.theme:n.theme;
   panel.dataset.night=String(!o.custom&&theme==="dark");
   panel.classList.toggle("custom",o.custom);
   panel.dataset.layout=o.layout;
   panel.dataset.page=page;
   panel.classList.toggle("inkSheet",["look","colors","styles","fine","patterns","picture"].includes(page));
   panel.classList.toggle("lettering",["lyrics","source","type"].includes(page));
   $("compare").hidden=!panel.classList.contains("inkSheet")&&!panel.classList.contains("lettering");
   $("retry").disabled=!o.online||!track?.id;
   $("wideHint").hidden=o.layout!=="wide";
   $("n-folded").disabled=o.layout==="wide";
   $("printedPaper").parentElement.style.setProperty("--paperMix",o.opacity+"%");
   paintPattern(o,"cover",$("printed"));
   paintPattern(o,"panel",$("printedPaper"));
   for(const el of inputs){
     if(el.type==="range"){
       el.parentElement.querySelector("output").textContent=el.value+"%";
       el.style.setProperty("--portion",100*(el.value-el.min)/(el.max-el.min)+"%");
     }
     if(el.tagName==="SELECT")select(el.id,el.value);
   }
   select("s-layout",o.layout);select("part",part);select("book",book);
   $("closePref").textContent={ask:"Ask every time",tray:"Keep in tray",quit:"Quit"}[n.close];
   one('[data-confirm="tray"]').disabled=one('[data-value="tray"]').disabled=settings.tray===false;
   $("fontSize").textContent=o.font+" px";
   $("chosenPrint").textContent=o.panel===o.cover?o.panel:[o.panel,o.cover].filter(k=>k!=="None").join(" / ");
   $("tones").style.background="linear-gradient(90deg,var(--paper) 50%,var(--print) 50%)";
   $("ruler").style.setProperty("--at",(50+parseFloat($("nowOffset").textContent)*9)+"%");
   $("s-panelAlpha").parentElement.hidden=part!=="panel";
   $("s-coverAlpha").parentElement.hidden=part!=="cover";
   $("clearPrint").disabled=o[part]==="None";
   for(const row of all("[data-book]"))row.hidden=row.dataset.book!==book;
   for(const b of all("[data-print]")){
     const name=b.dataset.print;
     pressed(b,name===o[part]);
     if(!printed&&page==="patterns"&&name!=="PNG"){
       paintPattern({panel:name,panelAlpha:100,size:36,tint:"currentColor",x:50,y:50},"panel",b.firstChild);
     }
     if(name==="PNG"){b.disabled=!o.png;paintPattern({...o,panel:name,panelAlpha:100,size:60},"panel",b.firstChild)}
   }
   if(page==="patterns")printed=true;
   tick();
 }
 function show(which){
   screen=which;
   panel.hidden=false;
   panel.dataset.view=which;
   $("jacket").inert=which==="close";
   panel.classList.toggle("rightSide",settings.place==="right");
   document.documentElement.dataset.studio=which;
   $("card").inert=true;$("bar").inert=true;
   if(!remote)api.send({cmd:"panel",view:which});
   sync(track,settings);
   draw(draft());
   clearInterval(timer);timer=setInterval(tick,350);
 }
 function start(){
   origin=document.activeElement;
   api.closeDeck();
   const pref=settings.prefs||{...fallback,theme:settings.theme,place:settings.place||"up"};
   const scale=$("n-scale"),lane=one('[data-set="n-scale"]');
   scale.querySelector("[data-extra]")?.remove(); lane.querySelector("[data-extra]")?.remove();
   if(![100,125,150].includes(pref.scale)){
     const option=new Option(pref.scale+"%",String(pref.scale)),b=document.createElement("button");
     option.dataset.extra=b.dataset.extra="";b.textContent=option.textContent;b.dataset.value=option.value;
     scale.add(option);lane.append(b);
   }
   for(const el of inputs)set(el,pref[el.id.slice(2)]);
   begin();
   example=false;
 }
 function nav(k){
   page=k;
   const parent=children[k]?.[1];
   const top=children[parent]?.[1]||parent||k;
   for(const b of all("nav button"))pressed(b,b.dataset.go===top);
   for(const el of all("[data-page]"))el.hidden=el.dataset.page!==k;
   one(".heading b").textContent=(sections[k]||children[k])[0];
   $("upOne").hidden=!parent&&!fromQuick;
   one(".pages").scrollTop=0;
   if(page==="patterns"&&screen!=="detail")part="panel";
   if(screen!=="detail")show("detail");else draw(draft());
   one("nav button[aria-pressed=true]").focus({preventScroll:true});
 }
 function open(k="lyrics"){
   if(screen==="close")return;
   if(!screen){start();fromQuick=false}
   if(screen==="quick")fromQuick=true;
   nav(remote?"look":k);
 }
 function menu(){
   if(remote)return api.send({cmd:"menu"});
   if(screen){if(screen==="quick")reset();return}
   start();page="";show("quick");one(".pocket [data-dismiss]").focus({preventScroll:true});
 }
 function ask(){
   if(screen==="close")return;
   previous=screen;
   if(!screen)start();
   $("remember").checked=false;show("close");
   $("stay").focus({preventScroll:true});
 }
 function end(send=true){
   screen=page=previous="";panel.hidden=true;
   clearInterval(timer);clearTimeout(notice);$("panelNote").textContent="";
   delete document.documentElement.dataset.studio;
   $("card").inert=false;$("bar").inert=false;
   if(!remote&&send)api.send({cmd:"panel",view:"off"});
   if(origin?.isConnected)origin.focus({preventScroll:true});
 }
 function reset(send=true){
   if(!screen)return;
   end(send);discard();
 }
 function escape(){
   if(screen==="close"&&previous){
     $("remember").checked=false;
     show(previous);previous="";
     if(screen==="detail")nav(page);else one(".pocket [data-dismiss]").focus();
   }else if(screen==="detail"&&children[page])nav(children[page][1]);
   else if(screen==="detail"&&fromQuick){
     page="";show("quick");one(".pocket [data-dismiss]").focus();
   }else reset();
 }

 function action(id){
   if(id==="copy"||id==="shuffle")return api.send({cmd:"quick",id});
   if(id==="rewind"||id==="forward")return api.send({cmd:"skip",by:id==="rewind"?-10:10});
   if(id==="widget"&&settings.mode==="widget")id="player";
   if(["browse","quit","widget","player"].includes(id))reset();
   api.send({cmd:id});
 }
 function pickPrint(name){
   if(name==="PNG"&&!draft().png)return;
   if(panel.dataset.night==="true"&&draft().tint==="#163340")change("tint","#efeded");
   change(part,name);
 }
 for(const el of inputs)el.oninput=()=>{
   if(el.id==="n-theme"){change("auto",false);change("custom",false)}
   if(["n-blur","n-opacity"].includes(el.id))$("n-glass").checked=true;
   draw(draft());
 };
 panel.addEventListener("click",e=>{
   e.stopPropagation();
   const b=e.target.closest("button");if(!b||b.disabled)return;
   const d=b.dataset;
   if(d.confirm){
     api.send({cmd:"confirm",action:d.confirm,remember:$("remember").checked});
     return;
   }
   if(d.action)return action(d.action);
   if("dismiss" in d||b.id==="upOne")return escape();
   if(d.go)return open(d.go);
   if(d.print)return pickPrint(d.print);
   if(d.value){
     const key=b.parentElement.dataset.set;
     if(key==="timer")return api.send({cmd:"quick",id:"sleep:"+d.value});
     if(key==="part"){
       part=d.value;
       const name=draft()[part];
       book=name==="PNG"?"png":prints.includes(name)||name==="None"?"prints":"basics";
     }else if(key==="book")book=d.value;
     else{const el=$(key);set(el,d.value);el.dispatchEvent(new Event("input"))}
     draw(draft());
   }
 });
 $("clearPrint").onclick=()=>pickPrint("None");
 $("loadPng").onclick=()=>$("file").click();
 $("try").onclick=()=>{example=!example;tick()};
 $("gain").oninput=()=>{api.volume(+$("gain").value);$("gain").style.setProperty("--portion",$("gain").value+"%")};
 $("scrub").onchange=()=>api.seek(+$("scrub").value);
 $("scrub").oninput=()=>{
   const r=$("scrub");
   r.style.setProperty("--portion",(Number(r.value)/Math.max(1,track?.d||0)*100)+"%");
   setText($("duration"),clock(+r.value)+"  /  "+clock(track?.d));
 };
 $("cancel").onclick=()=>reset();
 window.addEventListener("blur",()=>{if(screen==="quick")reset()});
 $("save").onclick=()=>apply();
 for(const name of ["pointerdown","paste","wheel","dblclick","contextmenu","drop"])panel.addEventListener(name,e=>{
   e.stopPropagation();if(name==="contextmenu"||name==="drop")e.preventDefault();
   if(name==="pointerdown"&&e.target===panel&&screen!=="detail"){e.preventDefault();escape()}
 });
 document.addEventListener("keydown",e=>{
   if(!screen)return;
   if(e.key==="Escape"){e.preventDefault();if(!e.repeat)escape()}
   if(e.key==="Tab"){
     const stops=[...all("input,select,button")].filter(b=>!b.disabled&&b.getClientRects().length);
     if(e.shiftKey&&e.target===stops[0]||!e.shiftKey&&e.target===stops.at(-1)){
       e.preventDefault();stops[e.shiftKey?stops.length-1:0].focus();
     }
   }
   if(e.key===" "&&!e.target.closest("button,input,select")&&screen!=="close"){e.preventDefault();action("toggle")}
   e.stopImmediatePropagation();
 },true);
 if(remote){
   panel.classList.add("remote");
   for(const b of all("nav button:not([data-go=look])"))b.hidden=true;
 }
 return {open,menu,ask,sync,draw,native,note,nav,end,reset,part:()=>part,
    get active(){return !!screen},get page(){return page}};
}
