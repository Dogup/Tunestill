import {createLyrics} from "./lyrics.js";
import {markup} from "./panel-view.js";
import {connectPanel} from "./panel.js";
import {readPng,paintPattern} from "./patterns.js";
const root=document.documentElement,$=id=>document.getElementById(id);
const defaults={layout:"light",lyrics:false,online:false,orbit:false,offsets:{},hidden:[],panel:"None",cover:"None",panelAlpha:5,coverAlpha:5,tint:"#163340",size:90,x:50,y:50,fit:"single",mono:false,shade:"#0b1421",darken:75,color:"#ffffff",accent:"#ffbf83",font:22,weight:650,blur:26,motion:"calm",custom:false,surface:"#fbfbfa",ink:"#14181b",opacity:100};
function load(){
  try{
    const o={...defaults,...JSON.parse(localStorage.getItem("studio.1")||"{}")};
    o.online=o.online===true;
    o.lyrics=o.lyrics===true;
    o.hidden=Array.isArray(o.hidden)?o.hidden.filter(k=>typeof k==="string").slice(-100):[];
    o.offsets=Object.fromEntries(Object.entries(o.offsets||{}).filter(([,v])=>Number.isInteger(v)&&Math.abs(v)<=50&&v).slice(-100));
    return o;
  }catch{return structuredClone(defaults)}
}
function luminance(hex){
 const c=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return c[0]*.2126+c[1]*.7152+c[2]*.0722;
}
function readable(fg,bg){
 const a=luminance(fg),b=luminance(bg);
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5?fg:b>.18?"#111111":"#ffffff";
}
export function createStudio(api){
 const panel=document.createElement("section");
 panel.id="studio";panel.hidden=true;panel.innerHTML=markup();panel.setAttribute("role","dialog");panel.setAttribute("aria-label","Tunestill");document.body.append(panel);
 const add=sel=>{const el=document.createElement("i");el.className="grain";document.querySelector(sel).prepend(el);return el};
 const paper=add(".sheet"),art=add(".picture"),lyrics=createLyrics(api);
 let saved=load(),o=structuredClone(saved),track,settings={},lastMode="",pending=0;
 const keys=Object.keys(defaults).filter(k=>$("s-"+k));
 const presetList=()=>{try{return JSON.parse(localStorage.getItem("looks")||"[]")}catch{return []}};
 function listStyles(items=presetList()){
    $("styles").replaceChildren(new Option("Saved…",""),...items.map((s,i)=>new Option(s.name,String(i))));
 }
 function style(){
   const css=root.style,ink=readable(o.ink,o.surface);
   for(const [k,v] of Object.entries({"--sheet":o.surface,"--ink":ink,"--soft":ink,"--rail":ink+"44"})){
     if(o.custom)css.setProperty(k,v);else css.removeProperty(k);
   }
   root.dataset.motion=o.motion;
   const fg=readable(o.color,o.shade);
   for(const [k,v] of Object.entries({paperAlpha:o.opacity+"%",textTone:fg,hot:readable(o.accent,o.shade),shade:o.shade,dark:o.darken+"%",frost:o.blur+"px",lyricSize:o.font+"px",weight:o.weight}))css.setProperty("--"+k,v);
   paintPattern(o,"panel",paper);paintPattern(o,"cover",art);
   mode();
   $("warn").textContent=fg!==o.color||o.custom&&ink!==o.ink?"Adjusted text for contrast. Choose a different colour to override.":"";
   lyrics.center(true);
   editor.draw(o);
 }
 function mode(){
   const widget=settings.mode==="widget";
   const view=widget&&settings.orbit&&track?"orbit":settings.horizon&&!widget?"wide":o.layout==="wide"?"light":o.layout;
   if(root.dataset.lyricView!==view){root.dataset.lyricView=view;lyrics.center(true)}
   const play=$("orbit").querySelector("use");
   const ref=track?.error?"#i-again":track?.playing||settings.waking?"#i-pause":"#i-play";
   if(play.getAttribute("href")!==ref)play.setAttribute("href",ref);
 }
 function fill(){
   for(const k of keys){
     const input=$("s-"+k);
     if(input.type==="checkbox")input.checked=o[k];else input.value=o[k];
     const output=input.parentElement.querySelector("output");if(output){
       const unit=["font","blur"].includes(k)?" px":k==="weight"?"":"%";
       output.textContent=o[k]+unit;
       input.style.setProperty("--portion",100*(input.value-input.min)/(input.max-input.min)+"%");
     }
   }
   fillTime();
 }
 function fillTime(){
   $("nowOffset").textContent=((o.offsets[lyrics.key]||0)/10).toFixed(1)+" s";
   for(const id of ["earlier","later","nowOffset","wrong"])$(id).disabled=!lyrics.key;
   $("wrong").textContent=o.hidden.includes(lyrics.key)?"Restore":"Hide match";
 }
 function update(t,s){
   track=t;settings=s;
   if(s.mode!==lastMode){if(!panel.hidden)editor.reset(false);lastMode=s.mode}
   mode();lyrics.update(track,api.chapters(),saved);
   if(editor.active)fillTime();
   editor.sync(t,s);
 }
 function begin(){
   o=structuredClone(saved);listStyles();fill();
   if(!saved.lyrics)$("sourceStatus").textContent=saved.online?"Enable Show lyrics here.":"Enable automatic lyrics first.";
 }
 function discard(){
   pending++;
   o=structuredClone(saved);style();
 }
 function apply(mini=false,retry=false){
   if(o.lyrics&&!o.online){
     editor.nav("lyrics");
     $("s-online").focus();
     editor.note("Enable automatic lyrics to look up this track.");
     return;
   }
   const refreshTime=JSON.stringify(saved.offsets)!==JSON.stringify(o.offsets);
   if(mini)o.orbit=true;
   const horizon=o.layout==="wide",orbit=o.orbit;
   const layoutChanged=(saved.layout==="wide")!==horizon||saved.orbit!==orbit;
   try{localStorage.setItem("studio.1",JSON.stringify(o))}catch{$("warn").textContent="Storage full. Remove a PNG or saved style.";return}
   const announce=retry||o.lyrics||saved.lyrics!==o.lyrics;
   const value=editor.native(),lyricsPage=editor.page==="lyrics";
   saved=structuredClone(o);pending++;
   editor.end(false);
   style();
   if(settings.prefs)api.send({cmd:"preferences",value,horizon,orbit});
   else if(layoutChanged||mini)api.send({cmd:"layout",horizon,orbit});
   lyrics.update(track,api.chapters(),saved,retry);if(refreshTime)lyrics.sync(true);
   if(announce)lyrics.feedback();
   else if(!mini&&lyricsPage)api.notify?.("Lyrics are off · Press V and enable Automatic lyrics");
   if(mini)api.send({cmd:"widget"});
 }
 const editor=connectPanel(panel,api,{begin,discard,draft:()=>o,apply,change:(k,v)=>{o[k]=v;refresh()}});
 const click=(id,fn)=>$(id).onclick=fn;
 const refresh=()=>{fill();style()};
 for(const k of keys){
   $("s-"+k).oninput=e=>{
     const el=e.target;o[k]=el.type==="checkbox"?el.checked:el.type==="range"?+el.value:el.value;
     if(k==="custom"&&!o.custom)o.auto=false;
     if(["surface","ink"].includes(k)){o.custom=true;o.auto=false;}
     if(k==="online"){o.lyrics=o.online;$("sourceStatus").textContent=o.online?"Apply to look up the current song.":"Lyrics off"}
     if(k==="layout"&&o.online)o.lyrics=true;
     if(k==="layout"&&o.layout==="wide")$("n-folded").checked=false;
     if(k==="lyrics"&&o.lyrics&&!o.online)$("sourceStatus").textContent="Enable automatic lyrics above to find the words.";
     refresh();
   }
 }
 click("design",()=>editor.open());click("mini",()=>apply(true));
 $("compare").onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);const temp=o;o=saved;style();o=temp;panel.classList.add("compare")};
 $("compare").onlostpointercapture=()=>{panel.classList.remove("compare");style()};
 click("retry",()=>{o.lyrics=true;apply(false,true)});
 click("cc",()=>{editor.reset();api.send({cmd:"captions"})});
 click("wrong",()=>{const k=lyrics.key;if(!k)return;o.hidden=o.hidden.includes(k)?o.hidden.filter(x=>x!==k):[...o.hidden.slice(-99),k];fill()});
 for(const [id,by] of [["earlier",-1],["later",1],["nowOffset",0]])click(id,()=>{
   const k=lyrics.key;if(!k)return;
   const v=by?Math.min(50,Math.max(-50,(o.offsets[k]||0)+by)):0;
   delete o.offsets[k];
   if(v)o.offsets[k]=v;
   o.offsets=Object.fromEntries(Object.entries(o.offsets).slice(-100));
   fill();editor.draw(o)
 });
 click("clearTiming",()=>{o.offsets={};o.hidden=[];fill();editor.draw(o);editor.note("Cleared in preview · Apply to save")});
 click("centerPng",()=>{o.x=o.y=50;refresh()});
 click("forgetPng",()=>{pending++;delete o.png;if(o.panel==="PNG")o.panel="None";if(o.cover==="PNG")o.cover="None";refresh()});
 click("linkPattern",()=>{o.cover=o.panel;refresh()});
 panel.querySelectorAll("[data-a]").forEach(b=>b.onclick=()=>{o.coverAlpha=Number(b.dataset.a);refresh()});
 $("file").onchange=async e=>{
   const file=e.target.files[0],id=++pending,part=editor.part();e.target.value="";
   if(!file)return;
   try{const png=await readPng(file);if(pending!==id)return;o.png=png;o[part]="PNG";o.x=o.y=50;o.size=90;o.fit="single";refresh()}
   catch(err){if(pending===id)$("warn").textContent=err.message}
 };
 for(const [id,surface,ink,pattern] of [["classic","#fbfbfa","#15181a","None"],["paper","#f6ede0","#302b24","Linen"],["dusk","#192530","#ffffff","Rings"],["autoTone","#ffffff","#172333","None"]])click(id,()=>{
    Object.assign(o,{custom:id!=="classic",surface,ink,panel:pattern,tint:ink,auto:id==="autoTone"});
    if(id==="classic")$("n-theme").value="light";
    if(o.auto)tone();refresh();
 });
 function tone(){
   const v=getComputedStyle(root).getPropertyValue("--accent").match(/\d+/g);
   if(!v||v.length<3)return;
   o.surface="#"+v.slice(0,3).map(c=>Math.round(209+Number(c)*.17).toString(16).padStart(2,"0")).join("");
 }
 new MutationObserver(()=>{if(o.custom&&o.auto){setTimeout(()=>{if(o.custom&&o.auto){tone();root.style.setProperty("--sheet",o.surface)}},0)}}).observe($("still"),{attributes:true,attributeFilter:["src"]});
 click("keep",()=>{
   const name=$("styleName").value.trim();if(!name){$("styleName").focus();return}
   const presets=presetList().filter(x=>x.name!==name).slice(-7);
   const {online,hidden,offsets,...values}=o;presets.push({name,values});
   try{localStorage.setItem("looks",JSON.stringify(presets));listStyles(presets);$("styles").value=String(presets.length-1);$("styleNotice").textContent="Style saved locally."}catch{$("warn").textContent="Not enough space for this style"}
 });
 $("styles").onchange=e=>{const x=presetList()[e.target.value];if(x){Object.assign(o,x.values);refresh()}};
 click("discard",()=>{const i=$("styles").value;if(!i)return;const list=presetList();list.splice(Number(i),1);localStorage.setItem("looks",JSON.stringify(list));listStyles(list);$("styleNotice").textContent="Style removed."});
 document.addEventListener("keydown",e=>{
   if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.key.toLowerCase()==="v"&&!e.target.closest("input,select")&&settings.mode==="player"){
     e.preventDefault();editor.open();
   }
 });
 document.addEventListener("visibilitychange",()=>update(track,settings));
 window.addEventListener("resize",()=>lyrics.center(true));
 new MutationObserver(()=>update(track,settings)).observe(root,{attributes:true,attributeFilter:["data-deck","data-folded"]});
 style();
 return {open:editor.open,menu:editor.menu,ask:editor.ask,reset:()=>editor.reset(false),update,
    notify:text=>{if(!editor.active)return false;editor.note(text);return true},seek:()=>lyrics.sync(true)};
}
