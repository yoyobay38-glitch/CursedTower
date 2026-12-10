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
rng = random.Random(173)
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
bone=material('Dense weathered cortical bone',(.605,.534,.407),0,.78,'bone',.38)
teeth=material('Ivory enamel',(.685,.602,.467),0,.70)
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
        for i in range(4):
            x=(i-1.5)*.024
            sweep('Foot_'+n,'Metatarsal '+str(i),[
              ((x,-.022,-.022),.014,.014),((x,-.034,.042),.011,.010),
              ((x*1.04,-.031,.087),.015,.011),((x*1.07,-.032,.112-(i*.007)),.008,.008)],bone,7)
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


def orbital_profile(x,y,z,sx,sy,sz,side):
    path=[];uv=[]
    profile=[(-.95,.28),(-.76,.58),(-.42,.89),(-.02,1),(.49,1.11),(.97,1.12)]
    for j,(depth,f) in enumerate(profile):
        for i in range(24):
            a=TAU*i/24
            xs=m.cos(a)
            path.append((x+f*sx*xs+.005*side*depth,
              y+f*sy*(m.sin(a)+.09*xs)+.009*depth,z+depth*sz))
            uv.append((i/24,j/5))
    faces=[tuple(reversed(range(24))),tuple(range(len(path)-24,len(path)))]
    for j in range(len(profile)-1):
        for i in range(24):
            k=j*24+i;l=j*24+(i+1)%24
            faces.append((k,l,l+24,k+24))
    return mesh('Head','Orbital cutter',path,faces,cavity,uv)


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
    profile=[
      (-.077,.031,.019,.083),(-.066,.050,.039,.067),(-.044,.070,.064,.037),
      (-.016,.091,.083,.019),(.012,.105,.087,.009),(.045,.108,.097,.003),
      (.081,.106,.095,-.002),(.119,.101,.088,-.006),(.145,.084,.073,-.010),
      (.168,.057,.057,-.015),(.178,.022,.030,-.019),(.181,.003,.005,-.020)]
    points=[];uv=[]
    for j,(y,rx,rz,zc) in enumerate(profile):
        for i in range(64):
            theta=TAU*i/64
            s,c=m.sin(theta),m.cos(theta)
            x=rx*s
            brow=.013*m.exp(-((y-.053)/.016)**2) * max(0,c)**4*m.exp(-((abs(x)-.056)/.037)**2)
            cheek=.019*m.exp(-((y+.018)/.017)**2) * max(0,c)**4*m.exp(-((abs(x)-.073)/.015)**2)
            nasal=.015*m.exp(-((y-.004)/.043)**2) * max(0,c)**19
            points.append((x,y+(s*.0014 if j<9 else 0),zc+rz*c+brow+cheek+nasal))
            uv.append((i/64,j/(len(profile)-1)))
    faces=[tuple(reversed(range(64))),tuple(range(len(points)-64,len(points)))]
    for j in range(len(profile)-1):
        for i in range(64):
            k=j*64+i;l=j*64+(i+1)%64
            faces.append((k,l,l+64,k+64))
    base=mesh('Head','Anatomical skull casting',points,faces,bone,uv,True)
    reverse_if_needed(base)
    # Assign a separate shaded wall to the actual recessed geometry.
    base.data.materials.append(cavity)
    for side in (-1,1):
        tool=orbital_profile(side*.048,.028,.096,.041,.031,.080,side)
        tool.data.materials.clear();tool.data.materials.append(bone);tool.data.materials.append(cavity)
        for face in tool.data.polygons:face.material_index=1
        subtract(base,tool)
        sweep('Head','Zygomatic arch',[
            ((side*.052,-.040,.091),.011,.009),((side*.073,-.028,.089),.017,.013),
            ((side*.094,-.024,.056),.016,.014),((side*.092,-.037,.032),.010,.009)],bone,11)
    nose=[
      (-.021,-.029,.070),(.017,-.029,.070),(.018,-.019,.116),(.006,.014,.111),
      (-.005,.014,.111),(-.016,-.003,.117)]
    tool=plate('Head','Nasal aperture',nose,cavity,.055)
    bpy.context.view_layer.objects.active=tool
    bpy.ops.object.modifier_apply(modifier=tool.modifiers[0].name)
    tool.data.materials.clear();tool.data.materials.append(bone);tool.data.materials.append(cavity)
    for face in tool.data.polygons:face.material_index=1
    subtract(base,tool)
    # Lower jaw drawn around a hollow dental arch, with its own hinge.
    sweep('Jaw','Mandible',[
      ((-.083,.026,.027),.010,.012),((-.080,-.023,.041),.015,.014),
      ((-.069,-.067,.064),.017,.019),((-.048,-.070,.101),.013,.017),
      ((0,-.072,.112),.018,.017),((.049,-.069,.100),.011,.017),
      ((.070,-.065,.063),.018,.018),((.079,-.019,.039),.015,.013),((.081,.026,.022),.010,.013)],bone,12)
    for row in (0,1):
        for i in range(-6,7):
            x=i*.0098
            z=.107-(abs(i)/6)**1.72*.041
            y=(-.067+(abs(i)*.0019)) if row==0 else (-.049+abs(i)*.0009)
            y2=y-(.018 if row==0 else -.016)
            width=.0048+(abs(i)>3)*.0005
            if i==4 and row==1:continue
            sweep('Head' if row==0 else 'Jaw','Individual tooth',[
                ((x,y,z-.003),width*.82,.0058),
                ((x,y*.60+y2*.40,z+.002),width,.0062),
                ((x,y2,z+.003),width*.78,.0048)],teeth,7)


