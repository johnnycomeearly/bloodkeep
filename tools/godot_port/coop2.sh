# coop2.sh <name> <moments> [seed] : like COOP=1 one.sh coop, but saved in set<name>/ so two can run at the same time
cd "$(dirname "$0")"; mkdir -p set$1; sed "s#@\$W/shots@#@\$W/set$1@#" one.sh > one$1.sh; COOP=1 LOG=run$1 bash one$1.sh coop "$2" $3
