// Extension popup only. Playback always belongs to the explicitly selected tab.
(() => {
  const tabId=Number(new URL(location.href).searchParams.get("tab"));
  const settings={mode:"player",place:"up",orbit:true,layers:false,fade:true,
    theme:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"};
  const $=selector=>document.querySelector(selector);
  let source,track,connecting=false;
  const apply=m=>window.tunestill.apply(m);
  function message(text){
    if(text){
      if(track)apply({track:{id:"",playing:false,t:0,d:0,next:[]}});
      track=null;
      document.title="Tunestill";
    }
    const box=$("#connect");
    box.hidden=!text;
    box.querySelector("p").textContent=text||"";
    $("#card").inert=!!text;
  }
  function disconnected(){
    source=null;
    message("Open the video on YouTube and click Tunestill there to reconnect.");
  }
  async function connect(){
    if(connecting||source)return;
    if(!Number.isSafeInteger(tabId)||tabId<1){
      message("Play a video on youtube.com, then click the Tunestill extension on that tab.");
      return;
    }
    connecting=true;
    try{
      const tab=await chrome.tabs.get(tabId);
      const url=new URL(tab.url);
      if(url.origin!=="https://www.youtube.com"||url.pathname!=="/watch")throw Error();
      const [{documentId}]=await chrome.scripting.executeScript({
        target:{tabId},files:["source.js"],world:"ISOLATED"
      });
      if(!documentId)throw Error();
      const port=chrome.tabs.connect(tabId,{name:"tunestill",documentId});
      source=port;
      port.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        if(source===port)disconnected();
      });
      port.onMessage.addListener(m=>{
        if(source!==port)return;
        if(m.empty){message("Select a video on the connected YouTube tab.");return}
        if(m.note){apply({note:m.note});return}
        if(!m.track||!/^[-\w]{11}$/.test(m.track.id))return;
        track=m.track;
        message("");
        apply({track});
        if(track.ad)$("#author").textContent="Ad on YouTube";
        document.title=(track.title||"YouTube")+" · Tunestill";
        $("#toggle").title=track.error?"Show video on YouTube":track.playing?"Pause":"Play";
      });
    }catch{disconnected()}
    finally{connecting=false}
  }
  function mode(widget){
    settings.mode=widget?"widget":"player";
    apply({settings});
    const width=widget?398:420,height=widget?176:490;
    window.resizeTo(width+Math.max(0,outerWidth-innerWidth),height+Math.max(0,outerHeight-innerHeight));
  }
  async function focusSource(){
    try{
      const tab=await chrome.tabs.get(tabId);
      if(new URL(tab.url).origin!=="https://www.youtube.com")return;
      await chrome.tabs.update(tabId,{active:true});
      await chrome.windows.update(tab.windowId,{focused:true});
    }catch{disconnected()}
  }
  function ready(){
    // A browser tab exposes no reliable public/unlisted flag. Never offer a
    // third-party metadata lookup in this edition.
    const panel=$("#studio");
    panel.querySelector(".heading b").textContent="Design";
    panel.querySelector("nav button").hidden=true;
    panel.querySelectorAll("nav button")[1].click();
    for(const id of ["color","accent","shade","darken","blur"])$("#s-"+id)?.closest("label")?.setAttribute("hidden","");
    $("#design").title="Design (V)";
    $('[data-cmd="hide"]').title="Close remote · keep playing";
    $('[data-cmd="menu"]').title="Switch light / dark";
    $("#connect button").onclick=()=>window.close();
    document.addEventListener("keydown",e=>{
      if(e.target.closest?.("input,select,textarea"))return;
      if(["d","l"].includes(e.key.toLowerCase())||e.ctrlKey&&e.key.toLowerCase()==="f"){
        e.stopImmediatePropagation();e.preventDefault();
        if(e.key.toLowerCase()==="d")focusSource();
      }
    },true);
    chrome.runtime.onMessage.addListener((m,sender)=>{
      if(sender.id===chrome.runtime.id&&m.attach===tabId&&!source)connect();
    });
    apply({settings});
    connect();
  }
  window.ipc={postMessage(data){
    const m=JSON.parse(data);
    switch(m.cmd){
      case "ready":return ready();
      case "hide":return window.close();
      case "player":case "widget":return mode(m.cmd==="widget");
      case "browse":return focusSource();
      case "menu":settings.theme=settings.theme==="dark"?"light":"dark";return apply({settings});
      case "fade":settings.fade=!settings.fade;return apply({settings});
      case "find":case "link":return apply({note:"Choose a video in the connected YouTube tab"});
      case "toggle":if(track?.error)return focusSource();break;
      case "seek":case "skip":case "prev":case "next":case "volume":case "mute":case "repeat":case "captions":break;
      default:return;
    }
    if(source&&track){
      try{source.postMessage({...m,id:track.id})}catch{disconnected()}
    }
  }};
})();
