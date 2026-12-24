# mk.sh type : builds one enemy into <type>.json
cd "$(dirname "$0")"; "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P "@GAME@/../tools/blender/models/foes/$1.py" -- $1.json 2>&1 | grep -E "Error|Traceback|line |FOE|EMPTY"
