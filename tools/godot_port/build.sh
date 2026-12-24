# run.sh <test> <poses> [seed] : builds and tests a COPY of the project on software graphics only
S=@WORK@; P="@GAME_U@"; W=$(cygpath -m $S)
mkdir -p $S/copy $S/shots; cd $S/copy || exit 1
for d in game net view sound tests assets; do rm -rf ./$d; cp -r "$P"/$d .; done; cp "$P"/main.tscn "$P"/satansangel.csproj "$P"/icon.svg "$P"/icon.svg.import .; [ -d .godot ] || cp -r "$P"/.godot .
sed 's/^\[rendering\]/[rendering]\n\nrendering_device\/fallback_to_vulkan=false\nrendering_device\/fallback_to_opengl3=false/' "$P"/project.godot > project.godot
export PATH="/c/Program Files/dotnet:$PATH"; dotnet build -v q --nologo -nodeReuse:false -p:UseSharedCompilation=false 2>&1 | grep -E "error|warn" | sed 's/ \[C:.*//' | sort -u | tee $S/build.txt | head -20; ! grep -q error $S/build.txt
