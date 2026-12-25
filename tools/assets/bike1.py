"""Straighten, classify and save the bike as groups. Out: bike.npz (verts in game axes: x right, y up, z forward, metres)."""
import bpy,numpy as np,sys
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath='glb/002.glb')
C=[]
for o in bpy.context.scene.objects:
    if o.type!='MESH': continue
    me=o.data; V=np.array([o.matrix_world@v.co for v in me.vertices]); me.calc_loop_triangles()
    T=np.array([t.vertices[:] for t in me.loop_triangles]); L=np.array([t.loops[:] for t in me.loop_triangles]); uv=np.array([d.uv[:] for d in me.uv_layers[0].data]); 
    N=np.array([ln.vector[:] for ln in me.corner_normals]); R=np.array(o.matrix_world.to_3x3()); N=N@np.linalg.inv(R); N/=np.linalg.norm(N,axis=1)[:,None]+1e-12
    par=list(range(len(V))); key={}
    def f(a):
        while par[a]!=a: par[a]=par[par[a]]; a=par[a]
        return a
    for i,p in enumerate(np.round(V,4)):
        k=tuple(p)
        if k in key: par[f(i)]=f(key[k])
        else: key[k]=i
    for t in T: a=f(t[0]); par[f(t[1])]=a; par[f(t[2])]=a
    r=np.array([f(t[0]) for t in T])
    for g in np.unique(r): m=r==g; C.append(dict(ob=int(o.name.split('_')[1]),mat=me.materials[0].name[-5:].replace('n',''),P=V[T[m]],N=N[L[m]],UV=uv[L[m]]))
def allrot(R,sel=lambda c:True,o=np.zeros(3)):
    for c in C:
        if sel(c): c['P']=(c['P']-o)@R.T+o; c['N']=c['N']@R.T
def rotm(ax,a):
    ax=ax/np.linalg.norm(ax); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def align(a,b): v=np.cross(a,b); return rotm(v,np.arcsin(np.clip(np.linalg.norm(v),-1,1))) if np.linalg.norm(v)>1e-9 else np.eye(3)
def pts(c): return c['P'].reshape(-1,3)
def axle(c): 
    p=pts(c); q=p-(p.min(0)+p.max(0))/2; q=p-p.mean(0); w,U=np.linalg.eigh(q.T@q); a=U[:,0]; return a*np.sign(a[0])
big=lambda mat:max((c for c in C if c['mat']==mat),key=lambda c:len(c['P']))
rt=big('10SG'); ft=big('9SG'); X=np.array([1.,0,0])
a=axle(rt); print('rear axle',a); allrot(align(a,X)); 
b=axle(ft); print('front axle after un-lean',b)
# steering axis: long thin fork tubes in 12SG
cand=[c for c in C if c['mat']=='12SG' and np.ptp(pts(c)[:,2])>.4 and len(c['P'])>300]
ax=[]
for c in cand:
    p=pts(c); q=p-p.mean(0); w,U=np.linalg.eigh(q.T@q); d=U[:,2]*np.sign(U[2,2]); print('tube',len(c['P']),p.min(0).round(3),p.max(0).round(3),d.round(3),(w/w[2]).round(3)); 
    if w[1]/w[2]<.03: ax.append((d,p.mean(0)))
S=np.mean([d for d,_ in ax],0); S/=np.linalg.norm(S); O=np.mean([m for _,m in ax],0); print('steer axis',S,'rake deg',np.degrees(np.arctan2(S[1],S[2])),O)
S=np.array([0,np.sin(np.radians(20)),np.cos(np.radians(20))])
steer=lambda c:c['mat'] in('9SG','12SG')
best=min(np.linspace(-.6,.6,2401),key=lambda t:abs((rotm(S,t)@b)[1])); print('steer angle',np.degrees(best)); allrot(rotm(S,best),steer,O)
allrot(align(axle(ft),X),steer,O)
c0=(pts(rt).min(0)+pts(rt).max(0))/2; c1=(pts(ft).min(0)+pts(ft).max(0))/2; print('centres',c0,c1,'r',np.ptp(pts(rt)[:,2])/2,np.ptp(pts(ft)[:,2])/2, 'front axle now',axle(ft))
# game axes: Blender (x right?, -y forward, z up) seen from behind with +x... forward -y, up z => right = forward x up = (-y)x(z) = -x
s=.92; mid=(c0+c1)/2; g=min(pts(rt)[:,2].min(),pts(ft)[:,2].min())
for c in C:
    x0=c1[0] if steer(c) else c0[0]
    c['P']=np.stack([-(c['P'][...,0]-x0),c['P'][...,2]-g,-(c['P'][...,1]-mid[1])],-1)*s; c['N']=np.stack([-c['N'][...,0],c['N'][...,2],-c['N'][...,1]],-1)
Sg=np.array([-S[0],S[2],-S[1]]); Og=np.array([0,(O[2]-g)*s,-(O[1]-mid[1])*s]); RA=np.array([0,(c0[2]-g)*s,-(c0[1]-mid[1])*s]); FA=np.array([0,(c1[2]-g)*s,-(c1[1]-mid[1])*s])
print('game: rear axle',RA,'front axle',FA,'steer',Sg,Og)
import pickle; pickle.dump(dict(C=C,S=Sg,O=Og,RA=RA,FA=FA),open('bike1.pkl','wb'))
