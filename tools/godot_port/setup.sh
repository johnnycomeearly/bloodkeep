# Sets up the Godot-port test tools in a work folder outside the repository (Git Bash on Windows).
#   bash tools/godot_port/setup.sh <work folder> <path to the .NET Godot 4.8 exe>
# Needs: Node, Python 3, the .NET 10 SDK, Godot 4.8 .NET edition, and Microsoft Edge (only for exporting models and browser pictures).
set -e
[ $# -eq 2 ] || { echo "usage: setup.sh <work folder> <godot exe>"; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd); REPO=$(cd "$HERE/../.." && pwd); mkdir -p "$1"; WORK=$(cd "$1" && pwd)
cp "$HERE"/*.sh "$HERE"/*.ps1 "$HERE"/*.py "$WORK"/; rm "$WORK/setup.sh"; mkdir -p "$WORK/csf" "$WORK/csn" "$WORK/js/jsw" "$WORK/shots" "$WORK/out"
mkdir -p "$WORK/foes/tex"; cp "$HERE"/foes/* "$WORK/foes/"; cp "$HERE"/csn/* "$WORK/csn/"; cp "$HERE"/csf/* "$WORK/csf/"; cp "$HERE"/js/*.js "$HERE"/js/*.mjs "$HERE"/js/package.json "$WORK/js/jsw/"
rm -rf "$WORK/js/jsw/src"; cp -r "$REPO/src" "$WORK/js/jsw/src"
(cd "$WORK/js/jsw"; sed -i 's/\r$//' src/game/rng.js src/game/world.js src/game/props.js src/visuals.js; patch -p1 < "$HERE/js/browser.patch")
python - "$(cygpath -m "$WORK")" "$WORK" "$(cygpath -m "$REPO")/satansangel" "$REPO/satansangel" "$(cygpath -w "$2")" <<'P'
import sys,glob,os
w,wu,g,gu,ex=sys.argv[1:];os.chdir(w)
for f in glob.glob("*.sh")+glob.glob("*.py")+glob.glob("csf/*.*")+glob.glob("csn/*.*")+glob.glob("foes/*.*")+glob.glob("js/jsw/*.mjs"):
    s=open(f,encoding="utf8",newline="").read()
    for a,b in [("@WORK_U@",wu),("@WORK@",w),("@GAME_U@",gu),("@GAME@",g),("@GODOT@",ex)]: s=s.replace(a,b)
    open(f,"w",encoding="utf8",newline="").write(s)
P
(cd "$WORK/js"; cp jsw/package.json .; npm install --ignore-scripts --no-audit --no-fund; npm install --no-save --no-audit --no-fund esbuild)
(cd "$WORK/csf"; dotnet build -c Release -v q --nologo)
(cd "$WORK/csn"; dotnet build -c Release -v q --nologo)
(cd "$WORK"; python finegen.py; cd csf2; dotnet build -c Release -v q --nologo)
echo "ready: cd '$WORK' && bash fight.sh 1 2000"
