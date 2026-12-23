import sys,zlib,struct
def rd(f):
    d=open(f,'rb').read();i=8;z=b''
    while i<len(d):
        n,t=struct.unpack('>I4s',d[i:i+8]);b=d[i+8:i+8+n];i+=12+n
        if t==b'IHDR':w,h,bd,ct=struct.unpack('>IIBB',b[:10])
        if t==b'IDAT':z+=b
    r=zlib.decompress(z);c={2:3,6:4}[ct];s=w*c;p=bytearray(s);o=[]
    for y in range(h):
        ft=r[y*(s+1)];l=bytearray(r[y*(s+1)+1:(y+1)*(s+1)])
        for x in range(s):
            a=l[x-c] if x>=c else 0;b=p[x];q=p[x-c] if x>=c else 0
            if ft==1:l[x]=(l[x]+a)&255
            elif ft==2:l[x]=(l[x]+b)&255
            elif ft==3:l[x]=(l[x]+(a+b)//2)&255
            elif ft==4:
                e=a+b-q;pa,pb,pc=abs(e-a),abs(e-b),abs(e-q);l[x]=(l[x]+(a if pa<=pb and pa<=pc else b if pb<=pc else q))&255
        p=l;o.append(bytes(l) if c==3 else b''.join(bytes(l[k:k+3]) for k in range(0,s,4)))
    return w,h,o
out,w,*fs=sys.argv[1:];w=int(w);im=[rd(f) for f in fs];W,H=im[0][0],im[0][1];rows=[]
for r in range(0,len(im),w):
    g=im[r:r+w]
    for y in range(H):rows.append(b'\0'+b''.join((m[2][y] if y<m[1] else b'').ljust(W*3,b'\0')[:W*3] for m in g).ljust(W*w*3,b'\0'))
def ch(t,b):return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b))
open(out,'wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',W*w,len(rows),8,2,0,0,0))+ch(b'IDAT',zlib.compress(b''.join(rows)))+ch(b'IEND',b''))
