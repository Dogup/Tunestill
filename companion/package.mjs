// Build a source-only, unpacked extension. The Windows app keeps its own UI.
import {readFile,copyFile,writeFile,mkdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
const here=fileURLToPath(new URL(".",import.meta.url));
const project=resolve(here,"..");
if(!process.argv[2])throw Error("Choose a new output folder");
const out=resolve(process.argv[2]);
await mkdir(out,{recursive:false});
for(const file of ["manifest.json","start.js","remote.js","source.js","remote.css"])await copyFile(join(here,file),join(out,file));
for(const file of ["app.js","format.js","frame.js","studio.js","panel.js","panel-view.js","panel.css","prints.js","studio.css","style.css","deck.js","patterns.js","lyrics.js","lineup.js"])
  await copyFile(join(project,"ui",file),join(out,file));
await copyFile(join(project,"assets","tunestill.png"),join(out,"tunestill.png"));
await copyFile(join(project,"LICENSE"),join(out,"LICENSE.txt"));
const html=await readFile(join(project,"ui/index.html"),"utf8");
const app='<script type="module" src="app.js"></script>';
if(!html.includes(app))throw Error("Unknown UI entry point");
await writeFile(join(out,"index.html"),html
  .replace("connect-src https://lrclib.net","connect-src 'none'")
  .replace("img-src https://i.ytimg.com","img-src 'self' https://i.ytimg.com")
  .replace("</head>",'<link rel="stylesheet" href="remote.css"></head>')
  .replace(app,'<section id="connect" role="status"><img src="tunestill.png" alt=""><b>Tunestill</b><p>Connecting to YouTube…</p><button>Close</button></section>\n<script src="remote.js"></script>\n'+app));
