# blender -b -P cast.py -- out.png type[:new.json] ... ; env VIEW=az,el;az,el ZOOM=y,size W,H SAMP POSE
import bpy,sys,os,json,math
from mathutils import Vector
import numpy as np
A=sys.argv[sys.argv.index('--')+1:];out=os.path.abspath(A[0]);g=r"@GAME@/assets/";SRC=os.environ.get('SRC') or g
d=json.load(open(SRC+'models.json'));b=open(SRC+'models.bin','rb').read()
BULK=dict(ghoul=.9,knight=1.04,fiend=1.3,juggernaut=1.42,gargoyle=1.05,stalker=.78,warlock=.96,archer=.9,wolf=.86,owl=.9,angel=.94,cherub=1.28,sasquatch=1.34,husk=.9,brute=1.16,crawler=.88,satan=1.3)
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;mats={}
def texp(n):
    for p in (os.path.abspath('tex/'+n+'.png'),g+'tex/'+n+'.png'):
        if os.path.exists(p):return p
def mat(t,slot,slots):
    n=slots.get(slot) or 'bone'
    if n in mats:return mats[n]
    m=bpy.data.materials.new(n);m.use_nodes=True;N=m.node_tree;s=N.nodes['Principled BSDF'];s.inputs['Roughness'].default_value=.75;s.inputs['Specular IOR Level'].default_value=.3
    T=N.nodes.new('ShaderNodeTexImage');T.image=bpy.data.images.load(texp(n));T.interpolation='Closest';c=N.nodes.new('ShaderNodeVertexColor');c.layer_name='c';x=N.nodes.new('ShaderNodeMix');x.data_type='RGBA';x.blend_type='MULTIPLY';x.inputs[0].default_value=1
    N.links.new(T.outputs[0],x.inputs[6]);N.links.new(c.outputs[0],x.inputs[7]);N.links.new(x.outputs[2],s.inputs['Base Color'])
    if slot=='eye' or slot.startswith('glow'): N.links.new(x.outputs[2],s.inputs['Emission Color']);s.inputs['Emission Strength'].default_value=1.6
    mats[n]=m;return m
def rc(t,p):
    k=BULK[t];H=1.07-.74
    return {'head':(0,1.55+H,0),'torso':(0,1.07,0),'armL':(-.33*k,1.02+H,0),'armR':(.33*k,1.02+H,0),'legL':(-.12*k,.38,0),'legR':(.12*k,.38,0),'wingL':(0,1.07,0),'wingR':(0,1.07,0)}[p]
X=0;gap=float(os.environ.get('GAP','1.5'));n=len(A)-1;turn=float(os.environ.get('TURN','0'))
for a in A[1:]:
    t,_,f=a.partition(':');new=json.load(open(f)) if f else None;slots=dict(d['slots'][t]);slots.update((new or {}).get('slots',{}).get(t,{}))
    if os.environ.get('CLAY'):slots={k:'bone' for k in slots}
    items=[]
    if new:
        for name,ms in new['parts'].items():
            if name.split('|')[0] in (t,t+'_armor'):
                for m,q in ms.items():items.append((name,m,np.array(q['v'],float).reshape(-1,3),np.array(q['f']).reshape(-1,3),np.array(q['n']).reshape(-1,3),np.array(q['u']).reshape(-1,2),np.array(q['c']).reshape(-1,3)/255 if 'c' in q else None))
    else:
        for name,l in d['index'].items():
            if name.split('|')[0] in (t,t+'_armor'):
                for p in l:items.append((name,p['mat'],np.frombuffer(b,'<f4',p['nv']*3,p['pos']).reshape(-1,3),np.frombuffer(b,'<i4',p['ni'],p['idx']).reshape(-1,3),np.frombuffer(b,'<f4',p['nv']*3,p['nrm']).reshape(-1,3),np.frombuffer(b,'<f4',p['nv']*2,p['uv']).reshape(-1,2),np.frombuffer(b,'<f4',p['nv'],p['col']) if 'col' in p else None))
    HU=dict(wolf=0)
    for name,m,v,f,nr,uv,col in items:
        part=name.split('|')[1];w=v+np.array(rc(t,part));R=np.array([[math.cos(turn),0,math.sin(turn)],[0,1,0],[-math.sin(turn),0,math.cos(turn)]]);w=w@R.T;nr=nr@R.T
        w=np.stack([w[:,0]+X,-w[:,2],w[:,1]],1);nr=np.stack([nr[:,0],-nr[:,2],nr[:,1]],1)
        me=bpy.data.meshes.new(name);me.from_pydata(w.tolist(),[],f.tolist());me.materials.append(mat(t,m,slots));me.uv_layers.new().data.foreach_set('uv',uv[f.ravel()].ravel().astype(np.float32))
        ca=me.color_attributes.new('c','FLOAT_COLOR','POINT');cc=np.ones((len(v),4),np.float32)
        if col is not None:cc[:,:3]=col
        ca.data.foreach_set('color',cc.ravel())
        for p in me.polygons:p.use_smooth=True
        me.normals_split_custom_set_from_vertices(nr.tolist());sc.collection.objects.link(bpy.data.objects.new(name,me))
    X-=gap  # from the front, first one at the left
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.32,.36,.45,1);w.node_tree.nodes['Background'].inputs[1].default_value=.5
def light(e,c,r):
    l=bpy.data.lights.new('l','SUN');l.energy=e;l.color=c;l.angle=.15;o=bpy.data.objects.new('l',l);o.rotation_euler=r;sc.collection.objects.link(o)
light(4.2,(1,.86,.72),(1,0,2.5));light(2.2,(.55,.7,1),(1.1,0,-1.0));light(1.4,(.55,.7,1),(1.1,0,4.2))
c=bpy.data.cameras.new('c');c.type='ORTHO';co=bpy.data.objects.new('c',c);sc.collection.objects.link(co);sc.camera=co
zy,zs=[float(x) for x in os.environ.get('ZOOM','1.1,2.5').split(',')];H=int(os.environ.get('H','520'));Wd=int(H*((n-1)*gap+zs)/zs)
sc.render.engine='CYCLES';sc.cycles.samples=int(os.environ.get('SAMP','12'));sc.cycles.use_denoising=True;sc.render.resolution_x=Wd;sc.render.resolution_y=H;sc.view_settings.view_transform='Standard';c.ortho_scale=zs*max(1,Wd/H);sc.cycles.max_bounces=3
rows=[]
for v in os.environ.get('VIEW','180,6').split(';'):
    az,el=[math.radians(float(x)) for x in v.split(',')];dv=Vector((math.sin(az)*math.cos(el),-math.cos(az)*math.cos(el),math.sin(el)));cen=Vector((-(n-1)*gap/2,0,zy));co.location=cen+dv*12;co.rotation_euler=dv.to_track_quat('Z','Y').to_euler()
    sc.render.filepath=out+'.t.png';bpy.ops.render.render(write_still=True);im=bpy.data.images.load(out+'.t.png');rows.append(np.array(im.pixels[:]).reshape(H,Wd,4));bpy.data.images.remove(im)
o=np.concatenate(rows[::-1],0) if not os.environ.get('SIDE') else np.concatenate(rows,1);im=bpy.data.images.new('o',o.shape[1],o.shape[0]);im.pixels=o.ravel().tolist();im.filepath_raw=out;im.file_format='PNG';im.save();os.remove(out+'.t.png')
