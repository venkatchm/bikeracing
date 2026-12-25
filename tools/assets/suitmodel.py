# The race suit, made from scratch: a fitted body described by smooth shapes, cut into leather panels with seams, stretch ribs, a zip and a collar.
# Blender axes: x to the rider's left, y backwards, z up; metres before the 1.05 export scale. Only the left half is built; the right is its mirror and shares the texture.
import numpy as np
from scipy.interpolate import PchipInterpolator as Pc
SH,EL,WR=np.array([.178,.025,1.385]),np.array([.287,.015,1.15]),np.array([.425,-.118,.978]); HP,KN,AN=np.array([.09,-.012,.90]),np.array([.104,-.030,.50]),np.array([.129,.012,.11])
TZ,HW,YF,YB=np.array([(.78,.105,-.055,.060),(.82,.140,-.082,.090),(.87,.160,-.101,.104),(.92,.162,-.106,.102),(.98,.151,-.107,.090),(1.04,.144,-.106,.080),(1.10,.1465,-.110,.084),(1.16,.152,-.119,.095),(1.22,.162,-.126,.106),(1.28,.168,-.125,.112),(1.33,.164,-.111,.110),(1.375,.142,-.088,.100),(1.412,.105,-.071,.087),(1.44,.0775,-.063,.074),(1.46,.070,-.060,.068),(1.50,.069,-.060,.066)]).T
hw,yf,yb=Pc(TZ,HW),Pc(TZ,YF),Pc(TZ,YB); TOP=1.482
st=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def smin(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
def cone(p,a,b,ra,rb): a,b=np.array(a),np.array(b); d=b-a; t=np.clip((p-a)@d/(d@d),0,1); return np.linalg.norm(p-a-t[...,None]*d,axis=-1)-(ra+(rb-ra)*t)
def ell(p,c,r,tilt=0):
    q=p-np.array(c); 
    if tilt: s,k=np.sin(tilt),np.cos(tilt); q=np.stack([q[...,0],k*q[...,1]-s*q[...,2],s*q[...,1]+k*q[...,2]],-1)
    r=np.array(r); k0=np.linalg.norm(q/r,axis=-1); k1=np.linalg.norm(q/(r*r),axis=-1); return k0*(k0-1)/np.maximum(k1,1e-6)
def torso(p):
    z=np.clip(p[...,2],.78,1.5); a,f,b=hw(z),yf(z),yb(z); c,h=(f+b)/2,(b-f)/2; n=2.35; d=((np.abs(p[...,0]/a)**n+np.abs((p[...,1]-c)/h)**n)**(1/n)-1)*np.minimum(a,h); return np.maximum(d,.78-p[...,2])
def parts(p):
    x=np.abs(p[...,0]); p=np.stack([x,p[...,1],p[...,2]],-1); t=torso(p)
    for c,r,k in (((.068,-.100,1.275),(.074,.036,.055),.03),((.112,.052,1.20),(.050,.056,.12),.05),((.080,.066,.880),(.076,.058,.080),.04),((.075,.095,1.285),(.060,.030,.070),.03)): t=smin(t,ell(p,c,r),k)
    t=smin(t,cone(p,(.045,.034,1.422),(.158,.027,1.358),.036,.043),.05)
    hump=np.minimum(smin(ell(p,(0,.103,1.312),(.056,.060,.118),.18),ell(p,(0,.118,1.352),(.046,.040,.050)),.03),9)
    t=smin(t,hump,.022)
    arm=cone(p,SH+(-.004,0,-.028),EL,.057,.045); arm=smin(arm,ell(p,SH+(.002,-.002,-.034),(.060,.063,.072)),.045); arm=smin(arm,ell(p,(.238,.000,1.262),(.043,.050,.085),0),.03); arm=smin(arm,cone(p,EL,EL+(WR-EL)*.35,.0455,.0475),.02); arm=smin(arm,cone(p,EL+(WR-EL)*.35,WR,.0475,.033),.02)
    def leg(p):
        l=cone(p,(.088,-.008,.865),KN,.090,.0585); l=smin(l,ell(p,(.098,-.046,.700),(.066,.056,.165)),.04); l=smin(l,ell(p,(.092,.040,.720),(.062,.052,.15)),.04); l=smin(l,cone(p,KN,(.116,-.004,.36),.0575,.052),.03); l=smin(l,ell(p,(.112,.014,.405),(.050,.050,.085)),.03); return smin(l,cone(p,(.116,-.004,.36),(.127,.012,.18),.052,.034),.02)
    L=leg(p); L2=leg(p*np.array([-1,1,1])); return t,arm,L,L2
def field(p):
    t,a,l,l2=parts(p); d=smin(t,a,.050); d=smin(d,smin(l,l2,.02),.045)
    # hard cup on the shoulder and a collar band stand a little proud
    d=d-.0035*st(.0,.012,.056-np.linalg.norm((p-np.array([.226,.012,1.372]))*np.array([.8,1,.85]),axis=-1))*(p[...,0]>.1); return d-.0025*st(1.446,1.452,p[...,2])*(np.abs(p[...,0])<.1)
def grad(p,e=.0015): return np.stack([field(p+np.eye(3)[i]*e)-field(p-np.eye(3)[i]*e) for i in range(3)],-1)/(2*e)
def build(h):
    """Half body as quads-in-pairs (surface nets), each vertex pulled onto the true surface. Returns V,N,T."""
    xs=np.arange(-.5,49)*h; xs=np.arange(-h/2,.50,h); ys=np.arange(-.24,.24,h); nz=int(np.ceil((TOP-.16)/h)); zs=TOP-np.arange(nz,-1,-1)*h
    G=np.stack(np.meshgrid(xs,ys,zs,indexing='ij'),-1); D=np.concatenate([field(g[None]) for g in G]).astype('f'); s=D<0
    A=lambda i,j,k:(slice(i,D.shape[0]-1+i),slice(j,D.shape[1]-1+j),slice(k,D.shape[2]-1+k)); C=[(i,j,k) for i in(0,1) for j in(0,1) for k in(0,1)]; cnt=sum(s[A(*c)].astype(int) for c in C); act=(cnt>0)&(cnt<8); acc=np.zeros(act.shape+(3,)); num=np.zeros(act.shape)
    for c in C:
        for ax in range(3):
            if c[ax]: continue
            e=list(c); e[ax]=1; a,b=D[A(*c)],D[A(*e)]; m=(a<0)!=(b<0); f=np.where(m,a/np.where(m,a-b,1),0); q=np.stack([np.full(act.shape,float(v)) for v in c],-1); q[...,ax]=f; acc+=q*m[...,None]; num+=m
    ids=-np.ones(act.shape,int); ids[act]=np.arange(act.sum()); I=np.argwhere(act); V=np.array([xs[0],ys[0],zs[0]])+(I+acc[act]/num[act][:,None])*h; mid=I[:,0]==0; V[mid,0]=0
    for _ in range(5): d=field(V); g=grad(V); V=V-g*(np.clip(d,-h,h)/np.maximum((g*g).sum(-1),.2))[:,None]; V[mid,0]=0
    V[:,2]=np.minimum(V[:,2],TOP); T=[]
    for ax in range(3):
        o=[i for i in range(3) if i!=ax]; a=s; b=np.roll(s,-1,ax); m=(a!=b); sl=[slice(None)]*3; sl[ax]=slice(0,-1); E=np.argwhere(m[tuple(sl)])
        E=E[(E[:,o[0]]>0)&(E[:,o[1]]>0)&(E[:,o[0]]<s.shape[o[0]]-1)&(E[:,o[1]]<s.shape[o[1]]-1)]
        def cid(da,db): q=E.copy(); q[:,o[0]]-=da; q[:,o[1]]-=db; return ids[q[:,0],q[:,1],q[:,2]]
        q=np.stack([cid(1,1),cid(0,1),cid(0,0),cid(1,0)],1); ins=a[E[:,0],E[:,1],E[:,2]]; f=ins if ax!=1 else ~ins; q=np.where(f[:,None],q,q[:,::-1]); q=q[(q>=0).all(1)]
        d1=np.linalg.norm(V[q[:,0]]-V[q[:,2]],axis=1)<np.linalg.norm(V[q[:,1]]-V[q[:,3]],axis=1); T.append(np.where(d1[:,None,None],q[:,[[0,1,2],[0,2,3]]],q[:,[[0,1,3],[1,2,3]]]).reshape(-1,3))
    T=np.concatenate(T); N=grad(V); N/=np.linalg.norm(N,axis=1,keepdims=True); N[mid,0]=0; fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); flip=(fn*N[T].sum(1)).sum(1)<0; T[flip]=T[flip][:,::-1]; return V,N,T
