import sys; sys.path.insert(0,'../py')
from common import *
import pickle
D=pickle.load(open('bike2.pkl','rb')); C=D['C']; S,O,RA,FA=D['S'],D['O'],D['RA'],D['FA']
TI={'6SG':0,'7SG':1,'8SG':2,'12SG':3,'11SG':4,'9SG':5,'10SG':6}; TEX={'6SG':(11,12,14),'7SG':(15,16,18),'8SG':(19,20,21),'12SG':(7,8,10),'11SG':(3,4,6),'9SG':(22,23,24),'10SG':(0,1,2)}
for c in C:
    p=c['P'].reshape(-1,3); lo,hi=p.min(0),p.max(0); m=(lo+hi)/2
    if c['g']=='fork' and lo[1]<.5 and m[1]<.62 : c['g']='lower'
    if c['g']=='chassis' and m[2]<-.55 and hi[1]<.94 and lo[1]>.75 and c['mat']!='7SG' : c['g']='drop' # plate hanger
    if c['g']=='chassis' and c['mat']=='11SG' and m[2]<-.5 and m[1]>.75: c['g']='drop'
for c in C:
    if c['mat']=='6SG' and len(c['P'])==992: c['g']='screen'
C=[c for c in C if c['g']!='drop']; print('uv range',min(c['UV'].min() for c in C),max(c['UV'].max() for c in C))
bpy.ops.wm.read_factory_settings(use_empty=True)
tile=lambda t:(t%4,t//4); TW,TH=4,2
B=Bin(); G={}
for c in C:
    u=c['UV'].copy(); u[...,1]=1-u[...,1]; t=tile(TI[c['mat']]); a=np.clip(u,0.001,.999); c['U']=(a+np.array(t))/np.array([TW,TH]); G.setdefault((c['g'],c['mat']),[]).append(c)
tot=sum(len(c['P']) for c in C)
piv={'fw':FA,'rw':RA,'swing':np.array([0,.43,-.36]),'fork':O,'lower':O,'chassis':np.zeros(3),'screen':np.zeros(3)}
wt={'fw':1.0,'rw':1.0,'swing':.5,'lower':1.0,'fork':.7,'chassis':1.0,'screen':1.0}
for lod,target in((0,105000),(1,34000),(2,9000)):
    par={}; scale=target/sum(sum(len(c['P']) for c in cs)*wt[g] for (g,_),cs in G.items())
    for (g,m),cs in G.items():
        if lod==2: cs=[c for c in cs if np.ptp(c['P'].reshape(-1,3),0).max()>.06]
        if lod==1: cs=[c for c in cs if np.ptp(c['P'].reshape(-1,3),0).max()>.018]
        if not cs: continue
        n=sum(len(c['P']) for c in cs); o=to_mesh(g,np.concatenate([c['P'] for c in cs]),None,np.concatenate([c['U'] for c in cs])); w=wt[g]*(1.8 if m in('6SG','7SG') else 1.5 if m in('9SG','10SG') else .75 if lod else 1); decimate(o,max(120,int(n*scale*w))); T,V,N,U=corners(o,.42 if m in('12SG','11SG') else .7); par.setdefault(g,[]).append((V[T].reshape(-1,3),-N.reshape(-1,3),U.reshape(-1,2)))
    for g,ps in par.items():
        P,N,U=[np.concatenate(x) for x in zip(*ps)]; P=P-piv[g]; f,i=index(P,N,U)
        tri=i.reshape(-1,3); fn=np.cross(P[f][tri[:,1]]-P[f][tri[:,0]],P[f][tri[:,2]]-P[f][tri[:,0]]); flip=(fn*N[f][tri].sum(1)).sum(1).mean()>0
        B.mesh(g,lod,P[f],N[f],U[f],i)
        if g=='chassis': print('cross agrees with normal',flip)
B.save('bike.bin',dict(rear=RA.tolist(),front=FA.tolist(),steer=S.tolist(),head=O.tolist(),swing=piv['swing'].tolist()))
# ---- textures
W=1024; base=np.zeros((2*W,4*W,3),'f'); orm=np.zeros_like(base); nor=np.zeros_like(base); nor[:]=(.5,.5,1); idx=np.zeros_like(base); posA=np.zeros_like(base)
load=lambda i:np.asarray(Image.open(f'tex/bike_Image_{i}.png').convert('RGB').resize((W,W))).astype('f')/255
for m,t in TI.items():
    x,y=tile(t); sl=(slice(y*W,y*W+W),slice(x*W,x*W+W)); b,o,n=[load(i) for i in TEX[m]]
    cs=[c for c in C if c['mat']==m]; U=np.concatenate([c['U'] for c in cs])*np.array([TW,TH])-np.array([x,y]); P=np.concatenate([c['P'] for c in cs]); pos,hit=raster(U,P,(W,W)); posA[sl]=pos
    def wipe(x0,y0,x1,y1): # tile px at 512: replace with rows sampled just beside, flatten normals
        x0,y0,x1,y1=[int(v*2) for v in(x0,y0,x1,y1)]; b[y0:y1,x0:x1]=np.median(b[y0:y1,x0:x1],axis=(0,1)); n[y0:y1,x0:x1]=(.5,.5,1)
    if m=='9SG':
        for r_ in((0,0,400,16),(0,110,395,140),(0,236,395,252)): wipe(*r_)
    if m=='10SG': n[:,:36]=(.5,.5,1); n[:,480:520]=(.5,.5,1); n[:,240:290]=(.5,.5,1)
    if m=='12SG': wipe(196,325,214,362); wipe(22,436,44,474)
    r,g,bl=b[...,0],b[...,1],b[...,2]; mx=b.max(2); mn=b.min(2); sat=(mx-mn)/(mx+1e-4); yel=np.clip((sat-.35)/.25,0,1)*(r>g)*(g>bl*1.2)*np.clip((r-.3)/.2,0,1)
    X,Y,Z=np.abs(pos[...,0]),pos[...,1],pos[...,2]
    paint=np.zeros((W,W)); lum=b.mean(2)
    if m in('6SG','7SG','8SG'): paint=yel.copy(); cyan=(bl>.6)&(r<.85)&(g>.8)
    if m=='6SG': paint[int(255*2):int(292*2),int(140*2):int(178*2)]=np.maximum(paint[510:584,280:356],(pos[510:584,280:356,1]>0)*(b[510:584,280:356].max(2)>.3)); b[cyan]=.03; o[cyan]=(1,.12,.0); 
    if m=='7SG':
        tank=(Z>-.20)&(Y>.8)&(mx<.4)&(Z<.33); paint=np.maximum(paint,tank*1.); red=(r>.6)&(g<.3); b[red]=(.05,.05,.055)
        o[...,1]=np.where(paint>.5,.3,o[...,1])
    if m=='11SG': paint=yel*(Z<-.3)*(Y>.45)
    # livery: 0 main, 1 second, 2 accent; swept diagonals along the side
    k=Z*.9+Y*1.15; second=((k<.50)&(Z<.42)&(Z>-.42)) | (Y>.955)&(Z>-.2)&(Z<.2)&(X<.09) | (Z<-.62)&(Y<.975); acc=((k>.50)&(k<.535)&(Z<.45)&(Z>-.42)) | ((X>.092)&(X<.106)&(Y>.9)&(Z>-.2)&(Z<.2)) | ((Z>.55)&(np.abs(Y-.80-(Z-.6)*-.4)<.012))
    if m=='11SG': second[:]=True; acc[:]=False
    acc&=paint>.4; second&=~acc
    for ch,mk in((0,~second&~acc),(1,second),(2,acc)): idx[sl][...,ch]=paint*mk
    det=np.where(paint>.4,np.clip(lum/np.median(lum[paint>.5]) if (paint>.5).any() else 1,.6,1.08)*.92,0); b=np.where((paint>.4)[...,None],det[...,None],b)
    base[sl]=b; orm[sl]=o; nor[sl]=n
    print(m,'hit',hit.mean().round(2),'paint',(paint>.5).mean().round(2))
im=lambda a:Image.fromarray((np.clip(a,0,1)*255).round().astype('uint8'))
for n,a,q in(('base',base,86),('orm',orm,82),('nor',nor,90),('idx',idx,88)):
    im(a).save(f'bike_{n}_4k.webp',quality=q,method=5); im(a).resize((2048,1024),Image.LANCZOS).save(f'bike_{n}_2k.webp',quality=q,method=5)
np.save('bike_pos.npy',posA[::4,::4])
im(base*(1-idx.sum(2,keepdims=True))+base*(idx[...,:1]*np.array([.85,.85,.82])+idx[...,1:2]*np.array([.03,.2,.25])+idx[...,2:]*np.array([.9,.25,.08]))).resize((2048,1024)).save('bike_comp.png')
