# online.sh : all checks of online play on this PC. In step (30 s each, three at a time), then the stories (leaving, coming back, rematch, hell, meeting with a code).
cd $(dirname $0)/csn; dotnet build -c Release -v q --nologo 2>&1 | grep -E " error" | sort -u; X=bin/Release/net10.0/csn.exe
(timeout 60 $X play 1 0 30 .03 .02 & timeout 60 $X play 5 0 30 .08 .05 & timeout 60 $X play 2 1 30 .03 .02 2 & wait) | cut -c1-${C:-400}
(timeout 80 $X story coop & sleep 1; timeout 60 $X story match & timeout 60 $X story hell & wait) | cut -c1-${C:-400}; timeout 60 $X story meet | cut -c1-${C:-400}
