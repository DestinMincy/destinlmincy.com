import bpy,sys,time,os
bpy.ops.wm.open_mainfile(filepath='/root/hex/hex_ridgeline.blend')
sc=bpy.context.scene
a=sys.argv[sys.argv.index('--')+1:]
sc.render.resolution_x,sc.render.resolution_y=int(a[0]),int(a[1]); sc.cycles.samples=int(a[2])
outdir=a[3]; f0,f1=int(a[4]),int(a[5]); os.makedirs(outdir,exist_ok=True)
for f in range(f0,f1+1):
    p=f'{outdir}/{f:04d}.png'
    if os.path.exists(p): continue
    t=time.time(); sc.frame_set(f); sc.render.filepath=p
    bpy.ops.render.render(write_still=True); print('frame',f,round(time.time()-t,1),flush=True)
print('DONE',flush=True)