# ---- unwrapping: torso, arm and leg, each rolled out flat
SC=1/1.105; AX=(WR-SH)/np.linalg.norm(WR-SH); AL=np.linalg.norm(WR-SH); E1=np.array([1,0,0])-AX[0]*AX; E1/=np.linalg.norm(E1); E2=np.cross(AX,E1); et=(EL-SH)@AX
def limb(p,lab):
    """Distance along and angle round the part a point lies on. Arm and leg: 0 is outwards, positive towards the front."""
    t=(p-SH)@AX; c=np.where((t<et)[:,None],SH+(EL-SH)*(t/et)[:,None],EL+(WR-EL)*((t-et)/(AL-et))[:,None]); q=p-c; aa=np.arctan2(q@E2*(-np.sign(E2[1])),q@E1)
    z=p[:,2]; c=np.where((z>KN[2])[:,None],KN+(HP-KN)*((z-KN[2])/(HP[2]-KN[2]))[:,None],AN+(KN-AN)*((z-AN[2])/(KN[2]-AN[2]))[:,None]); la=np.arctan2(-(p[:,1]-c[:,1]),p[:,0]-c[:,0]); zc=np.clip(z,.78,1.5); ta=np.arctan2(p[:,0],-(p[:,1]-(yf(zc)+yb(zc))/2))
    return np.where(lab==1,t,z),np.where(lab==0,ta,np.where(lab==1,aa,la))
