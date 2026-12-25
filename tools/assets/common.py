import bpy,numpy as np,json
from PIL import Image
def to_mesh(name,P,N,UV,weld=1e-4):
    """P (t,3,3) UV (t,3,2) -> bpy mesh welded by position, uv per loop."""
    n=len(P); q=np.round(P.reshape(-1,3)/weld).astype(np.int64); _,first,inv=np.unique(q,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1)
    F=inv.reshape(-1,3); ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]); F=F[ok]; uv=UV[ok].reshape(-1,2); V=P.reshape(-1,3)[first]
    me=bpy.data.meshes.new(name); me.from_pydata(V.tolist(),[],F.tolist()); l=me.uv_layers.new(name='u'); 
    if len(me.loops)==len(uv): l.data.foreach_set('uv',uv.astype('f').ravel())
    else: raise SystemExit('loops')
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def decimate(o,target):
    n=len(o.data.polygons); 
    if n<=target: return
    m=o.modifiers.new('d','DECIMATE'); m.ratio=target/n; m.use_collapse_triangulate=True; apply(o)
def apply(o):
    dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=me
def corners(o,angle=.7):
    me=o.data; me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.set_sharp_from_angle(angle=angle); me.calc_loop_triangles()
    T=np.array([t.vertices[:] for t in me.loop_triangles]); L=np.array([t.loops[:] for t in me.loop_triangles]); V=np.array([v.co[:] for v in me.vertices]); N=np.array([c.vector[:] for c in me.corner_normals]); U=np.array([d.uv[:] for d in me.uv_layers[0].data])
    return T,V,N[L],U[L]
def index(P,N,U,extra=None):
    """Indexed buffers from corner soup."""
    k=np.concatenate([np.round(P*2e4),np.round(N*60),np.round(U*8192)]+([extra] if extra is not None else []),1).astype(np.int64); _,f,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); 
    # order by first use, for vertex cache
    o=np.argsort(f); r=np.empty_like(o); r[o]=np.arange(len(o)); return f[o],r[inv]
class Bin:
    def __init__(s): s.b=bytearray(); s.j=[]
    def put(s,a): 
        while len(s.b)%4: s.b+=b'\0'
        o=len(s.b); s.b+=a.tobytes(); return o
    def mesh(s,name,lod,P,N,U,I,W=None,J=None):
        lo,hi=P.min(0),P.max(0); e=dict(n=name,lod=lod,v=len(P),i=len(I),lo=lo.tolist(),sz=(hi-lo).tolist()); q=np.round((P-lo)/np.maximum(hi-lo,1e-9)*65535).astype('<u2'); e['p']=s.put(np.concatenate([q,np.zeros((len(q),1),'<u2')],1)); e['nr']=s.put(np.concatenate([np.round(N*127).astype('i1'),np.zeros((len(N),1),'i1')],1)); e['uv']=s.put(np.round(np.clip(U,0,1)*65535).astype('<u2')); e['ix']=s.put(I.astype('<u4' if len(P)>65535 else '<u2')); e['w32']=len(P)>65535
        if W is not None: e['w']=s.put(np.round(W*255).astype('u1')); e['jt']=s.put(J.astype('u1'))
        s.j.append(e)
    def save(s,path,meta): 
        h=json.dumps(dict(m=s.j,**meta),separators=(',',':')).encode(); h+=b' '*(-len(h)%4); open(path,'wb').write(np.uint32(len(h)).tobytes()+h+bytes(s.b)); print(path,len(s.b)>>10,'KB',[(e['n'],e['lod'],e['i']//3) for e in s.j])
def raster(U,A,size,pad=3):
    """Rasterise per-corner attributes A (t,3,k) into uv space (v down)."""
    w,h=size; k=A.shape[2]; out=np.zeros((h,w,k),'f'); hit=np.zeros((h,w),bool)
    X=U*np.array([w,h])-.5
    for t in range(len(U)):
        p=X[t]; lo=np.floor(p.min(0)).astype(int); hi=np.ceil(p.max(0)).astype(int)+1; lo=np.maximum(lo,0); hi=np.minimum(hi,[w,h])
        if (hi<=lo).any(): continue
        d=(p[1,0]-p[0,0])*(p[2,1]-p[0,1])-(p[2,0]-p[0,0])*(p[1,1]-p[0,1])
        if abs(d)<1e-9: continue
        gx,gy=np.meshgrid(np.arange(lo[0],hi[0]),np.arange(lo[1],hi[1])); b=((gx-p[0,0])*(p[2,1]-p[0,1])-(gy-p[0,1])*(p[2,0]-p[0,0]))/d; c=((gy-p[0,1])*(p[1,0]-p[0,0])-(gx-p[0,0])*(p[1,1]-p[0,1]))/d; a=1-b-c; m=(a>-.02)&(b>-.02)&(c>-.02)
        if not m.any(): continue
        out[gy[m],gx[m]]=a[m,None]*A[t,0]+b[m,None]*A[t,1]+c[m,None]*A[t,2]; hit[gy[m],gx[m]]=True
    for _ in range(pad*2):
        n=np.zeros_like(out); c=np.zeros((h,w),'f')
        for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): s=np.roll(hit,(dy,dx),(0,1)); n+=np.roll(out,(dy,dx),(0,1))*s[...,None]; c+=s
        g=~hit&(c>0); out[g]=n[g]/c[g][:,None]; hit|=g
    return out,hit
