import bpy,sys,math,os
from mathutils import Vector as V
from math import sin,cos,pi,radians as R
D,C=bpy.data,bpy.context
def neuf():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global D,C;D,C=bpy.data,bpy.context
def mat(n,col,rough=.6,metal=0,bump=0,scale=40,emit=0,var=0,sheen=0,coat=0):
    m=D.materials.new(n)
    try:m.use_nodes=True
    except Exception:pass
    t=m.node_tree;b=next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*col,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    b.inputs['Sheen Weight'].default_value=sheen;b.inputs['Coat Weight'].default_value=coat
    if emit:b.inputs['Emission Color'].default_value=(*col,1);b.inputs['Emission Strength'].default_value=emit
    if bump or var:
        c=t.nodes.new('ShaderNodeTexCoord');n=t.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=8
        t.links.new(c.outputs['Object'],n.inputs['Vector'])
        if bump:
            u=t.nodes.new('ShaderNodeBump');u.inputs['Strength'].default_value=min(1,bump);u.inputs['Distance'].default_value=.02*max(1,bump)
            t.links.new(n.outputs[0],u.inputs['Height']);t.links.new(u.outputs[0],b.inputs['Normal'])
        if var:
            r=t.nodes.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.3;r.color_ramp.elements[1].position=.7
            r.color_ramp.elements[0].color=(*[x*(1-var) for x in col],1);r.color_ramp.elements[1].color=(*[min(1,x*(1+var*.5)) for x in col],1)
            t.links.new(n.outputs[0],r.inputs[0]);t.links.new(r.outputs[0],b.inputs['Base Color'])
    return m
def fin(o,m,lisse=True,biseau=0,sub=0):
    if m:o.data.materials.clear();o.data.materials.append(m)
    if biseau:x=o.modifiers.new('b','BEVEL');x.width=biseau;x.segments=4
    if sub:x=o.modifiers.new('s','SUBSURF');x.levels=x.render_levels=sub
    if lisse and o.type=='MESH':
        for p in o.data.polygons:p.use_smooth=True
    return o
P=bpy.ops.mesh
def boite(l,s,m,rot=(0,0,0),b=.01):P.primitive_cube_add(size=1,location=l,rotation=rot);o=C.object;o.scale=s;bpy.ops.object.transform_apply(location=False,rotation=False);return fin(o,m,False,b)
def sph(l,s,m):P.primitive_uv_sphere_add(segments=64,ring_count=32,location=l);o=C.object;o.scale=s if isinstance(s,tuple) else (s,)*3;return fin(o,m)
def tour(pts,m,l=(0,0,0),rot=(0,0,0),n=96,sub=0): # profil (rayon, hauteur) tourné
    vs=[];fs=[]
    for r,z in pts:
        for i in range(n):a=2*pi*i/n;vs.append((r*cos(a),r*sin(a),z))
    for j in range(len(pts)-1):
        for i in range(n):k=(i+1)%n;fs.append((j*n+i,j*n+k,(j+1)*n+k,(j+1)*n+i))
    me=D.meshes.new('t');me.from_pydata(vs,[],fs);me.update();o=D.objects.new('t',me);C.collection.objects.link(o);o.location=l;o.rotation_euler=rot;return fin(o,m,True,0,sub)
