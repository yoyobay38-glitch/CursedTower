"""Build an original joint-local knight asset with Blender 4.x.
Run: blender -b -t 2 --python tools/build-guard-model.py -- assets/models/dead-guard.glb
Coordinates in this source are game-space metres, with +Y up and +Z forward.
"""
import bpy
import math as m
import random
import struct
import sys
import tempfile
import zlib
from pathlib import Path
from mathutils import Vector, Quaternion

TAU = m.tau
EXPORT = Path(sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'assets/models/dead-guard.glb').resolve()
WORK = Path(tempfile.mkdtemp(prefix='guard-pbr-'))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def write_png(path, width, height, rows):
    def chunk(name, data):
        return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data))
    info=struct.pack('>2I5B',width,height,8,2,0,0,0)
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',info)+
        chunk(b'IDAT',zlib.compress(b''.join(b'\0'+bytes(row) for row in rows),8))+chunk(b'IEND',b''))


def maps(name, base, roughness, pattern):
    size=384
    color=[]; rough=[]; normal=[]
    r=random.Random(name)
    scratch=[(r.randrange(size),r.randrange(size),r.randrange(4,27),r.choice([.09,.21,.47,1.8])) for _ in range(155)]
    strike={}
    for x,y,length,slope in scratch:
        for n in range(length):
            strike[((y+int((n+m.sin(n*.47)) * slope))%size,(x+n)%size)]=.13+m.sin(m.pi*n/length)*.20
    for j in range(size):
        a=[];b=[];c=[]
        for i in range(size):
            u=i/size;v=j/size
            blot=(m.sin(TAU*(u*3+v*4.0))+.58*m.cos(TAU*(u*8-v*4))+
                .68*m.sin(TAU*(u*14.0+v*11+m.sin(v*TAU)*.27))+.34*m.sin(TAU*(u*48+v*33)))
            grain=r.random()-.5
            sc=strike.get((j,i),0)
            dx=dy=0
            if pattern=='alloy':
                pit=max(0,blot-.98)*.025
                polish=.40+blot*.048+grain*.09
                base_light=(polish-.4)*.30+sc*.27-pit
                chroma=(pit*.44,-pit*.22,-pit*.62)
                rough_v=roughness+blot*.045+grain*.09+pit-.22*sc
                dx=grain*.13+sc*.29;dy=blot*.027-sc*.28
            elif pattern=='fabric':
                thread=m.cos(i*m.pi/2)*m.sin(j*m.pi/2)
                base_light=thread*.030+grain*.031+blot*.016-sc*.04
                chroma=(0,0,0);rough_v=roughness+.04*thread-.06*blot
                dx=m.cos(i*m.pi/2)*.12;dy=m.sin(j*m.pi/2)*.12
            else:
                grain2=m.sin(TAU*(u*40+v*9)+m.cos(v*TAU*3)*2.2)
                base_light=grain2*.022+grain*.049+blot*.017+sc*.042
                chroma=(0,0,0);rough_v=roughness+.045*blot+.07*grain
                dx=.08*grain2;dy=.075*grain
            for k in range(3):
                a.append(int(255*min(.99,max(.02,base[k]+base_light+chroma[k]))))
            b.extend([int(255*min(.99,max(.12,rough_v)))]*3)
            c.extend([int(128+dx*125),int(128+dy*125),254])
        color.append(a);rough.append(b);normal.append(c)
    files=[]
    for suffix,rows in [('color',color),('roughness',rough),('normal',normal)]:
        f=WORK/f'{name}-{suffix}.png';write_png(f,size,size,rows);files.append(f)
    return files


def material(name,base,metal,rough,pattern=None,strength=.32):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    mat.diffuse_color=(*base,1)
    nodes=mat.node_tree.nodes
    links=mat.node_tree.links
    bsdf=nodes.get('Principled BSDF')
    bsdf.inputs['Metallic'].default_value=metal
    bsdf.inputs['Roughness'].default_value=rough
    bsdf.inputs['Base Color'].default_value=(*base,1)
    if pattern:
        files=maps(name,base,rough,pattern)
        sockets=[]
        for file,linear in zip(files,(False,True,True)):
            node=nodes.new('ShaderNodeTexImage')
            node.image=bpy.data.images.load(str(file))
            node.image.colorspace_settings.name='Non-Color' if linear else 'sRGB'
            node.image.pack()
            sockets.append(node.outputs['Color'])
        links.new(sockets[0],bsdf.inputs['Base Color'])
        links.new(sockets[1],bsdf.inputs['Roughness'])
        normal=nodes.new('ShaderNodeNormalMap')
        normal.inputs['Strength'].default_value=strength
        links.new(sockets[2],normal.inputs['Color'])
        links.new(normal.outputs['Normal'],bsdf.inputs['Normal'])
    return mat

steel=material('Gunmetal - forged and abraded',(.284,.305,.321),.91,.51,'alloy',.34)
edge=material('Burnished steel edges',(.451,.478,.488),.92,.40,'alloy',.21)
blade=material('Tempered blade',(.344,.385,.409),.91,.43,'alloy',.23)
oxide=material('Recessed steel',(.097,.128,.143),.80,.64)
bone=material('Dense weathered cortical bone',(.554,.489,.390),0,.78,'bone',.38)
teeth=material('Worn enamel',(.49,.425,.327),0,.77)
teeth_deep=material('Darker premolars',(.424,.366,.287),0,.82)
cavity=material('Deep bone cavities',(.036,.027,.021),0,.96)
leather=material('Dark stitched leather',(.205,.135,.097),0,.82,'leather',.45)
fabric=material('Dried burgundy wool',(.292,.114,.116),0,.90,'fabric',.59)
fabric.use_backface_culling=False
trailcloth=material('Undyed wool backing',(.187,.162,.143),0,.93,'fabric',.45)
trailcloth.use_backface_culling=False

ROOTS={}


def collection(name):
    if name not in ROOTS:
        obj=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(obj)
        ROOTS[name]=obj
    return ROOTS[name]


def game(v):
    x,y,z=v
    return x,-z,y


