// lists the rooms, the ravine and a few places of a forest: node spots.mjs <seed>
globalThis.FOREST=process.argv[3]!=="castle";const {castleOnly}=await import("./src/game/rng.js");const L=castleOnly(+process.argv[2]||1);const c=4.5;
const f=v=>+v.toFixed(1);console.log("start",L.playerStart,"exit",L.exit);
for(const r of L.regions)console.log(r.id,r.name||"",r.pit?"PIT":"",r.theme,"mid",f((r.x+r.w/2)*c),f(r.floor??0),f((r.z+r.h/2)*c),"size",r.w,r.h,"ceil",r.ceil);
console.log("acid",(L.bloodPits||[]).concat(L.acidPits||[]).map(b=>[b.x0,b.z0,b.x1,b.z1,b.y].map(f).join(",")).join(" | "));
console.log("canopy",L.catwalks.filter(k=>k.canopy).map(k=>[k.x0,k.z0,k.x1,k.z1,k.y0].map(f).join(",")).join(" | "));console.log("walk",L.catwalks.filter(k=>!k.canopy).slice(0,6).map(k=>[k.x0,k.z0,k.x1,k.z1,k.y0,k.y1].map(f).join(",")).join(" | "));
console.log("lantern",L.torches.filter(t=>t.lantern).slice(0,4).map(t=>[t.x,t.y,t.z].map(f).join(",")).join(" | "),"torches",L.torches.length,"brazier",L.torches.filter(t=>t.brazier).slice(0,3).map(t=>[t.x,t.y,t.z].map(f).join(",")).join(" | "));
console.log("cover",L.obstacles.slice(0,8).map(o=>o.kind+":"+[o.x0,o.z0,o.maxY].map(f)).join(" | "));const n={};for(const e of L.enemySpawns)n[e.type]=(n[e.type]||0)+1;console.log(n);
