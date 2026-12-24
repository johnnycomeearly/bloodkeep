# Makes the full-precision versions (fightf.mjs, csf2) of the fight comparison, for fine.sh
import os,shutil
s=open('js/jsw/fight.mjs').read()
s=s.replace("toFixed(4)","toFixed(+process.env.DP||4)").replace("if(i%6===0){o('lv'","const FA=+process.env.FROM||1e9;if(i>=FA)o('rng',i,w.rng.s);if(i%6===0||i>=FA){o('lv'").replace("<40)o('e'","<(i>=FA?1e9:40))o('e'")
s=s.replace("fs.writeFileSync","if(process.env.FROM){const at=out.findIndex(x=>x.startsWith('rng '));out.splice(0,at)}fs.writeFileSync").replace("for(let i=0;i<60*60;i++){","for(let i=0;i<(+process.env.TO||3600);i++){",1)
open('js/jsw/fightf.mjs','w').write(s)
os.makedirs('csf2',exist_ok=True);shutil.copy('csf/fight.csproj','csf2/')
c=open('csf/Program.cs').read()
c=c.replace('ToString("F4")','ToString(Environment.GetEnvironmentVariable("DP") is{}dp?"F"+dp:"F4")').replace('if(i%6==0){O("lv"','int FA=int.Parse(Environment.GetEnvironmentVariable("FROM")??"999999");if(i==FA)sb.Clear();if(i>=FA)O("rng",i,typeof(Rng).GetField("s",System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Instance)!.GetValue(w.Rng));if(i%6==0||i>=FA){O("lv"').replace('<40)O("e"','<(i>=FA?1e9:40))O("e"').replace("i<3600;","i<int.Parse(Environment.GetEnvironmentVariable(\"TO\")??\"3600\");")
open('csf2/Program.cs','w').write(c)
