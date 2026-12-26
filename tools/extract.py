"""Reads a Clickteam Fusion 2.5 exe and writes its objects, events, images and sounds to a folder.
File-format knowledge comes from CTFAK 2.0 (AGPL-3.0). Usage: extract.py game.exe outdir"""
import sys,struct,zlib,json,os
import lz4.block
SRC,OUT=sys.argv[1],sys.argv[2]
D=open(SRC,'rb').read()
class R:
    def __init__(s,b,p=0): s.b=b;s.p=p
    def u(s,f):
        v=struct.unpack_from('<'+f,s.b,s.p);s.p+=struct.calcsize('<'+f);return v if len(v)>1 else v[0]
    def h(s):return s.u('h')
    def H(s):return s.u('H')
    def i(s):return s.u('i')
    def I(s):return s.u('I')
    def B(s):return s.u('B')
    def f(s):return s.u('f')
    def by(s,n):v=s.b[s.p:s.p+n];s.p+=n;return v
    def col(s):r,g,b,a=s.u('BBBB');return [r,g,b]
    def ws(s,n=None):
        if n is not None:return s.by(2*n).decode('utf-16le','replace')
        e=s.p
        while e+1<len(s.b) and s.b[e:e+2]!=b'\0\0':e+=2
        v=s.b[s.p:e].decode('utf-16le','replace');s.p=e+2;return v
MC=54
class Crypt:
    def __init__(s,a,b,c):
        ks=bytearray()
        for t in (a,b,c):
            for ch in t.encode('utf-16le'):
                if ch:ks.append(ch)
        n=len(ks);k=bytearray(256);k[:min(n,256)]=ks[:256];last=v=MC
        for i in range(n+1):
            v=((v<<7)+(v>>1))&255;k[i]^=v;last=(last+k[i]*((v&1)+2))&255
        k[n+1]=last
        t=list(range(256));rot=lambda v:((v<<7)|(v>>1))&255
        acc=h=MC;nr=True;i2=0;key=0
        for i in range(256):
            h=rot(h)
            if nr:
                acc=(acc+(2 if (h&1)==0 else 3))&255;acc=acc*k[key]&255
            if h==k[key]:
                h=rot(MC);key=0;nr=False
            i2=(i2+((h^k[key])+t[i]))&255
            t[i2],t[i]=t[i],t[i2];key=(key+1)&255
        s.t=t
    def dec(s,b):
        b=bytearray(b);t=s.t[:];i=j=0
        for n in range(len(b)):
            i=(i+1)&255;j=(j+t[i])&255;t[i],t[j]=t[j],t[i];b[n]^=t[(t[i]+t[j])&255]
        return bytes(b)
crypt=None
def chunks(b,p=0,skip=()):
    while p<len(b):
        t,f,n=struct.unpack_from('<HHI',b,p);raw=b[p+8:p+8+n];p+=8+n
        if t==0x7f7f:break
        if f==1:raw=zlib.decompress(raw[8:])
        elif f==2:raw=crypt.dec(raw)
        elif f==3:
            x=bytearray(raw[4:])
            if t&1:x[0]^=(t&255)^(t>>8)
            x=crypt.dec(x);n2=struct.unpack_from('<I',x)[0];raw=zlib.decompress(x[4:4+n2])
        yield t,raw
G=dict(frames=[],objects={},images={},sounds={},fonts={})
names={};cop=''
def shape(r):
    s=dict(bs=r.h(),bc=r.col(),type=r.h(),fill=r.h())
    if s['type']==1:s['line']=r.h()
    elif s['fill']==1:s['c1']=r.col()
    elif s['fill']==2:s['c1']=r.col();s['c2']=r.col();s['grad']=r.h()
    if r.p+2<=len(r.b): s['img']=r.H()
    return s