def cyl(l,r,h,m,rot=(0,0,0),b=.008):P.primitive_cylinder_add(vertices=96,radius=r,depth=h,location=l,rotation=rot);o=C.object;x=o.modifiers.new('b','BEVEL');x.width=b;x.segments=3;o.data.materials.append(m)
def tube(pts,r,m,ferme=False):
    c=D.curves.new('c','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=6;c.resolution_u=24;s=c.splines.new('BEZIER');s.bezier_points.add(len(pts)-1);s.use_cyclic_u=ferme;c.use_fill_caps=True
    for p,q in zip(s.bezier_points,pts):p.co=q;p.handle_left_type=p.handle_right_type='AUTO'
    o=D.objects.new('c',c);C.collection.objects.link(o);c.materials.append(m);return o
def tore(l,R_,r,m,rot=(0,0,0)):P.primitive_torus_add(location=l,rotation=rot,major_radius=R_,minor_radius=r,major_segments=96,minor_segments=24);return fin(C.object,m)
def viser(o,c):o.rotation_euler=(V(c)-o.location).to_track_quat('-Z','Y').to_euler()
def camera(l,c,f=50,ouv=2.8):
    k=D.cameras.new('k');k.lens=f;o=D.objects.new('k',k);C.collection.objects.link(o);o.location=l;viser(o,c);k.dof.use_dof=True;k.dof.focus_distance=(V(c)-V(l)).length;k.dof.aperture_fstop=ouv;C.scene.camera=o
def lampe(t,l,c,e,col=(1,.72,.45),taille=1,**k):
    d=D.lights.new('l',t);d.energy=e;d.color=col
    if t=='AREA':d.size=taille
    if t=='SPOT':d.spot_size=R(k.get('ang',40));d.spot_blend=.35;d.shadow_soft_size=taille
    if t=='POINT':d.shadow_soft_size=taille
    if t=='SUN':d.angle=R(taille)
    o=D.objects.new('l',d);C.collection.objects.link(o);o.location=l;viser(o,c);return o
def fenetre(cible,depuis,e=9,l=1.5,h=1.8,bar=(1,2),ep=.05,store=0,flou=.7): # soleil à travers une fenêtre
    c,f=V(cible),V(depuis);d=(f-c).normalized();s=lampe('SUN',f,c,e,(1,.75,.5),flou);q=d.to_track_quat('Z','Y');n=mat('noir',(0,0,0),1);o0=c+d*3.2
    def b(x,y,w,t):o=boite((0,0,0),(w,t,.02),n,b=0);o.rotation_mode='QUATERNION';o.rotation_quaternion=q;o.location=o0+q@V((x,y,0));o.visible_camera=False
    G=9;b(-(l+G)/2,0,G,30);b((l+G)/2,0,G,30);b(0,(h+G)/2,l,G);b(0,-(h+G)/2,l,G)
    for i in range(1,bar[0]+1):b(-l/2+l*i/(bar[0]+1),0,ep,h)
    for i in range(1,bar[1]+1):b(0,-h/2+h*i/(bar[1]+1),l,ep)
    for i in range(store):b(0,-h/2+h*(i+.5)/store,l,h/store*.45)
def piece(mur=(.34,.18,.105),sol=(.42,.30,.21),y=1.6,tapis=True):
    m=mat('mur',mur,.9,bump=.35,scale=9,var=.25);P.primitive_plane_add(size=30,location=(0,y,0),rotation=(R(90),0,0));fin(C.object,m)
    s=mat('sol',sol,.95,bump=1 if tapis else .15,scale=70 if tapis else 6,var=.45 if tapis else .3,sheen=.4 if tapis else 0);P.primitive_plane_add(size=30);fin(C.object,s)
def table(z,m,y=.2):boite((0,y,z-.04),(6,2.4,.08),m,b=.02)
bois=lambda:mat('bois',(.12,.06,.034),.38,bump=.12,scale=5,var=.5,coat=.3)
laiton=lambda:mat('laiton',(.75,.46,.2),.24,1);noir=lambda:mat('n',(.012,.01,.009),.35,coat=.4);creme=lambda:mat('cr',(.82,.72,.6),.7,bump=.12,scale=25)
def buste(x,y,z,m,face=0,s=1,tissu=(.055,.035,.027)):
    from mathutils import Euler,Matrix
    import bmesh
    def corps(l,cones,mm,lis):
        bm=bmesh.new()
        for co,sz,q in l:bmesh.ops.create_uvsphere(bm,u_segments=48,v_segments=24,radius=1,matrix=Matrix.Translation(co)@Euler((R(q),0,0)).to_matrix().to_4x4()@Matrix.Diagonal((*sz,1)))
        for co,a,b,h,q in cones:bmesh.ops.create_cone(bm,cap_ends=True,segments=48,radius1=a,radius2=b,depth=h,matrix=Matrix.Translation(co)@Euler((R(q),0,0)).to_matrix().to_4x4())
        me=D.meshes.new('b');bm.to_mesh(me);o=D.objects.new('b',me);C.collection.objects.link(o);me.materials.append(mm)
        v=o.modifiers.new('v','REMESH');v.mode='VOXEL';v.voxel_size=.01;v.use_smooth_shade=True;w=o.modifiers.new('w','SMOOTH');w.factor=.5;w.iterations=lis
        o.location=(x,y,z-.06*s);o.rotation_euler=(0,0,face);o.scale=(s,)*3
    corps([((0,.045,1.0),(.135,.165,.165),0),((0,-.015,.91),(.112,.135,.17),8),((0,-.075,.805),(.066,.065,.06),0),((0,.0,.84),(.1,.11,.1),0),((0,-.06,.93),(.1,.09,.12),0)],[((0,.05,.72),.085,.08,.3,8)],m,14)
    o=tour([(0,0),(.37,0),(.395,.015),(.41,.12),(.415,.22),(.39,.32),(.32,.4),(.22,.455),(.145,.51),(.115,.58),(.108,.68),(.1,.7),(.092,.69),(.09,.6)],mat('tis',tissu,.95,bump=.3,scale=140,sheen=.3),(x,y,z-.02),(0,0,face),sub=2);o.scale=(s,)*3
    for v in o.data.vertices:
        q=math.hypot(v.co.x,v.co.y);k=1-.56*min(1,max(0,(q-.1)/.3));v.co.y=v.co.y*k+.05
def bougie(x,y,h,r,m,fl):
    tour([(0,0),(r,0),(r,h-.01),(r*.93,h),(r*.75,h-.015),(0,h-.03)],m,(x,y,0));tube([(x,y,h-.03),(x+.003,y,h+.03)],.004,noir());f=tour([(0,0),(.012,.012),(.017,.035),(.011,.065),(.004,.088),(0,.1)],fl,(x+.003,y,h+.012),n=24);f.visible_shadow=False
    lampe('POINT',(x,y,h+.07),(x,y,0),5,(1,.5,.18),.025)
def chaise(x,y,m,a,rot=0):
    o=[boite((0,0,.45),(.46,.46,.06),a,b=.025)]
    for i in(-1,1):o+=[boite((i*.2,-.2,.22),(.035,.035,.44),m),boite((i*.2,.21,.48),(.035,.035,.96),m)]
    o+=[boite((0,.21,.86),(.42,.03,.16),m,b=.012),boite((0,.21,.66),(.42,.025,.05),m),boite((0,-.2,.2),(.4,.025,.025),m),boite((0,.2,.2),(.4,.025,.025),m)]
    e=D.objects.new('e',None);C.collection.objects.link(e)
    for q in o:q.parent=e
    e.location=(x,y,0);e.rotation_euler=(0,0,rot)

S={}
def sc(f):S[f.__name__]=f;return f
@sc
def accueil():
    piece((.36,.20,.12));buste(0,.2,0,mat('terre',(.50,.25,.14),.75,bump=.1,scale=30),R(-38));fenetre((.12,.5,.84),(-3.2,-3,2.62),11,1.5,1.5,(1,2),.05);camera((0,-3.0,.8),(0,.2,.66),64,2)
@sc
def salon():
    piece((.32,.165,.095),y=1.9);buste(-.5,.2,0,mat('a',(.55,.29,.17),.75,bump=.1,scale=30),R(68),.95,(.42,.33,.25));buste(.5,.2,0,mat('b',(.17,.085,.05),.6,bump=.1,scale=30),R(-68),.95);fenetre((0,.8,.9),(-2.2,-3.6,2.4),11,2.1,1.6,(2,0),.05);camera((0,-3.8,.85),(0,.2,.64),62,3)
@sc
def sport():
    import bmesh;piece()
    bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=1,radius=1);bmesh.ops.bevel(bm,geom=bm.verts[:],offset=1.0515/3,segments=1,affect='VERTICES',offset_type='OFFSET');bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.001)
    me=D.meshes.new('f');bm.to_mesh(me);o=D.objects.new('f',me);C.collection.objects.link(o)
    me.materials.append(mat('bl',(.80,.70,.57),.45,bump=.25,scale=60,var=.2));me.materials.append(mat('no',(.025,.017,.013),.4,bump=.25,scale=60))
    C.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');b=bmesh.from_edit_mesh(me)
    for f in b.faces:f.material_index=1 if len(f.verts)==5 else 0
    bmesh.ops.split_edges(b,edges=b.edges);r=bmesh.ops.inset_individual(b,faces=b.faces[:],thickness=.012,depth=0);bmesh.update_edit_mesh(me);bpy.ops.object.mode_set(mode='OBJECT')
    s=o.modifiers.new('s','SUBSURF');s.subdivision_type='SIMPLE';s.levels=s.render_levels=4;c=o.modifiers.new('c','CAST');c.factor=1;c.radius=1;t=o.modifiers.new('t','SOLIDIFY');t.thickness=.035;t.offset=1;z=o.modifiers.new('z','BEVEL');z.width=.018;z.segments=3;z.limit_method='ANGLE';z.angle_limit=R(50)
    for p in me.polygons:p.use_smooth=True
    o.scale=(.4,)*3;o.location=(0,.2,.41);o.rotation_euler=(.4,.35,.2);sph((0,.2,.41),.398,noir());fenetre((0,.4,.4),(-3.4,-2,2.6),11,1.5,1.5);camera((0,-2.7,.85),(0,.2,.45),58,2.2)
