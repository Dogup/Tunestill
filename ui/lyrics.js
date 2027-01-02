import {tidyTitle,chapterAt} from "./format.js";
const text=s=>String(s??"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
// Credits sometimes move from the YouTube title into the catalogue's artist field.
function credits(title){
  const m=title.match(/^(.+?)\s*[\[(](?:feat(?:uring)?|ft)\.?\s+([^()[\]]+)[\])]\s*$/iu);
  return m?{name:m[1].trim(),guest:m[2].trim()}:{name:title,guest:""};
}
function sameRecording(row,query){
  const a=credits(query.title),b=credits(row.trackName);
  if(text(a.name)!==text(b.name))return false;
  const artist=text(query.author),listed=text(row.artistName);
  if(!a.guest)return !b.guest&&listed===artist;
  if(b.guest&&text(a.guest)!==text(b.guest))return false;
  return listed===artist||[", "," feat. "," & "].some(sep=>listed===text(query.author+sep+a.guest));
}
export function match(rows,query){
  if(!Array.isArray(rows)||rows.length>150)return [];
  return rows.filter(r=>r && !r.instrumental && (r.syncedLyrics||r.plainLyrics) &&
    typeof r.trackName==="string" && typeof r.artistName==="string" && r.trackName.length<=512 && r.artistName.length<=512 &&
    (r.syncedLyrics==null||typeof r.syncedLyrics==="string") && (r.plainLyrics==null||typeof r.plainLyrics==="string") &&
    sameRecording(r,query) &&
    Number.isFinite(r.duration) && Math.abs(r.duration-query.duration)<=3)
    .sort((a,b)=>Number(!!b.syncedLyrics)-Number(!!a.syncedLyrics)||Math.abs(a.duration-query.duration)-Math.abs(b.duration-query.duration));
}
export function parseLrc(source){
  const out=[];
  let remaining=4000;
  const stamp=m=>60*Number(m[1])+Number(m[2]);
  for(const line of String(source||"").slice(0,120000).split(/\r?\n/)){
    if(out.length>=1200)break;
    if(line.length>2048)continue;
    const lyric=line.replace(/\[[^\]]*\]/g,"").trim();
    const tokens=[...lyric.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)].map(m=>({at:stamp(m),word:m[3]}));
    for(const m of line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)){
      if(out.length>=1200)break;
      if(stamp(m)>86400)continue;
      const words=tokens.length<=Math.min(60,remaining)&&lyric.length<=1024?tokens:[];
      remaining-=words.length;
      out.push({at:stamp(m),line:lyric.replace(/<[^>]+>/g,"").slice(0,320),tokens:words});
    }
  }
  return out.sort((a,b)=>a.at-b.at);
}
export function queryFor(t,marks){
  if(t?.public!==true||!t.d||t.live||t.ad||t.error||!t.title||!t.author)return null;
  const i=chapterAt(marks,t.t), start=marks[i]?.t??0;
  const duration=(marks[i+1]?.t??t.d)-start;
  if(duration<25||duration>1200)return null;
  const name=marks[i]?.title??t.title;
  if(i>=0&&!/\s[-–—|]\s/.test(name))return null;
  const w=tidyTitle(name,t.author);
  if(!w.author||!w.title)return null;
  return {author:w.author,title:w.title+(w.remark?" ("+w.remark+")":""),duration,start};
}
export function createLyrics({seconds,seek,send,notify}){
  const box=document.getElementById("verses"),list=box.querySelector("section"),back=box.querySelector("button");
  let memory=null;
  let limit=Infinity,demo=0,key="",cycle=0,rows=[],active=-2,manual=false,request,delay,wake,watch,opt,t,base=0,variants=[],pick=0,plain=false;
  const status=document.getElementById("sourceStatus");
  let feedbackUntil=0;
  function feedback(){
    feedbackUntil=performance.now()+6500;
    announce(box.title);
  }
  function announce(s){
    if(!s||performance.now()>feedbackUntil||!feedbackUntil||demo)return;
    if(!s.startsWith("LRCLIB ·"))notify?.(s);
    else notify?.("");
    if(!s.startsWith("Looking")&&!s.startsWith("Waiting"))feedbackUntil=0;
  }
  const info=s=>{
    if(document.getElementById("studio")?.hidden!==false||opt?.lyrics||demo)status.textContent=s;
    box.title=s;announce(s);
  };
  function clear(){
    demo=0;cycle++;clearTimeout(delay);clearTimeout(wake);clearTimeout(watch);request?.abort();request=null;
    variants=[];pick=0;rows=[];list.replaceChildren();active=-2;manual=false;back.hidden=true;plain=false;
    box.hidden=true;document.getElementById("alternative").hidden=true;
  }
  function display(r){
    rows=parseLrc(r.syncedLyrics);plain=!rows.length;
    if(plain)rows=String(r.plainLyrics||"").slice(0,64000).split("\n").filter(Boolean).slice(0,900).map(line=>({line,tokens:[]}));
    if(!rows.length){info("No lyrics for this version");return}
    box.classList.toggle("plain",plain);
    box.hidden=false;active=-2;manual=false;back.hidden=true;
    info("LRCLIB · "+(plain?"Reading only":"Synced")+" · "+(pick+1)+"/"+variants.length);
    list.replaceChildren(...rows.map((r,i)=>{
      const b=document.createElement("button");b.dataset.row=i;b.dir="auto";
      if(r.tokens.length)for(const part of r.tokens){const s=document.createElement("span");s.textContent=part.word;b.append(s)}
      else b.textContent=r.line;
      b.disabled=!!demo||plain||!r.line;
      b.onclick=()=>{manual=false;back.hidden=true;seek(Math.min(limit-.1,Math.max(base,r.at+base+offset())));sync(true)};
      return b;
    }));
    list.scrollTop=0;sync(true);
  }
  const offset=()=>Number(opt.offsets?.[key]||0)/10;
  function center(instant){
    const el=list.children[Math.max(0,active)];
    if(!el||manual||plain)return;
    list.classList.toggle("long",el.offsetHeight>42);
    const top=el.offsetTop+el.offsetHeight/2-list.clientHeight/2;
    list.scrollTo({top,behavior:instant||opt.motion==="off"||matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
  }
  function sync(instant=false){
    clearTimeout(wake);
    if(!rows.length||plain||document.hidden||!t||box.hidden)return;
    const now=demo?(performance.now()-demo)/1000:seconds()-base-offset();
    let lo=0,hi=rows.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].at<=now)lo=mid+1;else hi=mid}
    const i=lo-1;
    if(i!==active||instant){
      const old=active;active=i;
      const show=rows[i]?.line;
      const interval=(rows[i+1]?.at??now+2)-(rows[i]?.at??now);
      list.style.setProperty("--step",Math.max(0,Math.min(550,interval*395/(t.speed||1)))+"ms");
      box.classList.toggle("break",!show);
      const change=new Set();
      for(const mid of [old,i])for(let j=Math.max(0,mid-2);j<=Math.min(rows.length-1,mid+2);j++)change.add(j);
      for(const j of change){
        const b=list.children[j];b.dataset.distance=Math.min(3,Math.abs(j-i));
        b.classList.toggle("current",j===i);
        b.classList.toggle("after",j===i+1);
      }
      center(instant||Math.abs(i-old)>1);
    }
    let until=rows[i+1]?.at??Infinity;
    if(i>=0)rows[i].tokens.forEach(({at},k)=>{
      list.children[i].children[k].classList.toggle("read",at<=now&&now<(rows[i].tokens[k+1]?.at??Infinity));
      if(at>now)until=Math.min(until,at);
    });
    if(t.playing&&!t.stuck&&Number.isFinite(until))wake=setTimeout(sync,Math.max(16,(until-now)*1000/(t.speed||1)+4));
  }
  async function lookup(q,n){
    const ctrl=new AbortController();request=ctrl;watch=setTimeout(()=>ctrl.abort(),4000);
    try{
      const params=new URLSearchParams({track_name:credits(q.title).name,artist_name:q.author});
      const res=await fetch("https://lrclib.net/api/search?"+params,{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",signal:ctrl.signal});
      if(!res.ok)throw Error();
      let raw="";
      if(res.body){
        const reader=res.body.getReader(),decode=new TextDecoder();let size=0;
        for(;;){
          const part=await reader.read();if(part.done)break;
          size+=part.value.byteLength;
          if(size>2400000){ctrl.abort();throw Error()}
          raw+=decode.decode(part.value,{stream:true});
        }
        raw+=decode.decode();
      }else raw=await res.text();
      if(cycle!==n)return;
      variants=match(JSON.parse(raw),q).slice(0,6);
      memory={signature:box.dataset.sig,variants,id:t.id};
      if(!variants.length){info("No matching lyrics · try YouTube CC");return}
      document.getElementById("alternative").hidden=variants.length<2;
      display(variants[0]);
    }catch{if(n===cycle)info("Lyrics unavailable · try again later")}
    finally{if(n===cycle)clearTimeout(watch)}
  }
  function update(track,marks,options,force=false){
    opt=options;t=track;
    const id=t?.id,idx=chapterAt(marks,seconds());
    const next=id?id+"@"+(marks[idx]?.t??0):"";
    if(!opt.online||!opt.lyrics||!t?.public||memory?.id!==id||t?.ad||t?.error)memory=null;
    const hidden=document.documentElement;
    const blocked=hidden.hasAttribute("data-folded")||!!hidden.dataset.deck||
      (hidden.dataset.mode==="widget"&&hidden.dataset.lyricView!=="orbit")||
      !id||t.ad||t.error||document.hidden||document.documentElement.dataset.mode==="browse"||!opt.lyrics;
    if(blocked){if(key||rows.length)clear();key="";info(opt.lyrics?"Waiting for playback":"Lyrics off");return}
    const q=queryFor({...t,t:seconds()},marks);
    const signature=JSON.stringify([next,opt.online,opt.hidden?.includes(next),q?.title,q?.author,Math.round(q?.duration||0)]);
    if(!force&&box.dataset.sig===signature&&key===next){sync();return}
    clear();key=next;box.dataset.sig=signature;base=q?.start||0;limit=q?base+q.duration:Infinity;
    if(!opt.online)return info("Enable automatic lookup in Lyrics");
    if(opt.hidden?.includes(key))return info("Hidden for this recording");
    if(!q)return info(t.public!==true?"Public status unknown · try YouTube CC":"No song details for this section · try YouTube CC");
    if(!force&&memory?.signature===signature){
      variants=memory.variants;
      if(!variants.length)return info("No matching lyrics · try YouTube CC");
      document.getElementById("alternative").hidden=variants.length<2;
      return display(variants[0]);
    }
    info("Looking up lyrics…");const n=cycle;delay=setTimeout(()=>lookup(q,n),500);
  }
  function free(){if(document.documentElement.dataset.lyricView==="page"&&!plain&&rows.length){manual=true;back.hidden=false}}
  for(const type of ["wheel","touchstart","pointerdown","keydown"])list.addEventListener(type,e=>{if(type==="wheel")e.stopPropagation();if(type!=="pointerdown"||e.target===list)free()});
  back.onclick=()=>{manual=false;back.hidden=true;center(false)};
  document.getElementById("alternative").onclick=()=>{if(variants.length)display(variants[pick=(pick+1)%variants.length])};
  function sample(){
    clear();key="";demo=performance.now();base=0;opt=opt||{};
    t={playing:true,speed:1};
    display({syncedLyrics:"[00:00]Son vapur geçerken\\n[00:02]Bir ışık daha yanar\\n[00:04]Suyun üstünde".replaceAll("\\n","\n")});
    info("Sample · timing preview");
  }
  return {sample,update,sync,center,feedback,get key(){return key}};
}