def unwrap(V,T):
    c=V[T].mean(1); t,a,l,_=parts(c); lab=np.where((a<t)&(a<l)&((c-SH)@AX>-.02),1,np.where(l<t-.004,2,0)); P=V[T].reshape(-1,3); s,g=limb(P,np.repeat(lab,3)); g=g.reshape(-1,3); s=s.reshape(-1,3); r=(lab>0)&(np.ptp(g,axis=1)>np.pi); g[r]=np.where(g[r]<0,g[r]+2*np.pi,g[r])
    u=np.where(lab[:,None]==0,g*.137+.006,np.where(lab[:,None]==1,s+.095,.45+(g+np.pi)*.086)); v=np.where(lab[:,None]==1,.735+(g+np.pi)*.0545,np.where(lab[:,None]==0,TOP+.004-s,.965-s)); return lab,np.stack([u,v],-1)*SC
def soup(h): V,N,T=build(h); lab,U=unwrap(V,T); return V[T],N[T],U,lab
# ---- cutting pattern, painted by where each point lies on the body
def paint(P,lab,W):
    """P (n,3) positions, lab (n) part. Returns shade, team-colour index weights (n,3), roughness and height (metres)."""
    x,y,z=P.T; t,g=limb(P,lab); n=len(P); shade=np.full(n,.93); I=np.zeros((n,3)); I[:,0]=1; rough=np.full(n,.40); rib=np.zeros(n); perf=np.zeros(n); sd=np.full(n,.05); aa=.0007
    def lay(f,mask,ch,sh=.93,ro=.40,ri=0.,seam=True):
        nonlocal shade,rough,rib,perf,sd
        f=np.where(mask,f,-1.); k=np.clip(f/aa*.5+.5,0,1); c=np.zeros(3); 
        if ch is not None: c[ch]=1
        shade=shade+(sh-shade)*k; I[:]=I+(c-I)*k[:,None]; rough=rough+(ro-rough)*k; rib=rib+(ri-rib)*k; perf=perf*(1-k)
        if seam: sd=np.where(f>0,np.minimum(f,sd if ch=='x' else 9),np.minimum(sd,-f))
    def line(f,mask,ch,w,**k): lay(np.minimum(f+w,w-f*0+9),mask,ch,**k)
    B,A,L=lab==0,lab==1,lab==2; back=g>np.pi/2; arc=g*.137; al=np.abs(g); inner=np.pi-al
    # TORSO -------- air holes in the chest and back
    perf[:]=np.where(B,np.clip(np.minimum.reduce([z-1.10,1.31-z,x-.022,.118-x])/.01,0,1),0)
    side=.030+.022*st(1.06,1.27,z)-np.abs(arc-(.235+.012*st(1.0,1.25,z))); side=np.minimum(side,np.minimum(z-.925,9)); 
    yk=np.where(back,1.268+.040*st(.0,.15,x)+.012*st(.06,.0,x)*0,1.352-.33*x+.4*np.maximum(0,x-.12)); yoke=z-yk
    lay(side+.007,B,2); lay(side,B,None,.035,.78,1)
    lay(yoke+.008,B,2); lay(yoke,B,1)
    low=np.minimum.reduce([z-(.948-.10*x),(1.030-.10*x)-z,(arc-.262)]); lay(low,B&back,None,.035,.78,1)
    seat=np.minimum((.948-.10*x)-z,.125-x+.0); lay(seat,B&back,None,.05,.85)
    lay(.052-x+.35*np.maximum(0,.80-z),B&(z<.86),None,.035,.75,.0)
    wb=np.minimum(z-.957,.985-z); lay(np.minimum(wb,.215-arc),B&~back,None,.035,.78,1)
    lay(z-1.4405,B,2); lay(z-1.447,B,None,.05,.55); lay(.0075-x,B&~back&(z>.875),None,.03,.6); zip_=B&~back&(z>.885)&(x<.0026); shade=np.where(zip_,.62-.35*(np.floor(z/.0022)%2),shade); rough=np.where(zip_,.3,rough)
    # ARM -------- shoulder cup, sleeve, stretch on the inside, forearm guard, cuff
    lay(.118-t+.012*np.cos(g),A,1); cupd=.050-np.linalg.norm((P-np.array([.226,.012,1.372]))*np.array([.8,1,.85]),axis=1); lay(cupd,A,1,.93,.2)
    lay(np.abs(t-.128+0*g)*-1+.0045-.0*g+0,A,2,seam=False) if False else None
    bd=t-(.118+.012*np.cos(g)); lay(np.minimum(bd,.008-bd),A,2,seam=False)
    fo=np.minimum(t-(et+.035),AL-.062-t); lay(np.minimum(fo,(al*-1+1.75)*.045)+.006,A,2,seam=False); lay(np.minimum(fo,(1.75-al)*.045),A,1)
    st_=np.minimum((np.pi*.36-inner)*.05,np.minimum(t-.055,AL-.075-t)); lay(st_,A,None,.035,.78,1)
    elb=np.minimum(.030-np.abs(t-et+.047)*1.,(2.2-al)*.05); lay(elb,A,None,.035,.78,1)
    lay(t-(AL-.058),A,None,.05,.5)
    # LEG -------- thigh, stretch inside and behind the knee, ribs above the knee, knee cup and shin
    h=t; lay(.622-h+.03*np.cos(g-.4),L,1); bd=(.622+.03*np.cos(g-.4))-h; lay(np.minimum(bd+.008,-bd),L,2,seam=False)
    lay(np.minimum((np.pi*.37-inner)*.075,h-.30),L,None,.035,.75,.0); bk=np.abs(np.arctan2(np.sin(g+np.pi/2),np.cos(g+np.pi/2)))
    lay(np.minimum(.075-np.abs(h-.512),(1.05-bk)*.062),L,None,.035,.78,1); lay(np.minimum(.72-h,(.45-bk)*.075)*1.,L&(h>.55),None,.035,.75,1)
    ac=np.abs(np.arctan2(np.sin(g-1.0),np.cos(g-1.0))); lay(np.minimum(.022-np.abs(h-.600-.012*np.cos(g)),(1.35-ac)*.066),L,None,.035,.78,1)
    kc=np.minimum(.052-np.abs(h-.498),(.95-ac)*.06); lay(kc,L,0,.93,.3); lay(.385-h,L,None,.05,.6)
    # height: panels swell between their seams, ribs, holes and stitches
    H=.0011*(1-np.exp(-sd/.007))-.0009*np.exp(-(sd/.0014)**2); ph=np.where(A,t,z)/.0088; rb=np.abs(np.sin(np.pi*ph)); H+=rib*.0016*rb**.6; shade=shade*(1-.55*rib*(1-rb)**2); shade=shade*(1-.38*np.exp(-(sd/.0016)**2))
    q=(x*.6+y*.5+z)/.0058; dash=(np.abs(q-np.floor(q)-.5)<.32)*np.clip(1.6-np.abs(sd-.0042)/.0006,0,1)*(1-rib); shade=np.where(shade>.3,shade*(1-.22*dash),shade+.10*dash); H+=.0003*dash
    pu,pv=np.where(back,arc,arc)/.0085,z/.0074; r_=np.floor(pv); fx=(pu+.5*(r_%2))%1-.5; fy=pv%1-.5; hole=perf*np.clip(1.5-np.hypot(fx*.0085,fy*.0074)/.0011,0,1); shade=shade*(1-.62*hole); H-=.0008*hole
    return shade,I,rough,H
