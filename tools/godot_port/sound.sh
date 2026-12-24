# sound.sh [least difference in dB] : plays every sound and all music moods in Godot and in the browser game (no loudspeakers), and lists what differs. Takes about 2 minutes. After bash build.sh.
# Quiet music always differs by a few dB, because its echo is random; "Godot against itself" does that too.
cd $(dirname $0); H=$PWD; mkdir -p exp shots; cd js/jsw; node soundlists.mjs; ../node_modules/.bin/esbuild sound.js --bundle --outfile=s.js --format=iife --log-level=error
part() { (cd $H/js/jsw; PAGE=s.js node serve.mjs "list=$1&music=$2&level=$3&quiet=$4" > $H/snd/$1.log); (cd $H; QUIET=$4 MUSIC=$2 LEVEL=$3 SEC=100 LOG=s_$1 bash head.sh sound $1 1 | grep -E "ERROR|STOPPED|frames"); }
for k in 1 2 3 4; do part ev$k 0 1 1 & done; wait; part fires 0 1 "" & part hunt1 .75 1 "" & part hunt2 .75 1 "" & wait; part hunt3 .75 1 "" & part ends .75 1 "" & part calm .75 4 "" & wait
echo "--- sounds"; node soundcmp.mjs ev1,ev2,ev3,ev4 ${1:-2}; echo "--- fires and music"; node soundcmp.mjs fires,hunt1,hunt2,hunt3,ends,calm ${1:-4}
