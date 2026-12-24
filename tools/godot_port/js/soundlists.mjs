// Writes the lists of moments that the Godot version and the browser game both play (snd/*.txt, and lists.json for sound.js)
import fs from 'fs';fs.mkdirSync('../../snd',{recursive:true});const all={};const w=(n,...l)=>{all[n]=l.join('\n')+'\n';fs.writeFileSync('../../snd/'+n+'.txt',all[n])};
const o=[];const ev=(n,...a)=>o.push([n,...a].join(" "));
for(const n of ["weapon:fire","weapon:pump","weapon:pump","weapon:dry","harpoon:fire","world:slowmo","harpoon:ready","player:step","player:step","player:step","player:pitfall","player:ignite","player:scream","player:die","sword:swing","ammo:gain","game:won","pickup:take"])ev(n);
for(const n of ["harpoon:hook","harpoon:wall","harpoon:reel","harpoon:fling","enemy:sever","enemy:armorBreak","stalactite:crack","stalactite:shatter","crate:smash","prop:throw","prop:grab","sword:hit","sword:block","acid:sizzle","pellet:wall","shockwave:spawn"])ev(n);
for(const n of ["pellet:flesh","enemy:splat","enemy:gib","enemy:whiff","enemy:crash","enemy:charge","enemy:cast","enemy:blink","enemy:howl","enemy:spit","enemy:pound","enemy:screech","enemy:wingFlap","enemy:lunge"])ev(n,"ghoul");
ev("player:hurt","5","claw");ev("player:hurt","20","claw");ev("player:hurt","4","fire");ev("player:land","5","0","0","0.3");ev("player:land","9","0","1","0.6");ev("player:land","14","1","1","1");ev("player:acidEnter","8");ev("player:wingFlap","1");ev("player:wingFlap","1.4");ev("blood:footprint",".8");ev("gib:impact","5");ev("armor:impact","5");
ev("projectile:spawn","fireorb");ev("projectile:spawn","bolt");ev("projectile:impact","bolt");
for(const k of ["curbstomp","stab","decap","point_blank","spine_rip"]){ev("exec:start",k);ev("exec:hit",k,"0");ev("exec:hit",k,"1")}
for(const e of ["ghoul","knight","fiend","juggernaut","gargoyle","stalker","warlock","wolf","owl","sasquatch","archer","angel","cherub","husk","brute","crawler","satan"]){ev("enemy:alert",e);ev("enemy:roar",e);ev("enemy:pain",e);ev("enemy:die",e,"shot");for(const k of ["claw","bite","slam","shoot"])ev("enemy:attack",e,k)}
// every sound 2.5 seconds apart, in four parts that can run at the same time
const q=Math.ceil(o.length/4);for(let k=0;k<4;k++){const p=o.slice(k*q,k*q+q);w("ev"+(k+1),...p.map((l,i)=>1+i*2.5+" "+l),1+p.length*2.5+" end")}

// things that go on for a while: fires, heartbeat, slow motion and all moods of the music
const cut=(a,b,s=2)=>{const o=[];for(let t=a;t<b;t+=s)o.push(`${t} mark`);return o};
const mix=(end,...l)=>[...l,...cut(0,end)].sort((a,b)=>parseFloat(a)-parseFloat(b)).concat(end+' end');
w('fires',...mix(28,'4.1 health 20','10.1 health 100','11 slow 0.9','12.1 weapon:fire','12.6 enemy:attack ghoul claw','14 slow 0','16 burn 1','20 burn 0','22 orb -14 -3 14 2','24 orb 3 -12 0 8'));
w('hunt1',...mix(50,'6 foe ghoul 22 1 a','16 foe fiend 6 1 b','18 foe fiend 5 1 c','22 weapon:fire','24.1 player:hurt 20 claw','30 gone'));
w('hunt2',...mix(50,'9.7 foe ghoul 22 1 a','19 foe ghoul 9 1 b','20 foe ghoul 8 1 c','22 weapon:fire','30 gone','36 foe ghoul 9 1 b','40 slow 0.9','44 slow 0'));
w('hunt3',...mix(50,'4.3 foe ghoul 22 1 a','12 foe fiend 5 1 b','12 foe fiend 5 1 c','12 foe juggernaut 5 1 d','20 enemy:splat ghoul','30 mode paused','36 mode playing','40 gone'));
w('ends',...mix(48,'0 mode title','12 mode playing','13 pickup:take','20 fly 1','24 fly 0','26 mode dead','36 mode won'));
w('calm',...mix(40,'10 foe fiend 5 1 b','11 foe fiend 5 1 c','20 weapon:fire','24 enemy:splat ghoul'));
fs.writeFileSync('lists.json',JSON.stringify(all));
