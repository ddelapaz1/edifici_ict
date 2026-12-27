# Funcions compartides pels generadors de models (Blender). Convenis: mides en mm a les crides i metres al model; frontal cap a −Y
# de Blender (+Z al glTF), Z amunt. Els punts s'escriuen (x, d, z), amb d = distància cap endavant (d = −Y).
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
M={}; col=None
def start(name):
    global col
    bpy.ops.wm.read_homefile(use_empty=True); sc=bpy.context.scene; sc.unit_settings.length_unit='MILLIMETERS'
    col=bpy.data.collections.new(name); sc.collection.children.link(col)
def P(p): return Vector((p[0]/1000,-p[1]/1000,p[2]/1000))
def mat(name,hexc,met=0.0,rough=0.5,tex=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    lin=[x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4 for x in (int(hexc[i:i+2],16)/255 for i in (0,2,4))]
    b.inputs['Base Color'].default_value=(*lin,1); b.inputs['Metallic'].default_value=met; b.inputs['Roughness'].default_value=rough
    if tex:
        im=nt.nodes.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(tex); im.image.pack()
        nt.links.new(im.outputs['Color'],b.inputs['Base Color']); nt.links.new(im.outputs['Alpha'],b.inputs['Alpha']); m.blend_method='CLIP'; m.alpha_threshold=0.5
    M[name]=m; return m
def add(bm,m,smooth=None):
    """malla nova a partir d'un bmesh; smooth: angle (graus) fins al qual s'ombreja suau"""
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if smooth is not None:
        for f in bm.faces: f.smooth=True
        for e in bm.edges: e.smooth = len(e.link_faces)==2 and e.calc_face_angle(0)<math.radians(smooth)
    me=bpy.data.meshes.new(m); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(m,me); me.materials.append(M[m]); col.objects.link(o); return o
def bev(bm,w,seg=2,ang=30):
    ed=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>math.radians(ang)]
    if w: bmesh.ops.bevel(bm,geom=ed,offset=w/1000,segments=seg,profile=0.5,affect='EDGES',clamp_overlap=True)
def box(m,x0,x1,d0,d1,z0,z1,b=0,seg=2,rot=None,piv=None):
    """caixa per límits; rot: matriu 3×3 aplicada al voltant de piv (x,d,z)"""
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    c=P(((x0+x1)/2,(d0+d1)/2,(z0+z1)/2)); s=(abs(x1-x0)/1000,abs(d1-d0)/1000,abs(z1-z0)/1000)
    for v in bm.verts: v.co=Vector((v.co.x*s[0],v.co.y*s[1],v.co.z*s[2]))+c
    bev(bm,b,seg)
    if rot is not None:
        q=P(piv)
        for v in bm.verts: v.co=rot@(v.co-q)+q
    return add(bm,m,35 if b else None)
def shell(m,x0,x1,d0,d1,z0,z1,t,front,b=0,seg=2):
    """caixa buida de parets de gruix t, oberta per davant (front=False: base) o per darrere (front=True: tapa)"""
    o=box(m,x0,x1,d0,d1,z0,z1,b,seg); c=box(m,x0+t,x1-t,d0-5 if front else d0+t,d1-t if front else d1+5,z0+t,z1-t,max(0.3,b-t),1)
    md=o.modifiers.new('buit','BOOLEAN'); md.operation='DIFFERENCE'; md.object=c; md.solver='EXACT'
    bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier=md.name); bpy.data.objects.remove(c,do_unlink=True); return o
def bar(m,a,b,w,h,up=(0,0,1),bv=0):
    """perfil rectangular (w horitzontal × h) entre dos punts"""
    a,b=P(a),P(b); t=(b-a).normalized(); s=t.cross(Vector(up)).normalized(); u=s.cross(t); bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    L=(b-a).length; c=(a+b)/2
    for v in bm.verts: q=v.co.copy(); v.co=c+s*(q.x*w/1000)+t*(q.y*L)+u*(q.z*h/1000)
    bev(bm,bv,1); return add(bm,m)
def cyl(m,a,b,r,r2=None,n=16):
    a,b=P(a),P(b); bm=bmesh.new(); L=(b-a).length
    bmesh.ops.create_cone(bm,cap_ends=True,segments=n,radius1=r/1000,radius2=(r if r2 is None else r2)/1000,depth=L)
    q=Vector((0,0,1)).rotation_difference((b-a).normalized()).to_matrix(); c=(a+b)/2
    for v in bm.verts: v.co=q@v.co+c
    return add(bm,m,50)
def revolve(m,prof,o,ax,n=28):
    """revolució d'un perfil [(s, r)] al voltant de l'eix ax des de o"""
    o=P(o); ax=(P(ax)*1000).normalized(); q=Vector((0,0,1)).rotation_difference(ax).to_matrix(); bm=bmesh.new(); R=[]
    for s,r in prof: R.append([bm.verts.new(q@Vector((r/1000*math.cos(2*math.pi*k/n),r/1000*math.sin(2*math.pi*k/n),s/1000))+o) for k in range(n)])
    for A,B in zip(R,R[1:]):
        for k in range(n): bm.faces.new((A[k],A[(k+1)%n],B[(k+1)%n],B[k]))
    for A in (R[0],R[-1]): bm.faces.new(A)
    return add(bm,m,40)
