// Writes the layout of level <index> for seeds 1..<n>, to compare with "fight.exe <file> layout <index> <n>".
import {Level} from './src/game/rng.js';import fs from 'fs';
const [,,file,ix,n]=process.argv,out=[];const f=v=>v===null||v===undefined||Number.isNaN(v)?'-':typeof v==='string'?v:typeof v==='boolean'?(v?'1':'0'):(s=>/^-0\.0+$/.test(s)?s.slice(1):s)(v.toFixed(3));const o=(...a)=>out.push(a.map(f).join(' '));
for(let s=1;s<=+n;s++){const L=new Level(+ix,(Math.imul(s,2654435761)+ +ix*40503)>>>0||1);o('seed',s);L.ensureRoofGrid();
 for(const r of L.regions)o('r',r.id,r.x,r.z,r.w,r.h,r.floor??0,r.ceil,r.theme,r.name??'');
 for(const c of L.catwalks)o('c',c.x0,c.z0,c.x1,c.z1,c.y0,c.y1,c.slope,c.stairs,c.thickness,c.railings,c.pillars,c.canopy,c.theme);
 for(const b of L.obstacles)o('o',b.kind,b.x0,b.z0,b.x1,b.z1,b.minY,b.maxY,b.theme);
 for(const t of L.torches)o('t',t.x,t.y,t.z,t.nx,t.nz,...t.color,t.intensity,t.baseY??0,!!t.brazier,!!t.lantern,!!t.glow);
 for(const p of L.props)o('p',p.kind,p.x,p.y,p.z,p.rot??0,p.w,p.d);for(const b of L.boneSpots)o('b',b.x,b.z);
 for(const e of L.enemySpawns)o('e',e.type,e.x,e.y,e.z,e.yaw,!!e.perch);for(const b of L.bloodPits)o('k',b.x0,b.z0,b.x1,b.z1,b.y,!!b.acid);
 o('s',L.playerStart.x,L.playerStart.y,L.playerStart.z,L.exit.x,L.exit.z,L.pickupSpawns[0].x,L.pickupSpawns[0].z);
 for(let i=0;i<L.grid.length;i++)if(L.grid[i]===0||!Number.isNaN(L._roofTop[i]))o('g',i,L.grid[i],L.floorY[i],L._roofTop[i],L.theme[i],L.pit[i])}
fs.writeFileSync(file,out.join('\n')+'\n');
