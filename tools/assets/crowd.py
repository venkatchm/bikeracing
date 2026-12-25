# Renders cheering and clapping spectators to a sprite atlas: 16 people, 8 frames each, 128x256 cells.
import bpy,sys,os,glob,math
import numpy as np
from mathutils import Vector
RB,OUT,part,parts=sys.argv[-4],sys.argv[-3],int(sys.argv[-2]),int(sys.argv[-1])
P=[('Male_Adult_01','m_cheer_01'),('Female_Adult_02','f_cheer_01'),('Male_Adult_05','m_cheer_03'),('Female_Adult_05','f_cheer_03'),('Male_Adult_08','m_cheer_04'),('Female_Adult_08','f_claphands_01'),('Male_Adult_12','m_claphands_01'),('Female_Adult_11','f_cheer_01'),
('Male_Adult_15','m_cheer_01'),('Female_Adult_14','f_cheer_03'),('Male_Adult_19','m_cheer_03'),('Sports_Male_02','m_cheer_04'),('Male_Adult_05','m_claphands_01'),('Female_Adult_02','f_claphands_01'),('Male_Adult_01','m_cheer_04'),('Female_Adult_08','f_cheer_01')]
for i,(who,an) in enumerate(P):
    if i%parts!=part: continue
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    f=[g for g in glob.glob(RB+'/**/*.fbx',recursive=True) if os.path.basename(g).startswith(who+'.')][0]; bpy.ops.import_scene.fbx(filepath=f)
    arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0]; mine=set(bpy.data.objects)
    g=[x for x in glob.glob(RB+'/**/*.fbx',recursive=True) if os.path.basename(x).startswith(an+'.')][0]; bpy.ops.import_scene.fbx(filepath=g)
    new=[o for o in bpy.data.objects if o not in mine]; src=[o for o in new if o.type=='ARMATURE'][0]; act=src.animation_data.action; a0,a1=act.frame_range
    if arm.animation_data is None: arm.animation_data_create()
    arm.animation_data.action=act
    if hasattr(arm.animation_data,'action_slot') and len(act.slots): arm.animation_data.action_slot=act.slots[0]
    for o in new: o.hide_render=True
    tg=[x for x in glob.glob(RB+'/**/*',recursive=True) if x.lower().endswith(('.tga','.png')) and who.lower() in os.path.dirname(x).lower()+os.path.basename(x).lower() and 'color' in x.lower()]
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        b=next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not b: continue
        for l in list(b.inputs['Base Color'].links): pass
        part_='head' if 'head' in m.name.lower() else 'opacity' if 'opac' in m.name.lower() else 'body'
        t=[x for x in tg if part_ in os.path.basename(x).lower()]
        if t:
            n=m.node_tree.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(t[0],check_existing=True); m.node_tree.links.new(n.outputs[0],b.inputs['Base Color'])
            for l in list(b.inputs['Alpha'].links): m.node_tree.links.remove(l)
            b.inputs['Alpha'].default_value=1
            if part_=='opacity': m.node_tree.links.new(n.outputs[1],b.inputs['Alpha'])
        b.inputs['Roughness'].default_value=.8; b.inputs['Specular IOR Level'].default_value=.15
        for l in list(b.inputs['Metallic'].links): m.node_tree.links.remove(l)
        b.inputs['Metallic'].default_value=0
    sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=20; sc.cycles.use_denoising=False; sc.render.threads_mode='FIXED'; sc.render.threads=4
    sc.render.film_transparent=True; sc.render.resolution_x=128; sc.render.resolution_y=256; sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'; sc.view_settings.view_transform='Standard'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.85,1,1); w.node_tree.nodes['Background'].inputs[1].default_value=.75
    su=bpy.data.lights.new('s','SUN'); su.energy=2.6; su.angle=.03; so=bpy.data.objects.new('s',su); so.rotation_euler=(.75,.35,.3); sc.collection.objects.link(so)
    cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=2.4; co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
    # facing: use foot-to-toe direction
    sc.frame_set(int(a0)+20); bpy.context.view_layer.update(); W=arm.matrix_world; bn=arm.pose.bones; gb=lambda q:next(b for b in bn if b.name.endswith(q)); d=(W@gb('L Toe0').head-W@gb('L Foot').head)+(W@gb('R Toe0').head-W@gb('R Foot').head); d.z=0; d.normalize()
    # the liveliest two seconds: hands high for cheering, hands moving for clapping
    fr=list(range(int(a0)+20,int(a1)-4,4)); H=[]
    for q in fr: sc.frame_set(q); H.append([(W@gb('L Hand').head)[:],(W@gb('R Hand').head)[:]])
    H=np.array(H); n=min(14,len(fr)-1); mv=np.abs(np.diff(H,axis=0)).sum((1,2)); hi=H[...,2].mean(1)
    sco=[hi[q:q+n].mean()*(0 if 'clap' in an else 1)+mv[q:q+n].mean()*4 for q in range(max(1,len(fr)-n))]; best=int(np.argmax(sco)); a0=fr[best]-18; span=n*4
    for k in range(8):
        sc.frame_set(int(a0+18+k*span/8)); bpy.context.view_layer.update(); c=W@gb('Pelvis').head
        co.location=Vector((c.x,c.y,1.12))+d*6+Vector((0,0,.5)); look=Vector((c.x,c.y,1.14))-co.location; co.rotation_euler=look.to_track_quat('-Z','Y').to_euler()
        sc.render.filepath=f'{OUT}/{i:02d}_{k}.png'; bpy.ops.render.render(write_still=True)
    print('done',i,who,an,a0,a1,flush=True)
