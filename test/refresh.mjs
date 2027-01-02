// Exercise real native state transitions with an offline probe.
import { start, pause } from "./app.mjs";
import {resolve} from "node:path";
import assert from "node:assert/strict";

const [, , exe, profile]=process.argv;
assert(exe && profile);
const a=start(resolve(exe),resolve(profile),{TUNESTILL_ARGS:'--host-resolver-rules="MAP * ~NOTFOUND"'});
const report=(t,extra={})=>a.say("state "+JSON.stringify({type:"state",id:"aaaaaaaaaaa",t,playing:true,d:3000,...extra}));
try {
  assert(await a.until(n=>n.mode==="player",10000));
  // A refresh needs a real WebView. Without one, Toggle correctly opens a
  // new song instead of pausing a navigation already in progress.
  a.say("open https://www.youtube.com/watch?v=aaaaaaaaaaa");
  assert(await a.until(n=>n.page && n.waking,8000));
  // Nothing answers here, and the app hears of that 600 ms later. It has to come before the rest,
  // because "refresh" below only says that a page is loading and opens none.
  await pause(1500);
  report(30);
  assert(await a.until(n=>n.track?.playing,2500));
  a.say({cmd:"seek",t:1700});
  report(1700,{stuck:true});
  a.say("refresh");
  report(0,{playing:false});
  assert(await a.until(n=>n.waking && n.track?.t===1700,2000));
  a.say({cmd:"seek",t:1050});
  a.say({cmd:"toggle"});
  a.say({cmd:"toggle"});
  report(1700.3);
  assert(await a.until(n=>n.track?.stuck && n.track.t===1050,2000));
  report(1050.15);
  assert(await a.until(n=>n.track?.playing && !n.waking && !n.track.stuck,2000));
  a.say({cmd:"seek",t:1780});
  await pause(510);
  report(140,{stuck:true});
  assert(await a.until(n=>n.track?.stuck && n.track.t===1780,1000));
  report(0,{ad:true});
  report(1050.3);
  assert(await a.until(n=>n.track?.stuck && n.track.t===1780,2000));
  report(1780.15);
  assert(await a.until(n=>n.track?.playing && !n.track.stuck,2000));
  a.say({cmd:"toggle"});
  report(1780.3,{playing:false});
  a.say({cmd:"seek",t:680});
  a.say("refresh");
  await pause(1450);
  assert.equal(a.now.track.t,680);
  assert(!a.now.track.playing && !a.now.waking && !a.now.page);
  console.log("PASS refresh, newer target, pause and paused seek");
} finally { assert(await a.end()); }
