import sys; sys.path.insert(0,'../py')
from common import *
from scipy.spatial import cKDTree
RB='../rb/'
def rot(a,b):
    a=a/np.linalg.norm(a); b=b/np.linalg.norm(b); v=np.cross(a,b); c=a@b; K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]); return np.eye(3)+K+K@K/(1+c)
bpy.ops.wm.read_factory_settings(use_empty=True)
# ---- Rocketbox body: joints, weights, and a hand curled into a grip
bpy.ops.import_scene.fbx(filepath=RB+'Male_Adult_01.fbx'); arm=[o for o in bpy.context.scene.objects if o.type=='ARMATURE'][0]; body=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
J={b.name[6:]:np.array(arm.matrix_world@b.head_local) for b in arm.data.bones}; vg=[g.name[6:] for g in body.vertex_groups]
BN=['pelvis','spine','chest','head','uaL','faL','haL','uaR','faR','haR','thL','shL','ftL','thR','shR','ftR']
def bone(n):
    if n=='Pelvis': return 0
    if n in('Spine','Spine1'): return 1
    if n=='Spine2' or 'Clavicle' in n: return 2
    for k,o in(('L ',4),('R ',7)):
        if n.startswith(k):
            m=n[2:]
            if m.startswith('UpperArm'): return o
            if m.startswith('Forearm'): return o+1
            if m.startswith('Hand') or m.startswith('Finger'): return o+2
            q=10 if k=='L ' else 13
            if m.startswith('Thigh'): return q
            if m.startswith('Calf'): return q+1
            if m.startswith('Foot') or m.startswith('Toe'): return q+2
    return 2 if n=='Neck' else 3
R0=np.array([body.matrix_world@v.co for v in body.data.vertices]); W=np.zeros((len(R0),16))
for i,v in enumerate(body.data.vertices):
    for g in v.groups: W[i,bone(vg[g.group])]+=g.weight
W/=W.sum(1,keepdims=True)
# curl fingers
for b in arm.pose.bones:
    n=b.name[6:]
    if 'Finger' in n:
        b.rotation_mode='XYZ'; f=n.split('Finger')[1]; s=1
        if f[0]=='0': b.rotation_euler=(0,0,np.radians({'0':12,'01':28,'02':30}[f]))
        else: b.rotation_euler=(0,0,np.radians([72,82,50][len(f)-1] if len(f)==1 else [82,50][int(f[1])-1]))
bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); ev=body.evaluated_get(dg).to_mesh(); H1=np.array([body.matrix_world@v.co for v in ev.vertices])
ev.calc_loop_triangles(); HT=np.array([t.vertices[:] for t in ev.loop_triangles])
import pickle; pickle.dump(dict(J=J,W=W,R0=R0,H1=H1,HT=HT,BN=BN),open('rb1.pkl','wb'))
print({k:v.round(3).tolist() for k,v in J.items() if k in('L UpperArm','L Forearm','L Hand','L Thigh','L Calf','L Foot','Neck','Head','Spine2','L Finger1','L Finger4')})
