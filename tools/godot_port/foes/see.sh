# see.sh type : build and look
cd "$(dirname "$0")"; bash mk.sh $1; H=${H:-760} SAMP=16 VIEW="${V:-180,4;150,4;90,4;20,8}" SIDE=1 bash cast.sh v_$1.png $1:$1.json
