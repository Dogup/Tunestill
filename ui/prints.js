// Small, static vector plates. Draw only on first use and let CSS tint the mask.
// The wide scenes wrap at their edges, like a print around a record sleeve.
const series=(count,draw)=>Array.from({length:count},(_,i)=>draw(i)).join("");
const path=(d,width=1,alpha=1)=>'<path d="'+d+'" stroke-width="'+width+'" opacity="'+alpha+'"/>';
const solid=(d,alpha=1)=>'<path fill="black" stroke="none" opacity="'+alpha+'" d="'+d+'"/>';
const dot=(x,y,r,alpha=1)=>'<circle fill="black" stroke="none" cx="'+x+'" cy="'+y+'" r="'+r+'" opacity="'+alpha+'"/>';
const ring=(x,y,r,w=1)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" stroke-width="'+w+'"/>';
const group=(transform,body)=>'<g transform="'+transform+'">'+body+'</g>';
const repeat=(xs,ys,body)=>xs.map(x=>ys.map(y=>group('translate('+x+' '+y+')',body)).join("")).join("");
const plates={
  Ferry:[320,126,()=>dot(246,53,29,.7)+
    solid("M0 54 Q52 27 123 64T249 65Q305 42 320 54V84H0Z",.35)+
    solid("M0 67L28 58 62 69 82 66 143 84H0ZM205 84Q267 80 295 63L320 67V84Z",.6)+
    path("M0 84H320M24 30q7 -1 10 5 1-6 9-8M50 23q4-2 7 2 2-4 7-4M180 39q5-1 9 3 2-5 9-5",1.7)+
    solid("M169 89h47l-6 6h-34zM177 87v-9h26l5 9ZM181 77v-5h13v5zM185 71v-6h2v6z")+
    series(28,i=>path("M"+Math.round(235+Math.cos(i*31)*(9+i/2))+" "+(88+i*1.24)+"h"+(6+i%13),1.3,.7))+
    path("M4 93h23m6 0h12m39 7h25m13 13h19m-96-9h9m-34 10h39m105-16h18m-7 4h21m93 11h14",1.5)],
  Grooves:[310,154,()=>repeat([0,310],[0],series(13,i=>ring(0,77,23+i*4.1,i%4===0?2:1))+ring(0,77,16)+dot(0,77,4))+
    series(9,i=>path("M77 "+(53+6*i)+"C114 "+(10+6*i)+" 178 "+(140-7*i)+" 233 "+(57+6*i),1.3))],
  Drift:[212,94,()=>repeat([0],[-94,0,94],series(16,i=>path("M0 "+(8+5*i)+"C55 "+(8+5*i)+" 58 "+(-47+8*i)+" 106 "+(7+5*i)+"S155 "+(8+5*i)+" 212 "+(8+5*i),i%5===0?1.65:1)))],
  Nocturne:[168,94,()=>path("M11 39 44 27 54 48 83 36 126 58 147 43M54 48 61 79 95 82 126 58M83 36 105 9",.9,.65)+
    [[11,39],[44,27],[54,48],[83,36],[126,58],[147,43],[61,79],[95,82],[105,9]].map(([x,y],i)=>dot(x,y,i%3?2:3)).join("")+
    series(22,i=>dot(i*47%162+3,i*33%88+3,i%3?.75:1.2))+
    solid("M21 57Q23 69 31 69Q23 70 21 80Q20 70 11 69Q20 68 21 57ZM132 6Q133 14 141 15Q133 16 132 24Q131 16 123 15Q131 14 132 6Z")],
  Ginkgo:[110,94,()=>{
    const leaf=solid("M0 0Q-31-9-19-30Q-19-25-10-33L-4-30L0-12L2-32Q8-29 14-35Q32-16 0 0Z",.35)+
      path("M0 12Q5 4 0 0Q-31-9-19-30Q-19-25-10-33L-4-30L0-12L2-32Q8-29 14-35Q32-16 0 0Z M0 0Q-13-15-10-33M0 0Q11-13 10-32M0 0Q16-9 17-26M0 0Q-16-11-16-28",1.1);
    return repeat([-110,0,110],[-94,0,94],group("translate(21 37) rotate(-30)",leaf)+group("translate(83 17) rotate(51)",leaf)+group("translate(49 76) rotate(145)",leaf)+group("translate(93 54) rotate(-122) scale(.72)",leaf));
  }],
  Deco:[68,64,()=>repeat([-34,34,102],[0,64],series(5,i=>path("M0 62Q-8 "+(39-i*3)+" -34 30Q0 "+(22-i*6)+" 34 30Q8 "+(39-i*3)+" 0 62",1.2))+
    path("M0 62V15M0 62L-15 18M0 62L15 18",1.1))+repeat([0,68],[-32,32],solid("M0 62L-7 32L0 25L7 32Z",.68))],
  Echo:[204,66,()=>series(51,i=>{
    const h=Math.round(2+Math.abs(Math.cos(i*.39)*Math.sin(i*.73))*(14+11*Math.sin(i*.16)));
    return path("M"+(i*4+2)+" "+(33-h)+"v"+(2*h),2.5,.55+.45*Math.abs(Math.sin(i)));
  })],
  Terraces:[158,114,()=>repeat([-158,0,158],[-114,0,114],
    series(9,i=>group("translate(73 60) scale("+(1.14-i*.12)+")",path("M-58-20C-54-42-20-30 1-41S68-46 57-21S85 26 46 28S18 66-12 43S-81 35-58-20Z",1.4))))],
  Tape:[128,98,()=>{
    const cassette=path("M-20-14H20Q24-14 24-10V11Q24 14 20 14H-20Q-24 14-24 11V-11Q-24-14-20-14ZM-13 14L-10 8H10L13 14M-13-4H13M-13 4H13",1.6)+
      ring(-13,0,4,1.6)+ring(13,0,4,1.6)+solid("M-6-2H6V2H-6Z");
    return group("translate(32 23) rotate(-16)",cassette)+group("translate(96 72) rotate(16)",cassette)+path("M74 19h5l3 6 4-18 6 26 5-20 3 6h12M16 75q8-15 16 0t16 0",1.7);
  }],
  Bloom:[92,92,()=>repeat([0,92],[0,92],flower())+group("translate(46 46) rotate(22.5)",flower())],
  Fold:[80,64,()=>solid("M0 0L40 16L0 32ZM80 32L40 48L80 64Z",.63)+solid("M40 16L80 0V32ZM40 48L0 32V64Z",.28)+path("M0 0L80 32L0 64M80 0L0 32L80 64M40 0V64")],
  Aurora:[280,128,()=>series(27,i=>path("M0 "+(18+i*3.5)+"C70 "+(18+i*3.5)+" 67 "+(155-i*5)+" 140 "+(55-i*1.6)+"S190 "+(18+i*3.5)+" 280 "+(18+i*3.5),1.35,.5+.5*Math.sin(i*.12)))]
};
function flower(){
  return series(12,i=>group("rotate("+30*i+")",path("M0 3Q-11 22 0 35Q11 22 0 3Z",1.1)+solid("M0 10L-2 23 0 29 2 23Z",.65)))+dot(0,0,4);
}
export const prints=Object.keys(plates);
const cache=new Map();
export function plate(name){
  if(!Object.hasOwn(plates,name))return null;
  if(!cache.has(name)){
    const [w,h,draw]=plates[name];
    const image='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" fill="none" stroke="black" stroke-linecap="round" stroke-linejoin="round">'+draw()+'</svg>';
    cache.set(name,[w,'url("data:image/svg+xml,'+encodeURIComponent(image)+'")']);
  }
  return cache.get(name);
}
