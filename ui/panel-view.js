const shapes={
tray:'M3 15v4q0 2 2 2h14q2 0 2-2v-4M12 3v13m-5-5 5 5 5-5',
small:'M3 5h18v14H3zM13 12h5v4h-5z',
lyrics:'M4 3h16v14H10l-5 4v-4H3V4Z M7 8h10M7 12h6',
audio:'M3 9v6M7.5 5v14M12 2v20M16.5 7v10M21 10v4',
design:'M4 18l10-10 3 3L7 21H4v-3zm12-12 2-2q1-1 2 0t0 2l-2 2M5 2v6M2 5h6M17 15v6m-3-3h6',
window:'M3 4h18v16H3zM3 9h18M7 6.5h.01m3 0h.01M14 13h4v4h-4z',
keys:'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3q-1 0-1-1V6q0-1 1-1M6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 12h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8',
exit:'M8 4H4v16h4m7-13 5 5-5 5M8 12h12',rightward:'m9 6 6 6-6 6',
shuffle:'M3 6h3q3 0 6 6t6 6h3m-3-3 3 3-3 3M3 18h3q1 0 3-3m5-7q2-2 4-2h3m-3-3 3 3-3 3',
link:'M14 7l2-2a3.5 3.5 0 0 1 5 5l-5 5a3.5 3.5 0 0 1-5 0M10 17l-2 2a3.5 3.5 0 0 1-5-5l5-5a3.5 3.5 0 0 1 5 0',
yt:'M2 8q0-4 4-4h12q4 0 4 4v8q0 4-4 4H6q-4 0-4-4zM10 9l5 3-5 3z',
timer:'M19 6a9 9 0 1 1-6-3M12 7v5l3 2M18 2v6m-3-3h6',
monitor:'M3 4h18v12H3zM8 20h8m-4 0v-4',
sun:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
check:'m5 13 4 4L20 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',
pattern:'m12 2 10 5-10 5L2 7zM3 12l9 5 9-5M3 17l9 5 9-5',
palette:'M12 3a9 9 0 1 0 0 18q3 0 2-3t3-3q5 0 4-5t-9-7M7 10h.3m3-3h.3m4.5 0h.3m2.6 3h.3',
tune:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
caption:'M3 5h18v14H3zM10 10a2.2 2.2 0 1 0 0 4M17 10a2.2 2.2 0 1 0 0 4',
text:'M4 19 10 4l6 15M6 14h8M17 9h5m-2.5 0v10',
};
const icon=(id,cls='')=>'<svg aria-hidden="true" class="'+cls+'" viewBox="0 0 24 24">'+(shapes[id]?'<path d="'+shapes[id]+'"/>':'<use href="#i-'+id+'"/>')+'</svg>';

import {patterns} from "./patterns.js";
import {prints} from "./prints.js";