def micro(x,y,z,inc,m1,m2,s=1):
    e=D.objects.new('e',None);C.collection.objects.link(e)
    a=sph((0,0,.1),(.075,.075,.085),m1);w=a.modifiers.new('w','WIREFRAME');w.thickness=.006;w.use_replace=True;b=sph((0,0,.1),(.066,.066,.076),noir());c=tore((0,0,.085),.074,.009,laiton());d=tour([(0,.06),(.066,.06),(.062,.02),(.04,-.06),(.032,-.3),(.03,-.34),(0,-.34)],m2)
    for q in(a,b,c,d):q.parent=e
    e.location=(x,y,z);e.rotation_euler=inc;e.scale=(s,)*3
@sc
def politique():
    piece((.29,.145,.085));n=noir();boite((0,.35,.42),(1.05,.5,.84),bois(),b=.02);boite((0,.32,.87),(1.15,.62,.06),bois(),(R(9),0,0),.02)
    for x,r in((-.2,.22),(0,0),(.2,-.22)):tube([(x*.55,.4,.9),(x*.6,.36,1.12),(x,.2,1.3)],.012,n);micro(x,.12,1.40,(R(62),0,r),laiton() if x==0 else n,n,.95)
    fenetre((0,.5,1.15),(-3,-2.6,2.9),11,1.5,1.4);camera((0,-2.7,1.45),(0,.25,1.12),62,2.5)
