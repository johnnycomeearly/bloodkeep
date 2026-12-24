// lists the rooms and a few places of one level of a joined world: node spots.mjs <seed> [1 to 5]
import {buildWorld} from "./src/game/rng.js";
const n=+process.argv[3]||1,W=buildWorld(+process.argv[2]||1),S=W.subs[n],c=4.5,f=v=>+(+v).toFixed(1),key=W.pickupSpawns?.find(p=>p.level===n),at=(x,z)=>W.regionAt(x,z)?.level===n,j=(l,g)=>l.map(k=>g(k).map(f).join(",")).join(" | ");
console.log("start",S.start,"exit",S.exit,"key",key&&[key.x,key.y,key.z].map(f),"throne",S.throne);
for(const r of W.regions)if(r.level===n)console.log(r.id,r.name||"",r.pit?"PIT":"",r.theme,"mid",f((r.x+r.w/2)*c),f(r.floor??0),f((r.z+r.h/2)*c),"size",r.w,r.h,"ceil",r.ceil);
console.log("pools",j((W.bloodPits||[]).filter(b=>at((b.x0+b.x1)/2,(b.z0+b.z1)/2)),b=>[b.x0,b.z0,b.x1,b.z1,b.y]));
const cw=W.catwalks.filter(k=>at((k.x0+k.x1)/2,(k.z0+k.z1)/2));console.log("canopy",j(cw.filter(k=>k.canopy),k=>[k.x0,k.z0,k.x1,k.z1,k.y0]));console.log("walk",j(cw.filter(k=>!k.canopy).slice(0,6),k=>[k.x0,k.z0,k.x1,k.z1,k.y0,k.y1]));
const t=W.torches.filter(t=>at(t.x,t.z));console.log("lantern",j(t.filter(t=>t.lantern).slice(0,4),t=>[t.x,t.y,t.z]),"torches",t.length,"brazier",j(t.filter(t=>t.brazier).slice(0,3),t=>[t.x,t.y,t.z]));
const k={};for(const e of W.enemySpawns)if(e.level===n)k[e.type]=(k[e.type]||0)+1;console.log(k);
