// Detailed ESP32-S3-DevKitC-1: every S3 pin name / physical pin resolves, aliases work, CAM only on the cam variant.  BASE=http://127.0.0.1:8080 node tests/s3-pins.mjs
import { chromium } from 'playwright';
const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage(); await p.goto((process.env.BASE||'http://127.0.0.1:8080')+'/s3-board-demo.html'); await p.waitForFunction(()=>window.__ready);
const r=await p.evaluate(async()=>{const {S3_LEFT,S3_RIGHT,boardPins}=await import('/src/core/boards.js'); const {buildEsp32S3DevKitC1}=await import('/src/three/esp32s3-devkitc1.js');
 const d=buildEsp32S3DevKitC1(), c=buildEsp32S3DevKitC1({cam:true}); const names=[...new Set([...S3_LEFT,...S3_RIGHT])];
 const missing=names.filter(n=>!d.pinPoint(n)); const phys=[];for(let i=1;i<=44;i++) if(!d.physPoint(i)) phys.push(i);
 const aliases=['TX','RX','G','IO4','EN'].filter(n=>!d.pinPoint(n)); const bp=boardPins('esp32s3').filter(x=>!d.physPoint(x.phys));
 return {names:names.length,missing,physMissing:phys,aliasMissing:aliases,boardPinsMissing:bp.length,cam:!!c.pinPoint('CAM'),camOnPlain:!!d.pinPoint('CAM'),max:window.__compare.maxDistCm};});
console.log(JSON.stringify(r)); await b.close();
