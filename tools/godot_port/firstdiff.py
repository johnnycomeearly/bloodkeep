import sys
for s in sys.argv[1:]:
    a=open(f"out/f{s}.js.txt").read().split("\n");b=open(f"out/f{s}.cs.txt").read().split("\n");n=0
    print("==",s,len(a),len(b))
    for i,(x,y) in enumerate(zip(a,b)):
        if x==y: continue
        X,Y=x.split(),y.split();real=len(X)!=len(Y)
        for p,q in zip(X,Y):
            try: real|=abs(float(p)-float(q))>.0002
            except ValueError: real|=p!=q
        if real:
            for k in range(max(0,i-6),i): print("   ",a[k][:230])
            for k in range(i,min(i+5,len(a),len(b))): print(" JS",a[k][:230]);print(" CS",b[k][:230])
            break