export const sections={play:["Playback","audio","Play"],lyrics:["Lyrics","lyrics","Lyrics"],look:["Appearance","palette","Look"],window:["Window","window","Window"],keys:["Keyboard","keys","Keys"]};
export const children={source:["Lyrics source","lyrics"],type:["Text & shading","lyrics"],colors:["Panel colours","look"],styles:["Saved styles","look"],patterns:["Patterns","look"],fine:["Pattern details","patterns"],picture:["Cover art","look"],closing:["Close button","window"]};
const btn=(attrs,label,ic)=>'<button '+attrs+' aria-label="'+label+'" title="'+label+'">'+icon(ic)+'</button>';
const row=(page,ic,label,memo="")=>'<button class="jump" data-go="'+page+'">'+icon(ic)+label+'<small>'+memo+'</small>'+icon("rightward")+'</button>';
const field=(id,label,type="checkbox")=>'<label>'+label+'<input id="'+id+'" type="'+type+'"></label>';
const check=(id,label)=>field('s-'+id,label);
const range=(id,label,min,max)=>field(id,label+' <output></output>','range" min="'+min+'" max="'+max);
const color=(id,label)=>field("s-"+id,label,"color");
const vals=arr=>arr.map(x=>Array.isArray(x)?x:[x,x]);
const select=(id,arr)=>'<select id="'+id+'">'+vals(arr).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join("")+'</select>';
const segments=(id,arr,cls="")=>'<div class="seg '+cls+'" data-set="'+id+'">'+vals(arr).map(([key,label])=>'<button data-value="'+key+'">'+label+'</button>').join("")+'</div>';
const choices=(id,arr,cls="")=>'<div hidden>'+select(id,arr)+'</div>'+segments(id,arr,cls);
const lanes=[["light","Işık"],["sleeve","Kılıf"],["page","B yüzü"],["wide","Ufuk"]];
const direct=()=>'<div class="direct">'+[["repeat","Repeat","repeat"],["shuffle","Shuffle","shuffle"],["copy","Copy link","link"],["widget","Widget","small"]].map(([id,label,ic])=>'<button data-action="'+id+'">'+icon(ic)+'<span>'+label+'</span></button>').join("")+'</div>';
const picture=()=>`
  <div class="backdrop"><img class="artwork" alt="" crossorigin="anonymous"><i id="printed"></i></div>
  <div class="playing">
    <span id="discIndex"></span>
    <div id="wordsPreview"><b></b><span></span></div>
    <div class="recordBox">
      <i id="printedPaper"></i>
      <div class="info"><span><b id="songName"></b><small id="artistName"></small></span>
        ${btn('data-action="like"',"Like","like")}${btn('class="quickOnly" data-go="lyrics"',"Lyrics","lyrics")}
        ${btn('class="quickOnly selected" data-dismiss',"Back to player","more")}${btn('class="quickOnly" data-action="hide"',"Close Tunestill","close")}
      </div>
      <input type="range" id="scrub" min="0" step=".1" aria-label="Playback position">
      <div class="readout"><span id="duration"></span>${btn('data-action="mute"',"Mute","sound")}<input id="gain" type="range" max="100" aria-label="Volume"></div>
      <div class="transport">${btn('data-action="prev"',"Previous","prev")}${btn('data-action="toggle"',"Play / pause","play")}${btn('data-action="next"',"Next","next")}</div>
    </div>
  </div>`;