def objprops(o,b):
    r=R(b);T=o['type']
    if T in(0,1):
        r.i();o['obst']=r.h();o['coll']=r.h();o['w']=r.i();o['h']=r.i()
        if T==1:o['img']=r.H()
        else:o['shape']=shape(r)
        return
    r.i();an,mv,ver,_,ext,cnt,fl,fl2=r.u('hhHhhhHh')
    o['flags']=fl;o['flags2']=fl2
    o['quals']=[q for q in r.u('8h') if q!=-1]
    sy,va,st,nf,pr=r.u('hhhHH');o['ident']=r.by(4).decode('latin1');o['back']=r.col();fi,fo=r.u('II')
    o['newflags']=nf;o['prefs']=pr
    if fi or fo:o['fades']=[fi,fo]
    if an>0:
        base=an&0xffff;r.p=base;r.h();n=r.h();offs=[r.H() for _ in range(n)];A={}
        for i,of in enumerate(offs):
            if not of:continue
            b2=base+of;r.p=b2;do=r.u('32H');DD={}
            for d,x in enumerate(do):
                if x:
                    r.p=b2+x;mi,ma,rep,bk,fc=r.u('bbhhH');DD[d]=dict(min=mi,max=ma,rep=rep,back=bk,fr=[r.H() for _ in range(fc)])
            A[i]=DD
        o['anims']=A
    if va>0:
        r.p=va;n=r.h();o['vals']=[r.i() for _ in range(n)]
        o['vflags']=r.i() if r.p+4<=len(b) else 0
    if st>0:
        r.p=st;n=r.h();o['strs']=[r.ws() for _ in range(n)]
    if mv>0:
        r.p=mv;n=r.I();M=[]
        for i in range(n):
            r.p=mv+4+16*i;no,mid,do,dl=r.u('iiii');r.p=mv+do
            pl,ty,mvst,op,ds=r.u('hhbbh' if 0 else 'HhBBh');dirs=r.i()
            M.append(dict(type=ty,moveAtStart=mvst,dirs=dirs,data=b[mv+do:mv+do+dl].hex()))
        o['moves']=M
    if sy>0:
        r.p=sy&0xffff
        if T==3 or T==4:
            b0=r.p;r.i();o['w']=r.i();o['h']=r.i();n=r.i();of=[r.i() for _ in range(n)];P=[]
            for x in of:
                r.p=b0+x;P.append(dict(font=r.H(),flags=r.H(),col=r.col(),t=r.ws()))
            o['paras']=P
        elif T in(5,6,7):
            c=dict(size=r.I(),w=r.I(),h=r.I(),player=r.H(),disp=r.H(),flags=r.H(),font=r.H())
            if c['disp'] in(1,4,50):n=r.h();c['fr']=[r.H() for _ in range(n)]
            elif c['disp'] in(2,3,5):c['shape']=shape(r)
            o['ctr']=c
    if cnt>0 and T==7:
        r.p=cnt;r.h();o['cinit'],o['cmin'],o['cmax']=r.i(),r.i(),r.i()
    if ext>0 and T>=32:
        r.p=ext;n=r.i();r.p=ext+20;o['ext']=r.by(max(0,n-20)).hex()
def expr(r):
    L=[]
    while 1:
        p=r.p;t=r.h();n=r.h()
        if t==0 and n==0:return L
        sz=r.h();e=[t,n]
        if t==-1:
            if n==0:e.append(r.i())
            elif n==3:e.append(r.ws())
            elif n==23:e.append(r.u('d'))
            elif n in(24,50):r.i();e.append(r.i())
        elif t>=2 or t==-7:
            e+= [r.H(),r.h()]
            if sz>10:e.append(r.h())
        L.append(e);r.p=p+sz
def position(r):
    k=['oip','flags','x','y','slope','angle','dir','tpar','oil','layer'];return dict(zip(k,r.u('HhhhhhihHh')))
