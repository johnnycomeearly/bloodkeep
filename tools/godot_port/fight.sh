cd $(dirname $0); mkdir -p out
for s in "$@"; do ( (cd js/jsw; node $([ $s -ge 40000 ] && echo match.mjs || echo fight.mjs) ../../out/f$s.js.txt $s 2>&1 | grep -v -i "warning\|reparsing\|type\|trace") ; ./csf/bin/Release/net10.0/fight.exe out/f$s.cs.txt $s ) & done; wait
for s in "$@"; do echo "seed $s lines $(wc -l < out/f$s.js.txt) differing $(diff out/f$s.js.txt out/f$s.cs.txt | grep -c '^[<>]')"; diff out/f$s.js.txt out/f$s.cs.txt | head -${H:-6}; done