@sc
def humour():
    n=600;vs=[];fs=[]
    for i in range(n+1):
        x=-4+8*i/n;y=1.1+.13*sin(x*9)+.05*sin(x*21+1)+.03*sin(x*5)
        for z in(0,1,2.2,4):vs.append((x,y+.04*sin(x*13+z*2),z))
    for i in range(n):
        for j in range(3):a=i*4+j;fs.append((a,a+4,a+5,a+1))
    me=D.meshes.new('r');me.from_pydata(vs,[],fs);o=D.objects.new('r',me);C.collection.objects.link(o);fin(o,mat('vel',(.36,.035,.02),.75,sheen=.6))
    P.primitive_plane_add(size=30);fin(C.object,mat('pl',(.09,.04,.02),.28,bump=.1,scale=5,var=.4));m=bois();cyl((.0,.25,.72),.2,.06,m,b=.02)
    for i in range(4):a=pi/4+i*pi/2;tube([(.12*cos(a),.25+.12*sin(a),.7),(.24*cos(a),.25+.24*sin(a),0)],.018,m)
    tore((0,.25,.3),.19,.01,laiton());n_=noir();cyl((-.5,.1,.015),.17,.03,n_);cyl((-.5,.1,.62),.012,1.2,laiton());micro(-.47,.08,1.27,(R(35),0,R(20)),laiton(),n_,1)
    lampe('SPOT',(-1.6,-3,4.2),(-.1,.5,.7),900,(1,.78,.52),.06,ang=25);camera((0,-3.6,1.1),(-.12,.3,.82),56,3.2)
