cd $(dirname $0); export DP=9 FROM=$2 TO=$3
(cd js/jsw; node fightf.mjs ../../out/z$1.js.txt $1 >/dev/null 2>&1) & ./csf2/bin/Release/net10.0/fight.exe out/z$1.cs.txt $1 >/dev/null & wait
