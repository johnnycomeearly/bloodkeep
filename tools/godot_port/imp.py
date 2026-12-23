import json,shutil,os,sys
P="@GAME@/assets/";T=sys.argv[1];d=json.load(open("exp/info.json"))
old=json.load(open(P+"models.json"));json.dump({k:d[k] for k in dict.fromkeys([*old,"avatar"])},open(P+"models.json","w"),separators=(",",":"));print([k for k in d["index"] if T in k],d["pivots"][T]["head"],os.path.getsize("exp/models.bin"));shutil.copy("exp/models.bin",P+"models.bin")
base=[l for l in open(P+"tex/eye_yellow.png.import") if not l.startswith(("uid=","path=","dest_files","source_file"))]
for n in {*d["slots"][T].values(),*(v["tex"] for v in d["avatar"].values() if v["tex"])}:
    if not os.path.exists(P+f"tex/{n}.png"):
        print("new",n);shutil.copy(f"exp/tex/{n}.png",P+f"tex/{n}.png")
        o=[]
        for l in base:
            o.append(l)
            if l.startswith("[deps]"): o.append(f'\nsource_file="res://assets/tex/{n}.png"\n')
        open(P+f"tex/{n}.png.import","w",newline="\n").writelines(o)