@sc
def musique():
    m=bois();table(0,m);n=noir();boite((0,.1,.06),(1.12,.9,.12),mat('cof',(.26,.13,.07),.35,coat=.4,var=.3,scale=5,bump=.05),b=.03);cyl((-.1,.1,.135),.42,.03,laiton());v=mat('vin',(.012,.01,.01),.22)
    pr=[(0,0)]+[(.06+.35*i/160,.002*(i%2)) for i in range(161)]+[(.41,-.006)];tour(pr,v,(-.1,.1,.158),n=160);cyl((-.1,.1,.161),.13,.004,mat('et',(.62,.16,.05),.6),b=.001);cyl((-.1,.1,.18),.008,.04,laiton())
    cyl((.44,.38,.17),.055,.1,laiton());tube([(.44,.38,.24),(.45,.15,.24),(.36,-.1,.215),(.2,-.17,.19)],.011,laiton());boite((.185,-.18,.183),(.07,.035,.02),n,(0,0,R(20)),.004);cyl((.44,-.24,.135),.035,.03,laiton())
    P.primitive_plane_add(size=30,location=(0,2,0),rotation=(R(90),0,0));fin(C.object,mat('mur',(.30,.15,.085),.9,bump=.3,scale=9));fenetre((0,.2,.15),(-2.4,-.6,2),12,1.25,1.3,(1,2),.05);camera((.3,-1.9,1.5),(0,.1,.1),58,2.8)
@sc
def relations():
    m=bois();table(0,m);P.primitive_plane_add(size=30,location=(0,1.8,0),rotation=(R(90),0,0));fin(C.object,mat('mur',(.34,.18,.11),.9,bump=.3,scale=9))
    cafe=mat('caf',(.05,.018,.007),.12)
    for x,c,a in((-.2,(.80,.69,.56),pi*.9),(.2,(.38,.12,.055),pi*.1)):
        g=mat('g',c,.35,coat=.5,bump=.06,scale=20);tour([(0,0),(.22,0),(.235,.022),(.1,.012),(0,.012)],g,(x*1.25,.1,0),sub=1);tour([(0,.0),(.075,0),(.085,.02),(.125,.09),(.14,.18),(.142,.21),(.134,.212),(.13,.18),(.115,.09),(.07,.03),(0,.025)],g,(x*1.25,.1,.015),sub=1);cyl((x*1.25,.1,.19),.128,.004,cafe,b=.001)
        h=lambda r,z:(x*1.25+cos(a)*r,.1+sin(a)*r,z);tube([h(.135,.19),h(.205,.18),h(.205,.11),h(.12,.085)],.013,g)
    fenetre((0,.3,.15),(-3,-1.4,1.9),11,1.3,1.1,(1,1),.06);camera((0,-2.1,1.2),(0,.12,.1),58,2.4)
@sc
def travail():
    m=mat('bm',(.12,.06,.034),.75,bump=.12,scale=5,var=.5);table(0,m);piece_=mat('mur',(.24,.10,.05),.9,bump=.3,scale=9);P.primitive_plane_add(size=30,location=(0,1.3,0),rotation=(R(90),0,0));fin(C.object,piece_);l=laiton();cyl((.32,.35,.015),.15,.03,l,b=.01);tube([(.32,.35,.03),(.36,.38,.38),(.22,.34,.66),(.02,.3,.72)],.011,l)
    tour([(0,.1),(.05,.095),(.09,.05),(.17,-.06),(.175,-.07),(.165,-.065),(.085,.04),(.045,.08),(0,.085)],noir(),(-.05,.28,.68),(R(6),R(16),0));a=sph((-.065,.28,.655),.04,mat('am',(1,.75,.45),emit=30));a.visible_shadow=False;lampe('SPOT',(-.068,.28,.60),(-.12,.2,0),75,(1,.74,.46),.04,ang=125)
    z=0
    for i,(c,w,r) in enumerate((((.45,.13,.06),.44,4),((.72,.6,.47),.40,-6),((.07,.05,.04),.36,9))):boite((-.28,.25,z+.03),(w,.3,.058),mat('l%d'%i,c,.6),(0,0,R(r)),.006);boite((-.275,.243,z+.03),(w-.005,.296,.045),creme(),(0,0,R(r)),.002);z+=.062
    boite((.16,-.12,.008),(.34,.44,.014),creme(),(0,0,R(-12)),.003);cyl((.2,-.1,.025),.008,.3,l,(R(90),0,R(30)),b=.002);fenetre((.1,.3,.3),(3,-2.4,1.8),2.2,.9,1.1);camera((0,-1.9,.8),(.02,.2,.33),50,2.5)
