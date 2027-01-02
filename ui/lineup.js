// The editable order is scoped to this listening session, never the YouTube playlist.
export function editOrder(items, action, from, to, random=Math.random) {
  const out=items.map(x=>({...x}));
  if(action==="shuffle"){
    const free=out.map((s,i)=>s.pin?-1:i).filter(i=>i>=0);
    for(let k=free.length-1;k>0;k--){
      const a=free[k],b=free[Math.floor(random()*(k+1))];
      [out[a],out[b]]=[out[b],out[a]];
    }
  }else if(out[from]){
    if(action==="pin")out[from].pin=!out[from].pin;
    if(action==="remove")out.splice(from,1);
    if(action==="move"&&out[to])out.splice(to,0,...out.splice(from,1));
  }
  return out;
}
export function createLineup(send,redraw){
  let id="",raw=[],items=[],undo=[],edited=false,drag=-1;
  function publish(){
    send({cmd:"lineup",id,next:edited?items:[],edited});
  }
  function hear(t){
    if(!t||t.ad)return;
    if(t.id!==id){
      // The cover changes optimistically before the player confirms the jump.
      if(edited && (!t.playing||t.stuck||t.error))return;
      if(edited&&items[0]?.id===t.id){items.shift();edited=!!items.length}
      else edited=false;
      id=t.id;undo=[];raw=[];
      if(edited)publish();
    }
    if(t.next?.length&&t.next!==items)raw=t.next;
    if(!edited)items=raw;
    else t.next=items;
  }
  function edit(act,i,to){
    if(act==="undo"){
      if(!undo.length)return;
      ({items,edited}=undo.pop());
    }else{
      undo=undo.slice(-11);undo.push({items,edited});
      items=act==="reset"?raw:editOrder(items,act,i,to);
      edited=act!=="reset";
    }
    publish();redraw(items);
  }
  function decorate(head,box,song){
    const add=(host,label,tip,fn)=>{
      let b=document.createElement("button");b.type="button";b.className="qe";b.title=tip;b.setAttribute("aria-label",tip);b.textContent=label;b.onclick=e=>{e.stopPropagation();fn()};host.append(b);return b;
    };
    if(!box){
      if(undo.length)add(head,"↶","Undo",()=>edit("undo"));
      if(edited)add(head,"Reset","Use original order",()=>edit("reset"));
      if(items.length>1)add(head,"Shuffle","Shuffle unpinned songs",()=>edit("shuffle"));
      return;
    }
    const i=items.indexOf(song);if(i<0)return;
    const grip=add(box,"⠿","Play next · drag or use Alt + ↑ / ↓",()=>edit("move",i,0));
    grip.onkeydown=e=>{if(e.altKey&&["ArrowUp","ArrowDown"].includes(e.key)){e.preventDefault();e.stopPropagation();edit("move",i,i+(e.key==="ArrowUp"?-1:1))}};
    grip.onpointerdown=e=>{drag=i;grip.setPointerCapture(e.pointerId)};
    grip.onpointercancel=()=>drag=-1;
    grip.onpointerup=e=>{
      const r=document.elementFromPoint(e.clientX,e.clientY)?.closest(".record");
      const dest=items.indexOf(r?.querySelector(".sleeve")?.song);
      if(drag===i&&dest>=0&&dest!==i){e.preventDefault();edit("move",i,dest)}
      drag=-1;
    };
    add(box,song.pin?"★":"☆",song.pin?"Unpin":"Pin when shuffling",()=>edit("pin",i));
    add(box,"×","Remove from this queue",()=>edit("remove",i));
  }
  return {decorate,hear};
}