def armor_body():
    body='Armor_Torso_Cuirass'
    profile=[
      (.122,.158,.129,.014,.013,.015),(.163,.173,.142,.015,.022,.016),
      (.238,.189,.150,.014,.033,.009),(.331,.225,.158,.009,.046,.003),
      (.436,.245,.161,.001,.049,.002),(.510,.241,.140,.000,.040,.005),
      (.566,.204,.114,-.008,.019,.011),(.590,.127,.084,-.011,.010,.020)]
    shell(body,'Tailored breastplate', [section(*p) for p in profile],steel,40,thick=.013)
    for fn in (section(*profile[0]),section(*profile[-1])):
        ringline(body,'Folded cuirass edge',fn,edge,r=.007,steps=36)
    sweep(body,'Forged central keel',[
      ((0,.141,.159),.003,.004),((0,.232,.199),.0035,.004),
      ((0,.34,.217),.0038,.0044),((0,.435,.214),.0042,.0044),
      ((0,.50,.189),.0039,.0044),((0,.565,.129),.0032,.004)],edge,7)
    collar='Armor_Torso_Gorget'
    collar_profile=[section(.587,.194,.137,-.003,.017,.061),
      section(.633,.170,.122,-.004,.010,.055),section(.665,.125,.094,-.004,.007,.033)]
    shell(collar,'Pointed gorget',collar_profile,steel,36,thick=.011)
    for fn in [collar_profile[0],collar_profile[-1]]:
        ringline(collar,'Rolled gorget margin',fn,edge,.0055,steps=30)
    for a in [-1.72,-1.36,-1.03,-.69,-.32,.32,.69,1.03,1.36,1.72]:
        fn=section(.616,.184,.130,-.004,.015,.058)
        rivet(collar,fn(a),.0065,(m.sin(a),.18,m.cos(a)))
    fauld='Armor_Hips_Fauld'
    for y,d in [(.162,.156),(.109,.164),(.057,.174)]:
        lip=[section(y-.035,d,d*.78,.005,.017,.017),section(y+.012,d-.014,d*.72,.004,.009,.014)]
        shell(fauld,'Sliding lames of fauld',lip,steel,25,-2.85,2.85,.009)
        ringline(fauld,'Wear along fauld edge',lip[0],edge,.0045,-2.85,2.85,24)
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
        for row in range(3):
            y=.011-row*.055
            z=.193+row*.009
            center=side*(.049+row*.012)
            group='Armor_Thigh_'+n+'_Tasset'
            if row==0:
                sweep(group,'Tasset suspension strap',[
                  ((center,.097,z-.026),.019,.006),((center,.059,z-.013),.016,.006),
                  ((center,.019,z+.003),.017,.006)],leather,7)
            plate(group,'Overlapping tasset lame',[
              (center-.058,y+.01,z-.001),(center+.055,y+.019,z-.027),
              (center+.077,y-.070,z-.031),(center-.042,y-.080,z+.018)],steel,.012)
        for a in [-.56,.56]:
            rivet(body,(.053*side,.222+a*.08,.176),.0046)
    # Thin layered wool with torn silhouettes and two holes, separate from armor.
    for label,x0,w,length,mat in [
        ('Central',.001,.196,.563,fabric),('Underlay right',-.14,.142,.45,trailcloth),
        ('Underlay left',.14,.167,.485,trailcloth)]:
        pos=[];uv=[];faces=[];N=15;H=12
        for j in range(H):
            v=j/(H-1)
            for i in range(N):
                u=i/(N-1)
                fold=(m.cos(u*TAU*2.7+v*1.15)*.018+m.sin(u*13-v*2.8)*.012)*(1-.31*v)
                shred=(m.sin(u*79)*.022+m.sin(u*127+1.45)*.016+.020*m.sin(u*36))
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
        for layer in range(3):
            spread=[.147,.117,.095][layer]
            start=[-.098,-.16,-.215][layer]
            # Flared, angular lateral shoulder with rolled overlapping strips.
            def face(a,f):
                outside=max(0,side*m.sin(a))
                return ((spread*(1-f*.37)+.017)*m.sin(a)+side*.027,
                    start+.153*f-.078*outside*f+.016*m.cos(a),(.127-layer*.017)*m.cos(a)-.022*f)
            rings=[lambda a,f=f:face(a,f) for f in [0,.26,.59,1]]
            shell(sh,'Overlapping shoulder lame '+str(layer),rings,steel,22,-2.55,2.55,.012)
            ringline(sh,'Shoulder lame rim',rings[0],edge,.0055,-2.55,2.55,18)
            for a in [-1.60,-1.11,-.62,.04,.63,1.14,1.65]:
                if layer>0 and abs(a)<.20:continue
                rivet(sh,face(a,.10),.0052,(m.sin(a),0,m.cos(a)))
        br=f'Armor_Fore_{n}_Vambrace'
        fore=[section(-.272,.049,.042,.007,.013,.021),section(-.235,.060,.051,.008,.019,.010),
              section(-.128,.068,.062,.001,.021,.004),section(-.083,.072,.058,-.002,.012,.003)]
        shell(br,'Shaped vambrace',fore,steel,20,-2.71,2.71,.009)
        for fn in (fore[0],fore[-1]):
            ringline(br,'Vambrace border',fn,edge,.0054,-2.71,2.71,18)
        for y,r in [(-.226,.055),(-.122,.064)]:
            fn=section(y,r,r*.88,.001)
            shell(br,'Vambrace strap',[fn,section(y+.019,r,r*.89,.001)],leather,16,1.75,4.48,.007)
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
        liner=[section(-.423,.043,.044,.004,.014,.022),section(-.389,.052,.054,.003,.021,.012),
               section(-.255,.065,.059,.002,.022,.006),section(-.145,.073,.064,.001,.020,.005),
               section(-.102,.066,.056,.002,.018,.01)]
        shell(greave,'Tapered shin defence',liner,steel,22,-2.50,2.50,.010)
        for fn in (liner[0],liner[-1]):
            ringline(greave,'Worked greave edge',fn,edge,.0044,-2.50,2.50,16)
        sab=f'Armor_Foot_{n}_Sabaton'
        sweep(sab,'Enclosed articulated toe',[
          ((0,.001,-.068),.033,.025),((0,.008,-.036),.051,.038),((0,.006,.006),.062,.041),
          ((0,-.005,.050),.060,.032),((0,-.011,.101),.053,.023),
          ((.003,-.012,.138),.039,.017),((.003,-.013,.156),.012,.008)],steel,13)
        for i in range(5):
            z=-.035+i*.030
            points=[(-.047+i*.002,-.039,z+.025),(-.057+i*.003,-.013,z),
              (0,.028-i*.004,z-.010),(.055-i*.002,-.014,z),(.048-i*.004,-.039,z+.026)]
            plate(sab,'Overlapping sabaton',points,edge if i==4 else steel,.008)


