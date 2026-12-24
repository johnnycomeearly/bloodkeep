// Writes the joined world of seeds <from>..<to>, to compare with "fight.exe <file> layout <from> <to>".
import {buildWorld} from './src/game/rng.js';import fs from 'fs';
const [,,file,a0,a1]=process.argv,out=[];const f=v=>v===null||v===undefined||Number.isNaN(v)?'-':typeof v==='string'?v:typeof v==='boolean'?(v?'1':'0'):(s=>/^-0\.0+$/.test(s)?s.slice(1):s)(v.toFixed(4));const o=(...a)=>out.push(a.map(f).join(' '));
for(let s=+a0;s<=+a1;s++){const L=buildWorld(s);o('seed',s,L.seed,L.size);const id=r=>r.id.replace(/^L\d:/,'');
 for(const r of L.regions)o('r',r.level,id(r),r.x,r.z,r.w,r.h,r.floor??0,r.ceil,r.theme,r.name??'');
 for(const c of L.catwalks)o('c',c.x0,c.z0,c.x1,c.z1,c.y0,c.y1,c.slope,c.stairs,c.thickness,c.railings,c.pillars,c.canopy,c.theme);
 for(const b of L.obstacles)o('o',b.kind,b.x0,b.z0,b.x1,b.z1,b.minY,b.maxY,b.theme);
 for(const t of L.torches)o('t',t.x,t.y,t.z,t.nx,t.nz,...t.color,t.intensity,t.baseY??0,!!t.brazier,!!t.lantern,!!t.glow);
 for(const p of L.props)o('p',p.kind,p.x,p.y,p.z,p.rot??0,p.w,p.d);for(const b of L.boneSpots)o('b',b.x,b.z);
 for(const e of L.enemySpawns)o('e',e.level,e.type,e.x,e.y,e.z,e.yaw,!!e.perch);for(const b of L.bloodPits)o('k',b.x0,b.z0,b.x1,b.z1,b.y,!!b.acid);
 for(let n=1;n<=5;n++){const u=L.subs[n],g=L.gates[n-1],k=L.pickupSpawns.find(k=>k.kind==='key'&&k.level===n);o('s',n,u.start.x,u.start.y,u.start.z,u.exit.x,u.exit.y,u.exit.z,k?.x??0,k?k.y??L.floorAt(k.x,k.z):0,k?.z??0,g.x,g.y,g.z,g.unlocked);if(u.throne)o('y',u.throne.x,u.throne.y,u.throne.z)}
 for(const c of L.towers.length?L.cageBoxes():[])o('i',c.minX,c.maxX,c.minZ,c.maxZ,c.minY,c.maxY,!!c.roof);for(const t of L.towers)for(const w of t.windows)o('w',w.a,w.y0,w.y1);for(const t of L.towers)for(const d of t.doors)o('d',d.t,d.half,d.y0,d.y1,d.dEnd);
 for(const t of L.temples)o('q',t.x0,t.z0,t.x1,t.z1,t.walkY,t.peakY,!!t.hasKey,L.templeSurfaceAt(t,t.cx+1,t.cz+.7),L.floorAtForY(t.cx+2,t.cz-1,99,.9));
 {const hx=L.subs[5].offset.dx*4.5,hz=L.subs[5].offset.dz*4.5;for(const t of L.hellStalactites())o('v',t.x,t.z,t.top,t.len,t.r,!!t.drops);for(let i=0;i<900;i++){const x=hx+45+(i*37.31)%275,z=hz+12+(i*91.77)%325;o('l',x,z,L.floorAt(x,z),L.ceilAt(x,z),L.lavaAt(x,z),L.lavaSurfaceAt(x,z),L.isPitAt(x,z))}}const h=L._exitHouse;if(h)o('h',h.rx0,h.rx1,h.rN,h.rS,h.eave,h.ridge,L.roofAt(h.xM+2,h.zN+9));
 const N=L.size*4.5;for(let i=0;i<4000;i++){const x=(i*37.31)%N,z=(i*91.77)%N,y=(i*7.3)%70;o('z',L.floorAt(x,z),L.floorAtForY(x,z,y),L.ceilAtForY(x,z,y),L.isSolidAt(x,z),L.inTowerArea(x,z),L.enemyForbiddenAt(x,z));for(const h of [99,y,3,L.floorAt(x,z)])o('f',L.footSurface(x,z,h===99?L.floorAtForY(x,z,99):L.floorAtForY(x,z,h)))}
 for(let i=0;i<L.grid.length;i++)if(L.grid[i]===0||!Number.isNaN(L._roofTop[i]))o('g',i,L.grid[i],L.floorY[i],L._roofTop[i],L.theme[i],L.pit[i])}
fs.writeFileSync(file,out.join('\n')+'\n');