@sc
def croyances():
    piece((.17,.07,.035),(.13,.055,.03),1.2,False);w=mat('cire',(.85,.66,.45),.5);fl=mat('fl',(1,.55,.16),emit=38)
    for x,y,h,r in((-.36,.2,.42,.075),(-.12,.02,.24,.085),(.13,.3,.6,.07),(.36,.08,.33,.08),(-.02,.46,.36,.07),(.17,-.2,.14,.08),(-.32,-.2,.12,.07),(.58,.35,.2,.075),(-.6,.38,.24,.07)):bougie(x,y,h,r,w,fl)
    camera((0,-2.3,.72),(0,.15,.32),56,2)
@sc
def fin_():
    piece((.34,.18,.11));chaise(.05,.45,bois(),mat('as',(.45,.17,.08),.8,sheen=.4,bump=.2),R(-28));fenetre((.1,.75,.55),(-3.2,-2.4,2.3),11,1.4,1.7);camera((0,-3.5,1.0),(.03,.45,.58),58,2.8)
@sc
def cle():
    m=bois();table(0,m);l=laiton();P.primitive_plane_add(size=30,location=(0,2,0),rotation=(R(90),0,0));fin(C.object,mat('mur',(.28,.14,.085),.9));boite((0,.0,.012),(1.0,.72,.02),mat('cuir',(.17,.075,.045),.6,bump=.4,scale=60),(0,0,R(8)),.01);e=D.objects.new('e',None);C.collection.objects.link(e)
    o=[tore((-.3,0,0),.1,.02,l),tore((-.3,0,0),.045,.012,l),cyl_o((.05,0,0),.02,.52,l),tore((-.17,0,0),.024,.012,l,(0,R(90),0)),tore((-.13,0,0),.022,.01,l,(0,R(90),0)),boite((.24,-.06,0),(.03,.1,.022),l,b=.004),boite((.29,-.055,0),(.025,.09,.022),l,b=.004),boite((.265,-.095,0),(.07,.022,.022),l,b=.004)]
    for q in o:q.parent=e
    e.location=(0,.02,.043);e.rotation_euler=(0,0,R(32));fenetre((0,.05,.0),(-2.6,-.4,1.6),12,1.0,.8,(1,1),.05);camera((0,-1.3,1.2),(-.02,.03,0),56,3)
def cyl_o(l,r,h,m):cyl(l,r,h,m,(0,R(90),0),.004);return C.object
@sc
def fil():
    m=bois();table(0,m);P.primitive_plane_add(size=30,location=(0,1.7,0),rotation=(R(90),0,0));fin(C.object,mat('mur',(.34,.18,.11),.9,bump=.3,scale=9));a=mat('al',(.75,.6,.46),.3,1);b=mat('pa',(.50,.16,.07),.6)
    for x,r in((-.42,R(35)),(.42,R(-35))):
        o=[tour([(0,0),(.14,0),(.146,.008),(.14,.016)]+[(.14+.003*(i%2),.03+i*.012) for i in range(24)]+[(.14,.33),(.147,.338),(.138,.342),(.133,.33),(.133,.02),(0,.02)],a),tour([(.1445,.06),(.146,.062),(.146,.27),(.1445,.272)],b)]
        for q in o:q.location=(x,.15,.147);q.rotation_euler=(R(90),0,r)
    tube([(-.42,.16,.147),(-.40,.42,.03),(-.12,.40,.008),(.06,.1,.008),(-.02,-.14,.008),(-.09,.05,.008),(.12,.4,.008),(.40,.42,.03),(.42,.16,.147)],.007,creme());fenetre((0,.4,.2),(-3,-1.8,1.9),11,1.7,1.1,(2,1),.06);camera((0,-2.3,1.35),(0,.25,.1),54,3)
