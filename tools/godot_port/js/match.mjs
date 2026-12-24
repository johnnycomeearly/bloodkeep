// The browser game's deathmatch with scripted hands on player 1: node match.mjs <out> <seed from 40000>. Level = 1 + (seed/100)%5, strength of the bots = seed%3, seed%100 >= 50: weak arms and legs.
import {GameWorld} from './src/game/world.js';import fs from 'fs';
let mr=0;Math.random=()=>(mr=(mr+.37)%1);
const DP=+process.env.DP||4,FROM=+process.env.FROM||0;const out=[];const f=v=>v===null||v===undefined||Number.isNaN(v)?'-':typeof v==='boolean'?(v?'1':'0'):typeof v==='string'?v:(s=>/^-0\.0+$/.test(s)?s.slice(1):s)(v.toFixed(DP));const o=(...a)=>out.push(a.map(f).join(' '));
const n=+process.argv[3]-40000,lvl=1+Math.floor(n/100)%5,weak=n%100>=50;const w=new GameWorld(n+1);w.setDeathmatch(true,[0],{botCount:3,botDifficulty:['easy','mild','extra_angry'][n%3]});w.loadLevel(lvl,false);
for(const s of w.dmWaypoints)if(s===w.dmWaypoints[0]||w.dmWaypoints.indexOf(s)%25===0)o('spot',w.dmWaypoints.length,s.x,s.y,s.z);for(const e of w.enemies)o('gh',e.x,e.y,e.z,e.yaw,e.cool);for(const c of w.props.list)o('c',c.kind,c.x,c.z);
const names=new Set('weapon:fire enemy:sever enemy:die enemy:gib enemy:attack enemy:alert player:hurt player:die blood:splat blood:wallsplat gib:impact pellet:wall enemy:splat weapon:dry weapon:pump player:land player:wingFlap sword:swing sword:hit harpoon:fire harpoon:draw harpoon:hook harpoon:wall harpoon:ready harpoon:throw crate:smash prop:grab player:hitconfirm gib:remove player:sever player:eliminated player:respawn world:slowmo dm:gameover game:won stalactite:crack player:ignite acid:sizzle enemy:whiff'.split(' '));
const em=w.bus.emit.bind(w.bus);let I=0;w.bus.emit=(k,d)=>{if(names.has(k)&&I>=FROM)o('ev',k,k.startsWith('blood')?d.size||0:0);em(k,d)};
const P=w.player,A=w.allPlayers;
for(let i=0;i<(+process.env.TO||60*70);i++){I=i;const K=i%240,b=Math.floor(i/240)%5;
 if(K===0){const q=A[1+Math.floor(i/240)%3];if(q.alive&&P.alive){const D=[7,8,2.4,9,11][b],a=i*.7;const g=w.physics.moveCircle(q.x,q.z,Math.cos(a)*D,Math.sin(a)*D,.42,q.y,.95,false);P.x=g.x;P.z=g.z;P.y=w.level.floorAtForY(g.x,g.z,q.y+.5,.95);P.vx=P.vy=P.vz=0}if(i%480===0)P.shells=8;if(weak&&i%960===0)for(const q of A)for(const l of Object.values(q.limbs))l.hp=Math.min(l.hp,6)}
 let a=null,bd=60;for(const q of A)if(q!==P&&q.alive){const d=Math.hypot(q.x-P.x,q.z-P.z);if(d<bd){bd=d;a=q}}
 let ly=.02,lp=0;if(a){const h=[1.2,1.75,.45,1.2][Math.floor(i/80)%4],want=Math.atan2(-(a.x-P.x),-(a.z-P.z)),wp=Math.atan2(a.y+h-P.eyeY,bd);ly=Math.atan2(Math.sin(want-P.yaw),Math.cos(want-P.yaw))*.3;lp=(wp-P.pitch)*.3}
 const inp={moveX:i%180>150?-1:0,moveZ:bd>5?1:0,lookYaw:ly,lookPitch:lp,fire:(b===0||b===3)&&K%30<4,sword:b===2&&K%36===0,harpoon:(b===1||b===4)&&K%60>=10&&K%60<40,disengage:b===4&&K===155,slowMo:false,fly:b===3&&K<150,execute:false,edges:{}};
 w.update(1/60,inp);
 if(i>=FROM&&(i%6===0||FROM)){if(FROM)o('rng',i,w.rng.s>>>0);for(const q of A)o('p',i,q.id,q.x,q.y,q.z,q.yaw,q.pitch,q.health,q.shells,q.alive,q.respawnT,q.kills,q.deaths,q.limbs.armL.hp,q.limbs.armR.hp,q.limbs.legL.hp,q.limbs.legR.hp,q.crawlBlend,q.wingEnergy,q.wingFlying,q.spawnProtectT,q.limbsSevered,q.limpRoll||0,q.slowMoScale,q.slowMoBubble);
  const h=w.harpoon;o('h',h.phase,h.phase!=='idle'&&h.phase!=='aiming'?h.x:0,h.carry?h.carry.part+h.carry.type:'-',h.cooldown,!!h.aimedUnaware,P.dmSlowMoCharge,w.sword.t,w.dmTimer,w._calcAimFriction());o('w',w.particles.count,w.gibs.bodies.length,w.hitstop,w.props.list.length,w.explored.reduce((a,b)=>a+(b?1:0),0),w.getDeathmatchStandings().map(s=>s.id).join(''));
  w.enemies.forEach(e=>{if(e.homeLevel===lvl)o('e',e.state,e.x,e.y,e.z,e.yaw,e.parts.torso.hp,e.alert,e.stateT,!!e.hasTurn)});const g=w.gibs.bodies.at(-1);if(g)o('g',g.x,g.y,g.z,g.rx)}}
fs.writeFileSync(process.argv[2],out.join('\n')+'\n');
