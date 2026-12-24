cd "$(dirname "$0")"; "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -P cast.py -- "$@" 2>&1 | grep -E "Error|Traceback|line " | head