@sc
def porte():
    m=mat('mur',(.27,.11,.055),.9,bump=.3,scale=9,var=.2);s=mat('sol',(.16,.07,.035),.4,bump=.1,scale=5,var=.4);P.primitive_plane_add(size=30);fin(C.object,s)
    boite((-3.5,1,2),(6,.2,6),m);boite((3.5,1,2),(6,.2,6),m);boite((0,1,3.6),(1.02,.2,2.9),m);b=bois()
    for x in(-.55,.55):boite((x,.88,1.06),(.1,.08,2.2),b)
    boite((0,.88,2.16),(1.2,.08,.1),b);e=D.objects.new('e',None);C.collection.objects.link(e);o=[boite((.48,0,1.05),(.96,.05,2.08),b)]+[boite((.48,-.03,z),(.66,.03,h),b,b=.012) for z,h in((.55,.7),(1.5,.9))]+[sph((.88,-.07,1.0),.035,laiton())]
    for q in o:q.parent=e
    e.location=(-.49,.95,0);e.rotation_euler=(0,0,R(48));P.primitive_plane_add(size=9,location=(0,5,2),rotation=(R(90),0,0));fin(C.object,mat('lu',(1,.62,.32),emit=2.2));lampe('SPOT',(.5,5,2.9),(0,.2,.3),2600,(1,.66,.36),.12,ang=50);camera((-.1,-3.9,1.2),(0,.9,1.0),50,4)
@sc
def ecrire():
    m=bois();table(0,m);P.primitive_plane_add(size=30,location=(0,2,0),rotation=(R(90),0,0));fin(C.object,mat('mur',(.28,.14,.085),.9))
    for x,y,r,z in((.12,.12,14,.006),(-.05,.02,-7,.012)):boite((x,y,z),(.62,.8,.004),creme(),(0,0,R(r)),.001)
    n=noir();l=laiton();e=D.objects.new('e',None);C.collection.objects.link(e);o=[tour([(0,.0),(.004,.0),(.013,.05),(.012,.055)],l),tour([(.013,.055),(.02,.1),(.023,.2),(.024,.36)],n),tour([(.026,.36),(.026,.375)],l),tour([(.025,.375),(.022,.52),(.012,.56),(0,.565)],n)]
    for q in o:q.parent=e
    e.location=(-.1,-.1,.03);e.rotation_euler=(R(-60),R(38),0);tour([(0,0),(.1,0),(.11,.02),(.105,.1),(.05,.13),(.05,.16),(.042,.16),(.04,.12),(0,.02)],mat('enc',(.05,.03,.025),.1,coat=1),(.42,.38,0));fenetre((0,.05,0),(-2.8,-.5,1.7),12,1.2,1.1,(1,2),.05);camera((0,-1.35,1.15),(.02,.06,.03),55,3)
def rendre(nom,w,h,n,dest):
    neuf();v=nom.endswith('2');S[nom.rstrip('2')]();s=C.scene
    if v:
        k=s.camera;c=k.location+k.matrix_basis.to_quaternion()@V((0,0,-k.data.dof.focus_distance));k.rotation_mode='XYZ';d=k.location-c;from mathutils import Matrix;k.location=c+Matrix.Rotation(R(32),4,'Z')@d*.72+V((0,0,.12));viser(k,c+V((.05,0,.03)));k.data.dof.focus_distance=(k.location-c).length
    s=C.scene;s.render.engine='CYCLES';c=s.cycles;c.samples=n;c.use_adaptive_sampling=True;c.adaptive_threshold=.03;c.use_denoising=True;c.max_bounces=5;c.sample_clamp_indirect=4
    s.render.resolution_x,s.render.resolution_y=w,h;s.render.resolution_percentage=100;s.view_settings.view_transform='AgX'
    for k in('AgX - Medium High Contrast','AgX - Base Contrast'):
        try:s.view_settings.look=k;break
        except Exception:pass
    g=D.worlds.new('w');s.world=g
    try:g.use_nodes=True
    except Exception:pass
    q=next(x for x in g.node_tree.nodes if x.type=='BACKGROUND');q.inputs[0].default_value=(1,.68,.48,1);q.inputs[1].default_value=.13
    s.render.image_settings.file_format='PNG';s.render.filepath=os.path.abspath(f'{dest}/{nom.replace("_","")}.png');bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    noms=[x for x in(sys.argv[5].split(',') if len(sys.argv)>5 else S)]
    for x in noms:
        try:rendre(x,int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]);print('OK',x)
        except Exception as z:print('ECHEC',x,repr(z))
