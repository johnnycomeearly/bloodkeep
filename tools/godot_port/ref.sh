# ref.sh <name> <foe> <level> <seed> "poses like shots" : the same pictures from the browser game, saved as exp/<name>_*.png
cd "$(dirname "$0")/js/jsw"; P="[[$(echo "$5" | sed 's/,\./,0./g; s/-\./-0./g; s/;/],[/g')]]"; E=$(node -e 'console.log(encodeURIComponent(process.argv[1]))' "$P"); node serve.mjs "m=shots&${X}level=$3&seed=$4&foe=$2&name=$1&poses=$E"