def helmet():
    grp='Armor_Head_Helmet'
    height=[
        (.075,.149,.125,-.004,.023,.020),(.101,.152,.134,-.009,.024,.022),
        (.132,.144,.132,-.018,.024,.012),(.182,.127,.123,-.023,.028,.006),
        (.227,.103,.098,-.023,.030,.002),(.271,.069,.062,-.026,.031,0),
        (.305,.035,.033,-.021,.020,0),(.333,.012,.012,-.004,.006,0),
        (.344,.002,.003,.010,0,0),
    ]
    lines=[section(*p) for p in height]
    # Low open brow, a metal spine and two protective cheek pieces.
    shell(grp,'Pointed open-face helmet',lines,steel,48,thick=.010)
    ringline(grp,'Folded crest over the orbits',lines[0],edge,.0066,steps=46)
    ridge=[((0,p[0]-.010,p[3]+p[2]+p[4]+.003),.010 if i<6 else .006,.005) for i,p in enumerate(height[1:-1])]
    sweep(grp,'Raised ridge of helm',ridge,edge,7)
    for p,_,_ in ridge[::2]:
        rivet(grp,p,.0053,(0,.1,1))
    plate(grp,'Point of the brow',[(0,.140,.153),(.023,.105,.148),(0,.046,.154),(-.024,.107,.149)],edge,.008)
    for side,n in [(-1,'R'),(1,'L')]:
        cheek=f'Armor_Head_Cheek{n}'
        pts=[(side*.108,.100,.112),(side*.159,.091,.021),(side*.147,-.031,.017),
          (side*.177,-.154,.067),(side*.124,-.142,.119),(side*.108,-.080,.117)]
        plate(cheek,'Flared cheek protection',pts,steel,.013)
        sweep(cheek,'Cheek protection rolled rim',[(p,.004,.004) for p in pts+[pts[0]]],edge,7)
        for p in pts[::2]:
            rivet(cheek,(p[0]*.98,p[1]*.87,p[2]+.003),.0051)
    lower=[section(-.069,.139,.112,-.017),section(-.023,.153,.117,-.024),
      section(.044,.153,.125,-.014),section(.098,.153,.131,-.009)]
    shell(grp,'Nape and temple shell',lower,steel,34,1.29,TAU-1.29,.011)
    ringline(grp,'Worked neck lip',lower[0],edge,.0047,1.29,TAU-1.29,24)
    for k in range(22):
        a=k*TAU/22
        p=lines[1](a)
        rivet(grp,p,.0044,(m.sin(a),.05,m.cos(a)))


