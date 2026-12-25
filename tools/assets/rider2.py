import sys; sys.path.insert(0,'../py')
from common import *
from scipy.spatial import cKDTree
import pickle,suitmodel as SM
# The suit is modelled and painted in suitmodel.py; this file dresses the skeleton in it and adds boots, gloves, helmet and the podium heads.
D=pickle.load(open('rb1.pkl','rb')); J,W,R0,H1,HT,BN=[D[k] for k in('J','W','R0','H1','HT','BN')]; bi={n:i for i,n in enumerate(BN)}
def rot(a,b):
    a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); v=np.cross(a,b); c=a@b; K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]); return np.eye(3)+K+K@K/(1+c)
mir=np.array([-1,1,1])
SJ=dict(pelvis=np.array([0,-.01,.93]),spine=np.array([0,-.01,1.03]),chest=np.array([0,0,1.2]),head=np.array([0,-.005,1.5]),uaL=np.array([.178,.025,1.385]),faL=np.array([.287,.015,1.15]),haL=np.array([.425,-.118,.978]),thL=np.array([.09,-.012,.90]),shL=np.array([.104,-.030,.50]),ftL=np.array([.129,.012,.11]))
for a in('ua','fa','ha','th','sh','ft'): SJ[a+'R']=SJ[a+'L']*mir
# Rocketbox body moved into the suit's stance
RJ=dict(uaL='L UpperArm',faL='L Forearm',haL='L Hand',thL='L Thigh',shL='L Calf',ftL='L Foot',uaR='R UpperArm',faR='R Forearm',haR='R Hand',thR='R Thigh',shR='R Calf',ftR='R Foot')
X=np.zeros_like(R0)
for i,n in enumerate(BN):
    if n in RJ:
        nx={'ua':'fa','fa':'ha','th':'sh','sh':'ft'}.get(n[:2]); a=J[RJ[n]]
        if nx: d0=J[RJ[nx+n[2]]]-a; d1=SJ[nx+n[2]]-SJ[n]; M=rot(d0,d1)@np.eye(3); s=np.linalg.norm(d1)/np.linalg.norm(d0); q=(R0-a); ax=d0/np.linalg.norm(d0); q=q+np.outer(q@ax,ax)*(s-1); T=q@M.T+SJ[n]
        else: T=R0-a+SJ[n]
    else: T=R0+np.array([0,-.01,-.03])
    X+=W[:,i:i+1]*T
tree=cKDTree(X[W[:,3]<.5]); WW=W[W[:,3]<.5].copy(); WW[:,bi['faL']]+=WW[:,bi['haL']]; WW[:,bi['faR']]+=WW[:,bi['haR']]; WW[:,bi['haL']]=WW[:,bi['haR']]=0
def weights(V):
    d,k=tree.query(V,k=12); w=1/(d+.012)**2; w/=w.sum(1,keepdims=True); r=(WW[k]*w[...,None]).sum(1); side=np.where(V[:,0]>0,1,-1)
    for a,b in((4,7),(5,8),(10,13),(11,14),(12,15)):
        wrong=np.where(side>0,r[:,b],r[:,a])*(np.abs(V[:,0])>.03); r[:,b]=np.where((side>0)&(np.abs(V[:,0])>.03),0,r[:,b]); r[:,a]=np.where((side<0)&(np.abs(V[:,0])>.03),0,r[:,a])
    neck=np.clip((V[:,2]-1.45)/.08,0,1)*(np.abs(V[:,0])<.12); r*=(1-neck)[:,None]; r[:,3]+=neck
    return r/r.sum(1,keepdims=True)
swap=[0,1,2,3,7,8,9,4,5,6,13,14,15,10,11,12]
def suit(h):
    V,N,T=SM.build(h); keep=(V[T][:,:,2]>.2).all(1); w=weights(V); mid=V[:,0]<1e-6; ea=np.concatenate([T[:,0],T[:,1],T[:,2],T[:,1],T[:,2],T[:,0]]); eb=np.concatenate([T[:,1],T[:,2],T[:,0],T[:,0],T[:,1],T[:,2]]); cn=np.maximum(np.bincount(ea,minlength=len(V)),1)[:,None]
    for _ in range(int(.11/h)): w[mid]=(w[mid]+w[mid][:,swap])/2; w=.45*w+.55*np.stack([np.bincount(ea,w[eb,k_],len(V)) for k_ in range(16)],1)/cn
    lab,U=SM.unwrap(V,T); T=T[keep]; return V[T],N[T],np.clip(U[keep],0,.999),w[T],lab[keep]