def param(r):
    p=r.p;sz=r.H();c=r.h();q=dict(c=c)
    if c==1:q['oil'],q['oi'],q['ot']=r.u('hHh')
    elif c in(2,42):q['v']=r.i();q['loops']=r.i();q['cmp']=r.h() if r.p+2<=p+sz else 0
    elif c in(3,4,10,11,12,17,26,31,43,57,58,60,61,49,50):q['v']=r.h()
    elif c in(5,25,29,34,48,56,67,70):q['v']=r.i()
    elif c in(6,7,35,36):q['v']=r.h();q['fl']=r.H();q['name']=r.ws()
    elif c in(9,21):q['pos']=position(r);q['inst']=r.H();q['oi']=r.H()
    elif c==13:q['v']=r.i()
    elif c in(14,44):q['v']=r.H()
    elif c in(15,22,23,27,28,45,46,52,53,54,59,62):q['cmp']=r.h();q['e']=expr(r)
    elif c==16:q['pos']=position(r)
    elif c==18:q['pos']=position(r);q['inst']=r.H();q['oi']=r.H();r.i();q['spd']=r.h()
    elif c==19:q['z']=r.u('4h')
    elif c==24:q['v']=r.col()
    elif c in(40,41,64):q['v']=r.ws()
    elif c==32:q['b'],q['dbl']=r.u('BB')
    elif c==38:q['fl']=r.H();q['id']=r.H();q['name']=r.ws()
    elif c==39:q['ptr']=r.i();q['id']=r.h()
    elif c==55:n=r.h();q['ty']=r.h();q['code']=r.h();q['data']=r.by(sz-10).hex()
    elif c in(47,51):q['v']=r.u('hh')
    elif c==68:
        fl=r.i();q['fm']=r.I();q['fv']=r.I();q['vals']=[]
        for i in range(4):
            if not fl>>(4*i)&1:break
            ix=r.i();op=r.i()
            if fl>>(4*i)&4:v=r.u('d')
            else:v=r.i();r.i()
            q['vals'].append([ix,op,v,fl>>(4*i)&2])
    else:q['raw']=r.b[p+4:p+sz].hex()
    r.p=p+sz;return q
def events(b):
    r=R(b);E=dict(quals=[],groups=[])
    while 1:
        m=r.by(4)
        if m==b'ER>>':
            r.u('hhh');r.u('17h');n=r.h()
            for _ in range(n):E['quals'].append(r.u('Hh'))
        elif m==b'ERes':r.i()
        elif m==b'ERop':E['opts']=r.i()
        elif m==b'ERev':
            end=r.i()+r.p
            while r.p<end:
                p=r.p;sz=-r.h();nc=r.B();na=r.B();fl=r.H();line=r.h();res=r.i();rc=r.i()
                g=dict(fl=fl,line=line,res=res,rc=rc,c=[],a=[])
                for k in range(nc+na):
                    q=r.p;s=r.H();t,n,oi,oil=r.u('hhHh');f1,f2,np,dt=r.u('BBBB')
                    x=dict(t=t,n=n,oi=oi,oil=oil,f=f1,f2=f2)
                    if k<nc:x['id']=r.h()
                    x['p']=[param(r) for _ in range(np)]
                    g['c' if k<nc else 'a'].append(x);r.p=q+s
                E['groups'].append(g);r.p=p+sz
        elif m==b'<<ER' or not m:return E
        else:raise Exception(m)
def frame(b):
    F=dict(name='',inst=[],layers=[])
    for t,c in chunks(b):
        r=R(c)
        if t==0x3334:F['w'],F['h']=r.i(),r.i();F['bg']=r.col();F['flags']=r.I()
        elif t==0x3335:F['name']=r.ws()
        elif t==0x3338:
            for _ in range(r.i()):
                F['inst'].append(dict(zip(['h','oi','x','y','pt','ph','layer','in'],r.u('HHiihhhh'))))
        elif t==0x3341:
            for _ in range(r.i()):
                F['layers'].append(dict(fl=r.I(),xc=r.f(),yc=r.f(),nb=r.i(),bi=r.i(),name=r.ws()))
        elif t==0x3342:F['vr']=r.u('4i')
        elif t in(0x3339,0x333a,0x333b,0x333c):F['fade%x'%t]=[r.by(4).decode('latin1'),r.by(4).decode('latin1'),r.i(),r.i(),r.col()]
        elif t==0x3345:F['layerfx']=c.hex()
        elif t==0x3347:F['mvt']=r.i()
        elif t==0x3349:F['fx']=c.hex()
        elif t==0x333d:F['ev']=events(c)
        elif t not in(0x3336,0x3337,0x3344,0x3346,0x334a):F.setdefault('unk',[]).append([hex(t),len(c)])
    return F
