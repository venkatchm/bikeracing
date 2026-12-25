# Pit crew: a broadcast close-up of four mechanics (calm, crash, joy) and cut-outs for the pit wall. Clothing is rendered in pure green, so the game can tint it to any team.
import bpy,sys,os,glob,math,random
from mathutils import Vector,Matrix,Quaternion
RB,OUT,job=os.path.abspath(sys.argv[-3]),os.path.abspath(sys.argv[-2]),sys.argv[-1]
FB={os.path.basename(g).split('.')[0]:g for g in glob.glob(RB+'/**/*.fbx',recursive=True)}
TG=[x for x in glob.glob(RB+'/**/*',recursive=True) if x.lower().endswith(('.tga','.png'))]
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
def flat(n,c,r=.7,e=0,me=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=me
    if e: b.inputs['Emission Color'].default_value=(*c,1); b.inputs['Emission Strength'].default_value=e
    return m
GREEN=(0,.62,0); BLACK=flat('blk',(.02,.02,.022)); KEY=flat('key',GREEN,.6)
def person(who,x,y,turn):
    old=set(bpy.data.objects); om=set(bpy.data.materials); bpy.ops.import_scene.fbx(filepath=FB[who]); new=[o for o in bpy.data.objects if o not in old]; arm=[o for o in new if o.type=='ARMATURE'][0]
    d=os.path.dirname(FB[who]); tg=[t for t in TG if '/'+who.lower()+'/' in t.lower() and 'color' in t.lower()]
    for m in set(bpy.data.materials)-om:
        if not m.use_nodes: continue
        nt=m.node_tree; b=next((n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not b: continue
        tg=[t for t in TG if os.path.basename(t).lower().startswith(m.name.lower()[:4]) and 'color' in t.lower()]; part='head' if 'head' in m.name.lower() else 'opacity' if 'opac' in m.name.lower() else 'body'; t=[x for x in tg if part in os.path.basename(x).lower()]
        for k in('Alpha','Metallic','Base Color'):
            for l in list(b.inputs[k].links): nt.links.remove(l)
        b.inputs['Alpha'].default_value=1; b.inputs['Metallic'].default_value=0; b.inputs['Roughness'].default_value=.75; b.inputs['Specular IOR Level'].default_value=.2
        if not t: continue
        im=nt.nodes.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(t[0],check_existing=True)
        if part=='opacity': nt.links.new(im.outputs[1],b.inputs['Alpha'])
        if part!='body': nt.links.new(im.outputs[0],b.inputs['Base Color']); continue
        # long-sleeved team shirt and dark trousers by rest position; hands and neck keep their own skin
        g=nt.nodes.new('ShaderNodeTexCoord'); sp=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Generated'],sp.inputs[0])
        def math_(op,a,c):
            n=nt.nodes.new('ShaderNodeMath'); n.operation=op
            for i,v in enumerate((a,c)):
                if isinstance(v,(int,float)): n.inputs[i].default_value=v
                else: nt.links.new(v,n.inputs[i])
            return n.outputs[0]
        bw=nt.nodes.new('ShaderNodeRGBToBW'); nt.links.new(im.outputs[0],bw.inputs[0]); lum=math_('ADD',math_('MULTIPLY',bw.outputs[0],.5),.45)
        def col(c):
            v=nt.nodes.new('ShaderNodeVectorMath'); v.operation='SCALE'; v.inputs[0].default_value=c; nt.links.new(lum,v.inputs['Scale']); return v.outputs[0]
        def mix(f,a,c):
            n=nt.nodes.new('ShaderNodeMix'); n.data_type='RGBA'; nt.links.new(f,n.inputs[0]); nt.links.new(a,n.inputs[6]); nt.links.new(c,n.inputs[7]); return n.outputs[2]
        side=math_('ABSOLUTE',math_('SUBTRACT',sp.outputs['X'],.5),0); up=sp.outputs['Z']; shirt=math_('GREATER_THAN',up,.515); band=lambda v,a,c_: math_('MULTIPLY',math_('GREATER_THAN',v,a),math_('LESS_THAN',v,c_))
        # team colour on the body, charcoal shoulders and lower sleeves, a white line between them
        c=mix(shirt,col((.03,.032,.04)),col(GREEN)); body=math_('LESS_THAN',side,.125); c=mix(math_('MULTIPLY',body,band(up,.795,.803)),c,col((.8,.8,.8))); c=mix(math_('MULTIPLY',body,math_('GREATER_THAN',up,.803)),c,col((.035,.037,.045))); c=mix(band(side,.225,.232),c,col((.8,.8,.8))); c=mix(math_('GREATER_THAN',side,.232),c,col((.035,.037,.045))); hand=math_('GREATER_THAN',side,.405); neck=math_('MULTIPLY',math_('GREATER_THAN',up,.955),math_('LESS_THAN',side,.09)); c=mix(math_('MAXIMUM',hand,neck),c,im.outputs[0]); nt.links.new(c,b.inputs['Base Color'])
    root=bpy.data.objects.new('r',None); sc.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.parent=root
    root.location=(x,y,0); root.rotation_euler=(0,0,turn); return dict(arm=arm,root=root,who=who)
def bone(p,q): return next(b for b in p['arm'].pose.bones if b.name.endswith(q))
ACT={}
def action(n):
    if n not in ACT:
        old=set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=FB[n]); new=[o for o in bpy.data.objects if o not in old]; ACT[n]=[o for o in new if o.type=='ARMATURE'][0]
        for o in new: o.hide_render=True
    return ACT[n]
def play(p,n): p['src']=action(n); p['off']=None; return p['src'].animation_data.action.frame_range
def ease(x): x=min(1,max(0,x)); return x*x*(3-2*x)
def swing(R,a,b): return a.rotation_difference(b)@R
UP=('Spine','Neck','Head','Clavicle','UpperArm','Forearm','Hand','Finger')
def solve(p,k=0,pose='head',lean=0,nod=0,turn=0):
    """Copies world bone directions from the animation (the two rest poses differ), then blends the arms towards a pose by k. lean, nod and turn (radians) move the whole upper body and the head."""
    A,B=p['arm'],p['src']; Aw=A.matrix_world; Ar=Aw.to_quaternion(); Br=B.matrix_world.to_quaternion(); sb={b.name:b for b in B.pose.bones}; G={}; root=p['root'].matrix_world.to_quaternion(); sc_=Aw.to_scale().x
    def run(fix):
        G.clear()
        for b in A.pose.bones:
            r=b.bone; rel=(r.parent.matrix_local.inverted()@r.matrix_local) if r.parent else r.matrix_local; base=(G[r.parent.name] if r.parent else Matrix())@rel; q=sb.get(b.name); R=Ar.inverted()@root@Br@q.matrix.to_quaternion() if q else base.to_quaternion()
            if q and (lean or nod or turn) and any(u in b.name for u in UP):
                inv=Ar.inverted(); rt=inv@Vector((math.cos(p['face']+math.pi/2),math.sin(p['face']+math.pi/2),0)); hd_='Head' in b.name; R=Quaternion(inv@Vector((0,0,1)),turn*(1 if hd_ else .45))@Quaternion(rt,lean*(.35 if hd_ else 1)+(nod if hd_ else nod*.5 if 'Neck' in b.name else 0))@R
            if b.name in fix: R=fix[b.name](R)
            loc=base.translation if r.parent else (Aw.inverted()@(root@(B.matrix_world@q.head)+p['root'].location)); M=Matrix.LocRotScale(loc,R,None); G[b.name]=M; b.matrix_basis=base.inverted()@M
    run({})
    if k>0:
        n=lambda q:bone(p,q).name; hd=G[n('Head')]; up=(Ar.inverted()@Vector((0,0,1))); f=G[n('L Toe0')].translation-G[n('L Foot')].translation; f-=up*f.dot(up); f.normalize(); fix={}
        for s_ in 'LR':
            U,F,H=[G[n(s_+x)].translation.copy() for x in(' UpperArm',' Forearm',' Hand')]; O=G[n(('R' if s_=='L' else 'L')+' UpperArm')].translation; out=(U-O).normalized(); u=1/sc_
            if pose=='ear' and s_=='L': continue
            foot=(G[n('L Foot')].translation+G[n('R Foot')].translation)/2; hc=hd.translation
            t={'head':hc+(out*.115+up*.185+f*.02)*u,'mouth':hc+(out*.05-up*.055+f*.135)*u,'ear':hc+(out*.135+up*.035-f*.01)*u,'wall':foot+(out*.27+up*.88+f*.40)*u,'hips':G[n('Pelvis')].translation+(out*.20+up*.09-f*.01)*u}[pose]; t=H.lerp(t,k)+(out*.18+f*.12)*u*math.sin(k*math.pi)*.8; a=(F-U).length; c=(H-F).length; d=t-U; L=min(d.length,(a+c)*.995); d.normalize(); x=(a*a-c*c+L*L)/(2*L); h=math.sqrt(max(0,a*a-x*x)); pole=((F-U)*(1-k)/a+(out*.9+f*.45-up*.1)*k); pole-=d*pole.dot(d); pole.normalize(); E=U+d*x+pole*h; T=U+d*L
            q1=(F-U).rotation_difference(E-U); q2=(H-F).rotation_difference(T-E); fix[n(s_+' UpperArm')]=lambda R,q=q1:q@R; fix[n(s_+' Forearm')]=lambda R,q=q2:q@R
            inward={'head':-out*.9+up*.25-f*.1,'mouth':-out*.55+up*.8-f*.1,'ear':up*.9-out*.3,'wall':f*.9-up*.15+out*.25,'hips':f*.6-up*.6}[pose].normalized(); hq=(H-F).rotation_difference(inward); fix[n(s_+' Hand')]=lambda R,q=q2,hq=hq,k=k:Quaternion().slerp(hq,k)@R if k>0 else R
        run(fix)
def kit(p,cap=True,phones=True,mic=True):
    h=bone(p,'Head'); W=p['arm'].matrix_world@h.matrix; hp=W.translation; f=(p['arm'].matrix_world@bone(p,'L Toe0').head)-(p['arm'].matrix_world@bone(p,'L Foot').head); f.z=0; f.normalize(); r=Vector((-f.y,f.x,0)); up=Vector((0,0,1)); c=hp+up*.115+f*.018; made=[]
    def add(op,m,**k): op(**k); o=bpy.context.object; o.data.materials.append(m); [setattr(q,'use_smooth',True) for q in o.data.polygons]; made.append(o); return o
    ang=math.atan2(f.y,f.x)
    if cap:
        o=add(bpy.ops.mesh.primitive_uv_sphere_add,KEY,radius=1,location=c+up*.048,rotation=(0,0,ang)); o.scale=(.116,.092,.098)
        o=add(bpy.ops.mesh.primitive_cylinder_add,KEY,radius=1,depth=1,location=c+f*.125+up*.062,rotation=(0,.12,ang)); o.scale=(.085,.075,.008)
    if phones:
        for s in(1,-1): o=add(bpy.ops.mesh.primitive_cylinder_add,BLACK,radius=.042,depth=.04,location=c+r*s*.092-up*.012-f*.012); o.rotation_euler=(math.pi/2,0,ang)
        add(bpy.ops.mesh.primitive_torus_add,BLACK,major_radius=.108,minor_radius=.010,location=c-up*.008-f*.012,rotation=(math.pi/2,0,ang+math.pi/2))
        if mic:
            add(bpy.ops.mesh.primitive_cylinder_add,BLACK,radius=.0045,depth=.11,location=c+r*.075-up*.05+f*.05); made[-1].rotation_euler=(math.pi/2,-.35,ang+math.pi/2+.25)
            add(bpy.ops.mesh.primitive_uv_sphere_add,BLACK,radius=.013,location=c+r*.052-up*.068+f*.10)
    bpy.context.view_layer.update()
    for o in made: M=o.matrix_world.copy(); o.parent=p['arm']; o.parent_type='BONE'; o.parent_bone=h.name; bpy.context.view_layer.update(); o.matrix_world=M
def light(n,kind,e,loc,size,look):
    l=bpy.data.lights.new(n,kind); l.energy=e; o=bpy.data.objects.new(n,l); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    if kind=='AREA': l.size=size
    return l
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.use_denoising=True; sc.render.threads_mode='FIXED'; sc.render.threads=5; sc.view_settings.view_transform='Standard'; sc.render.image_settings.file_format='PNG'; w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(.75,.85,1,1); bg.inputs[1].default_value=.45
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
def facing(p):
    sc.frame_set(1); bpy.context.view_layer.update(); solve(p); bpy.context.view_layer.update(); W=p['arm'].matrix_world; f=(W@bone(p,'L Toe0').head)-(W@bone(p,'L Foot').head); return math.atan2(f.y,f.x)
if job.startswith('tv'):
    clip=job.split('_')[1]; who=['Male_Adult_05','Male_Adult_01','Female_Adult_05','Male_Adult_12'] ; N={'calm':8,'crash':24,'joy':24}[clip]
    use={'calm':['m_idle_look_around_01','m_idle_neutral_02','m_gestic_thoughtful_01','m_idle_nervous_01'],'crash':['m_idle_nervous_01','m_gestic_listen_sad_01','m_gestic_shrug_01','m_idle_angry_01'],'joy':['m_cheer_01','m_cheer_03','f_cheer_01','m_cheer_04']}[clip]
    ps=[]
    for i,wn in enumerate(who):
        p=person(wn,0,0,0); r=play(p,use[i]); a=facing(p); p['root'].rotation_euler[2]=-math.pi/2-a+[.28,.08,-.1,-.3][i]; p['face']=-math.pi/2+[.28,.08,-.1,-.3][i]; p['root'].location=([-.96,-.33,.33,.93][i],[-.02,.28,.16,-.04][i],0); p['r']=r; ps.append(p)
    sc.frame_set(1); bpy.context.view_layer.update(); [solve(p) for p in ps]; bpy.context.view_layer.update()
    for i,p in enumerate(ps): kit(p,cap=i!=2,phones=i in(0,1,3))
    # garage behind, monitors and wall in front
    def box(m,loc,s): bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.scale=s; o.data.materials.append(m); return o
    wall=flat('wall',(.10,.105,.12),.5); box(wall,(0,3.4,1.5),(9,.1,3.4)); box(KEY,(0,3.33,1.62),(9,.02,.42)); box(flat('fl',(.18,.18,.19),.25),(0,1.5,-.05),(9,6,.1)); box(flat('led',(1,.96,.9),1,7),(0,3.2,2.55),(6,.05,.06)); 
    for x in(-2.0,1.75): box(flat('cab',(.16,.02,.02),.3),(x,3,.5),(1.0,.6,1.0)); box(flat('scr',(.25,.55,.9),1,1.6),(x,3.2,1.32),(.62,.04,.36))
    box(flat('pw',(.55,.56,.58),.5),(0,-.62,.42),(9,.22,.86)); box(KEY,(0,-.735,.60),(9,.01,.3))
    light('k','AREA',235,(-2.4,-3.2,3.6),2.2,(0,0,1.4)); light('f','AREA',110,(2.8,-2.6,2.4),2,(0,0,1.4)); light('b','AREA',90,(0,2.6,3),2.5,(0,.3,1.5)); bg.inputs[1].default_value=.4
    cam.lens=47; co.location=(.15,-3.55,1.62); co.rotation_euler=(Vector((0,.2,1.5))-co.location).to_track_quat('-Z','Y').to_euler(); cam.dof.use_dof=True; cam.dof.focus_distance=3.8; cam.dof.aperture_fstop=2.0
    sc.render.resolution_x=640; sc.render.resolution_y=360; sc.cycles.samples=40
    for k in (range(N) if not os.environ.get('PICK') else map(int,os.environ['PICK'].split(','))):
        u=k/N
        for i,p in enumerate(ps): a,b=p['r']; f0=a+(b-a)*[.25,.3,.2,.35][i]; p['f']=f0
        for i,p in enumerate(ps):
            sc.frame_set(int(p['f'])+k*3); bpy.context.view_layer.update(); w=1-ease((k-2-i)/4) if clip=='crash' else 1-ease((k-1)/3); e=ease((k-6-i)/5); br=math.sin(k*.55+i*2)
            # Everyone starts leaning on the wall, watching the screens. Then it happens.
            if w>0: solve(p,w,'wall',.30*w,-.05*w,[.25,.1,-.05,-.25][i]*w)
            elif clip=='joy': solve(p)
            else: solve(p,e,['ear','head','mouth','wall'][i],[.10+.02*br,-.07*e,.10*e,.42*e][i],[.12*e,-.10*e+.03*br,.22*e,.55*e][i],[.3*e,.12*br*e,-.15*e,0][i])
        bpy.context.view_layer.update(); sc.render.filepath=f'{OUT}/{job}_{k:02d}.png'; bpy.ops.render.render(write_still=True)
else: # wall_<i>: one mechanic seen from the track, waist up behind the wall: 4 calm, 4 crash, 4 joy
    i=int(job.split('_')[1]); wn=['Male_Adult_05','Male_Adult_01','Male_Adult_12'][i]; p=person(wn,0,0,0); play(p,'m_idle_neutral_02'); a=facing(p); p['root'].rotation_euler[2]=-math.pi/2-a; bpy.context.view_layer.update(); solve(p); bpy.context.view_layer.update(); kit(p)
    sc.render.film_transparent=True; sc.render.image_settings.color_mode='RGBA'; cam.type='ORTHO'; cam.ortho_scale=2.4; sc.render.resolution_x=192; sc.render.resolution_y=384; sc.cycles.samples=28; light('s','SUN',2.6,(3,-4,6),0,(0,0,1)); co.location=(0,-6,1.6); co.rotation_euler=(Vector((0,0,1.14))-co.location).to_track_quat('-Z','Y').to_euler(); n=0
    p['face']=-math.pi/2; cheer=['m_cheer_01','m_cheer_03','m_cheer_03'][i]
    for an,ps_,ln,nd,step in(('m_idle_look_around_01',['wall','ear','hips'][i],[.26,.05,.0][i],0,9),('m_idle_nervous_01',['head','mouth','wall'][i],[-.06,.12,.45][i],[-.08,.25,.6][i],7),(cheer,None,0,0,6)):
        a,b=play(p,an)
        for k in range(4): sc.frame_set(int(a+(b-a)*.35)+k*step); bpy.context.view_layer.update(); solve(p,1 if ps_ else 0,ps_ or 'head',ln,nd); bpy.context.view_layer.update(); sc.render.filepath=f'{OUT}/wall_{i}_{n:02d}.png'; bpy.ops.render.render(write_still=True); n+=1
print('done',job)
