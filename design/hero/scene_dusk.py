# Dusk variant of scene.py for the dark theme hero. Same lattice, camera and timing;
# lighting, sky, haze and gold glow changed. Run: blender -b -P scene_dusk.py -- 2400 1350 48
import bpy, math, numpy as np, sys, mathutils, os
HERE=os.path.dirname(os.path.abspath(__file__))
from mathutils import Vector
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
RES = (int(args[0]), int(args[1])) if len(args)>=2 else (2400,1350)
SAMPLES = int(args[2]) if len(args)>=3 else 48

FPS=24; NF=192
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.fps=FPS; sc.frame_start=1; sc.frame_end=NF

def srgb2lin(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple((v/12.92 if v<=0.04045 else ((v+0.055)/1.055)**2.4) for v in c)

# ---------------- lattice + heights (numpy) ----------------
R=1.0; r=0.93*R                  # cell circumradius / column circumradius
rng=np.random.default_rng(7)
I=np.arange(-80,81); J=np.arange(-8,150)
ii,jj=np.meshgrid(I,J,indexing='ij'); ii=ii.ravel(); jj=jj.ravel()
X=1.5*R*ii; Y=math.sqrt(3)*R*(jj+0.5*(ii%2))

def vnoise1(x,seed):   # smooth 1D value noise
    g=np.random.default_rng(seed).random(4096)
    xi=np.floor(x).astype(int); xf=x-xi; u=xf*xf*xf*(xf*(xf*6-15)+10)
    return g[xi%4096]*(1-u)+g[(xi+1)%4096]*u
def fbm1(x,seed):
    v=0;a=0.5;f=1
    for k in range(4): v+=a*vnoise1(x*f+50,seed+k); f*=2.03; a*=0.5
    return v/0.9375

ridges=[(14,6.5,0),(34,12.5,1),(60,17.0,2),(92,22.0,3),(130,27.0,4),(175,33.0,5)]
H=np.zeros_like(X)
for k,(yc,amp,seed) in enumerate(ridges):
    crest=yc+6*np.sin(X*0.028+k*2.1)+4*(fbm1(X*0.03,seed+20)-0.5)
    prof=amp*(0.45+0.55*fbm1(X*0.022+k*7,seed))
    w=np.exp(-((Y-crest)/(7+yc*0.09))**2)
    H=np.maximum(H,prof*w)
# text quiet zone: left side of frame stays low
q=np.clip((X+60)/55,0,1); q=q*q*(3-2*q)
H=np.maximum(0.35,H*(0.3+0.7*q))
H+=0.06*rng.standard_normal(H.shape)        # tiny per-column variation, no steps
H=np.maximum(H,0.3)
H0=0.38*H                                    # start height: rise is gentle, not from flat
xn=(X-X.min())/(X.max()-X.min())
lowfreq=fbm1(X*0.05+Y*0.031,99)-0.5
DELAY=1.5+2.3*(1-xn)+0.25*lowfreq+0.004*Y   # right-to-left wave, continuous in space
DUR=1.6
t=np.clip(Y/190,0,1)
near=np.array(srgb2lin('#2557AE')); mid=np.array(srgb2lin('#2A6BD8')); far=np.array(srgb2lin('#9DB6E2'))
col=np.where((t<0.45)[:,None], near+(mid-near)*(t/0.45)[:,None], mid+(far-mid)*((t-0.45)/0.55)[:,None])
col*= (1+0.05*rng.standard_normal(len(X)))[:,None]
GOLD=((X>12)&(X<70)&(Y>8)&(Y<45)&(H>6.0)&(rng.random(len(X))<0.06)).astype(float)
print('columns',len(X),'gold',int(GOLD.sum()))
np.savez(os.path.join(HERE,'lattice_dusk.npz'),X=X,Y=Y,H=H,DELAY=DELAY)

# ---------------- point cloud object ----------------
me=bpy.data.meshes.new('pts'); me.vertices.add(len(X))
co=np.zeros((len(X),3),dtype=np.float32); co[:,0]=X; co[:,1]=Y
me.vertices.foreach_set('co',co.ravel())
for name,arr in (('h',H),('h0',H0),('delay',DELAY),('gold',GOLD)):
    a=me.attributes.new(name,'FLOAT','POINT'); a.data.foreach_set('value',arr.astype(np.float32))
ca=me.attributes.new('col','FLOAT_COLOR','POINT')
c4=np.ones((len(X),4),dtype=np.float32); c4[:,:3]=np.clip(col,0,1); ca.data.foreach_set('color',c4.ravel())
pts=bpy.data.objects.new('Points',me); sc.collection.objects.link(pts)

# ---------------- hex prism with real bevel; top at z=0, 60 deep ----------------
pm=bpy.data.meshes.new('prism')
vs=[(r*math.cos(math.radians(60*k)), r*math.sin(math.radians(60*k)), z) for z in (0.0,-60.0) for k in range(6)]
fs=[tuple(range(6)), tuple(range(11,5,-1))]+[(k,(k+1)%6,6+(k+1)%6,6+k)[::-1] for k in range(6)]
pm.from_pydata(vs,[],fs); pm.update()
prism=bpy.data.objects.new('Prism',pm); sc.collection.objects.link(prism)
bm=prism.modifiers.new('bev','BEVEL'); bm.width=0.035; bm.segments=2; bm.limit_method='ANGLE'; bm.angle_limit=math.radians(30)
for p in pm.polygons: p.use_smooth=True
wn=prism.modifiers.new('wn','WEIGHTED_NORMAL'); wn.keep_sharp=True
prism.hide_render=True; prism.hide_viewport=True

# ---------------- geometry nodes ----------------
mod=pts.modifiers.new('GN','NODES')
ng=bpy.data.node_groups.new('HexField','GeometryNodeTree')
ng.interface.new_socket('Geometry',in_out='INPUT',socket_type='NodeSocketGeometry')
ng.interface.new_socket('Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry')
mod.node_group=ng
N=ng.nodes; L=ng.links
gi=N.new('NodeGroupInput'); go=N.new('NodeGroupOutput')
oi=N.new('GeometryNodeObjectInfo'); oi.inputs['Object'].default_value=prism; oi.transform_space='RELATIVE'
iop=N.new('GeometryNodeInstanceOnPoints')
L.new(gi.outputs[0],iop.inputs['Points']); L.new(oi.outputs['Geometry'],iop.inputs['Instance'])
st=N.new('GeometryNodeInputSceneTime')
def named(n):
    a=N.new('GeometryNodeInputNamedAttribute'); a.data_type='FLOAT'; a.inputs['Name'].default_value=n; return a.outputs['Attribute']
mr=N.new('ShaderNodeMapRange'); mr.interpolation_type='SMOOTHERSTEP'; mr.clamp=True
addd=N.new('ShaderNodeMath'); addd.operation='ADD'; addd.inputs[1].default_value=DUR
dl=named('delay'); L.new(dl,addd.inputs[0])
L.new(st.outputs['Seconds'],mr.inputs['Value']); L.new(dl,mr.inputs['From Min']); L.new(addd.outputs[0],mr.inputs['From Max'])
L.new(named('h0'),mr.inputs['To Min']); L.new(named('h'),mr.inputs['To Max'])
cxyz=N.new('ShaderNodeCombineXYZ'); L.new(mr.outputs['Result'],cxyz.inputs['Z'])
ti=N.new('GeometryNodeTranslateInstances'); L.new(iop.outputs['Instances'],ti.inputs['Instances']); L.new(cxyz.outputs[0],ti.inputs['Translation'])
L.new(ti.outputs[0],go.inputs[0])

# ---------------- material ----------------
mat=bpy.data.materials.new('Hex'); mat.use_nodes=True
nt=mat.node_tree; n=nt.nodes; l=nt.links; n.clear()
out=n.new('ShaderNodeOutputMaterial')
bsdf=n.new('ShaderNodeBsdfPrincipled'); bsdf.inputs['Roughness'].default_value=0.5; bsdf.inputs['Specular IOR Level'].default_value=0.35
ac=n.new('ShaderNodeAttribute'); ac.attribute_type='INSTANCER'; ac.attribute_name='col'
ag=n.new('ShaderNodeAttribute'); ag.attribute_type='INSTANCER'; ag.attribute_name='gold'
geo=n.new('ShaderNodeNewGeometry')
sep=n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Normal'],sep.inputs[0])
top=n.new('ShaderNodeMapRange'); top.inputs['From Min'].default_value=0.85; top.inputs['From Max'].default_value=0.98; l.new(sep.outputs['Z'],top.inputs['Value'])
gm=n.new('ShaderNodeMath'); gm.operation='MULTIPLY'; l.new(ag.outputs['Fac'],gm.inputs[0]); l.new(top.outputs['Result'],gm.inputs[1])
mixc=n.new('ShaderNodeMix'); mixc.data_type='RGBA'; mixc.inputs['B'].default_value=(*srgb2lin('#FFD700'),1)
l.new(gm.outputs[0],mixc.inputs['Factor']); l.new(ac.outputs['Color'],mixc.inputs['A']); l.new(mixc.outputs['Result'],bsdf.inputs['Base Color'])
# gold glow tied to the sun (keyframed value)
glow=n.new('ShaderNodeValue'); glow.name='glow'; glow.outputs[0].default_value=0
gem=n.new('ShaderNodeMath'); gem.operation='MULTIPLY'; l.new(gm.outputs[0],gem.inputs[0]); l.new(glow.outputs[0],gem.inputs[1])
bsdf.inputs['Emission Color'].default_value=(*srgb2lin('#FFD700'),1); l.new(gem.outputs[0],bsdf.inputs['Emission Strength'])
# atmospheric haze by camera depth + valley mist
cam_d=n.new('ShaderNodeCameraData')
fstart=n.new('ShaderNodeValue'); fstart.name='fogstart'; fstart.outputs[0].default_value=40
fend=n.new('ShaderNodeValue'); fend.name='fogend'; fend.outputs[0].default_value=230
fr=n.new('ShaderNodeMapRange'); fr.clamp=True
l.new(cam_d.outputs['View Z Depth'],fr.inputs['Value']); l.new(fstart.outputs[0],fr.inputs['From Min']); l.new(fend.outputs[0],fr.inputs['From Max'])
pw=n.new('ShaderNodeMath'); pw.operation='POWER'; pw.inputs[1].default_value=1.1; l.new(fr.outputs['Result'],pw.inputs[0])
sp=n.new('ShaderNodeSeparateXYZ'); l.new(geo.outputs['Position'],sp.inputs[0])
vm=n.new('ShaderNodeMapRange'); vm.clamp=True; vm.inputs['From Min'].default_value=0.4; vm.inputs['From Max'].default_value=3.5; vm.inputs['To Min'].default_value=0.28; vm.inputs['To Max'].default_value=0.0
l.new(sp.outputs['Z'],vm.inputs['Value'])
vmd=n.new('ShaderNodeMath'); vmd.operation='MULTIPLY'; l.new(vm.outputs['Result'],vmd.inputs[0]); l.new(fr.outputs['Result'],vmd.inputs[1])
vmd2=n.new('ShaderNodeMath'); vmd2.operation='MULTIPLY_ADD'; vmd2.inputs[1].default_value=0.6; vmd2.inputs[2].default_value=0
l.new(vmd.outputs[0],vmd2.inputs[0])
fsum=n.new('ShaderNodeMath'); fsum.operation='ADD'; fsum.use_clamp=True; l.new(pw.outputs[0],fsum.inputs[0]); l.new(vm.outputs['Result'],fsum.inputs[1])
haze=n.new('ShaderNodeEmission'); haze.inputs['Color'].default_value=(*srgb2lin('#3A3550'),1); haze.inputs['Strength'].default_value=1.0
ms=n.new('ShaderNodeMixShader'); l.new(fsum.outputs[0],ms.inputs['Fac']); l.new(bsdf.outputs[0],ms.inputs[1]); l.new(haze.outputs[0],ms.inputs[2])
l.new(ms.outputs[0],out.inputs['Surface'])
prism.data.materials.append(mat)

# ---------------- world ----------------
w=bpy.data.worlds.new('W'); sc.world=w; w.use_nodes=True
wn_=w.node_tree.nodes; wl=w.node_tree.links; wn_.clear()
wo=wn_.new('ShaderNodeOutputWorld')
bgc=wn_.new('ShaderNodeBackground'); bgc.inputs['Color'].default_value=(*srgb2lin('#1C1814'),1); bgc.inputs['Strength'].default_value=1
bgl=wn_.new('ShaderNodeBackground'); bgl.inputs['Color'].default_value=(*srgb2lin('#8C99BC'),1); bgl.inputs['Strength'].default_value=0.6
lp=wn_.new('ShaderNodeLightPath'); wm=wn_.new('ShaderNodeMixShader')
wl.new(lp.outputs['Is Camera Ray'],wm.inputs['Fac']); wl.new(bgl.outputs[0],wm.inputs[1]); wl.new(bgc.outputs[0],wm.inputs[2]); wl.new(wm.outputs[0],wo.inputs['Surface'])

# ---------------- sun ----------------
sd=bpy.data.lights.new('Sun','SUN'); sd.color=srgb2lin('#FFB070'); sd.angle=math.radians(1.5)
sun=bpy.data.objects.new('Sun',sd); sc.collection.objects.link(sun)
def aim_sun(elev_deg, azim_deg):
    # light travels from the far right toward the viewer side
    e=math.radians(elev_deg); a=math.radians(azim_deg)
    to_light=Vector((math.cos(e)*math.sin(a), math.cos(e)*math.cos(a), math.sin(e)))
    sun.rotation_euler=(-to_light).to_track_quat('-Z','Y').to_euler()
def ease(u): u=min(1,max(0,u)); return u*u*u*(u*(u*6-15)+10)
for f in range(1,NF+1):
    s=(f-1)/FPS
    u=ease((s-4.3)/2.8)
    aim_sun(9-7*u, 35); sun.keyframe_insert('rotation_euler',frame=f)
    sd.energy=2.2-1.2*u; sd.keyframe_insert('energy',frame=f)
    glow.outputs[0].default_value=0.3+1.7*u; glow.outputs[0].keyframe_insert('default_value',frame=f)
    hz=ease(s/1.8)
    fstart.outputs[0].default_value=6+34*hz; fstart.outputs[0].keyframe_insert('default_value',frame=f)
    fend.outputs[0].default_value=140+160*hz; fend.outputs[0].keyframe_insert('default_value',frame=f)

# ---------------- camera ----------------
cd=bpy.data.cameras.new('Cam'); cd.lens=35; cd.sensor_width=36
cam=bpy.data.objects.new('Cam',cd); sc.collection.objects.link(cam); sc.camera=cam
target=Vector((12,95,7))
p0=Vector((-2,-22,17)); p1=p0+(target-p0)*0.04
for f in range(1,NF+1):
    s=(f-1)/FPS; u=ease((s-1.0)/6.0)
    cam.location=p0.lerp(p1,u)
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.keyframe_insert('location',frame=f); cam.keyframe_insert('rotation_euler',frame=f)
for ob in (sun,cam):
    for fc in ob.animation_data.action.fcurves if hasattr(ob.animation_data.action,'fcurves') else []:
        for k in fc.keyframe_points: k.interpolation='LINEAR'

# ---------------- render settings ----------------
R_=sc.render; R_.engine='CYCLES'; R_.resolution_x,R_.resolution_y=RES; R_.resolution_percentage=100
cy=sc.cycles; cy.device=os.environ.get('HEX_DEVICE','CPU'); cy.samples=SAMPLES; cy.use_adaptive_sampling=True; cy.adaptive_threshold=0.015
cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'
cy.max_bounces=4; cy.diffuse_bounces=2; cy.glossy_bounces=1; cy.transmission_bounces=0; cy.volume_bounces=0; cy.transparent_max_bounces=0
cy.caustics_reflective=False; cy.caustics_refractive=False
R_.use_persistent_data=True
sc.view_settings.view_transform='Standard'; sc.view_settings.look='None'; sc.view_settings.exposure=0
R_.image_settings.file_format='PNG'; R_.image_settings.color_depth='16'; R_.image_settings.color_mode='RGB'
R_.film_transparent=False
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE,'hex_ridgeline_dusk.blend'))
print('saved')