def hand_and_sword():
    # Closed right-hand geometry is authored in the weapon's own reference frame.
    sweep('Hand_R','Metacarpal palm',[((-.017,.062,0),.022,.023),
       ((-.020,.043,.003),.026,.039),((-.025,.027,.001),.014,.043),
       ((-.024,.007,.000),.012,.041),((-.024,-.010,-.005),.010,.034)],bone,13)
    for i in range(4):
        z=.034-i*.022
        factor=1-(.09 if i==3 else 0)
        group=f'Finger_R{i}'
        points=[(-.023,.029,z),(-.008,.024,z),(.010,.023,z),
          (.022,.014,z+.001),(.026,-.003,z+.002),(.022,-.014,z+.003),(.009,-.024,z+.003)]
        pivot=Vector(points[0])
        points=[Vector(point)-pivot for point in points]
        # Each phalanx terminates in its own joint head; all four use separate axial lanes.
        for k in range(3):
            seg=[]
            a=Vector(points[k*2]);b=Vector(points[k*2+1]);c=Vector(points[k*2+2])
            width=[.0080,.0075,.0066][k]*factor
            for point,r in [(a,width*.80),(a.lerp(b,.23),width),(b,width*.87),(b.lerp(c,.72),width*.95),(c,width*.71)]:
                seg.append((point,r,r*.86))
            sweep(group,'Right phalanx '+str(k),seg,bone,8)
    sweep('Thumb_R','Opposed thumb proximal',[
        ((-.040,.023,.039),.010,.010),((-.038,.009,.057),.011,.010),
        ((-.025,-.010,.058),.0085,.0085)],bone,9)
    sweep('Thumb_R','Opposed thumb distal',[
        ((-.026,-.009,.059),.009,.008),((-.013,-.019,.052),.008,.007),
        ((-.005,-.020,.041),.006,.006)],bone,8)
    sweep('Fore_L','Left palm',[
        ((0,-.270,0),.019,.017),((.001,-.301,.010),.032,.017),
        ((.005,-.324,.014),.036,.016),((.001,-.343,.011),.028,.014)],bone,12)
    for i in range(4):
        x=(i-1.5)*.016
        group=f'Finger_L{i}'
        scale=[.87,1,.92,.72][i]
        track=[(0,0,0),(.002,-.019,.001),(.004,-.036,.004),(.004,-.047,.013),(.003,-.054,.024)]
        for k,(start,end) in enumerate(zip(track,track[1:])):
            a,b=Vector(start)*scale,Vector(end)*scale
            a.x*=(-1 if i<1 else 1);b.x*=(-1 if i<1 else 1)
            sweep(group,'Left phalanx '+str(k),[(a,.007-k*.0006,.0065-k*.0004),
              (a.lerp(b,.34),.008-k*.0005,.0068-k*.0004),(b,.0061-k*.0004,.0055-k*.0003)],bone,8)
    sweep('Fore_L','Relaxed left thumb',[
      ((.027,-.303,.013),.009,.010),((.040,-.319,.019),.008,.008),
      ((.040,-.342,.024),.007,.007),((.033,-.357,.027),.006,.006)],bone,8)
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
        joint('Finger_R'+str(i),'Hand_R',(-.023,.029,.034-i*.022))
        joint('Finger_L'+str(i),'Fore_L',((i-1.5)*.016,-.337,.012))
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