function lyrics(){
 return `
 <section data-page="lyrics">
   ${choices("s-layout",lanes,"lanes")}
   ${check("online","Automatic lyrics · LRCLIB")}
   <p id="consent">Sends artist and title for verified public tracks only.</p>
   ${row("source","lyrics","Lyrics source",'<span id="match"></span>')}
   ${row("type","text","Text & shading",'<span id="fontSize"></span>')}
   <div class="offset">${icon("tune")}Timing ${btn('id="earlier"',"Earlier by 0.1 s","minus")}<button id="nowOffset" title="Reset timing"></button>${btn('id="later"',"Later by 0.1 s","plus")}</div>
   <div id="ruler"></div>
   <button class="hintButton" id="try">Preview sample lyrics</button>
 </section>
 <section data-page="source">
   ${check("lyrics","Show lyrics")}
   <p id="sourceStatus" role="status"></p>
   <div class="mini"><button id="retry">Apply & retry</button><button id="alternative" hidden>Next match</button><button id="wrong">Hide match</button></div>
   <hr><button class="jump" id="cc">${icon("caption")}Open YouTube captions ${icon("rightward")}</button>
   <p>Captions open in YouTube when available.</p>
   <div class="mini"><button id="clearTiming">Clear timing & hidden matches</button></div>
 </section>
 <section data-page="type">
   ${range("s-font","Type size",16,28)}${range("s-weight","Weight",450,750)}
   ${color("color","Lyrics")}${color("accent","Word highlight")}${color("shade","Shadow tint")}
   ${range("s-darken","Shading",30,95)}${range("s-blur","Ufuk blur",8,44)}
 </section>`;
}
function appearance(){
 return `
 <section data-page="look">
   <div class="desktopOnly">${choices("n-theme",[["light","Light"],["dark","Dark"],["system","Windows"]])}</div>
   <div class="swatches">${[["classic","Classic"],["paper","Paper"],["dusk","Night"],["autoTone","Cover"]].map(([id,name])=>'<button id="'+id+'"><i></i>'+name+'</button>').join("")}</div>
   ${row("patterns","pattern","Patterns",'<span id="chosenPrint"></span>')}
   ${row("colors","palette","Panel colours",'<span id="tones"></span>')}
   <div class="desktopOnly">${row("picture","layers","Cover art")}</div>
   ${row("styles","design","Saved styles")}
   <label>Motion ${select("s-motion",[["off","Off"],["calm","Calm"],["live","Lively"]])}</label>
 </section>
 <section data-page="picture">
   ${choices("n-place",[["left","Left"],["up","Above"],["right","Right"]])}
   ${field("n-folded","Hide cover")}${field("n-layers","Stack upcoming covers")}${field("n-fade","Black & white progress")}
   <hr>${field("n-glass","Frosted glass")}${range("n-opacity","Cover opacity",30,95)}${range("n-blur","Glass blur",0,100)}
   <p id="wideHint" hidden>Ufuk keeps its own cover layout.</p>
 </section>
 <section data-page="colors">
   ${check("custom","Custom panel")}${color("surface","Surface")}${color("ink","Controls")}${range("s-opacity","Panel opacity",55,100)}
   <p>Contrast is adjusted automatically to keep the title and controls readable.</p>
 </section>
 <section data-page="styles">
   <label>Style name <input type="text" id="styleName" placeholder="Name" maxlength="24"></label>
   <div class="mini"><button id="keep">Save current style</button></div>
   <hr><label>My styles <select id="styles"></select></label>
   <div class="mini"><button id="discard">Delete selected style</button></div>
   <p id="styleNotice" role="status">Saved styles are kept on this device.</p>
 </section>`;
}

