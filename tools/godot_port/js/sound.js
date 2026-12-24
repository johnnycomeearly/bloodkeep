// Plays a list of moments (window list, see snd/gen.mjs) through the browser game's own sound code and saves the result: PAGE=s.js node serve.mjs "list=events&music=0"
import {GameWorld} from "./src/game/world.js";import {SoundEngine} from "./src/audio/SoundEngine.js";import {SFX_URLS} from "./src/audio/sfxAssets.js";import {VOICE_URLS} from "./src/audio/voiceAssets.js";import LISTS from "./lists.json";
const log=(m)=>fetch("/log",{method:"POST",body:String(m)}),q=new URLSearchParams(location.search);const quit=()=>fetch("/quit",{method:"POST"});addEventListener("unhandledrejection",e=>log("REJ "+(e.reason?.stack||e.reason)).then(quit));addEventListener("error",e=>log("ERR "+e.message).then(quit));
let r=1;const seed=n=>{r=n>>>0};Math.random=()=>{r=(r+0x6D2B79F5)>>>0;let t=r;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296};
(async()=>{
 const name=q.get("list"),L=LISTS[name].trim().split("\n").map(l=>l.trim().split(" ")),end=+L[L.length-1][0],sr=44100,ctx=new OfflineAudioContext(2,Math.ceil(end*sr),sr);Object.defineProperty(ctx,"state",{get:()=>"running"});window.AudioContext=function(){return ctx};
 seed(1);const w=new GameWorld(1);w.start?.();w.loadLevel(+(q.get("level")||1),false);w.state="playing";const p=w.player;const foes=w.enemies;w.enemies=[];
 const real=window.setTimeout.bind(window);let timers=[],tid=1;const st=(f,ms=0)=>{timers.push([ctx.currentTime+ms/1000,f,++tid]);return tid};
 w.bus.handlers.clear();const A=new SoundEngine(w);A.setAudioVolume(1,false);A.setMuted(false,false);A.setMusicVolume(+(q.get("music")||0),false);A._init();const need=Object.keys(SFX_URLS).length+Object.keys(VOICE_URLS).length;while(A.samples.size<need||!A.music.fightBufs)await new Promise(r=>real(r,50));
 window.setTimeout=st;window.clearTimeout=id=>{timers=timers.filter(t=>t[2]!==id)};A.drip=1e9;if(q.get("quiet"))w.level.torches.length=0;p.yaw=0;
 const V={x:p.x+3,y:p.y+1.1,z:p.z-3};let id=100;const foe=(type)=>({id:id++,type,x:p.x+3,y:p.y,z:p.z-3,leapY:0,alive:true,alert:false,parts:{head:{severed:false}},headGone:false,def:{type}});
 const E={};const one=t=>E[t]||=foe(t);let mode="playing";
 const run=(n,a)=>{const b=w.bus;const pv={...V,playerIndex:0};
  if(n==="mark");else if(n==="mode")mode=a[0];else if(n==="foe"){const f=foe(a[0]);f.x=p.x+ +a[1];f.z=p.z;f.alert=a[2]==="1";E[a[3]||a[0]]=f;w.enemies.push(f)}else if(n==="alertness"){E[a[0]].alert=a[1]==="1"}else if(n==="gone")w.enemies=[];else if(n==="slow"){w.slowMoStrength=+a[0];w.timeScale=1-.72*a[0]}else if(n==="health")p.health=+a[0];else if(n==="fly")p.wingFlying=a[0]==="1";else if(n==="burn")p.burnT=+a[0];
  else if(n==="orb"){w.projectiles.list.push({id:id++,kind:"fireorb",x:p.x+ +a[0],y:p.y+1.5,z:p.z+ +a[1],vx:+a[2],vy:0,vz:+a[3]})}
  else if(n==="player:hurt")b.emit(n,{dmg:+a[0],kind:a[1],playerIndex:0,x:p.x,y:p.y,z:p.z});else if(n==="player:land")b.emit(n,{speed:+a[0],heavyFlightLand:a[1]==="1",fromFlight:a[2]==="1",intensity:+a[3],playerIndex:0});
  else if(n==="player:acidEnter")b.emit(n,{x:p.x,y:p.y,z:p.z,speed:+a[0]});else if(n==="player:wingFlap")b.emit(n,{speedMult:+a[0],playerIndex:0});else if(n==="blood:footprint")b.emit(n,{x:p.x,y:p.y,z:p.z,alpha:+a[0],playerIndex:0});
  else if(n==="gib:impact"||n==="armor:impact")b.emit(n,{...V,power:+a[0]});else if(n.startsWith("projectile:"))b.emit(n,{...V,id:id++,kind:a[0],vx:0,vy:0,vz:0});
  else if(n==="exec:start")b.emit(n,{kind:a[0],playerIndex:0,enemy:one("ghoul")});else if(n==="exec:hit")b.emit(n,{...pv,kind:a[0],idx:+a[1],last:a[1]==="1"});
  else if(n==="enemy:attack")b.emit(n,{enemy:one(a[0]),kind:a[1]});else if(n==="enemy:die")b.emit(n,{enemy:one(a[0]),cause:a[1],x:V.x,z:V.z});
  else if(n==="enemy:splat"||n==="enemy:gib"||n==="pellet:flesh"){const e=one(a[0]);b.emit(n,{x:e.x,y:e.y+(n==="pellet:flesh"?1.2:1.1),z:e.z,enemy:e})}
  else if(n.startsWith("enemy:")&&a[0])b.emit(n,one(a[0]));else if(n==="shockwave:spawn")b.emit(n,{x:V.x,y:p.y,z:V.z});else if(n==="pickup:take")b.emit(n,{kind:"key",...pv});else if(/^(harpoon:(hook|wall|reel|fling)|enemy|stal|crate|prop|sword:(hit|block)|acid|pellet)/.test(n))b.emit(n,pv);else b.emit(n,{playerIndex:0})};
 const dt=1/(+(q.get("hz")||30));let i=0,k=0;const marks=[];const n=Math.floor(end/dt);
 const step=()=>{const now=ctx.currentTime;const due=timers.filter(t=>t[0]<=now);timers=timers.filter(t=>t[0]>now);for(const t of due)t[1]();while(i<L.length&&+L[i][0]<=now+1e-6){seed(1000+i);if(L[i][1]!=="end")run(L[i][1],L[i].slice(2));i++}
  for(const o of w.projectiles.list){o.x+=o.vx*dt;o.z+=o.vz*dt}w.projectiles.list=w.projectiles.list.filter(o=>Math.hypot(o.x-p.x,o.z-p.z)<30);A.update(dt,mode);if(A.music.ctx&&k%Math.round(1/dt)===0)marks.push([now.toFixed(1),A.music.state,A.music.intensity.toFixed(3),"bed",A.music.bedLevel.toFixed(2),"drums",A.music.drumMix.toFixed(2),A.music.fightKind||"calm","bpm",A.music.bpm.toFixed(1),"voices",A.activeVoices].join(" "));k++};
 step();for(let j=1;j<n;j++)ctx.suspend(j*dt).then(()=>{try{step()}catch(e){log("ERR "+e.stack)}ctx.resume()});
 const t0=performance.now(),out=await ctx.startRendering();const l=out.getChannelData(0),rr=out.getChannelData(1),d=new Float32Array(l.length*2);for(let i=0;i<l.length;i++){d[i*2]=l[i];d[i*2+1]=rr[i]}
 await fetch("/save?n=js_"+(q.get("out")||name)+".f32",{method:"POST",body:d});await log("done "+((performance.now()-t0)/1000).toFixed(1)+" s\n"+(q.get("say")?marks.join("\n"):""));quit()})();
