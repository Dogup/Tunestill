// Only the tab the listener explicitly picks can become a source.
chrome.action.onClicked.addListener(async tab=>{
  let ok=false;
  try {
    const u=new URL(tab.url);
    ok=u.origin==="https://www.youtube.com" && u.pathname==="/watch" &&
       /^[\w-]{11}$/.test(u.searchParams.get("v")||"");
  }catch{}
  const url=chrome.runtime.getURL("index.html"+(ok?"?tab="+tab.id:""));
  const open=await chrome.runtime.getContexts({documentUrls:[url]});
  if(open[0]?.windowId>=0){
    await chrome.windows.update(open[0].windowId,{focused:true});
    await chrome.runtime.sendMessage({attach:ok?tab.id:0}).catch(()=>{});
    return;
  }
  await chrome.windows.create({type:"popup",url,width:428,height:545});
});
