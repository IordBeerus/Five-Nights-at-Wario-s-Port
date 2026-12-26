"""Packs extracted game data, images and sounds into one HTML file. Usage: pack.py workdir output.html"""
import json,struct,base64,os,io,sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
WORK,DEST=sys.argv[1:3]
SRC=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','src')
G=json.load(open(f'{WORK}/game.json'));O=G['objects']
used={n['oi'] for F in G['frames'] for n in F['inst']}
objs={};U=set()
for k in used:
    o=dict(O[str(k)]);d={x:o[x] for x in('name','type','flags','flags2','newflags','quals','ink','ip','vals','strs','anims','ctr','paras','w','h','img','cinit','cmin','cmax') if x in o}
    if 'moves' in o:
        M=[]
        for m in o['moves']:
            b=bytes.fromhex(m['data']);q=dict(type=m['type'])
            if m['type']==5:
                n=struct.unpack_from('<H',b,12)[0];p=22;S=[]
                for _ in range(n):
                    pr,nx,sp,di=struct.unpack_from('<4B',b,p);dx,dy,c,s,ln,pa=struct.unpack_from('<6h',b,p+4);S.append(dict(spd=sp,dx=dx,dy=dy,len=ln));assert pa==0;p+=nx
                q['steps']=S
            elif m['type']==14:
                cx,cy,r,st,mn,mx,fl,oe,av,sv=struct.unpack_from('<10i',b,27);q.update(cx=cx,cy=cy,r=r,start=st,vel=av)
            M.append(q)
        d['moves']=M
    if o['type']==36:
        b=bytes.fromhex(o['ext']);w,h=struct.unpack_from('<hh',b,4);d['persp']=dict(w=w,h=h,zoom=struct.unpack_from('<i',b,12)[0])
    if 'img' in o:U.add(o['img'])
    for a in o.get('anims',{}).values():
        for q in a.values():U|=set(q['fr'])
    U|=set(o.get('ctr',{}).get('fr',[]))
    objs[k]=d
FR=[]
for F in G['frames']:
    f=dict(name=F['name'],w=F['w'],h=F['h'],bg=F['bg'],layers=[dict(fl=l['fl'],xc=l['xc'] ,yc=l['yc']) for l in F['layers']],inst=[{k:n[k] for k in('oi','x','y','layer','pt')} for n in F['inst']])
    for k,t in(('fin','fade333b'),('fout','fade333c')):
        if t in F:f[k]=[F[t][2],F[t][3]]
    E=[]
    for g in F['ev']['groups']:
        def cl(x):return dict(t=x['t'],n=x['n'],oi=x['oi'],p=[{k:v for k,v in p.items() if k not in('name','fl','inst') or p['c']==38 and k=='fl'} for p in x['p']],**({'f2':x['f2']} if x['f2'] else {}))
        E.append(dict(c=[cl(x) for x in g['c']],a=[cl(x) for x in g['a']]))
    f['ev']=E;FR.append(f)
def one(h):
    i=G['images'][str(h)];w,hh=i['w'],i['h'];b=open(f'{WORK}/img/{h}.raw','rb').read()
    im=Image.frombuffer('RGBA',(w,hh),b[:w*hh*4],'raw','BGRA',0,1).copy()
    bb=im.getchannel('A').getbbox() or (0,0,1,1);c=im.crop(bb)
    bf=[]
    for kw in(dict(quality=90,method=4),dict(lossless=True,quality=60,method=3)):
        s=io.BytesIO();c.save(s,'WEBP',**kw);bf.append(s.getvalue())
    r=bf[1] if len(bf[1])<1.6*len(bf[0]) or c.width*c.height<20000 else bf[0]
    return h,dict(w=w,h=hh,hx=i['hx'],hy=i['hy'],tx=bb[0],ty=bb[1],tw=c.width,th=c.height),r
with ThreadPoolExecutor() as p:R=list(p.map(one,sorted(U)))
sn={p['v'] for F in G['frames'] for g in F['ev']['groups'] for x in g['a']+g['c'] for p in x['p'] if p['c'] in(6,35) and x['t']==-2}
sn&=set(map(int,G['sounds']))
g=dict(gvals=G['gvals'],frames=FR,objects=objs,images={h:m for h,m,_ in R},longSounds=[10,28,29,30,31,32],fhandles=[G['fhandles'][i] for i in range(len(G['fhandles']))],
  exprNames={'8':'','9':"Five Nights at Wario's"},fonts={'0':dict(css='48px Arial, Helvetica, sans-serif',lh=55),'1':dict(css='11px Arial, Helvetica, sans-serif',lh=13),'4':dict(css='bold 16px Arial, Helvetica, sans-serif',lh=18)})
a=dict(img={h:base64.b64encode(r).decode() for h,_,r in R},snd={h:base64.b64encode(open(f'{WORK}/mp3/{h}.mp3','rb').read()).decode() for h in sorted(sn)})
s=open(f'{SRC}/shell.html',encoding='utf-8').read();J=lambda x:json.dumps(x,separators=(',',':'),ensure_ascii=False).replace('</','<\\/')
s=s.replace('@@GAME@@',J(g)).replace('@@ASSETS@@',J(a)).replace('@@RUNTIME@@',open(f'{SRC}/runtime.js',encoding='utf-8').read())
open(DEST,'w',encoding='utf-8',newline='\n').write(s);print(f'Wrote {DEST} ({len(s)/1e6:.0f} MB)')
