// Runs in the isolated extension world of the one selected YouTube tab.
// Never opens another stream, reloads the page, reads cookies or handles credentials.
(()=>{
  if(location.origin!=="https://www.youtube.com" || globalThis.tunestillBound)return;
  globalThis.tunestillBound=true;
  const id=()=>location.pathname==="/watch"?new URL(location.href).searchParams.get("v"):"";
  const player=()=>document.querySelector("#movie_player");
  const video=()=>player()?.querySelector("video");
  const ad=()=>player()?.classList.contains("ad-showing");
  const label=s=>document.querySelector(s)?.textContent.trim().slice(0,200)||"";
  const text=(s,n)=>String(s||"").trim().slice(0,n);
  chrome.runtime.onConnect.addListener(port=>{
    if(port.name!=="tunestill" || port.sender?.id!==chrome.runtime.id)return;
    const controller=new AbortController();
    let tick=0,last=0,meta,at=0;
    function report(){
      clearTimeout(tick);
      const v=video(),key=id();
      if(!v||!key||!/^[-\w]{11}$/.test(key))return port.postMessage({empty:true});
      const now=Date.now(),advert=ad();
      if(key!==meta?.id)at=0;
      if(!meta||key!==meta.id||now-last>4500){
        last=now;
        meta={id:key,title:label("ytd-watch-metadata h1")||text(document.title.replace(/ - YouTube$/,""),200),
          author:label("ytd-watch-metadata #owner #channel-name"),next:[]};
      }
      const error=!!(v.error||v.paused&&v.currentTime===0&&label(".ytp-error-content-wrap-reason"));
      if(!advert&&!error&&Number.isFinite(v.currentTime))at=v.currentTime;
      port.postMessage({track:{...meta,t:at,d:Number.isFinite(v.duration)?v.duration:0,live:v.duration===Infinity,
        muted:v.muted,volume:Math.round(v.volume*100),playing:!v.paused&&!v.ended,ad:advert,
        speed:v.playbackRate,repeat:v.loop,public:false,stuck:v.seeking||v.readyState<3,
        error,reason:error?"Check this video on YouTube":""}});
    }
    function update(){clearTimeout(tick);tick=setTimeout(report,45)}
    for(const name of ["playing","pause","ended","seeking","seeked","waiting","ratechange","volumechange","durationchange","loadedmetadata","error","yt-navigate-finish"]){
      document.addEventListener(name,update,{capture:true,signal:controller.signal});
    }
    const periodic=setInterval(()=>{if(!video()?.paused||id()!==meta?.id)report()},3000);
    port.onDisconnect.addListener(()=>{controller.abort();clearTimeout(tick);clearInterval(periodic)});
    port.onMessage.addListener(async m=>{
      const v=video(),p=player();
      if(!v||!m.id||m.id!==id()||m.id!==meta?.id)return report();
      if(ad()&&!["mute","volume","toggle"].includes(m.cmd))return;
      const seek=t=>{if(Number.isFinite(t)&&Number.isFinite(v.duration))v.currentTime=Math.max(0,Math.min(t,v.duration))};
      try{
        switch(m.cmd){
          case "toggle":if(v.paused)await v.play();else v.pause();break;
          case "seek":seek(m.t);break;
          case "skip":seek(v.currentTime+m.by);break;
          case "volume":if(Number.isFinite(m.v)){v.volume=Math.max(0,Math.min(1,m.v/100));v.muted=!v.volume}break;
          case "mute":v.muted=!v.muted;break;
          case "repeat":v.loop=!v.loop;break;
          case "prev":if(v.currentTime>5||!p.querySelector(".ytp-prev-button[href]"))seek(0);else p.querySelector(".ytp-prev-button").click();break;
          case "next":p.querySelector(".ytp-next-button")?.click();break;
          case "captions":p.querySelector('.ytp-subtitles-button[aria-pressed="false"]:not([disabled]):not([aria-disabled="true"])')?.click();break;
        }
      }catch{port.postMessage({note:"Press play on YouTube first"})}
      update();
    });
    report();
  });
})();
