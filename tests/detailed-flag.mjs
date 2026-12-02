import fs from 'fs';
const src=fs.readFileSync('src/three/detailed-boards.js','utf8');
const m=src.match(/export const FLAG_QUERY[^\n]*\nexport const FLAG_STORAGE[^\n]*\n[\s\S]*?export function useDetailedBoards\(\) \{[\s\S]*?\n\}\n/);
const code=m[0].replace(/export /g,'');
function run(host,search,ls={}){const store={...ls};
 globalThis.location={hostname:host,search};
 globalThis.localStorage={getItem:k=>k in store?store[k]:null,setItem:(k,v)=>store[k]=String(v),removeItem:k=>delete store[k]};
 const f=new Function(code+';return useDetailedBoards;')();return [f(),store];}
const t=[];const ok=(n,c)=>{t.push(c);console.log(c?'PASS':'FAIL',n)};
for(const h of ['circuitsim-app.vercel.app','circuitdeck.vercel.app','localhost','127.0.0.1'])ok('default on '+h,run(h,'')[0]===true);
ok('?0 off hosted',run('circuitsim-app.vercel.app','?detailedboards=0')[0]===false);
ok('?0 remembered',run('circuitsim-app.vercel.app','',{'circuitsim:detailedboards':'0'})[0]===false);
ok('?1 overrides stored off',run('x.app','?detailedboards=1',{'circuitsim:detailedboards':'0'})[0]===true);
ok('?off',run('x.app','?detailedboards=off')[0]===false);
console.log(t.every(Boolean)?'ALL PASS':'FAILED');process.exit(t.every(Boolean)?0:1);
