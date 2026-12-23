S=@WORK_U@; W=$(cygpath -m $S); cd $S/copy || exit 1; export PATH="/c/Program Files/dotnet:$PATH"; L=${LOG:-run}
powershell -NoProfile -ExecutionPolicy Bypass -File $S/guard.ps1 -exe '@GODOT@' -argline "--rendering-driver d3d12 --gpu-index 1 --fixed-fps ${FPS:-60} --windowed --resolution ${RES:-480x270} --path . -- --seed=${3:-1} --level=${LEVEL:-1} --test=$1@$W/shots@$2" -log "$W/$L" -mb 2500 -sec ${SEC:-60}
cat $S/$L.out $S/$L.err | grep -v ziva | grep -E "^E |ERROR|error|Exception|frames|STOPPED|enemy alive" | awk '!a[$0]++' | head -${N:-25}