def tube(m,pts,r,n=8,closed=False,flat=1.0):
    """tub de radi r que passa pels punts; flat < 1 aplana la secció"""
    Q=[P(p) for p in pts]; N=len(Q); bm=bmesh.new(); R=[]; u=None
    for i,p in enumerate(Q):
        t=((Q[(i+1)%N]-Q[i-1]) if closed or 0<i<N-1 else (Q[1]-Q[0] if i==0 else Q[-1]-Q[-2])).normalized()
        if u is None: u=t.cross(Vector((0,0,1))); u=u.normalized() if u.length>1e-3 else Vector((1,0,0))
        u=(u-t*u.dot(t)).normalized(); w=t.cross(u)
        R.append([bm.verts.new(p+(u*math.cos(2*math.pi*k/n)+w*math.sin(2*math.pi*k/n)*flat)*(r/1000)) for k in range(n)])
    for i in range(N if closed else N-1):
        A,B=R[i],R[(i+1)%N]
        for k in range(n): bm.faces.new((A[k],A[(k+1)%n],B[(k+1)%n],B[k]))
    if not closed: bm.faces.new(R[0]); bm.faces.new(R[-1])
    return add(bm,m,50)
def smooth(pts,k=6,closed=False):
    """Catmull-Rom pels punts"""
    N=len(pts); out=[]; g=lambda i: pts[i%N] if closed else pts[max(0,min(N-1,i))]
    for i in range(N if closed else N-1):
        a,b,c,d=(Vector(g(i+j)) for j in (-1,0,1,2))
        for s in range(k): t=s/k; out.append(tuple(0.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3)))
    if not closed: out.append(tuple(pts[-1]))
    return out
def prism(m,pts,x0,x1,b=0,seg=2,plane='dz'):
    """extrusió d'un contorn: plane 'dz' (perfil lateral, s'extrudeix en x) o 'xz' (frontal, s'extrudeix en d)"""
    bm=bmesh.new(); f=(lambda q,e:(e,q[0],q[1])) if plane=='dz' else (lambda q,e:(q[0],e,q[1]))
    A=[bm.verts.new(P(f(q,x0))) for q in pts]; B=[bm.verts.new(P(f(q,x1))) for q in pts]; n=len(pts)
    bm.faces.new(A); bm.faces.new(B[::-1])
    for i in range(n): bm.faces.new((A[i],A[(i+1)%n],B[(i+1)%n],B[i]))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if b:
        caps=[e for e in bm.edges if (e.verts[0] in A)==(e.verts[1] in A)]; bmesh.ops.bevel(bm,geom=caps,offset=b/1000,segments=seg,profile=0.5,affect='EDGES',clamp_overlap=True)
    return add(bm,m,35)
def text(m,s,x,d,z,size):
    c=bpy.data.curves.new('t','FONT'); c.body=s; c.size=size/1000; c.align_x='CENTER'; c.align_y='CENTER'; c.resolution_u=1
    o=bpy.data.objects.new('t',c); bpy.context.scene.collection.objects.link(o); o.rotation_euler=(math.pi/2,0,0); o.location=P((x,d,z)); bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(o.matrix_world); bpy.data.objects.remove(o)
    me.materials.clear(); me.materials.append(M[m]); q=bpy.data.objects.new(m,me); col.objects.link(q); return q
def empty(name,p): e=bpy.data.objects.new(name,None); e.location=P(p); col.objects.link(e)
def fconn(name,x,d,z,m='metall',L=14):
    """femella F cap avall; el buit marca la boca"""
    cyl(m,(x,d,z),(x,d,z-2),6.2,n=6); cyl(m,(x,d,z-2),(x,d,z-L),4.76,n=14)
    for k in range(4): cyl(m,(x,d,z-4-k*2.4),(x,d,z-4.7-k*2.4),4.95,n=14)
    empty(name,(x,d,z-L))
def clamp(xb,zc=0,mast=22.5,m='galv'):
    """brida de màstil (seient en V, dos perns i placa) entre un bum a x = xb i un màstil vertical de radi mast a l'origen"""
    s=1 if xb>0 else -1
    box(m,xb-s*10,xb-s*13,-47,47,zc-14,zc+14)
    for e in (-1,1): bar(m,(xb-s*12,e*36,zc),(s*(mast*0.55),e*mast*0.86,zc),3,26,up=(0,0,1)); cyl(m,(xb+s*14,e*35,zc),(-s*(mast+22),e*35,zc),3,n=8)
    for e in (-1,1): cyl(m,(-s*(mast+5.5),e*35,zc),(-s*(mast+11),e*35,zc),6,n=6); cyl(m,(xb+s*10,e*35,zc),(xb+s*15,e*35,zc),6,n=6)
    box(m,-s*(mast+1.5),-s*(mast+5.5),-46,46,zc-13,zc+13,1,1)
def finish(name,glb=None):
    G={}
    for o in col.objects:
        if o.type=='MESH': G.setdefault(o.data.materials[0].name,[]).append(o)
    tri=0
    for k,L in G.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in L: o.select_set(True)
        bpy.context.view_layer.objects.active=L[0]
        if len(L)>1: bpy.ops.object.join()
        L[0].name=name+'_'+k; tri+=sum(len(p.vertices)-2 for p in L[0].data.polygons)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(D,name+'.blend'))
    bpy.ops.object.select_all(action='DESELECT')
    for o in col.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(D,'..',(glb or name)+'.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
    xs=[o.matrix_world@v.co for o in col.objects if o.type=='MESH' for v in o.data.vertices]
    print('OK',name,'tri',tri,'mides mm (x,d,z)',[round((max(v[i] for v in xs)-min(v[i] for v in xs))*1000,1) for i in range(3)])
