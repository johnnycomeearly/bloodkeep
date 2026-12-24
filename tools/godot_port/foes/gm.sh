# gm.sh type "mode,n8;mode,n8": the enemy in the real game, in the castle yard, software graphics; one joined picture g_<type>.png
W="@WORK_U@"; G="@GAME_U@"; cd $W; L=; IFS=';' read -ra A <<< "$2"; P=${P:-162,0,1364,0,.0}
rm -f setf$1/gd9.png; for a in "${A[@]}"; do L="$L;$P,-1,0,$a"; done; rm -f setf$1/*.png; FOE=$1 WAIT=${WAIT:-5} RES=${RES:-960x540} bash shot2.sh f$1 "${L:1}" 1; python sheet.py foes/g_$1.png ${COL:-3} $(ls setf$1/gd*.png)
