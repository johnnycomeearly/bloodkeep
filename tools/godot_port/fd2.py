import sys
s,tol=sys.argv[1],float(sys.argv[2]);a=open(f"out/z{s}.js.txt").read().split("\n");b=open(f"out/z{s}.cs.txt").read().split("\n");tick=0
print("==",s,len(a),len(b));n=0
for i,(x,y) in enumerate(zip(a,b)):
    X,Y=x.split(),y.split()
    if X and X[0]=="rng": tick=X[1]
    real=len(X)!=len(Y) or (X[:1]!=Y[:1]);where=[]
    for j,(p,q) in enumerate(zip(X,Y)):
        if X[0]=="rng" and j==2: p=str(int(float(p))%2**32)
        try:
            if abs(float(p)-float(q))>tol: real=True;where.append((j,p,q))
        except ValueError:
            if p!=q: real=True;where.append((j,p,q))
    if real:
        print("tick",tick,X[:3],Y[:3],where[:6]);n+=1
        if n>int(sys.argv[3]): break