os.makedirs(OUT+'/img',exist_ok=True);os.makedirs(OUT+'/snd',exist_ok=True)
order=[]
p0=D.find(b'PAMU')
if p0<0:sys.exit('No Clickteam Fusion 2.5 data found in this file.')
p=p0+16
def bank_images(b):
    from PIL import Image
    r=R(b);n=r.i()
    for _ in range(n):
        h=r.i()-1;r.i();r.i();r.i();ds=r.i();w,hh=r.u('hh');gm=r.B();fl=r.B();r.h();hx,hy,ax,ay=r.u('4h');tc=r.col();dz=r.i();raw=r.by(ds-4)
        px=lz4.block.decompress(raw,uncompressed_size=dz)
        G['images'][h]=dict(w=w,h=hh,gm=gm,fl=fl,hx=hx,hy=hy,ax=ax,ay=ay,tc=tc)
        open(f'{OUT}/img/{h}.raw','wb').write(px)
def bank_sounds(b):
    r=R(b);n=r.i()
    for _ in range(n):
        h=r.i()-1;r.i();r.i();ds=r.i();fl=r.I();r.i();nl=r.i()
        if fl!=33: cs=r.i();x=zlib.decompress(r.by(cs))
        else:x=r.by(ds)
        nm=x[:2*nl].decode('utf-16le','replace').rstrip('\0').strip();x=x[2*nl:]
        G['sounds'][h]=dict(name=nm,fl=fl,n=len(x),m=x[:4].decode('latin1'))
        open(f'{OUT}/snd/{h}.bin','wb').write(x)
for t,c in (chunks(memoryview(D)[p:].tobytes())):
    r=R(c)
    if t==0x2223:G['header']=c.hex()
    elif t==0x2224:G['name']=r.ws()
    elif t==0x223b:cop=r.ws()
    elif t==0x222e:G['editor']=r.ws();crypt=Crypt(G['name'],cop,G['editor'])
    elif t==0x2232:
        n=r.h();raw=[r.by(4) for _ in range(n)];ty=[r.B() for _ in range(n)]
        G['gvals']=[struct.unpack('<f' if k==2 else '<i',x)[0] for x,k in zip(raw,ty)]
    elif t==0x2233:n=r.i();G['gstrs']=[r.ws() for _ in range(n)]
    elif t==0x2234:
        n=r.H();r.H();E=[]
        for _ in range(n):
            q=r.p;sz=abs(r.h());h=r.h();r.i();r.i();r.i();E.append([h,r.ws()]);r.p=q+sz
        G['exts']=E
    elif t==0x222b:G['fhandles']=list(struct.unpack('<%dh'%(len(c)//2),c))
    elif t==0x2253:
        while r.p<len(c):
            h,ty,fl,_=r.u('Hhhh');ink=r.I();ip=r.I();order.append(h);G['objects'][h]=dict(type=ty,fl=fl,ink=ink,ip=ip)
    elif t==0x2254:
        for h in order:G['objects'][h]['name']=r.ws()
    elif t==0x2255:G['oshaders']=c.hex()
    elif t==0x2256:
        r.i()
        q=0
        for h in order:
            n=r.i();dd=zlib.decompressobj().decompress(r.b[r.p:r.p+n]);r.p+=n+4
            try:objprops(G['objects'][h],dd)
            except Exception as e:print('obj',h,G['objects'][h].get('name'),repr(e))
    elif t==0x2243 or t==0x225a:G['shaders']=c.hex()
    elif t==0x3333:G['frames'].append(frame(c))
    elif t==0x6666:bank_images(c)
    elif t==0x6668:bank_sounds(c)
json.dump(G,open(OUT+'/game.json','w'))
print(f"{G['name']}: {len(G['frames'])} screens, {len(G['objects'])} objects, {len(G['images'])} images, {len(G['sounds'])} sounds")
