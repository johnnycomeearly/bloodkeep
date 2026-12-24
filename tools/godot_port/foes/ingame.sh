# ingame.sh types... : new models + pictures into the game, build the test copy
W="@WORK_U@"; G="@GAME_U@"; export PATH="/c/Program Files/dotnet:$PATH"; cd $W/foes; T="$G/assets/tex"
for f in tex/foe_*.png; do b=$(basename $f); cmp -s $f "$T/$b" || { cp $f "$T/$b"; N=1; }; [ -f "$T/$b.import" ] || { sed "s/player_cloth/${b%.png}/g; /^uid=/d; /^path=/d; /^dest_files/d" "$T/player_cloth.png.import" > "$T/$b.import"; N=1; }; done
[ $# -gt 0 ] && python - "$@" <<'P'
import subprocess,sys,os
p="@GAME@/../tools/blender/put_foes.py"; sys.exit(subprocess.run([sys.executable,p]+[a+".json" for a in sys.argv[1:]]).returncode)
P
bash $W/build.sh 2>&1 | tail -4
if [ -n "$N" ]; then (cd $W/copy; timeout 100 "@GODOT@" --headless --import --path . 2>&1 | grep -iE "error" | head -5); cp $W/copy/assets/tex/foe_*.import "$T/"; fi
