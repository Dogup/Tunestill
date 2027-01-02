import {plate,prints} from "./prints.js";
const designs={
  Linen:[9,9,"M2 0V9M0 3H9M4 0V9"],
  Dots:[11,11,"M5 4a1 1 0 1 0 .1 0"],
  Tide:[28,11,"M0 5Q7 -1 14 5T28 5"],
  Lines:[10,10,"M0 10L10 0M-1 1L1 -1M9 11L11 9"],
  Honeycomb:[24,14,"M0 7H4L8 0H16L20 7H24M4 7L8 14H16L20 7"],
  Rings:[38,38,"M19 5a14 14 0 1 1-.01 0M19 10a9 9 0 1 1-.01 0"]
};
export const patterns=["None",...prints,...Object.keys(designs),"PNG"];
export function bounds(data,w,h) {
  let l=w,r=-1,t=h,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(data[(y*w+x)*4+3]<9)continue;
    l=Math.min(x,l);r=Math.max(x,r);t=Math.min(y,t);b=Math.max(y,b);
  }
  return r<0?null:[l,t,r-l+1,b-t+1];
}
export async function readPng(file){
  if(!file||file.size>8388608)throw Error("Choose a PNG under 8 MB");
  const a=new Uint8Array(await file.arrayBuffer()),v=new DataView(a.buffer);
  if(a.length<33||v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||v.getUint32(12)!==0x49484452)throw Error("Not a PNG");
  const w=v.getUint32(16),h=v.getUint32(20);
  if(!w||!h||w>4096||h>4096||w*h>8000000)throw Error("Limit: 4096 px per side, 8 MP");
  for(let i=8;i+12<=a.length;i+=v.getUint32(i)+12)if(v.getUint32(i+4)===0x6163544c)throw Error("Choose a still PNG");
  const image=await createImageBitmap(new Blob([a],{type:"image/png"}));
  const ratio=Math.min(1,512/Math.max(w,h));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
  const ctx=canvas.getContext("2d");
  ctx.drawImage(image,0,0,canvas.width,canvas.height);image.close();
  const rect=bounds(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
  if(!rect)throw Error("This PNG has no visible pixels");
  const crop=document.createElement("canvas");crop.width=rect[2];crop.height=rect[3];
  crop.getContext("2d").drawImage(canvas,...rect,0,0,crop.width,crop.height);
  return {tile:canvas.toDataURL(),single:crop.toDataURL(),width:canvas.width};
}
export function paintPattern(o,part,el){
  const design=o[part],opacity=Number(o[part+"Alpha"])/100;
  const layer=el.style;
  layer.opacity=opacity;
  let image="",size="",repeat="repeat";
  const print=plate(design);
  if(print){
    image=print[1]; size=print[0]*o.size/100+"px";
  }else if(Object.hasOwn(designs,design)){
    const [w,h,path]=designs[design];
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><path d="'+path+'" stroke="black" stroke-width="1" fill="none"/></svg>';
    image="url(\"data:image/svg+xml,"+encodeURIComponent(svg)+"\")";
    size=w*o.size/100+"px";
  }else if(design==="PNG"&&o.png){
    const tiled=o.fit==="tile",src=tiled?o.png.tile:o.png.single;
    if(!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(src))return;
    image='url("'+src+'")';
    repeat=tiled?"repeat":"no-repeat";
    size=tiled?Math.max(12,Math.min(o.png.width,128)*o.size/100)+"px":o.fit==="fill"?"cover":"contain";
  }
  const prop=design==="PNG"&&!o.mono?"background":"mask";
  layer.background="";layer.mask="";layer.transform="";layer.inset="0";
  if(image){
    layer[prop]=image+" "+o.x+"% "+o.y+"% / "+size+" "+repeat;
    if(prop==="mask")layer.backgroundColor=o.tint;
    if(design==="PNG"&&o.fit==="single"){
      layer[prop+"Position"]="center";
      layer.transform="translate("+(o.x-50)+"%,"+(o.y-50)+"%) scale("+(o.size/100)+")";
    }
  }
}