function patternPicker(){
 const tile=name=>'<button data-print="'+name+'"><i></i>'+name+'</button>';
 return `
 <section data-page="patterns">
   <div hidden>${select("s-panel",patterns)}${select("s-cover",patterns)}</div>
   <div class="where">${segments("part",[["panel","Panel"],["cover","Cover"]])}<button id="clearPrint">Remove</button></div>
   ${segments("book",[["prints","Prints"],["basics","Basics"],["png","Your PNG"]],"books")}
   <div data-book="prints" class="tiles">${prints.map(tile).join("")}</div>
   <div data-book="basics" class="tiles">${patterns.filter(n=>!prints.includes(n)&&n!=="PNG").map(tile).join("")}</div>
   <div data-book="png">
    <input type="file" accept="image/png" id="file" hidden>
    <div class="mini"><button id="loadPng">Choose PNG…</button>${tile("PNG")}<button id="forgetPng">Remove PNG</button></div>
    <label>Placement ${select("s-fit",[["single","Centred motif"],["tile","Repeat"],["fill","Fill"]])}</label>
    ${check("mono","Tint PNG")}<p>Up to 8 MB. Transparent margins are trimmed for centred motifs.</p>
   </div>
   ${range("s-panelAlpha","Panel strength",0,20)}${range("s-coverAlpha","Cover strength",0,15)}
   ${row("fine","tune","Colour, scale & position")}
 </section>
 <section data-page="fine">
   ${color("tint","Pattern colour")}${range("s-size","Scale",10,160)}${range("s-x","Horizontal",0,100)}${range("s-y","Vertical",0,100)}
   <div class="mini"><button id="centerPng">Centre</button><button id="linkPattern">Match cover to panel</button></div>
   <hr><div class="mini">Cover strength <button data-a="5">5%</button><button data-a="8">8%</button><button data-a="10">10%</button></div>
 </section>`;
}
function pages(){
 return `
 <section data-page="play">${direct()}<hr>
   <div class="timer">${icon("moon")}Sleep timer<small class="sleepTime"></small></div>
   ${segments("timer",[["off","Off"],["15","15 min"],["30","30 min"],["60","1 hr"],["song","End"]])}
   <hr>${field("n-above","Keep player on top")}
   <button class="jump" data-action="browse">${icon("yt")}Open YouTube<small id="signed"></small>${icon("rightward")}</button>
   <div class="skip"><button data-action="rewind">←　Back 10 s</button><button data-action="forward">Forward 10 s　→</button></div>
 </section>
 ${lyrics()}${appearance()}${patternPicker()}
 <section data-page="window">
   <b>Player size</b>${choices("n-scale",["100","125","150"].map(n=>[n,n+"%"]))}
   <b>Widget position</b>${choices("n-pin",[["desktop","Desktop"],["top","Always on top"]])}
   ${check("orbit","Yörünge when minimised")}
   <button class="jump" id="mini">${icon("small")}Apply & open Yörünge ${icon("rightward")}</button><hr>
   ${row("closing","close","Close button",'<span id="closePref"></span>')}
   <button class="jump" data-action="quit">${icon("exit")}Quit Tunestill</button>
 </section>
 <section data-page="closing">
   <p>When you press × or Alt + F4</p>
   ${choices("n-close",[["ask","Ask every time"],["tray","Keep playing in the tray"],["quit","Quit Tunestill"]],"vertical")}
   <p>You can always quit from the tray icon.</p>
 </section>
 <section data-page="keys">
  ${field("n-media","Windows media controls")}
  <p>Use your keyboard’s media keys and the Windows playback controls.</p><hr>
  ${[["Play or pause","Space"],["Previous / Next","P","N"],["Skip 10 seconds","←","→"],["Volume","↓","↑"],["Mute / Repeat / Like","M","R","L"],["Lyrics & design","V"],["Open deck","D"],["Search","Ctrl","F"]].map(([name,...keys])=>'<div class="keyLine">'+name+'<span>'+keys.map(k=>'<kbd>'+k+'</kbd>').join("")+'</span></div>').join("")}
 </section>`;
}
export function markup(){
 return `
  <div id="jacket">${picture()}${btn('id="cancel" class="detailOnly"',"Cancel changes","close")}</div>
  <section class="pocket">
    <div class="cap"><b>Now playing</b>${btn('data-dismiss',"Back to player","check")}</div>
    ${direct()}<hr>
    ${row("play","moon","Sleep timer",'<span class="sleepTime"></span>')}
    ${row("lyrics","lyrics","Lyrics")}${row("look","palette","Appearance")}
    ${row("window","window","Window")}${row("keys","keys","Keyboard")}<hr>
    ${row("play","tune","Player options")}
  </section>
  <section class="detail">
    <nav>${Object.entries(sections).map(([k,[name,ic,label]])=>'<button data-go="'+k+'" title="'+name+'">'+icon(ic)+label+'</button>').join("")}</nav>
    <div class="heading">${btn('id="upOne"',"Back","back")}<b></b>
      <button id="compare" title="Hold to compare with saved design" aria-label="Compare">${icon("layers")}</button>
      <button id="save" title="Apply and return to player">${icon("check")}Apply</button>
    </div>
    <div class="pages">${pages()}</div><p id="warn" role="alert"></p>
  </section>
  <section class="ask" role="alertdialog" aria-labelledby="question">
    <div class="cap"><b id="question">Close Tunestill?</b>${btn('data-dismiss',"Cancel","close")}</div>
    <button data-confirm="tray">${icon("tray")}<span>Keep playing in the tray<small>Hide the window and keep playback running.</small></span>${icon("rightward")}</button>
    <button data-confirm="quit">${icon("exit")}<span>Quit Tunestill<small>Stop playback and close the app.</small></span>${icon("rightward")}</button>
    <hr><footer><label><input type="checkbox" id="remember">Don’t ask again</label><button id="stay" data-dismiss>Cancel</button></footer>
  </section>
  <output id="panelNote" role="status"></output>`;
}
