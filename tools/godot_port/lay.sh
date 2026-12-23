# Compares the random layouts of level 1 and 2 for many seeds: bash lay.sh <how many>
cd $(dirname $0); for l in 1 2; do (cd js/jsw; node layout.mjs ../../out/L$l.js.txt $l $1 2>/dev/null) & ./csf/bin/Release/net10.0/fight.exe out/L$l.cs.txt layout $l $1 & done; wait
for l in 1 2; do echo "level $l lines $(wc -l < out/L$l.js.txt) differing $(diff out/L$l.js.txt out/L$l.cs.txt | grep -c '^[<>]')"; diff out/L$l.js.txt out/L$l.cs.txt | head -${H:-8}; done
