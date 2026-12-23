# pics.sh <x,y,z,yaw or start> <seed> <name> "kind,moment[,enemy];..." : finishers frozen at chosen moments, saved in set<name>/ (software graphics only).
# The same pictures from the browser game: cd js/jsw; node serve.mjs "m=finish&at=...&list=..." -> exp/rfin*.png. About 10 s per picture: give at most 4 at a time, and run at most two at once.
cd "$(dirname "$0")"; mkdir -p set$3; sed "s#@\$W/shots@#@\$W/set$3@#" one.sh > one$3.sh; LOG=run$3 FPS=10 bash one$3.sh finish "$1;$4" $2
