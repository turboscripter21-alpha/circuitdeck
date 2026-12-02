import { chromium } from 'playwright'; import fs from 'fs';
const BASE=process.env.BASE; const O=(process.env.OUT||'/tmp/detailed-shots')+'/'; fs.mkdirSync(O,{recursive:true});
const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const out={};
async function run(name,url,setup,detect){
  const c=await b.newContext({viewport:{width:1280,height:800}}); c.setDefaultTimeout(120000); const p=await c.newPage(); const errs=[];
  p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
  await p.goto(BASE+url); await p.waitForFunction(()=>!document.documentElement.classList.contains('is-loading'),null,{timeout:120000}); await p.waitForTimeout(1500);
  if(setup) { await p.evaluate(setup); await p.waitForTimeout(1500); }
  const info=await p.evaluate(detect);
  await p.locator('#stage').screenshot({path:O+name+'.png'});
  out[name]={...info,errs}; console.log(name,JSON.stringify(out[name])); await c.close();
}
const sbDet=()=>{let found=false; window.__sb.stage.content.traverse(o=>{if(o.name==='esp32-kit-inner')found=true}); return {flag:window.__sb.useDetailedBoards(),board:window.__sb.circuit.board,kitEsp32:found, host:location.hostname};};
const cvDet=()=>{let found=false; window.__cv.stage.content.traverse(o=>{if(o.name==='esp32-kit-inner')found=true}); return {flag:window.__cv.useDetailedBoards(),kitEsp32:found};};
for (const [q,l] of [['?detailedboards=0','off'],['','default']]) {
  await run('sandbox-esp32-'+l,'/sandbox/'+q+'#t=traffic-light',null,sbDet);
  await run('sandbox-pi5-'+l,'/sandbox/'+q+'#t=blink-pi',null,sbDet);
  await run('canvas-esp32-'+l,'/canvas/'+q,null,cvDet);
  await run('canvas-pi5-'+l,'/canvas/'+q,()=>{const f=window.__cv; f.addBoard('pi5');},cvDet);
}
fs.writeFileSync(O+'report.json',JSON.stringify(out,null,1)); await b.close();
