import {createLyrics} from "./lyrics.js";
import {readPng,patterns,paintPattern} from "./patterns.js";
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
const options=values=>values.map(v=>{const [k,name]=Array.isArray(v)?v:[v,v];return '<option value="'+k+'">'+name+'</option>'}).join("");
const field=(id,label,type)=>'<label>'+label+(Array.isArray(type)?'<select id="s-'+id+'">'+options(type)+'</select>':'<input id="s-'+id+'" type="'+type+'">')+'</label>';
const range=(id,name,min,max)=>field(id,name+' <output></output>','range" min="'+min+'" max="'+max);
const color=(id,name)=>field(id,name,"color");
const check=(id,name)=>field(id,name,"checkbox");
function markup(){
  return `<div class="heading"><b>Lyrics & design</b><button id="compare" title="Hold to see saved settings">Preview</button><button id="cancel">Cancel</button><button id="save">Apply</button></div>
    <nav><button>Lyrics</button><button>Colour</button><button>Patterns</button></nav>
    <div class="pages">
    <section>
      ${check("online","Automatic lyrics · LRCLIB")}
      <p>Shares artist and title for verified public tracks only.</p>
      <p id="sourceStatus" role="status"></p>
      ${check("lyrics","Show lyrics")}
      ${field("layout","Player",[["light","Işık"],["sleeve","Kılıf"],["page","B yüzü"],["wide","Ufuk"]])}
      ${check("orbit","Yörünge when minimised")}
      <div class="mini"><button id="mini">Open Yörünge</button><button id="try">Try sample</button></div>
      <div class="mini"><button id="retry">Retry</button><button id="alternative" hidden>Next match</button><button id="wrong">Hide match</button><button id="cc">YouTube CC</button></div>
      <div class="mini"><button id="clearTiming">Clear timing & hidden matches</button></div>
      <label>Timing <button id="earlier">−</button><button id="nowOffset">0.0 s</button><button id="later">+</button></label>
      ${range("font","Type size",16,28)}${range("weight","Weight",450,750)}
    </section>
    <section hidden>
      ${field("motion","Motion",[["off","Off"],["calm","Calm"],["live","Lively"]])}
      ${check("custom","Custom control panel")}${color("surface","Surface")}${color("ink","Controls")}${range("opacity","Panel opacity",55,100)}
      ${color("color","Lyrics")}${color("accent","Word highlight")}${color("shade","Shadow tint")}${range("darken","Shading",30,95)}${range("blur","Ufuk blur",8,44)}
      <div class="mini"><button id="classic">Classic</button><button id="paper">Paper</button><button id="dusk">Night</button><button id="autoTone">From cover</button></div>
      <label>My style <input type="text" id="styleName" placeholder="Name" maxlength="24"></label>
      <div class="mini"><button id="keep">Save style</button><select id="styles" aria-label="Saved styles"></select><button id="discard">Delete</button></div>
    </section>
    <section hidden>
      ${field("panel","Panel",patterns)}${range("panelAlpha","Panel %",0,20)}
      ${field("cover","Cover",patterns)}${range("coverAlpha","Cover %",0,15)}
      <div class="mini"><button id="linkPattern">Match panel</button><button data-a="5">5%</button><button data-a="8">8%</button><button data-a="10">10%</button></div>
      ${color("tint","Pattern colour")}${range("size","Scale",10,160)}
      <label>Local PNG<input type="file" accept="image/png" id="file"></label>
      ${field("fit","PNG placement",[["single","Centred motif"],["tile","Repeat"],["fill","Fill"]])}
      ${check("mono","Tint PNG")}${range("x","Horizontal",0,100)}${range("y","Vertical",0,100)}
      <div class="mini"><button id="centerPng">Centre</button><button id="forgetPng">Remove PNG</button></div>
    </section>
    <p id="warn" role="alert"></p></div>`;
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
 panel.id="studio";panel.hidden=true;panel.innerHTML=markup();document.querySelector(".front").append(panel);
 const add=sel=>{const el=document.createElement("i");el.className="grain";document.querySelector(sel).prepend(el);return el};
 const paper=add(".sheet"),art=add(".picture"),lyrics=createLyrics(api);
 let saved=load(),o=structuredClone(saved),track,settings={},lastMode="",sample=false,pending=0;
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
     const output=input.parentElement.querySelector("output");if(output)output.textContent=o[k];
   }
   $("nowOffset").textContent=((o.offsets[lyrics.key]||0)/10).toFixed(1)+" s";
   $("wrong").textContent=o.hidden.includes(lyrics.key)?"Restore":"Hide match";
 }
 function update(t,s){
   track=t;settings=s;
   if(s.mode!==lastMode){if(!panel.hidden)cancel();lastMode=s.mode}
   if(!sample){mode();lyrics.update(track,api.chapters(),saved)}
 }
 function open(){
   if(!panel.hidden)return;
   api.closeDeck();o=structuredClone(saved);listStyles();fill();panel.hidden=false;
   if(!saved.lyrics)$("sourceStatus").textContent=saved.online?"Turn on Show lyrics below.":"Turn on automatic lyrics, then press Apply.";
   const first=panel.querySelector("nav button:not([hidden])");
   first.click();first.focus({preventScroll:true});
 }
 function close(){pending++;if(sample){sample=false;panel.classList.remove("compare");lyrics.update(track,api.chapters(),saved)}panel.hidden=true;document.activeElement?.blur()}
 function cancel(){o=structuredClone(saved);close();style()}
 function apply(mini=false,retry=false){
   if(o.lyrics&&!o.online){
     panel.querySelector("nav button").click();
     $("s-online").focus();
     $("sourceStatus").textContent="Enable automatic lyrics above, or turn off Show lyrics.";
     return;
   }
   const refreshTime=JSON.stringify(saved.offsets)!==JSON.stringify(o.offsets);
   if(mini)o.orbit=true;
   const layoutChanged=(saved.layout==="wide")!==(o.layout==="wide")||saved.orbit!==o.orbit;
   try{localStorage.setItem("studio.1",JSON.stringify(o))}catch{$("warn").textContent="Storage full. Remove a PNG or saved style.";return}
   const announce=retry||o.lyrics||saved.lyrics!==o.lyrics;
   saved=structuredClone(o);close();sample=false;style();
   if(layoutChanged||mini)api.send({cmd:"layout",horizon:o.layout==="wide",orbit:o.orbit});
   lyrics.update(track,api.chapters(),saved,retry);if(refreshTime)lyrics.sync(true);
   if(announce)lyrics.feedback();
   else if(!mini&&$("s-online").closest("section").hidden===false&&!$("s-online").closest("label").hidden)
     api.notify?.("Lyrics are off · Press V and enable Automatic lyrics");
   if(mini)api.send({cmd:"widget"});
 }
 const click=(id,fn)=>$(id).onclick=fn;
 const refresh=()=>{fill();style()};
 for(const k of keys){
   $("s-"+k).oninput=e=>{
     const el=e.target;o[k]=el.type==="checkbox"?el.checked:el.type==="range"?+el.value:el.value;
     if(["surface","ink"].includes(k)){o.custom=true;o.auto=false;}
     if(k==="online"){o.lyrics=o.online;$("sourceStatus").textContent=o.online?"Apply to look up the current song.":"Lyrics off"}
     if(k==="layout"&&o.online)o.lyrics=true;
     if(k==="lyrics"&&o.lyrics&&!o.online)$("sourceStatus").textContent="Enable automatic lyrics above to find the words.";
     refresh();
   }
 }
 const tabs=[...panel.querySelectorAll("nav button")];
 tabs.forEach((b,i)=>b.onclick=()=>{
   tabs.forEach((t,j)=>{t.setAttribute("aria-pressed",String(i===j));panel.querySelectorAll(".pages>section")[j].hidden=i!==j});
   panel.querySelector(".pages").scrollTop=0;
 });tabs[0].click();
 click("design",open);click("cancel",cancel);click("save",()=>apply());click("mini",()=>apply(true));
 $("compare").onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);const temp=o;o=saved;style();o=temp;panel.classList.add("compare")};
 $("compare").onlostpointercapture=()=>{panel.classList.remove("compare");style()};
 click("retry",()=>{o.lyrics=true;apply(false,true)});
 click("cc",()=>{cancel();api.send({cmd:"captions"})});
 click("wrong",()=>{const k=lyrics.key;if(!k)return;o.hidden=o.hidden.includes(k)?o.hidden.filter(x=>x!==k):[...o.hidden.slice(-99),k];fill()});
 for(const [id,by] of [["earlier",-1],["later",1],["nowOffset",0]])click(id,()=>{
   const k=lyrics.key;if(!k)return;
   const v=by?Math.min(50,Math.max(-50,(o.offsets[k]||0)+by)):0;
   delete o.offsets[k];
   if(v)o.offsets[k]=v;
   o.offsets=Object.fromEntries(Object.entries(o.offsets).slice(-100));
   fill()
 });
 click("clearTiming",()=>{o.offsets={};o.hidden=[];fill()});
 click("centerPng",()=>{o.x=o.y=50;refresh()});
 click("forgetPng",()=>{delete o.png;if(o.panel==="PNG")o.panel="None";if(o.cover==="PNG")o.cover="None";refresh()});
 click("linkPattern",()=>{o.cover=o.panel;refresh()});
 panel.querySelectorAll("[data-a]").forEach(b=>b.onclick=()=>{o.coverAlpha=Number(b.dataset.a);refresh()});
 $("file").onchange=async e=>{
   const file=e.target.files[0],id=++pending;e.target.value="";
   if(!file)return;
   try{const png=await readPng(file);if(pending!==id)return;o.png=png;o.panel="PNG";o.x=o.y=50;o.size=90;o.fit="single";refresh()}
   catch(err){if(pending===id)$("warn").textContent=err.message}
 };
 for(const [id,surface,ink,pattern] of [["classic","#fbfbfa","#15181a","None"],["paper","#f6ede0","#302b24","Linen"],["dusk","#192530","#ffffff","Rings"],["autoTone","#ffffff","#172333","None"]])click(id,()=>{
    Object.assign(o,{custom:id!=="classic",surface,ink,panel:pattern,tint:ink,auto:id==="autoTone"});
    if(o.auto)tone();refresh();
 });
 function tone(){
   const v=getComputedStyle(root).getPropertyValue("--accent").match(/\d+/g);
   if(!v||v.length<3)return;
   o.surface="#"+v.slice(0,3).map(c=>Math.round(209+Number(c)*.17).toString(16).padStart(2,"0")).join("");
 }
 new MutationObserver(()=>{if(o.auto){setTimeout(()=>{if(o.auto){tone();root.style.setProperty("--sheet",o.surface)}},0)}}).observe($("still"),{attributes:true,attributeFilter:["src"]});
 click("keep",()=>{
   const name=$("styleName").value.trim();if(!name)return;
   const presets=presetList().filter(x=>x.name!==name).slice(-7);
   const {online,hidden,offsets,...values}=o;presets.push({name,values});
   try{localStorage.setItem("looks",JSON.stringify(presets));listStyles(presets)}catch{$("warn").textContent="Not enough space for this style"}
 });
 $("styles").onchange=e=>{const x=presetList()[e.target.value];if(x){Object.assign(o,x.values);refresh()}};
 click("discard",()=>{const i=$("styles").value;if(!i)return;const list=presetList();list.splice(Number(i),1);localStorage.setItem("looks",JSON.stringify(list));listStyles(list)});
 click("try",()=>{
   if(sample)return;
   const view=o.layout;
   panel.classList.add("compare");
   root.dataset.lyricView=view==="wide"&&!settings.horizon?"light":view;
   sample=true;lyrics.sample();
   const end=()=>{sample=false;panel.classList.remove("compare");mode();lyrics.update(track,api.chapters(),saved)};
   const id=++pending;
   setTimeout(()=>{if(id===pending)end()},4900);
 });
 for(const name of ["click","pointerdown","paste","wheel","dblclick","contextmenu"])panel.addEventListener(name,e=>e.stopPropagation());
 panel.addEventListener("keydown",e=>{e.stopPropagation();if(e.key==="Escape")cancel()});
 document.addEventListener("keydown",e=>{
   // A sample temporarily hides the button that had keyboard focus.
   if(!panel.hidden&&e.key==="Escape"){e.stopImmediatePropagation();cancel();return}
   if(!e.ctrlKey&&!e.altKey&&e.key.toLowerCase()==="v"&&!e.target.closest("input,select")&&settings.mode==="player"&&!settings.folded){e.preventDefault();open()}
 });
 document.addEventListener("visibilitychange",()=>update(track,settings));
 window.addEventListener("resize",()=>lyrics.center(true));
 new MutationObserver(()=>update(track,settings)).observe(root,{attributes:true,attributeFilter:["data-deck","data-folded"]});
 style();return {open,update,seek:()=>lyrics.sync(true)};
}