def mesh(group,name,points,faces,mat,uv=None,smooth=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata([game(p) for p in points],[],faces)
    data.update()
    data.validate()
    obj=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    obj.parent=collection(group)
    data.materials.append(mat)
    layer=data.uv_layers.new(name='UVMap')
    for face in data.polygons:
        face.use_smooth=smooth
        for loop in face.loop_indices:
            i=data.loops[loop].vertex_index
            x,y,z=points[i]
            layer.data[loop].uv=uv[i] if uv else (x*2.94+z*.95+.41,y*2.92+z*1.24+.34)
    return obj


def reverse_if_needed(obj):
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def bevel(obj,width,segments=2):
    mod=obj.modifiers.new('Rounded forged arris','BEVEL')
    mod.width=width;mod.segments=segments
    mod.affect='EDGES'
    mod.limit_method='ANGLE'
    mod.angle_limit=.22
    return obj


def sweep(group,name,path,mat,sides=9):
    """Loft a noncircular section along a sequence of measured joints."""
    verts=[];uv=[]
    for n,(p,rx,rz) in enumerate(path):
        a=Vector(path[max(n-1,0)][0]);b=Vector(path[min(n+1,len(path)-1)][0])
        tangent=(b-a).normalized()
        reference=Vector((0,0,1)) if abs(tangent.z)<.90 else Vector((0,1,0))
        right=tangent.cross(reference).normalized()
        up=right.cross(tangent).normalized()
        for k in range(sides):
            t=TAU*k/sides
            q=Vector(p)+right*(m.cos(t)*rx)+up*(m.sin(t)*rz)
            verts.append(q);uv.append((k/sides,n/(len(path)-1)))
    faces=[tuple(reversed(range(sides))),tuple(range(len(verts)-sides,len(verts)))]
    for j in range(len(path)-1):
        for k in range(sides):
            i,l=j*sides+k,j*sides+(k+1)%sides
            faces.append((i,l,l+sides,i+sides))
    obj=mesh(group,name,verts,faces,mat,uv,True)
    reverse_if_needed(obj)
    return obj


def shell(group,name,rings,mat,sides=32,start=-m.pi,end=m.pi,thick=.009):
    """Give an open section its own visible forged rim and actual plate thickness."""
    verts=[];uv=[]
    cols=sides+1
    for layer in (0,1):
        for j,fn in enumerate(rings):
            for i in range(cols):
                a=start+(end-start)*i/sides
                x,y,z=fn(a)
                if layer:
                    x-=thick*m.sin(a);z-=thick*m.cos(a)
                verts.append((x,y,z));uv.append((i/sides,j/max(1,len(rings)-1)))
    stride=cols*len(rings)
    faces=[]
    for layer in (0,1):
        for j in range(len(rings)-1):
            for i in range(sides):
                p=layer*stride+j*cols+i
                q=(p,p+1,p+cols+1,p+cols)
                faces.append(q if not layer else q[::-1])
    for f in (0,(len(rings)-1)*cols):
        for i in range(sides):
            p=f+i;faces.append((p,p+stride,p+stride+1,p+1))
    for f in (0,sides):
        for j in range(len(rings)-1):
            p=f+j*cols;faces.append((p,p+cols,p+cols+stride,p+stride))
    obj=mesh(group,name,verts,faces,mat,uv,True)
    return obj


def section(y,xr,zr,center=0,keel=0,v=0):
    def sample(a):
        front=max(0,m.cos(a))
        z=center+zr*m.cos(a)+keel*front**20
        return xr*m.sin(a),y-v*front**12,z
    return sample


def rivet(group,point,r,axis=(0,0,1)):
    base=Vector(point)
    t=Vector(axis).normalized()
    return sweep(group,'Peened rivet',[
        (base-t*r*.19,r*.88,r*.88),(base+t*r*.20,r,r),
        (base+t*r*.62,r*.53,r*.53),(base+t*r*.71,r*.18,r*.18),
    ],edge,7)


def ringline(group,name,fn,mat,r=.006,start=-m.pi,end=m.pi,steps=24):
    path=[(fn(start+(end-start)*i/steps),r,r) for i in range(steps+1)]
    return sweep(group,name,path,mat,7)


def plate(group,name,points,mat,thickness=.009):
    # Front contour plus a separately raised crown instead of a flat plate.
    center=Vector(tuple(sum(t[i] for t in points)/len(points) for i in range(3)))
    center.z=max(p[2] for p in points)+thickness*.75
    gap=len(points)+1
    v=[Vector(p) for p in points]+[center]
    v += [p-Vector((0,0,thickness)) for p in v]
    n=len(points)
    face=[]
    for i in range(n):
        j=(i+1)%n
        face.extend([(i,j,n),(i+gap,n+gap,j+gap),(i,i+gap,j+gap,j)])
    obj=mesh(group,name,v,face,mat)
    reverse_if_needed(obj)
    return bevel(obj,.0032,2)


def folded_section(y,width,front,side,back,point=0,center=0):
    """A folded cross-section. Coplanar cheek faces meet at the actual keel."""
    stations=[(0,front),(0.42,front+(side-front)*.42),(.82,front+(side-front)*.82),
              (1,side),(.80,-back*.67),(.44,-back*.92),(0,-back)]
    def at(a):
        angle=(a+m.pi)%TAU-m.pi
        index=abs(angle)*6/m.pi
        i=min(int(index),5)
        u=index-i
        (x,z),(x2,z2)=stations[i:i+2]
        ratio=x+(x2-x)*u
        return m.copysign(ratio*width,angle),y-point*max(0,1-ratio)*(abs(angle)<m.pi*.52),center+z+(z2-z)*u
    return at


def forged_shell(group,name,rings,material,sides=24,start=-m.pi,end=m.pi,thickness=.009,arris=.0028):
    obj=shell(group,name,rings,material,sides,start,end,thickness)
    # The crown meshes retain planar faces. Bevels run only along form breaks.
    for face in obj.data.polygons:
        face.use_smooth=False
    modifier=bevel(obj,arris).modifiers[-1]
    if hasattr(obj.data,'set_sharp_from_angle'):
        for face in obj.data.polygons:face.use_smooth=True
        obj.data.set_sharp_from_angle(angle=m.radians(23))
        modifier.harden_normals=True
        modifier.face_strength_mode='FSTR_AFFECTED'
        normals=obj.modifiers.new('Area-weighted forged normals','WEIGHTED_NORMAL')
        normals.keep_sharp=True
        normals.use_face_influence=True
    return obj


def flat_plate(group,name,points,material,thickness=.009):
    n=len(points)
    inner=[(x,y,z-thickness) for x,y,z in points]
    faces=[tuple(range(n)),tuple(reversed(range(n,n*2)))]
    for i in range(n):
        j=(i+1)%n
        faces.append((i,i+n,j+n,j))
    obj=mesh(group,name,points+inner,faces,material)
    reverse_if_needed(obj)
    return bevel(obj,.0026,2)


def bone_loft(group,name,points):
    return sweep(group,name,points,bone,12)


def bole(group,name,y0,y1,width,depth,offset=0):
    size=y1-y0
    profile=[(0,.66,.70),(.055,.95,.92),(.14,1.00,1.05),(.26,.68,.70),
             (.48,.47,.55),(.69,.43,.51),(.81,.61,.67),(.93,.91,.88),(1,.68,.66)]
    points=[((offset+.011*m.sin(f*m.pi),y0+size*f,.009*m.sin(f*m.pi)),width*a,depth*b) for f,a,b in profile]
    return bone_loft(group,name,points)


# Anatomical modules remain visible wherever the plates are knocked away.
def skeleton():
    for side,n in [(-1,'R'),(1,'L')]:
        pelvis=[
            (side*.016,-.087,.070),(side*.113,-.092,.060),(side*.173,-.017,-.009),
            (side*.154,.118,-.058),(side*.089,.126,-.078),(side*.045,.022,-.065)
        ]
        plate('Hips','Ilium '+n,pelvis,bone,.022)
        bole('Thigh_'+n,'Femur '+n,-.43,-.030,.060,.049)
        bone_loft('Shin_'+n,'Tibia '+n,[
            ((-.017,-.414,.013),.029,.031),((-.018,-.378,.008),.036,.024),
            ((-.018,-.286,.013),.021,.024),((-.021,-.15,.014),.027,.031),
            ((-.021,-.047,.001),.047,.042),((-.015,-.014,.000),.043,.038)])
        bole('Shin_'+n,'Fibula '+n,-.412,-.038,.025,.019,.036)
        anatomical_foot(n,side)
        bole('Upper_'+n,'Humerus '+n,-.288,-.020,.050,.040)
        bole('Fore_'+n,'Radius '+n,-.288,-.020,.026,.027,-.023)
        bole('Fore_'+n,'Ulna '+n,-.286,-.015,.025,.022,.024)
        sweep('Torso','Clavicle '+n,[
            ((side*.024,.559,.085),.024,.018),((side*.09,.593,.09),.022,.014),
            ((side*.166,.608,.054),.021,.015),((side*.235,.571,.025),.025,.018)],bone,10)
        for i in range(7):
            y=.488-i*.049
            rx=.122+.032*m.sin((i+1)/8*m.pi)
            path=[]
            for j in range(11):
                theta=.12+2.93*j/10
                path.append(((side*(.013+rx*m.sin(theta)),y-.045*m.sin(theta),
                    .018-.108*m.cos(theta)),.016-.004*j/10,.011),)
            sweep('Torso','Arching rib '+n+str(i),path,bone,8)
    for i in range(12):
        y=.049+i*.055
        z=-.042+.026*m.sin(i*.37)
        sweep('Torso','Vertebra '+str(i),[
          ((0,y-.020,z),.027,.023),((0,y-.015,z),.037,.029),
          ((0,y+.015,z),.038,.030),((0,y+.022,z),.028,.022)],bone,10)
        if i>7:
            sweep('Torso','Transverse apophysis '+str(i),[
                ((-.047,y-.003,z),.007,.007),((0,y,z-.017),.012,.009),
                ((.047,y+.005,z),.007,.007)],bone,7)
    bole('Torso','Upper cervical column',.695,.823,.054,.045)


def anatomical_foot(n,side):
    root='Foot_'+n
    sweep(root,'Calcaneus and heel tuberosity',[
        ((0,-.013,-.061),.021,.016),((0,-.010,-.048),.029,.023),
        ((.002,-.007,-.018),.032,.024),((.005,-.003,.009),.024,.016)],bone,14)
    sweep(root,'Talus and trochlea',[
        ((0,-.015,-.015),.025,.019),((0,.006,-.013),.033,.021),
        ((0,.021,.003),.031,.019),((.004,.031,.016),.025,.013)],bone,13)
    bones=[(-.026,.016,.035,.017),(.006,.021,.048,.016),(.024,.009,.064,.016),
           (-.027,.004,.075,.014),(.003,.011,.085,.013)]
    for i,(x,y,z,r) in enumerate(bones):
        x*=side
        sweep(root,'Tarsal '+str(i),[
            ((x,y,z-.014),r*.80,r*.61),((x,y+.004,z),r,r*.72),
            ((x,y-.002,z+.017),r*.69,r*.57)],bone,10)
    for i in range(5):
        x=side*(i-2)*.019
        z_end=[.151,.160,.154,.143,.129][i]
        w=[.012,.0091,.0084,.0078,.0085][i]
        sweep(root,'Metatarsal '+str(i+1),[
            ((x*.67,.010,.059+i*.003),w*1.18,.010),((x*.78,.006,.079+i*.003),w,.008),
            ((x*.93,-.007,z_end-.030),w*.64,.0068),((x,-.016,z_end-.008),w*.84,.0086),
            ((x,-.017,z_end),w,.0085)],bone,10)
        spans=[.036,.021] if i==0 else [[.027,.016,.014],[.026,.013,.013],
            [.023,.013,.010],[.021,.011,.009]][i-1]
        start=z_end+.003
        for k,length in enumerate(spans):
            r=w*(1.03-.19*k)
            x2=x+side*(i-1)*k*.0017
            sweep(root,'Pedal phalanx',[
              ((x2,-.020,start),r*.91,r*.72),((x2,-.022,start+length*.27),r*.66,r*.56),
              ((x2,-.024,start+length*.69),r*.69,r*.61),
              ((x2,-.025,start+length),r*.80,r*.62)],bone,8)
            start+=length+.0024


def orbital_profile(side):
    # In order: nasal bridge, superior rim, lateral buttress, inferior rim.
    outline=[(.017,.025),(.020,.050),(.031,.061),(.048,.064),(.063,.058),
             (.077,.048),(.083,.034),(.080,.021),(.069,.011),(.057,.007),
             (.041,.010),(.026,.014),(.020,.019)]
    # Catmull-Rom preserves the triangular orbital outline without a polygonal rim.
    curved=[]
    for i,b in enumerate(outline):
        a,c,d=outline[i-1],outline[(i+1)%len(outline)],outline[(i+2)%len(outline)]
        for u in (0,1/3,2/3):
            curved.append(tuple(.5*((2*b[k])+(-a[k]+c[k])*u+
                (2*a[k]-5*b[k]+4*c[k]-d[k])*u*u+(-a[k]+3*b[k]-3*c[k]+d[k])*u*u*u) for k in (0,1)))
    outline=curved
    center=(.049,.035)
    depths=[(.034,.21),(.046,.50),(.061,.75),(.078,.88),(.097,.97),(.115,1.06),(.139,1.12)]
    path=[];uv=[]
    for j,(depth,f) in enumerate(depths):
        for i,(x,y) in enumerate(outline):
            path.append((side*(center[0]+(x-center[0])*f),
                center[1]+(y-center[1])*f+(side>0)*.0015,depth-.16*(x-center[0])))
            uv.append((i/len(outline),j/(len(depths)-1)))
    count=len(outline)
    faces=[tuple(reversed(range(count))),tuple(range(len(path)-count,len(path)))]
    for j in range(len(depths)-1):
        for i in range(count):
            k=j*count+i;l=j*count+(i+1)%count
            faces.append((k,l,l+count,k+count))
    return mesh('Head','Carved orbital cavity',path,faces,cavity,uv,True)


def subtract(base,tool):
    reverse_if_needed(tool)
    bpy.context.view_layer.objects.active=base
    modifier=base.modifiers.new('Carved recess','BOOLEAN')
    modifier.operation='DIFFERENCE'
    modifier.solver='EXACT'
    modifier.object=tool
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(tool,do_unlink=True)


def skull():
    # Adult cranium with a narrowed alveolar arch and a broad occiput.
    profile=[
      (-.082,.032,.024,.075),(-.074,.044,.036,.065),(-.063,.050,.047,.050),
      (-.047,.063,.064,.031),(-.034,.078,.080,.016),(-.017,.092,.092,.006),
      (.001,.096,.101,-.002),(.020,.097,.106,-.007),(.042,.101,.111,-.011),
      (.065,.099,.114,-.013),(.088,.101,.112,-.014),(.112,.098,.104,-.017),
      (.134,.091,.095,-.018),(.154,.077,.077,-.016),(.171,.051,.054,-.015),
      (.182,.021,.028,-.014),(.186,.002,.005,-.013)]
    rings=[]
    for j,(b,c) in enumerate(zip(profile,profile[1:])):
        rings.append(b)
        if b[0]>=.088:
            a,d=profile[j-1],profile[min(len(profile)-1,j+2)]
            rings.append(tuple((-a[k]+9*b[k]+9*c[k]-d[k])/16 for k in range(4)))
    rings.append(profile[-1])
    points=[];uv=[]
    for j,(y,rx,rz,zc) in enumerate(rings):
        for i in range(72):
            theta=TAU*i/72
            c=m.cos(theta)
            x=rx*m.sin(theta)
            brow=.011*m.exp(-((y-.059)/.018)**2)*max(0,c)**5*m.exp(-((abs(x)-.043)/.026)**2)
            cheek=.021*m.exp(-((y+.013)/.019)**2)*max(0,c)**5*m.exp(-((abs(x)-.065)/.015)**2)
            glabella=.014*m.exp(-((y-.017)/.042)**2)*max(0,c)**21
            temple=.010*m.exp(-((y-.029)/.034)**2)*m.exp(-((abs(x)-.093)/.012)**2)
            zz=zc+rz*c+brow+cheek+glabella-temple
            points.append((x,y+.0012*m.sin(theta)*(y<.135),zz))
            uv.append((i/72,j/(len(rings)-1)))
    count=72
    faces=[tuple(reversed(range(count))),tuple(range(len(points)-count,len(points)))]
    for j in range(len(rings)-1):
        for i in range(count):
            k=j*count+i;l=j*count+(i+1)%count
            faces.append((k,l,l+count,k+count))
    base=mesh('Head','Frontal and occipital casting',points,faces,bone,uv,True)
    reverse_if_needed(base)
    base.data.materials.append(cavity)

    def cut(tool):
        tool.data.materials.clear();tool.data.materials.append(bone);tool.data.materials.append(cavity)
        for face in tool.data.polygons:
            face.material_index=1
        subtract(base,tool)

    for side in (-1,1):
        cut(orbital_profile(side))
        sweep('Head','Zygomatic temporal arch',[
            ((side*.053,-.033,.081),.004,.005),((side*.069,-.026,.074),.007,.007),
            ((side*.083,-.023,.047),.008,.009),((side*.093,-.018,.018),.008,.010),
            ((side*.089,-.028,-.026),.005,.008)],bone,12)
        ridge=[
            (side*.004,.024,.130),(side*.011,.014,.131),(side*.017,-.020,.128),
            (side*.016,-.030,.128),(side*.010,-.034,.128),(side*.004,-.025,.125)]
        cut(flat_plate('Head','Piriform opening',ridge,cavity,.083))
        sweep('Head','Mastoid process',[
            ((side*.070,-.011,-.020),.012,.011),((side*.071,-.035,-.011),.010,.010),
            ((side*.068,-.047,-.004),.007,.007)],bone,10)
    sweep('Head','Vomer nasal septum',[
      ((0,.018,.072),.004,.007),((0,-.003,.077),.004,.006),((0,-.029,.075),.003,.007)],bone,8)
    # The ramus is taller at the condyle and rounds inward to the mental eminence.
    sweep('Jaw','Mandibular body and chin',[
      ((-.064,.018,.020),.008,.010),((-.068,.008,.027),.011,.011),
      ((-.065,-.031,.036),.012,.012),((-.055,-.067,.052),.013,.017),
      ((-.043,-.078,.072),.014,.015),((-.026,-.082,.093),.014,.018),
      ((0,-.082,.104),.014,.019),((.027,-.081,.092),.013,.016),
      ((.045,-.075,.070),.014,.015),((.055,-.065,.049),.013,.018),
      ((.066,-.031,.035),.010,.013),((.067,.011,.026),.011,.011),
      ((.063,.018,.019),.008,.010)],bone,14)
    for side in (-1,1):
        sweep('Jaw','Coronoid process',[
          ((side*.057,-.041,.041),.011,.011),((side*.060,-.019,.045),.008,.008),
          ((side*.058,-.001,.049),.004,.006)],bone,10)
    sweep('Jaw','Lower alveolar ridge',[
      ((-.044,-.057,.051),.008,.007),((-.037,-.052,.074),.010,.007),
      ((-.022,-.053,.095),.011,.008),((0,-.056,.104),.014,.008),
      ((.022,-.054,.095),.011,.008),((.039,-.052,.074),.010,.007),
      ((.045,-.056,.051),.008,.007)],bone,12)
    for upper in [True,False]:
        for side in [-1,1]:
            for i,(x,z) in enumerate([(.0046,.103),(.0134,.101),(.021,.096),(.028,.089),
                                     (.034,.080),(.039,.068),(.041,.056)]):
                width=[.0042,.0036,.0037,.0040,.0042,.0044,.0045][i]
                base_y=(-.075 if upper else -.045)+.0027*i/6
                length=[.010,.010,.011,.008,.008,.007,.0065][i]
                tip_y=base_y+(-length if upper else length*.97)
                x=side*x*(1 if upper else .95)
                z=z+(.009 if not upper else 0)
                sweep('Head' if upper else 'Jaw',['Incisor','Incisor','Canine','Premolar',
                     'Premolar','Molar','Molar'][i],[
                    ((x,base_y,z-.006),width*.89,.006),
                    ((x,base_y*.44+tip_y*.56,z-.002),width,.0056+(i>=3)*.004),
                    ((x,tip_y,z-.001),width*(.62 if i==2 else .81),.0038+(i>=3)*.004)],teeth if i<3 else teeth_deep,9)


def armor_body():
    body='Armor_Torso_Cuirass'
    chest=[
      (.145,.159,.160,.086,.112,.050),(.190,.170,.175,.098,.117,.041),
      (.313,.206,.196,.115,.136,.008),(.443,.233,.195,.119,.133,.004),
      (.524,.221,.172,.103,.122,.011),(.568,.182,.139,.087,.100,.017),
      (.594,.125,.108,.072,.079,.018)]
    forged_shell(body,'Keel forged into breastplate', [folded_section(*row) for row in chest],steel,36,
      thickness=.011,arris=.0039)
    lower=[folded_section(.142,.160,.169,.092,.119,.050),
      folded_section(.183,.172,.181,.103,.122,.043),
      folded_section(.193,.174,.176,.106,.124,.041)]
    forged_shell(body,'Wide riveted hem',lower,edge,36,thickness=.010)
    for a in [-1.28,-1,-.71,-.43,.43,.71,1,1.28,2.15,-2.15]:
        rivet(body,folded_section(.171,.169,.180,.103,.121,.044)(a),.0047,(m.sin(a),0,m.cos(a)))
    collar='Armor_Torso_Gorget'
    coll=[folded_section(.585,.183,.159,.098,.11,.057),
      folded_section(.622,.164,.137,.082,.099,.050),folded_section(.665,.117,.106,.067,.080,.029)]
    forged_shell(collar,'Folded gorget with low point',coll,steel,36,thickness=.010)
    cuff=[folded_section(.584,.185,.169,.103,.116,.057),
      folded_section(.616,.172,.149,.094,.107,.050)]
    forged_shell(collar,'Wide gorget facing',cuff,edge,36,thickness=.008)
    for a in [-1.58,-1.11,-.76,-.37,.37,.76,1.11,1.58]:
        rivet(collar,folded_section(.602,.179,.160,.101,.113,.053)(a),.0046,(m.sin(a),.1,m.cos(a)))
    fauld='Armor_Hips_Fauld'
    for y,d in [(.135,.151),(.088,.160)]:
        forged_shell(fauld,'Overlapping waist lame',[
            folded_section(y-.035,d,d*.84,d*.49,d*.69,.021),
            folded_section(y+.012,d-.011,d*.77,d*.42,d*.65,.013)],steel,24,-2.62,2.62,.009)
    belt=[section(.024,.164,.135,.015),section(.092,.166,.137,.013)]
    shell('Hips','Thick leather sword belt',belt,leather,30,thick=.014)
    for x in [-.049,.049]:
        sweep('Hips','Square cast buckle side',[
          ((x,.029,.167),.007,.008),((x,.061,.174),.007,.008),((x,.094,.165),.007,.008)],edge,6)
    for y in [.032,.091]:
        sweep('Hips','Square cast buckle bar',[
          ((-.048,y,.166),.006,.008),((.000,y,.173),.006,.008),((.048,y,.166),.006,.008)],edge,6)
    sweep('Hips','Belt buckle prong',[((.040,.058,.184),.0035,.004),((-.036,.058,.177),.002,.002)],edge,7)
    for side,n in [(-1,'R'),(1,'L')]:
        group='Armor_Thigh_'+n+'_Tasset'
        x=side*.053
        sweep(group,'Flat suspension strap',[
          ((x,.107,.153),.018,.006),((x,.067,.160),.017,.006),
          ((x,.032,.175),.018,.006)],leather,7)
        for i in range(2):
            y=.061-i*.096
            z=.166+i*.016
            center=x+side*.013*i
            outline=[(center-.052,y,z),(center+.046,y+.009,z-.012),
              (center+.061,y-.082,z+.010),(center+.043,y-.109,z+.021),
              (center-.060,y-.105,z+.013),(center-.066,y-.082,z+.008)]
            flat_plate(group,'Hanging tasset lame',outline,steel,.010)
            flat_plate(group,'Tasset wide folded lip',[(a,b-.076,c+.004) for a,b,c in outline[:2]]+
                [(c,d+.009,e+.003) for c,d,e in outline[2:]],edge,.006)
            for d in [-.034,.034]:
                rivet(group,(center+d,y-.024,z+.006),.0042)
    # Thin layered wool with torn silhouettes and two holes, separate from armor.
    for label,x0,w,length,mat in [
        ('Central',.001,.137,.485,fabric),('Underlay right',-.087,.101,.363,trailcloth),
        ('Underlay left',.083,.111,.392,trailcloth)]:
        pos=[];uv=[];faces=[];N=15;H=12
        for j in range(H):
            v=j/(H-1)
            for i in range(N):
                u=i/(N-1)
                fold=(m.cos(u*TAU*2.10+v*1.24)*.019+m.sin(u*11-v*2.4)*.012)*(1-.31*v)
                shred=(m.sin(u*79+length*28)*.012+m.sin(u*127+length*170)*.011+.023*m.sin(u*31+length*22))
                x=x0+w*(u-.5)*(1+.13*v)+.027*v*v
                pos.append((x,-v*length+v**6*shred,.174+fold+.045*v+.012*m.sin(v*7)))
                uv.append((u*1.4,v*1.74))
        for j in range(H-1):
            for i in range(N-1):
                if (i,j) in ({(4,9),(10,8),(10,9)} if label=='Central' else {(6,9)}):continue
                p=j*N+i;faces.append((p,p+N,p+N+1,p+1))
        obj=mesh('Cloth',label+' torn wool',pos,faces,mat,uv,True)
        thick=obj.modifiers.new('Layer of wool','SOLIDIFY');thick.thickness=.0042


def armor_limbs():
    for side,n in [(-1,'R'),(1,'L')]:
        sh=f'Armor_Upper_{n}_Pauldron'
        for layer in range(2):
            base=-.082-layer*.062
            radius=.122-layer*.023
            def shoulder(a,f):
                xx,y,z=folded_section(base+f*.102,radius*(1-f*.29),.104-f*.022,
                                     .058-f*.012,.093-f*.015,.020)(a)
                return xx+side*.011,y-.030*max(0,side*xx/radius),z
            rows=[lambda a,f=f:shoulder(a,f) for f in [0,.48,1]]
            forged_shell(sh,'Angular shoulder plate '+str(layer),rows,steel,18,-2.22,2.22,.010)
            def facing(a,f):
                x,y,z=shoulder(a,f)
                return x+.004*m.sin(a),y,z+.005*m.cos(a)
            forged_shell(sh,'Flat riveted pauldron strap',
                [lambda a,f=f:facing(a,f) for f in [0,.26,.34]],edge,18,-2.22,2.22,.008)
            for a in [-1.87,-1.36,-.82,-.27,.32,.84,1.42,1.90]:
                rivet(sh,facing(a,.16),.0047,(m.sin(a),0,m.cos(a)))
        br=f'Armor_Fore_{n}_Vambrace'
        fore=[(-.272,.050,.071,.045,.050,.016),(-.231,.057,.076,.048,.055,.012),
              (-.133,.065,.090,.050,.062,.005),(-.083,.068,.080,.046,.059,.007)]
        forged_shell(br,'Folded vambrace', [folded_section(*row) for row in fore],steel,18,-2.62,2.62,.009)
        for y,w,peak,sidewall,back,drop in [fore[0],fore[-1]]:
            inward=.025 if y<-.1 else -.022
            forged_shell(br,'Broad vambrace cuff',[folded_section(y,w+.004,peak+.006,sidewall+.004,back+.004,drop),
                    folded_section(y+inward,w+.006,peak+.010,sidewall+.006,back+.004,drop)],edge,18,-2.62,2.62,.007)
            for a in [-1.45,-.80,.77,1.44]:
                rivet(br,folded_section(y+inward*.6,w+.007,peak+.012,sidewall+.006,back+.004,drop)(a),
                    .0037,(m.sin(a),0,m.cos(a)))
        th=f'Armor_Thigh_{n}_Cuisses'
        shell(th,'Upper-leg defence',[
            section(-.369,.063,.052,.007,.017,.014),section(-.295,.068,.063,.008,.019,.011),
            section(-.17,.077,.073,.007,.021,0),section(-.123,.075,.064,.001,.017,0)],
            steel,20,-1.48,1.48,.009)
        kn=f'Armor_Shin_{n}_Poleyn'
        plate(kn,'Riveted pointed knee',[
            (-.074,.011,.046),(-.067,.06,.046),(0,.077,.066),(.065,.051,.051),
            (.082,-.027,.048),(.055,-.096,.063),(0,-.122,.073),(-.057,-.088,.059)],
            edge,.013)
        plate(kn,'Ridged knee cap',[(-.067,.016,.075),(-.047,.048,.090),(0,.058,.105),
                 (.046,.040,.091),(.072,-.018,.072),(.044,-.080,.085),
                 (0,-.098,.103),(-.044,-.071,.084)],steel,.012)
        for x in [-.045,.045]:
            rivet(kn,(x,.049,.063),.005)
        greave=f'Armor_Shin_{n}_Greave'
        liner=[(-.424,.045,.063,.039,.034,.017),(-.385,.052,.074,.041,.039,.010),
              (-.266,.061,.079,.051,.055,.005),(-.152,.071,.089,.058,.058,.005),
              (-.103,.064,.080,.051,.052,.012)]
        forged_shell(greave,'Longitudinally ridged greave',[folded_section(*row) for row in liner],
            steel,24,-2.51,2.51,.010)
        for row in [liner[0],liner[-1]]:
            y,w,f,sidewall,back,tip=row
            forged_shell(greave,'Broad greave binding',[
                folded_section(y,w+.003,f+.006,sidewall+.003,back+.002,tip),
                folded_section(y+(.030 if y<-.2 else -.026),w+.004,f+.008,sidewall+.005,back+.003,tip)],
                edge,24,-2.51,2.51,.007)
        sabaton(n)


def sabaton(n):
    group=f'Armor_Foot_{n}_Sabaton'
    # Successive lames telescope from the instep to the long pointed toe.
    stacks=[(-.065,.049,.058,.035),(-.018,.057,.065,.031),(.026,.059,.058,.019),
      (.073,.062,.050,.011),(.112,.060,.042,.002),(.149,.058,.034,-.005),
      (.181,.056,.030,-.006),(.209,.055,.027,-.008),(.226,.047,.022,-.011),
      (.242,.027,.012,-.013),(.247,.015,.004,-.015)]
    base=[]
    for z,w,_,_ in stacks:
        base.extend([(-w*.96,-.032,z),(w*.96,-.032,z),(w,-.011,z),(-w,-.011,z)])
    faces=[(0,1,2,3)]
    for i in range(len(stacks)-1):
        for k in range(4):
            n=i*4+k;next_index=i*4+(k+1)%4
            faces.append((n,next_index,next_index+4,n+4))
    faces.append(tuple(range(len(base)-4,len(base))))
    sole=mesh(group,'Continuous sabaton sole and welt',base,faces,oxide)
    reverse_if_needed(sole);bevel(sole,.0018)
    def cross(z,w,height,center):
        tip=min(.006,max(0,.247-z)*.25)
        return [(-w,-.021,z),(-w*.97,.003+min(center,0),z),
            (-w*.82,center+height*.58,z-tip),(0,center+height*.79,z-tip*1.9),
            (w*.82,center+height*.58,z-tip),(w*.97,.003+min(center,0),z),(w,-.021,z)]
    for i,(front,rear) in enumerate(zip(stacks[1:],stacks)):
        a=cross(*rear);b=cross(*front)
        backoff=.016 if i>0 else .001
        lift=.0035 if i>0 else .0001
        v=[(x,y+lift,z-backoff) for x,y,z in a]+b
        v += [(x,y-.0055,z) for x,y,z in v]
        n=7
        faces=[]
        for k in range(n-1):
            faces.extend([(k,k+1,k+n+1,k+n),(k+2*n,k+3*n,k+3*n+1,k+2*n+1),
                          (k,k+2*n,k+2*n+1,k+1),(k+n,k+n+1,k+3*n+1,k+3*n)])
        for k in [0,n-1]:faces.append((k,k+n,k+3*n,k+2*n))
        obj=mesh(group,'Telescoping pointed lame '+str(i),v,faces,edge if i>=8 else steel)
        reverse_if_needed(obj);bevel(obj,.0014)
        if 1<=i<=6:
            for x in [-1,1]:
                rivet(group,(x*front[1]*.87,.003+min(front[3],0),front[0]-.010),.0034,(x,.3,0))


def helmet():
    group='Armor_Head_Helmet'
    crown=[
      (.072,.143,.134,.100,.146,.024,-.007),(.101,.148,.144,.106,.146,.023,-.009),
      (.137,.141,.140,.103,.125,.014,-.016),(.180,.129,.117,.085,.110,.009,-.019),
      (.220,.103,.096,.068,.088,.005,-.020),(.254,.064,.066,.049,.059,0,-.021),
      (.277,.031,.036,.025,.034,0,-.017),(.291,.003,.007,.006,.008,0,-.003)]
    forged_shell(group,'Compact forged skullcap',[folded_section(*row) for row in crown],steel,36,thickness=.009)
    brow=[folded_section(.070,.146,.146,.102,.130,.047,-.008),
          folded_section(.107,.151,.150,.109,.133,.029,-.009)]
    forged_shell(group,'Wide brow band',brow,edge,36,thickness=.010)
    front=[]
    for y,w,z,_,_,drop,center in crown[1:-1]:
        half=.021 if y<.22 else .017
        front.append((y,half,z+center+.008))
    for (y,width,z),(y2,width2,z2) in zip(front,front[1:]):
        flat_plate(group,'Broad riveted crest',[(-width,y,z-.008),(0,y-.008,z+.006),(width,y,z-.008),
            (width2,y2,z2-.008),(0,y2-.005,z2+.006),(-width2,y2,z2-.008)],edge,.006)
        rivet(group,(0,(y+y2)*.5,(z+z2)*.5+.008),.0046)
    for a in [-1.74,-1.39,-1.06,-.73,-.36,.36,.73,1.06,1.39,1.74]:
        rivet(group,folded_section(.092,.150,.151,.112,.134,.037,-.008)(a),.0049,(m.sin(a),.06,m.cos(a)))
    flat_plate(group,'Angular nasal brow point',[(-.029,.093,.136),(0,.132,.148),(.029,.093,.136),
        (0,.041,.159)],edge,.010)
    for side,n in [(-1,'R'),(1,'L')]:
        cheek=f'Armor_Head_Cheek{n}'
        outline=[(side*.100,.086,.116),(side*.149,.094,.079),(side*.150,-.061,.028),
            (side*.169,-.137,.053),(side*.135,-.151,.111),(side*.105,-.129,.127)]
        flat_plate(cheek,'Tapered cheek plate',outline,steel,.010)
        a,b=outline[-2:]
        flat_plate(cheek,'Hammered cheek lip',[outline[3],a,b,
            (b[0],b[1]+.023,b[2]+.004),(a[0],a[1]+.021,a[2]+.004)],edge,.006)
        for p in [outline[0],outline[4],outline[-1]]:
            rivet(cheek,(p[0]*1.01,p[1]*.91,p[2]+.006),.0048)
    nape=[folded_section(-.060,.139,.119,.087,.130,0,-.018),
          folded_section(-.014,.149,.125,.098,.141,0,-.024),
          folded_section(.096,.149,.132,.109,.145,0,-.011)]
    forged_shell(group,'Closed nape and temples',nape,steel,30,1.47,TAU-1.47,.010)


def phalanx(group,name,a,b,width,depth,bend=None):
    start,end=Vector(a),Vector(b)
    middle=Vector(bend) if bend else start.lerp(end,.46)
    return sweep(group,name,[
        (start,width*.84,depth*.84),(start.lerp(middle,.26),width,depth),
        (middle,width*.70,depth*.76),(middle.lerp(end,.64),width*.76,depth*.79),
        (end,width*.91,depth*.87)],bone,9)


def carpals(group,center,right=False):
    cx,y,z=center
    for j in range(2):
        for i in range(4):
            offset=(i-1.5)*.0128
            if right:
                shift=(cx-.005*j,y-j*.012,z+offset)
            else:
                shift=(cx+offset,y-j*.011,z+(-1+j)*.003)
            a,b,c=shift
            sweep(group,'Individual carpal',[
                ((a,b-.005,c),.005,.0048),((a,b,c),.0085,.0062),
                ((a,b+.005,c+.001),.0060,.0049)],bone,9)


def hand_and_sword():
    # Right MCP anchors run along the leather grip's four independent lanes.
    carpals('Hand_R',(-.018,.065,.002),True)
    carpals('Fore_L',(0,-.281,.007))
    for i in range(4):
        z=.046-i*.024
        pivot=Vector((-.033,.036,z))
        scale=[.95,1,.97,.88][i]
        # Longer shafts start above the grip and curl back underneath it.
        theta=[m.radians(v) for v in [101,69,37,10,-20,-48,-76-i*2]]
        radii=[.0276,.0277,.0278,.0279,.0270,.0265,.0262]
        curve=[pivot]+[(r*m.cos(a),r*.94*m.sin(a),z+.0013*k)
                      for k,(a,r) in enumerate(zip(theta,radii))]
        index=[0,3,5,7]
        name=f'Finger_R{i}'
        for k in range(3):
            width=[.0054,.0051,.0042][k]*scale
            a,b=index[k:k+2]
            phalanx(name,'Gripping phalanx',Vector(curve[a])-pivot,Vector(curve[b])-pivot,
                    width,width*.94,Vector(curve[(a+b)//2])-pivot)
        x=(i-1.5)*.0165
        phalanx('Hand_R','Distinct metacarpal',(-.021,.062,z*.63),pivot,
                .0059,.0051,(-.025,.048,z*.84))
        phalanx('Fore_L','Distinct metacarpal',(x*.67,-.291,.008),(x,-.337,.012),
                .0054,.0053,(x*.86,-.315,.012))
        length=[.91,1,.94,.78][i]
        spread=[-.017,-.007,.009,.021][i]
        points=[(0,0,0),(spread*.35,-.030*length,.005),
            (spread*.72,-.052*length,.017),(spread,-.069*length,.030+i*.001)]
        for k in range(3):
            w=(.0060-k*.00064)*length
            phalanx(f'Finger_L{i}','Relaxed phalanx',points[k],points[k+1],w,w*.87)
    phalanx('Thumb_R','Thumb metacarpal',(-.022,.064,.035),(-.039,.025,.065),.0073,.0068,(-.031,.052,.059))
    phalanx('Thumb_R','Opposed proximal phalanx',(-.039,.025,.065),(-.028,-.001,.070),
            .0067,.0067,(-.035,.013,.072))
    phalanx('Thumb_R','Opposed distal phalanx',(-.028,-.001,.070),(-.009,-.026,.068),
            .0054,.0057,(-.020,-.017,.070))
    phalanx('Fore_L','Thumb metacarpal',(.013,-.281,.004),(.037,-.313,.015),.0065,.0062)
    phalanx('Fore_L','Relaxed proximal thumb',(.037,-.313,.015),(.049,-.340,.024),.0060,.0056)
    phalanx('Fore_L','Relaxed distal thumb',(.049,-.340,.024),(.045,-.358,.038),.0051,.0049)
    weapon='Weapon'
    sweep(weapon,'Wrapped sword tang',[
        ((0,0,-.081),.019,.017),((0,0,-.067),.020,.017),
        ((0,0,.056),.019,.018),((0,0,.084),.018,.017)],leather,16)
    helix=[]
    for i in range(130):
        a=TAU*i/14
        helix.append(((.0188*m.cos(a),.0175*m.sin(a),-.074+i*.00115),.0014,.0013))
    sweep(weapon,'Raised leather seam',helix,leather,6)
    sweep(weapon,'Wheel pommel',[
        ((0,0,-.123),.012,.009),((0,0,-.113),.029,.020),
        ((0,0,-.094),.030,.020),((0,0,-.083),.017,.014)],steel,10)
    sweep(weapon,'Downturned cruciform guard',[
        ((-.110,0,.079),.013,.010),((-.087,0,.096),.017,.010),
        ((-.056,0,.102),.013,.010),((0,0,.098),.025,.014),
        ((.056,0,.102),.013,.010),((.090,0,.089),.017,.010),
        ((.105,0,.075),.013,.010)],steel,9)
    for x in [-.085,.087]:
        rivet(weapon,(x,-.010,.095),.006,(0,-1,0))
    rings=[
      (.109,.036,.036,.015),(.163,.044,.043,.017),(.215,.041,.041,.015),
      (.445,.038,.037,.013),(.482,.035,.037,.012),(.492,.037,.037,.012),
      (.672,.032,.033,.009),(.716,.028,.030,.009),(.758,.017,.019,.006),
      (.835,.003,.003,.002),(.858,.0007,.0007,.001)]
    points=[];uv=[]
    for z,l,r,th in rings:
        cx=max(0,z-.72)*.033
        points.extend([(cx+x,y,z) for x,y in [
          (-l,0),(-l*.65,th*.47),(-l*.15,th),(.0,th*.79),(r*.15,th),
          (r*.66,th*.47),(r,0),(r*.66,-th*.47),(r*.13,-th),
          (0,-th*.79),(-l*.13,-th),(-l*.65,-th*.47)]])
        uv.extend([(i/12,z/.86) for i in range(12)])
    faces=[];mats=[]
    for j in range(len(rings)-1):
        for i in range(12):
            a=j*12+i;b=j*12+(i+1)%12
            faces.append((a,b,b+12,a+12));mats.append(1 if i in [0,5,6,11] else 0)
    faces.append(tuple(reversed(range(12))));mats.append(0)
    obj=mesh(weapon,'Fullered and bevelled blade',points,faces,blade,uv)
    obj.data.materials.append(edge)
    for p,n in zip(obj.data.polygons,mats):p.material_index=n
    reverse_if_needed(obj)


def layout_export_rig():
    """The GLB has a useful assembled rest pose outside the game as well."""
    rig={}
    axis_map=Quaternion((1,0,0),m.pi/2)
    def joint(id,parent=None,position=(0,0,0),angles=(0,0,0)):
        obj=bpy.data.objects.new('WeaponSocket' if id=='Weapon' else 'Rig_'+id,None)
        bpy.context.collection.objects.link(obj)
        obj.parent=rig.get(parent)
        obj.location=game(position)
        x,y,z=angles
        angle=Quaternion((1,0,0),x) @ Quaternion((0,1,0),y) @ Quaternion((0,0,1),z)
        obj.rotation_mode='QUATERNION'
        obj.rotation_quaternion=axis_map @ angle @ axis_map.inverted()
        rig[id]=obj
    joint('Guard')
    joint('Hips','Guard',(0,.94,0))
    joint('Torso','Hips')
    joint('Cloth','Hips',(0,.055,0))
    joint('Head','Torso',(0,.83,0))
    joint('Jaw','Head',(0,-.052,-.014))
    for side,n in [(-1,'R'),(1,'L')]:
        joint('Thigh_'+n,'Hips',(side*.13,-.04,0),(0,0,side*.09))
        joint('Shin_'+n,'Thigh_'+n,(0,-.44,0))
        joint('Foot_'+n,'Shin_'+n,(0,-.422,0))
        angles=(-.85,-.15,-.30) if n=='R' else (-.30,0,.25)
        joint('Upper_'+n,'Torso',(side*.255,.56,0),angles)
        joint('Fore_'+n,'Upper_'+n,(0,-.3,0),(-.85 if n=='R' else -.8,0,0))
    joint('Weapon','Fore_R',(0,-.29,0),(-.25,0,0))
    joint('Hand_R','Fore_R',(0,-.29,0),(-.25,0,0))
    joint('Thumb_R','Hand_R')
    for i in range(4):
        joint('Finger_R'+str(i),'Hand_R',(-.033,.036,.046-i*.024))
        joint('Finger_L'+str(i),'Fore_L',((i-1.5)*.0165,-.337,.012))
    for id,group in ROOTS.items():
        target=id[6:id.rfind('_')] if id.startswith('Armor_') else id
        group.parent=rig[target]
        group['guardAttachment']=True


def assemble():
    skeleton()
    skull()
    armor_body()
    armor_limbs()
    helmet()
    hand_and_sword()
    # Evaluate bevels and join by joint and material. The separate armor
    # nodes continue to be independently removable in Three.js.
    for group in ROOTS.values():
        children=list(group.children)
        for child in children:
            bpy.context.view_layer.objects.active=child
            for mod in list(child.modifiers):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        if len(children)>1:
            bpy.ops.object.select_all(action='DESELECT')
            for child in children:child.select_set(True)
            bpy.context.view_layer.objects.active=children[0]
            bpy.ops.object.join()
        surface=group.children[0]
        surface.name=group.name+'_mesh'
        bpy.context.view_layer.objects.active=surface
        triangulate=surface.modifiers.new('Export triangulation','TRIANGULATE')
        bpy.ops.object.modifier_apply(modifier=triangulate.name)
    layout_export_rig()
    EXPORT.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(EXPORT),export_format='GLB',
      export_texcoords=True,export_normals=True,export_tangents=True,export_apply=True,
      export_yup=True,export_animations=False,export_extras=True)
    if '--blend' in sys.argv:
        bpy.ops.wm.save_as_mainfile(filepath=str(EXPORT.with_suffix('.blend')))
    print('Asset ready:',EXPORT)


assemble()
