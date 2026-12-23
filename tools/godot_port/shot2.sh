# shot2.sh <name> <poses> [seed] : like one.sh shots, but saved in set<name>/ so two can run at the same time
cd "$(dirname "$0")"; mkdir -p set$1; sed "s#@\$W/shots@#@\$W/set$1@#" one.sh > one$1.sh; LOG=run$1 bash one$1.sh shots "$2" $3
