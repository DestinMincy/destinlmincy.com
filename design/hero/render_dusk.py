# Render the dusk hero frames. Usage:
#   blender -b -P render_dusk.py -- <outdir> [first] [last]
# Set HEX_DEVICE=CUDA or OPTIX (NVIDIA) / HIP (AMD) to use the GPU; CPU takes ~2 min a frame.
import bpy, sys, os, time
HERE=os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE,'hex_ridgeline_dusk.blend'))
sc=bpy.context.scene
a=sys.argv[sys.argv.index('--')+1:]
out=a[0]; f0=int(a[1]) if len(a)>1 else 1; f1=int(a[2]) if len(a)>2 else 192
dev=os.environ.get('HEX_DEVICE','CPU')
if dev!='CPU':
    p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type=dev; p.get_devices()
    for d in p.devices: d.use=True
    sc.cycles.device='GPU'
os.makedirs(out,exist_ok=True)
for f in range(f0,f1+1):
    p=os.path.join(out,f'{f:04d}.png')
    if os.path.exists(p): continue
    t=time.time(); sc.frame_set(f); sc.render.filepath=p
    bpy.ops.render.render(write_still=True); print('frame',f,round(time.time()-t,1),flush=True)