bpy.ops.wm.read_factory_settings(use_empty=True)
parts=[] # per lod: list of P,N,U,W in Blender axes
u=lambda U,t:(np.stack([np.clip(U[...,0],.002,.998),1-np.clip(U[...,1],.002,.998)],-1)+np.array([t%2,t//2]))/2
bpy.ops.import_scene.gltf(filepath='r2/glb/040.glb'); b=[q for q in bpy.context.scene.objects if q.type=='MESH' and q.name!='hi'][0]; me=b.data; me.calc_loop_triangles(); bV=np.array([b.matrix_world@v.co for v in me.vertices]); bT=np.array([t.vertices[:] for t in me.loop_triangles]); bL=np.array([t.loops[:] for t in me.loop_triangles]); bU=np.array([d.uv[:] for d in me.uv_layers[0].data])[bL]; bP=bV[bT]*np.array([-1,-1,1])*.0875
sh=bP.reshape(-1,3); c=sh[sh[:,2]>.27]; bP=bP-np.array([(c[:,0].min()+c[:,0].max())/2,(c[:,1].min()+c[:,1].max())/2,0]); print('boot',bP.reshape(-1,3).min(0),bP.reshape(-1,3).max(0))
bpy.ops.import_scene.gltf(filepath='glb/030.glb'); hP,hU,hK=[],[],[]
for q in list(bpy.context.scene.objects):
    if q.type=='MESH' and '_LP_' in q.name:
        me=q.data; me.calc_loop_triangles(); V=np.array([q.matrix_world@v.co for v in me.vertices]); T=np.array([t.vertices[:] for t in me.loop_triangles]); L=np.array([t.loops[:] for t in me.loop_triangles]); hP.append(V[T]*np.array([-1,-1,1])*.35+np.array([0,-.02,1.612])); hU.append(np.array([d.uv[:] for d in me.uv_layers[0].data])[L]); hK.append((q.name.split('_')[0],len(T)))
print('helmet',hK,np.concatenate(hP).reshape(-1,3).min(0),np.concatenate(hP).reshape(-1,3).max(0))
# hands: left from the curled grip, mirrored for the right so both match
hand={}
wh=W[:,bi['haL']]; sel=(wh[HT]>.35).all(1); Fv=H1[HT[sel]]; a=J['L Hand']; M=rot(J['L Hand']-J['L Forearm'],SJ['haL']-SJ['faL']); Fv=(Fv-a)@M.T*1.13; f1=(J['L Finger1']-a)@M.T*1.13; f4=(J['L Finger4']-a)@M.T*1.13
Fv+=SJ['haL']; k=(f1-f4)/np.linalg.norm(f1-f4); mid=(f1+f4)/2+SJ['haL']; fing=Fv.reshape(-1,3); fc=fing[((fing-SJ['haL'])@((mid-SJ['haL'])/np.linalg.norm(mid-SJ['haL'])))>.05].mean(0)
print('hand tris',len(Fv),'knuckle axis',k.round(3),'knuckles',mid.round(3),'finger centre',fc.round(3)); hand=dict(axis=k.tolist(),mid=mid.tolist(),grip=((fc+mid)/2).tolist())
def ell(c,r,seg=(16,10),R=np.eye(3),cut=None):
    i,j=seg; th=np.linspace(0,2*np.pi,i+1); ph=np.linspace(0,np.pi,j+1); g=lambda t,p:np.array([np.sin(p)*np.cos(t)*r[0],np.sin(p)*np.sin(t)*r[1],np.cos(p)*r[2]]); Q=[]
    for x in range(i):
        for y in range(j): p=[g(th[x],ph[y]),g(th[x],ph[y+1]),g(th[x+1],ph[y+1]),g(th[x+1],ph[y])]; Q+= [[p[0],p[1],p[2]],[p[0],p[2],p[3]]]
    return np.array(Q)@R.T+np.array(c)
def Rz(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def Rx(a): c,s=np.cos(a),np.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def solid(P,patch): # planar uv in one 1/4 x 1/4 cell of tile 3
    q=P.reshape(-1,3); lo=q.min(0); sz=np.maximum(np.ptp(q,0),1e-6); n=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); uv=((P-lo)/sz)[...,[0,2]]*.9+.05; return (np.array([1,1])+(np.array([patch%4,patch//4])+uv)/4)/2
LODS=[(.0105,1.0,1.0),(.019,.55,.45),(.036,.22,.12)]; B=Bin(); H2=lambda P:np.stack([-P[...,0],P[...,2],-P[...,1]],-1)*1.05
tex=[]
for lod,(ts,bs,hs) in enumerate(LODS):
    out={'body':[],'helmet':[]}
    def add(kind,P,U,target,wf,ang=.9):
        o=to_mesh('q',P,None,U,2e-4); decimate(o,target); T,V,N,UU=corners(o,ang); p=V[T].reshape(-1,3); N=N.reshape(-1,3)
        out[kind].append((p,N,UU.reshape(-1,2),wf(p)))
    one=lambda i:(lambda p:np.eye(16)[np.full(len(p),i)])
    P_,N_,U_,W_,_l=suit(ts); m1=np.array([-1,1,1.])
    for a_ in((P_,N_,U_,W_),((P_*m1)[:,::-1],(N_*m1)[:,::-1],U_[:,::-1],W_[:,::-1][...,swap])): out['body'].append((a_[0].reshape(-1,3),a_[1].reshape(-1,3),(a_[2]/2).reshape(-1,2),a_[3].reshape(-1,16)))
    for m,sd in((-1,'R'),(1,'L')):
        s3=np.array([m*-1.,1,1]); bp=bP*s3+np.array([m*.129,.012,0]); bu=u(bU,1)
        if m==1: bp=bp[:,::-1]; bu=bu[:,::-1]
        def bw(p,sd=sd): k=np.clip((p[:,2]-.09)/.07,0,1); w=np.zeros((len(p),16)); w[:,bi['sh'+sd]]=k; w[:,bi['ft'+sd]]=1-k; return w
        add('body',bp,bu,int(9443*[.6,.22,.06][lod]),bw)
        fv=Fv*np.array([m,1,1]); 
        if m==-1: fv=fv[:,::-1]
        kd=mid-np.array(hand['grip']); kd/=np.linalg.norm(kd); s1=np.array([m,1,1]); bk=((fv.mean(1)-(mid*s1))@(kd*s1))>-.012
        for g_,pc in((fv[~bk],0),(fv[bk],4)): add('body',g_,solid(fv,pc)[~bk if pc==0 else bk],int(len(g_)*[1,.6,.25][lod]),one(bi['ha'+sd]))
        if lod<2:
            ka=k/np.linalg.norm(k); kc=np.cross(ka,kd); R_=np.stack([ka,kc,kd],1)*s1[:,None]
            for off,rad,pc in((0,(.036,.013,.010),1),(-.03,(.028,.018,.008),5)): q=ell((mid+kd*.011+kc*off)*s1,rad,(12,7),R_); add('body',q,solid(q,pc),110,one(bi['ha'+sd]))
            fa=(SJ['haL']-SJ['faL']); fa/=np.linalg.norm(fa); a1=np.cross(fa,[0,1,0]); a1/=np.linalg.norm(a1); RR=np.stack([a1,np.cross(fa,a1),fa],1)*s1[:,None]
            q=ell((SJ['haL']-fa*.045)*s1,(.043,.043,.058),(16,10),RR); add('body',q,solid(q,4),200,one(bi['fa'+sd])); q=ell((SJ['haL']-fa*.052)*s1,(.0455,.0455,.012),(16,6),RR); add('body',q,solid(q,1),120,one(bi['fa'+sd]))
        if lod<2:
            kn=np.array([m*.1595,-.050,.505]); q=ell(kn,(.0125,.036,.052),(20,12),Rz(m*-.35)); add('body',q,solid(q,1),400,one(bi['sh'+sd]))
            el=np.array([m*.3225,.030,1.128]); q=ell(el,(.013,.028,.044),(18,10)); add('body',q,solid(q,1),300,one(bi['fa'+sd]))
    for (n,cnt),p,uu in zip(hK,hP,hU):
        if lod and n in('Pattern','InnerBase'): continue
        if lod==2 and n in('PatternStripes','BottomStriper'): continue
        lb={'Glass':(8,0),'Body':(0,0)}.get(n)
        add('helmet',p,u(uu,2) if n!='Glass' else solid(p,3),max(60,int(cnt*[.35,.1,.03][lod])),one(bi['head']),.8)
    for kind,ps in out.items():
        p,N,UU,w=[np.concatenate(x) for x in zip(*ps)]; Jx=np.argsort(-w,1)[:,:4]; w4=np.take_along_axis(w,Jx,1); w4/=w4.sum(1,keepdims=True); f,i=index(p,N,UU); G=H2(p); n=np.stack([-N[:,0],N[:,2],-N[:,1]],1); tri=i.reshape(-1,3); fn=np.cross(G[f][tri[:,1]]-G[f][tri[:,0]],G[f][tri[:,2]]-G[f][tri[:,0]]); print(kind,lod,'agree',((fn*n[f][tri].sum(1)).sum(1)>0).mean().round(2))
        B.mesh(kind,lod,G[f],n[f],UU[f],i,w4[f],Jx[f])
        if lod==0: tex.append((kind,p.reshape(-1,3,3),UU.reshape(-1,3,2)))
h1=lambda v:H2(np.array(v)).tolist(); hv=lambda v:(H2(np.array(v))/1.05).tolist()
# ---- heads for the podium: MIT-licensed Rocketbox people, from the collar up
def head(k,who,code):
    old=set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=RB+who+'.fbx'); new=[o for o in bpy.data.objects if o not in old]; am=[o for o in new if o.type=='ARMATURE'][0]; b=[o for o in new if o.type=='MESH'][0]; me=b.data; me.calc_loop_triangles(); names=[m.name for m in me.materials]; nk=np.array(am.matrix_world@next(x for x in am.data.bones if x.name.endswith('Head')).head_local)
    V=np.array([b.matrix_world@v.co for v in me.vertices]); U=np.array([d.uv[:] for d in me.uv_layers[0].data]); cn=np.array([c.vector[:] for c in me.corner_normals]); cn=cn@np.array(b.matrix_world.to_3x3().normalized()).T
    for part in('head','opacity'):
        q=[t for t in me.loop_triangles if part in names[t.material_index] and min(V[i][2] for i in t.vertices)>1.40]
        if not q: continue
        T=np.array([t.vertices[:] for t in q]); L_=np.array([t.loops[:] for t in q]); P=V[T].reshape(-1,3)+np.array([0,-.012,-.040]); N=cn[L_].reshape(-1,3); UU=U[L_].reshape(-1,2); UU=np.stack([UU[:,0]%1.0001,1-UU[:,1]%1.0001],1)
        t_=np.clip((P[:,2]-1.44)/.07,0,1); w4=np.zeros((len(P),4)); w4[:,0]=t_; w4[:,1]=1-t_; Jx=np.tile([3,2,0,0],(len(P),1)); f,i=index(P,N,UU); G=H2(P); n=np.stack([-N[:,0],N[:,2],-N[:,1]],1); B.mesh(('head' if part=='head' else 'lash')+str(k),0,G[f],n[f],UU[f],i,w4[f],Jx[f]); print(who,part,len(q),P.min(0).round(3),P.max(0).round(3))
        im_=Image.open(RB+f'{code}_{part}_color.tga'); im_=im_.convert('RGBA' if part=='opacity' else 'RGB').resize((512,512) if part=='opacity' else (1024,1024),Image.LANCZOS); im_.save(f"{'lash' if part=='opacity' else 'head'}{k}.webp",quality=86,method=5)
    for o in new: bpy.data.objects.remove(o)
RB='../rb/'
for k_,(a_,b_) in enumerate((('Sports_Male_02','m301'),('Male_Adult_12','m007'),('Male_Adult_08','m014'),('Male_Adult_01','m002'),('Male_Adult_05','m009'))): head(k_,a_,b_)
B.save('rider.bin',dict(bones=BN,joints=[h1(SJ[n]) for n in BN],hand=dict(axis=hv(hand['axis']),mid=h1(hand['mid']),grip=h1(hand['grip']))))
pickle.dump(tex,open('ridertex.pkl','wb'))
# ---- atlas 2x2 of 1024: suit, boot, helmet, solids
Wd=1024; Z=np.zeros((2*Wd,2*Wd,3),'f'); base,orm,nor,idx=Z.copy()+.5,Z.copy(),Z.copy(),Z.copy(); orm[:]=(1,.6,0); nor[:]=(.5,.5,1)
im=lambda p:np.asarray(Image.open(p).convert('RGB').resize((Wd,Wd))).astype('f')/255; sl=lambda t:(slice(t//2*Wd,t//2*Wd+Wd),slice(t%2*Wd,t%2*Wd+Wd))
P_,N_,U_,W_,l_=suit(.0105); order=np.argsort(l_!=2,kind='stable'); at,hit=raster(U_[order],np.concatenate([P_,np.repeat(l_[:,None,None],3,1)],2)[order],(Wd,Wd),12); f_=hit.reshape(-1); sh_,ix_,ro_,he_=SM.paint(at.reshape(-1,4)[f_][:,:3].astype(float),np.round(at.reshape(-1,4)[f_][:,3]).astype(int),None)
def full(v,bg): o=np.full((Wd*Wd,)+v.shape[1:],bg,'f'); o[f_]=v; return o.reshape((Wd,Wd)+v.shape[1:])
from scipy.ndimage import gaussian_filter as gf
rg=np.random.default_rng(4); grain=gf(rg.normal(0,1,(Wd,Wd)),1.1); grain/=grain.std(); cloud=gf(rg.normal(0,1,(Wd,Wd)),14); cloud/=cloud.std(); He=full(he_,0)+grain*.00005; px=Wd*SM.SC; dx=(np.roll(He,-1,1)-np.roll(He,1,1))/2*px; dy=(np.roll(He,-1,0)-np.roll(He,1,0))/2*px; hs=hit&np.roll(hit,1,0)&np.roll(hit,-1,0)&np.roll(hit,1,1)&np.roll(hit,-1,1); dx=np.clip(np.where(hs,dx,0),-1.2,1.2); dy=np.clip(np.where(hs,dy,0),-1.2,1.2); nl=np.sqrt(dx*dx+dy*dy+1)
base[sl(0)]=np.clip(full(sh_,.5)*(1+cloud*.018+grain*.012),0,1)[...,None]; idx[sl(0)]=full(ix_,0); orm[sl(0)]=np.stack([np.ones((Wd,Wd)),np.clip(full(ro_,.5)+cloud*.02+grain*.02,.15,.95),np.zeros((Wd,Wd))],-1); nor[sl(0)]=np.stack([-dx/nl*.5+.5,dy/nl*.5+.5,.5/nl+.5],-1)
b,o_,n_=[im(f'tex/boot_Image_{i}.png') for i in(0,1,2)]; r_,g_,b_=b[...,0],b[...,1],b[...,2]; from scipy.ndimage import gaussian_filter as gf0; gr=gf0(((g_>r_*1.2)&(g_>.3)).astype('f'),9)>.42; re=(gf0(((r_>.4)&(g_<.25)).astype('f'),3)>.5)&~gr; bl=(b_>r_*1.5)&(b_>.3); l=b.mean(2); base[sl(1)]=np.where((gr|re)[...,None],.85,np.clip(l*.35,0,.12)[...,None]); I=idx[sl(1)]; I[...,0]=gr; I[...,2]=re; q=o_.copy(); q[...,2]=0; q[...,1]=np.where(gr,.35,np.clip(o_[...,1],.4,.8)); orm[sl(1)]=q; nor[sl(1)]=n_
b=im('tex/helm_Image_0.png'); hP_=np.concatenate([p for (n,_),p in zip(hK,hP) if n!='Glass']); hU_=np.concatenate([q for (n,_),q in zip(hK,hU) if n!='Glass']); pos,hit=raster(u(hU_,2)*2-np.array([0,1]),hP_,(Wd,Wd)); X,Y,Zz=np.abs(pos[...,0]),pos[...,1],pos[...,2]-1.612; red=(b[...,0]>.5)&(b[...,1]<.3); top=(X<.028); acc=(red|((X>.028)&(X<.036))|(np.abs(Zz+.045-Y*.55)<.008))&hit; sec=((Zz<-.045+Y*.55)|top)&~acc; base[sl(2)]=.92; I=idx[sl(2)]; I[...,2]=acc; I[...,1]=sec&~acc; I[...,0]=~sec&~acc; orm[sl(2)]=(1,.16,0)
rng=np.random.default_rng(1); s=sl(3); q=Wd//4; Bq=base[s]; Iq=idx[s]; Oq=orm[s]; noise=rng.normal(0,1,(Wd,Wd)); 
for p,(col,ix,rough) in enumerate([(.055,None,.55),(.9,2,.45),(.9,0,.4),(.015,None,.05),(.85,1,.5),(.62,None,.28)]):
    c=(slice(p//4*q,p//4*q+q),slice(p%4*q,p%4*q+q)); Bq[c]=col+noise[c][...,None]*(.006 if p==0 else 0); Oq[c]=(1,rough,1. if p==5 else 0.)
    if ix is not None: Iq[c][...,ix]=1
sv=lambda a:Image.fromarray((np.clip(a,0,1)*255).round().astype('uint8'))
for n,a,qq in(('base',base,86),('orm',orm,82),('nor',nor,88),('idx',idx,88)): sv(a).save(f'rider_{n}_2k.webp',quality=qq,method=5); sv(a).resize((Wd,Wd),Image.LANCZOS).save(f'rider_{n}_1k.webp',quality=qq,method=5)
C=[np.array(c) for c in([.85,.85,.82],[.03,.2,.25],[.9,.25,.08])]; sv(base*(1-idx.sum(2,keepdims=True))+base*sum(idx[...,i:i+1]*C[i] for i in range(3))).resize((1024,1024)).save('rider_comp.png')
