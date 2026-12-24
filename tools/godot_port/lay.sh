# Compares the joined world of the browser game and the C# code: bash lay.sh <how many seeds> (4 parts at a time)
cd $(dirname $0); n=$1; for p in 0 1 2 3; do a=$((p*n/4+1)); b=$(((p+1)*n/4)); (cd js/jsw; node layout.mjs ../../out/L$p.js.txt $a $b 2>/dev/null) & ./csf/bin/Release/net10.0/fight.exe out/L$p.cs.txt layout $a $b & done; wait
for p in 0 1 2 3; do echo "part $p lines $(wc -l < out/L$p.js.txt) differing $(diff out/L$p.js.txt out/L$p.cs.txt | grep -c '^[<>]')"; diff out/L$p.js.txt out/L$p.cs.txt | head -${H:-8}; done
